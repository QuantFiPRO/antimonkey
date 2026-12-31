import type { BufferGeometry } from "three";

/** Scale sheet mass while preserving the authored shoulder offset in world height. */
export function stackLocalHeight(originalHeight: number, layer: number, ratio: number): number {
  if (!(Number.isFinite(ratio) && ratio > 0)) throw new Error("Invalid physical stack ratio.");
  return layer + (originalHeight - layer) / ratio;
}

/** Stack UV V encodes 1−layer; source positions remain immutable for reversibility. */
export class StackProfileGeometry {
  private readonly heights: Float64Array;
  private readonly layers: Float64Array;
  private readonly tangents: Float64Array | null;
  private ratio = 1;

  constructor(private readonly geometry: BufferGeometry) {
    const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
    if (!position || position.itemSize !== 3 || !uv || uv.itemSize !== 2 || uv.count !== position.count) {
      throw new Error("Book stack needs positions and exact layer-encoded UVs.");
    }
    this.heights = new Float64Array(position.count); this.layers = new Float64Array(position.count);
    const tangent = geometry.getAttribute("tangent");
    this.tangents = tangent ? new Float64Array(tangent.count * 4) : null;
    for (let i = 0; i < position.count; i++) {
      const layer = 1 - uv.getY(i), height = position.getY(i);
      if (!Number.isFinite(height) || !Number.isFinite(layer) || layer < -1e-6 || layer > 1 + 1e-6) {
        throw new Error("Invalid book stack layer encoding.");
      }
      this.heights[i] = height; this.layers[i] = layer;
      if (tangent && this.tangents) {
        this.tangents.set([tangent.getX(i), tangent.getY(i), tangent.getZ(i), tangent.getW(i)], i * 4);
      }
    }
  }

  /** Normals/bounds/upload change only at a sheet-allocation transition. */
  setRatio(ratio: number): boolean {
    if (!(Number.isFinite(ratio) && ratio > 0)) throw new Error("Invalid physical stack ratio.");
    if (ratio === this.ratio) return false;
    const position = this.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) position.setY(i, stackLocalHeight(this.heights[i], this.layers[i], ratio));
    position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    const tangent = this.geometry.getAttribute("tangent"), normal = this.geometry.getAttribute("normal");
    if (tangent && this.tangents) {
      // UV U follows a signature's width. Correct its authored height derivative,
      // then orthogonalize to the updated normal without reusing degenerate UV V
      // derivatives from a face whose layer coordinate is constant.
      for (let i = 0; i < tangent.count; i++) {
        let x = this.tangents[i * 4], y = this.tangents[i * 4 + 1] / ratio, z = this.tangents[i * 4 + 2];
        const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i), dot = x * nx + y * ny + z * nz;
        x -= nx * dot; y -= ny * dot; z -= nz * dot;
        const length = Math.hypot(x, y, z);
        if (length > 1e-12) tangent.setXYZW(i, x / length, y / length, z / length, this.tangents[i * 4 + 3]);
      }
      tangent.needsUpdate = true;
    }
    this.geometry.computeBoundingBox(); this.geometry.computeBoundingSphere();
    this.ratio = ratio; return true;
  }
}

interface PacketSource {
  geometry: BufferGeometry;
  /** Absolute coordinates: basis followed by every authored morph pose. */
  poses: Float64Array[];
}

function packetSource(geometry: BufferGeometry): PacketSource {
  const base = geometry.getAttribute("position");
  if (!base || base.itemSize !== 3 || !geometry.morphTargetsRelative) throw new Error("Book packet needs relative position morphs.");
  const basis = Float64Array.from({ length: base.count * 3 }, (_, i) => i % 3 === 0 ? base.getX(i / 3) : i % 3 === 1 ? base.getY(Math.floor(i / 3)) : base.getZ(Math.floor(i / 3)));
  const poses = [basis, ...(geometry.morphAttributes.position ?? []).map(target => Float64Array.from(basis, (value, i) =>
    value + (i % 3 === 0 ? target.getX(i / 3) : i % 3 === 1 ? target.getY(Math.floor(i / 3)) : target.getZ(Math.floor(i / 3)))))];
  return { geometry, poses };
}

/**
 * Thicken the exported leaf into a packet along its authored paper normal.
 * Matched front/back coordinates preserve the exact centreline at every pose;
 * the exposed edge shares those same coordinates, so it cannot detach or gap.
 */
export class PacketThicknessGeometry {
  private readonly front: PacketSource;
  private readonly back: PacketSource;
  private readonly edge: PacketSource;
  private readonly pairs: number[];
  private readonly edgePairs: { front: boolean; vertex: number }[];
  private sheets = 1;

  constructor(front: BufferGeometry, back: BufferGeometry, edge: BufferGeometry) {
    this.front = packetSource(front); this.back = packetSource(back); this.edge = packetSource(edge);
    if (this.front.poses.length !== this.back.poses.length || this.front.poses.length !== this.edge.poses.length) throw new Error("Book packet surfaces have mismatched poses.");
    const fu = front.getAttribute("uv"), bu = back.getAttribute("uv");
    if (!fu || !bu) throw new Error("Book packet needs matched front/back print UVs.");
    const key = (u: number, v: number) => `${Math.round(u * 1e6)}:${Math.round(v * 1e6)}`;
    const backIndices = new Map<string, number>();
    for (let i = 0; i < bu.count; i++) backIndices.set(key(1 - bu.getX(i), bu.getY(i)), i);
    this.pairs = Array.from({ length: fu.count }, (_, i) => {
      const paired = backIndices.get(key(fu.getX(i), fu.getY(i)));
      if (paired === undefined) throw new Error("Book packet front/back UV ownership differs.");
      return paired;
    });
    const positionKey = (pose: Float64Array, vertex: number) => [0, 1, 2].map(axis => Math.round(pose[vertex * 3 + axis] * 1e7)).join(":");
    const surfaceIndices = new Map<string, { front: boolean; vertex: number }>();
    for (const [surface, isFront] of [[this.front, true], [this.back, false]] as const) {
      for (let i = 0; i < surface.poses[0].length / 3; i++) surfaceIndices.set(positionKey(surface.poses[0], i), { front: isFront, vertex: i });
    }
    this.edgePairs = Array.from({ length: this.edge.poses[0].length / 3 }, (_, i) => {
      const pair = surfaceIndices.get(positionKey(this.edge.poses[0], i));
      if (!pair) throw new Error("Physical packet edge does not meet its print surface.");
      return pair;
    });
  }

  setSheetCount(sheets: number): boolean {
    if (!Number.isInteger(sheets) || sheets < 1) throw new Error("Invalid physical packet size.");
    if (sheets === this.sheets) return false;
    const fronts = this.front.poses.map(pose => new Float64Array(pose.length));
    const backs = this.back.poses.map(pose => new Float64Array(pose.length));
    for (let p = 0; p < fronts.length; p++) for (let i = 0; i < this.pairs.length; i++) for (let axis = 0; axis < 3; axis++) {
      const fi = i * 3 + axis, bi = this.pairs[i] * 3 + axis;
      const f = this.front.poses[p][fi], b = this.back.poses[p][bi], centre = (f + b) / 2, half = (f - b) * sheets / 2;
      fronts[p][fi] = centre + half; backs[p][bi] = centre - half;
    }
    const edges = this.edge.poses.map((pose, p) => Float64Array.from(pose, (_, i) => {
      const pair = this.edgePairs[Math.floor(i / 3)];
      return (pair.front ? fronts : backs)[p][pair.vertex * 3 + i % 3];
    }));
    for (const [source, poses] of [[this.front, fronts], [this.back, backs], [this.edge, edges]] as const) {
      const attributes = [source.geometry.getAttribute("position"), ...(source.geometry.morphAttributes.position ?? [])];
      attributes.forEach((attribute, p) => {
        for (let i = 0; i < attribute.count; i++) attribute.setXYZ(i,
          poses[p][i * 3] - (p ? poses[0][i * 3] : 0),
          poses[p][i * 3 + 1] - (p ? poses[0][i * 3 + 1] : 0),
          poses[p][i * 3 + 2] - (p ? poses[0][i * 3 + 2] : 0));
        attribute.needsUpdate = true;
      });
      source.geometry.computeBoundingBox(); source.geometry.computeBoundingSphere();
      // Three.js caches morph texture arrays by geometry/count, ignoring attribute
      // versions. Dispose the GPU cache at an endpoint so the changed packet is
      // uploaded on the next complete frame; the reusable CPU geometry survives.
      source.geometry.dispose();
    }
    this.sheets = sheets;
    return true;
  }
}
