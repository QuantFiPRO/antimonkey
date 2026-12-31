import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { PacketThicknessGeometry, StackProfileGeometry, stackLocalHeight } from "./stackGeometry";

describe("physical stack shoulder allocation", () => {
  it("changes layer mass while preserving shoulder world height on all five spreads", () => {
    const authoredHeight = .12;
    for (let spread = 0; spread < 5; spread++) for (const sheetCount of [80 + spread, 80 - spread]) {
      const ratio = sheetCount / 80;
      for (const layer of [0, .1, .6, .998875]) for (const shoulder of [0, .02, .09]) {
        const originalLocal = layer + shoulder / authoredHeight;
        const updatedWorld = stackLocalHeight(originalLocal, layer, ratio) * authoredHeight * ratio;
        expect(updatedWorld - layer * authoredHeight * ratio).toBeCloseTo(shoulder, 12);
      }
    }
  });

  it("reverses from immutable source positions and avoids redundant normal/bounds updates", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([0, 1.1, 0, 1, 1.2, 0, 0, 1.3, 1], 3));
    geometry.setAttribute("uv", new Float32BufferAttribute([0, .2, 1, .2, 0, .2], 2));
    geometry.setAttribute("tangent", new Float32BufferAttribute([1, .1, 0, 1, 1, .1, 0, 1, 1, .1, 0, 1], 4));
    const original = Array.from(geometry.getAttribute("position").array);
    const profile = new StackProfileGeometry(geometry);
    expect(profile.setRatio(84 / 80)).toBe(true);
    expect(profile.setRatio(84 / 80)).toBe(false);
    expect(geometry.getAttribute("normal")).toBeDefined(); expect(geometry.boundingBox).not.toBeNull();
    const tangent = geometry.getAttribute("tangent"), normal = geometry.getAttribute("normal");
    for (let i = 0; i < tangent.count; i++) {
      expect(Math.hypot(tangent.getX(i), tangent.getY(i), tangent.getZ(i))).toBeCloseTo(1, 6);
      expect(tangent.getX(i) * normal.getX(i) + tangent.getY(i) * normal.getY(i) + tangent.getZ(i) * normal.getZ(i)).toBeCloseTo(0, 6);
    }
    for (let i = 0; i < 500; i++) profile.setRatio(i % 2 ? 76 / 80 : 84 / 80);
    profile.setRatio(1);
    expect(Array.from(geometry.getAttribute("position").array)).toEqual(original);
    expect(() => profile.setRatio(0)).toThrow();
    geometry.dispose();
  });

  it("rejects missing and invalid layer encoding", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([0, 1, 0], 3));
    expect(() => new StackProfileGeometry(geometry)).toThrow("layer-encoded");
    geometry.setAttribute("uv", new Float32BufferAttribute([0, 2], 2));
    expect(() => new StackProfileGeometry(geometry)).toThrow("layer encoding");
    geometry.dispose();
  });
});

describe("physical multi-sheet packet thickness", () => {
  const thickness = .0015;
  function fixture() {
    const front = new BufferGeometry(), back = new BufferGeometry(), edge = new BufferGeometry();
    const centre = [0, 0, 0, 1, 0, 0, 0, 0, 1];
    const positions = (sign: number) => centre.map((value, i) => value + (i % 3 === 1 ? sign * thickness / 2 : 0));
    const morph = (sign: number) => centre.map((_, i) => i % 3 === 0 ? sign * thickness / 2 : i % 3 === 1 ? -sign * thickness / 2 : 0);
    for (const [geometry, sign] of [[front, 1], [back, -1]] as const) {
      geometry.setAttribute("position", new Float32BufferAttribute(positions(sign), 3));
      geometry.setAttribute("uv", new Float32BufferAttribute(sign === 1 ? [0, 0, 1, 0, 0, 1] : [1, 0, 0, 0, 1, 1], 2));
      geometry.morphAttributes.position = [new Float32BufferAttribute(morph(sign), 3)]; geometry.morphTargetsRelative = true;
    }
    edge.setAttribute("position", new Float32BufferAttribute([...positions(1), ...positions(-1)], 3));
    edge.morphAttributes.position = [new Float32BufferAttribute([...morph(1), ...morph(-1)], 3)]; edge.morphTargetsRelative = true;
    return { front, back, edge, packet: new PacketThicknessGeometry(front, back, edge) };
  }

  it("preserves centreline and exposes the exact packet thickness at basis, mid-turn and landing", () => {
    const { front, back, edge, packet } = fixture();
    packet.setSheetCount(7);
    const meshes = [front, back, edge].map(geometry => new Mesh(geometry));
    for (const phase of [0, .5, 1]) {
      meshes.forEach(mesh => { mesh.morphTargetInfluences![0] = phase; });
      const f = meshes[0].getVertexPosition(0, new Vector3()), b = meshes[1].getVertexPosition(0, new Vector3());
      expect(f.distanceTo(b)).toBeCloseTo(thickness * 7 * Math.hypot(phase, 1 - phase), 7);
      expect(f.clone().add(b).multiplyScalar(.5).length()).toBeLessThan(1e-9);
      expect(meshes[2].getVertexPosition(0, new Vector3()).distanceTo(f)).toBeLessThan(1e-8);
      expect(meshes[2].getVertexPosition(3, new Vector3()).distanceTo(b)).toBeLessThan(1e-8);
    }
    [front, back, edge].forEach(geometry => geometry.dispose());
  });

  it("reuses immutable source coordinates, refreshes morph GPU caches only on allocation changes and reverses exactly", () => {
    const { front, back, edge, packet } = fixture();
    const morphPositions = (geometry: typeof front) => {
      const position = geometry.morphAttributes.position?.[0];
      if (!position) throw new Error("Expected a position morph attribute");
      return Array.from(position.array);
    };
    const originals = [front, back, edge].map(geometry => [Array.from(geometry.attributes.position.array), morphPositions(geometry)]);
    let disposals = 0; front.addEventListener("dispose", () => { disposals++; });
    expect(packet.setSheetCount(7)).toBe(true); expect(packet.setSheetCount(7)).toBe(false); expect(disposals).toBe(1);
    for (let i = 0; i < 50; i++) packet.setSheetCount(i % 2 ? 3 : 6);
    packet.setSheetCount(1);
    [front, back, edge].forEach((geometry, i) => {
      expect(Array.from(geometry.attributes.position.array)).toEqual(originals[i][0]);
      expect(morphPositions(geometry)).toEqual(originals[i][1]);
    });
    expect(() => packet.setSheetCount(0)).toThrow();
    [front, back, edge].forEach(geometry => geometry.dispose());
  });
});
