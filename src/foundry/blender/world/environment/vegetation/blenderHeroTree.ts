import { BufferGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3, type BufferAttribute } from "three";

/**
 * The landmark pine in front of the red barns (V11 `TALL_PINE`: ~27 m, seen in the E and L
 * aerials and the episode-2 drone pass). V11 represented it with the mid-detail conifer
 * stretched to 1.43x height and 0.57x width, the only anisotropic tree in the forest, which the
 * runtime drew as a bare pole hung with squashed needle sprays.
 *
 * It is rebuilt from the near-detail conifer instead. Every needle card keeps its own size and
 * orientation; only card centres move, onto a taller, narrower layered crown (proportions from
 * the drone frame: crown from ~4.4 m to the tip, widest low, tapering). A second, turned layer
 * restores the crown density the taller spacing would otherwise thin out.
 */
export const LANDMARK_PINE = {
  height: 26.5,
  crownBase: 4.4,
  crownRadius: 3.3,
  trunkRadius: 0.24,
  secondLayer: { turn: 0.72, lift: 0.42, scale: 0.86, from: 0.06 },
} as const;
export type LandmarkSpec = typeof LANDMARK_PINE;
/** Height over the wider horizontal scale; every other exported tree stays below ~1.25. */
export const LANDMARK_ANISOTROPY = 1.6;
export function isStretchedTree(matrix: Matrix4): boolean {
  const scale = new Vector3().setFromMatrixScale(matrix);
  return scale.y / Math.max(scale.x, scale.z, 1e-6) > LANDMARK_ANISOTROPY;
}
/** Target crown radius at a normalized crown height (0 = lowest whorl, 1 = leader). */
export function landmarkCrownRadius(h: number, spec: LandmarkSpec = LANDMARK_PINE): number {
  const t = Math.min(1, Math.max(0, h));
  return spec.crownRadius * Math.pow(1 - .92 * t, 1.05);
}

/** Needle cards as four consecutive vertices (the near-detail conifer's layout). */
export function quadCards(geometry: BufferGeometry): number[][] {
  const index = geometry.getIndex(), count = geometry.getAttribute("position").count;
  if (!index || count % 4 || index.count !== count / 4 * 6) throw new Error("Landmark pine source is not a list of quad cards");
  const cards: number[][] = [];
  for (let card = 0; card < count / 4; card++) {
    const indices = Array.from({ length: 6 }, (_, k) => index.getX(card * 6 + k));
    if (indices.some(i => i < card * 4 || i >= card * 4 + 4)) throw new Error("Landmark pine card indices are not grouped per card");
    cards.push(indices);
  }
  return cards;
}

/** p90 outer reach (centre radius + half card width) of the source crown in ten height bins. */
function reachEnvelope(centres: Vector3[], halves: number[], y0: number, y1: number): (h: number) => number {
  const bins = Array.from({ length: 10 }, () => [] as number[]);
  centres.forEach((c, i) => {
    const h = (c.y - y0) / Math.max(1e-6, y1 - y0);
    bins[Math.min(9, Math.max(0, Math.floor(h * 10)))].push(Math.hypot(c.x, c.z) + halves[i]);
  });
  const p90 = bins.map(values => {
    if (!values.length) return NaN;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .9))];
  });
  // Empty bins borrow the nearest filled bin (any run of them); a crown with no cards is 1 m wide.
  const nearest = (i: number) => {
    for (let d = 1; d < 10; d++) for (const j of [i - d, i + d]) if (j >= 0 && j < 10 && Number.isFinite(p90[j])) return p90[j];
    return 1;
  };
  const filled = p90.map((value, i) => Number.isFinite(value) ? value : nearest(i));
  return h => {
    const x = Math.min(9, Math.max(0, h * 10 - .5)), i = Math.floor(x), t = x - i;
    return Math.max(.4, filled[i] * (1 - t) + filled[Math.min(9, i + 1)] * t);
  };
}

/** Needle cards redistributed onto the landmark crown (positions, normals and UVs copied per card). */
export function buildLandmarkNeedles(source: BufferGeometry, spec: LandmarkSpec = LANDMARK_PINE): BufferGeometry {
  const position = source.getAttribute("position") as BufferAttribute, normal = source.getAttribute("normal") as BufferAttribute | undefined, uv = source.getAttribute("uv") as BufferAttribute | undefined;
  const cards = quadCards(source);
  const centres = cards.map((_, card) => {
    const c = new Vector3();
    for (let v = 0; v < 4; v++) c.add(new Vector3().fromBufferAttribute(position, card * 4 + v));
    return c.multiplyScalar(.25);
  });
  const halves = cards.map((_, card) => {
    let reach = 0;
    for (let v = 0; v < 4; v++) { const p = new Vector3().fromBufferAttribute(position, card * 4 + v); reach = Math.max(reach, Math.hypot(p.x - centres[card].x, p.z - centres[card].z)); }
    return reach;
  });
  const y0 = Math.min(...centres.map(c => c.y)), y1 = Math.max(...centres.map(c => c.y));
  const envelope = reachEnvelope(centres, halves, y0, y1);
  const top = spec.height - .9;
  const out = { position: [] as number[], normal: [] as number[], uv: [] as number[], index: [] as number[] };
  const layers = [{ turn: 0, lift: 0, scale: 1, from: 0 }, spec.secondLayer];
  const turnQ = new Quaternion(), axis = new Vector3(0, 1, 0), p = new Vector3(), n = new Vector3();
  for (const layer of layers) {
    turnQ.setFromAxisAngle(axis, layer.turn);
    cards.forEach((indices, card) => {
      const c = centres[card], h = (c.y - y0) / Math.max(1e-6, y1 - y0);
      if (h < layer.from) return;
      // The card's OUTER reach follows the target profile; big low sprays shrink a little (uniformly).
      const scale = layer.scale * (.8 + .2 * h), radius = Math.hypot(c.x, c.z);
      const target = landmarkCrownRadius(h, spec);
      // Outliers beyond the p90 envelope are pulled in too, so no spray sticks out of the crown.
      const reach = Math.min(target * 1.08, (radius + halves[card]) * Math.min(1.2, Math.max(.3, target / envelope(h))));
      const radial = radius > 1e-6 ? Math.max(0, reach - halves[card] * scale) / radius : 0;
      const centre = new Vector3(c.x * radial, spec.crownBase + h * (top - spec.crownBase) + layer.lift, c.z * radial).applyQuaternion(turnQ);
      const base = out.position.length / 3;
      for (let v = 0; v < 4; v++) {
        const i = card * 4 + v;
        p.fromBufferAttribute(position, i).sub(c).multiplyScalar(scale).applyQuaternion(turnQ).add(centre);
        out.position.push(p.x, p.y, p.z);
        if (normal) { n.fromBufferAttribute(normal, i).applyQuaternion(turnQ); out.normal.push(n.x, n.y, n.z); }
        if (uv) out.uv.push(uv.getX(i), uv.getY(i));
      }
      for (const i of indices) out.index.push(base + i - card * 4);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(out.position, 3));
  if (normal) geometry.setAttribute("normal", new Float32BufferAttribute(out.normal, 3));
  if (uv) geometry.setAttribute("uv", new Float32BufferAttribute(out.uv, 2));
  geometry.setIndex(out.index);
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

/** The trunk to the leader: the source bark scaled to the landmark's height and girth. */
export function buildLandmarkTrunk(source: BufferGeometry, spec: LandmarkSpec = LANDMARK_PINE): BufferGeometry {
  const geometry = source.clone();
  for (const name of Object.keys(geometry.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") geometry.deleteAttribute(name);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!, radius = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z, 1e-3), height = Math.max(box.max.y, 1e-3);
  const position = geometry.getAttribute("position") as BufferAttribute, k = spec.trunkRadius / radius, ky = spec.height / height;
  for (let i = 0; i < position.count; i++) position.setXYZ(i, position.getX(i) * k, position.getY(i) * ky, position.getZ(i) * k);
  position.needsUpdate = true;
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

/** The authored instance pose without its stretch: base position and heading only. */
export function landmarkMatrix(authored: Matrix4): Matrix4 {
  const position = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
  authored.decompose(position, rotation, scale);
  const heading = new Vector3(0, 0, 1).applyQuaternion(rotation);
  return new Matrix4().compose(position, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(heading.x, heading.z)), new Vector3(1, 1, 1));
}
