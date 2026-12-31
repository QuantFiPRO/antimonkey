import { describe, expect, it } from "vitest";
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from "three";
import { buildLandmarkNeedles, buildLandmarkTrunk, isStretchedTree, LANDMARK_PINE, landmarkCrownRadius, landmarkMatrix, quadCards } from "./blenderHeroTree";

/** A conifer-like source: quad cards in whorls on a 15.5 m cone, like the near-detail export. */
function sourceCrown(whorls = 12, perWhorl = 8) {
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  for (let w = 0; w < whorls; w++) {
    const h = w / (whorls - 1), y = 2.24 + h * 15.54, reach = 4 * (1 - .87 * h), size = .5 + 2.5 * (1 - h);
    for (let k = 0; k < perWhorl; k++) {
      const a = (k + w * .37) / perWhorl * Math.PI * 2, r = reach * .55, cx = Math.sin(a) * r, cz = Math.cos(a) * r;
      const base = position.length / 3, tx = Math.cos(a) * size / 2, tz = -Math.sin(a) * size / 2;
      for (const [dx, dy, dz] of [[-tx, -.4, -tz], [tx, -.4, tz], [tx, .4, tz], [-tx, .4, -tz]]) { position.push(cx + dx, y + dy, cz + dz); normal.push(Math.sin(a), 0, Math.cos(a)); }
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}
const corner = (geometry: BufferGeometry, card: number, v: number) => new Vector3().fromBufferAttribute(geometry.getAttribute("position"), card * 4 + v);
/** Card shape, independent of its size: the two edge lengths from the first corner, normalized. */
const shape = (geometry: BufferGeometry, card: number) => {
  const a = corner(geometry, card, 0), b = corner(geometry, card, 1), d = corner(geometry, card, 3);
  return a.distanceTo(b) / a.distanceTo(d);
};
const centreHeight = (geometry: BufferGeometry, card: number) => [0, 1, 2, 3].reduce((y, v) => y + corner(geometry, card, v).y / 4, 0);

describe("landmark pine", () => {
  it("is the one stretched export: 1.43 tall x 0.57 wide, never an ordinary tree", () => {
    expect(isStretchedTree(new Matrix4().makeScale(.57, 1.43, .56))).toBe(true);
    expect(isStretchedTree(new Matrix4().makeScale(1, 1.22, .98))).toBe(false);
    expect(isStretchedTree(new Matrix4().makeScale(.27, .27, .26))).toBe(false);
  });
  it("keeps every needle card's size and shape while the crown grows taller and narrower", () => {
    const source = sourceCrown(), cards = quadCards(source).length, out = buildLandmarkNeedles(source);
    const second = quadCards(source).filter((_, card) => {
      const p = source.getAttribute("position"); let y = 0;
      for (let v = 0; v < 4; v++) y += p.getY(card * 4 + v) / 4;
      return (y - 2.24) / 15.54 >= LANDMARK_PINE.secondLayer.from - 1e-9;
    }).length;
    expect(quadCards(out).length).toBe(cards + second);
    // Same shape everywhere (uniform scaling only); low sprays shrink at most to 0.8, the turned layer to 0.86 of that.
    for (let card = 0; card < cards; card++) {
      expect(shape(out, card)).toBeCloseTo(shape(source, card), 4);
      const size = corner(out, card, 0).distanceTo(corner(out, card, 2)) / corner(source, card, 0).distanceTo(corner(source, card, 2));
      expect(size).toBeGreaterThanOrEqual(.8 - 1e-6); expect(size).toBeLessThanOrEqual(1 + 1e-6);
    }
    for (let card = cards; card < cards + second; card++) expect(shape(out, card)).toBeGreaterThan(0);
    // Order is kept within each layer: heights rise with the source.
    for (let card = 1; card < cards; card++) expect(Math.sign(centreHeight(out, card) - centreHeight(out, card - 1))).toBe(Math.sign(centreHeight(source, card) - centreHeight(source, card - 1)));
    out.computeBoundingBox();
    const box = out.boundingBox!;
    expect(box.min.y).toBeGreaterThan(LANDMARK_PINE.crownBase - 1.5);
    expect(box.max.y).toBeLessThanOrEqual(LANDMARK_PINE.height + .5);
    expect(box.max.y).toBeGreaterThan(LANDMARK_PINE.height - 1.5);
    // Narrower than the source crown (reach 4 m + sprays), tapering to the leader.
    const reach = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
    expect(reach).toBeLessThan(LANDMARK_PINE.crownRadius * 1.2); expect(reach).toBeGreaterThan(2);
    expect(landmarkCrownRadius(0)).toBe(LANDMARK_PINE.crownRadius);
    expect(landmarkCrownRadius(.5)).toBeLessThan(landmarkCrownRadius(.1));
    expect(landmarkCrownRadius(1)).toBeLessThan(.4);
  });
  it("keeps every card finite when whole bands of the source crown are empty", () => {
    const source = sourceCrown(12, 8), position = source.getAttribute("position");
    // Lift the cards of two adjacent middle whorls to the leader: bins 4-5 are left empty.
    for (let card = 0; card < 12 * 8; card++) {
      const whorl = Math.floor(card / 8);
      if (whorl === 5 || whorl === 6) for (let v = 0; v < 4; v++) position.setY(card * 4 + v, position.getY(card * 4 + v) + 9);
    }
    const out = buildLandmarkNeedles(source), values = Array.from(out.getAttribute("position").array);
    expect(values.every(Number.isFinite)).toBe(true);
  });
  it("refuses a source that is not a list of quad cards", () => {
    expect(() => quadCards(new BoxGeometry(1, 1, 1, 2, 2, 2))).toThrow();
  });
  it("raises the trunk to the leader at a mature girth, and keeps only the authored base and heading", () => {
    const trunk = buildLandmarkTrunk(new CylinderGeometry(.14, .1, 18.72, 8).translate(0, 9.36, 0));
    trunk.computeBoundingBox();
    expect(trunk.boundingBox!.max.y).toBeCloseTo(LANDMARK_PINE.height, 4);
    expect(trunk.boundingBox!.max.x).toBeCloseTo(LANDMARK_PINE.trunkRadius, 2);
    const heading = .8, authored = new Matrix4().compose(new Vector3(-77.78, 4.38, -16.5), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading), new Vector3(.57, 1.43, .56));
    const pose = landmarkMatrix(authored), position = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
    pose.decompose(position, rotation, scale);
    expect(position.toArray()).toEqual([-77.78, 4.38, -16.5].map(v => expect.closeTo(v, 5)));
    expect(scale.toArray().map(v => +v.toFixed(6))).toEqual([1, 1, 1]);
    const forward = new Vector3(0, 0, 1).applyQuaternion(rotation);
    expect(Math.atan2(forward.x, forward.z)).toBeCloseTo(heading, 5);
  });
});
