// Audit selected geometric rails, rather than claiming a cloth simulation or a
// complete triangle-pair collision proof. UVs locate authored rows independently
// of exporter vertex ordering and configured grid dimensions.
export function inspectSheetDeformation({ pageMeshes, physics, sample, start, need }) {
  const uvKey = (u, v) => `${Math.round(u * 1e6)}:${Math.round(v * 1e6)}`;
  const frontUv = pageMeshes[0].geometry.attributes.uv, backUv = pageMeshes[1].geometry.attributes.uv;
  const backVertices = new Map();
  for (let i = 0; i < backUv.count; i++) backVertices.set(uvKey(1 - backUv.getX(i), backUv.getY(i)), i);
  const pairs = Array.from({ length: frontUv.count }, (_, i) => {
    const paired = backVertices.get(uvKey(frontUv.getX(i), frontUv.getY(i)));
    need(paired !== undefined, 'Front/back UVs do not describe the same physical sheet.'); return paired;
  });
  const rows = new Map();
  for (let i = 0; i < frontUv.count; i++) {
    const row = Math.round(frontUv.getY(i) * 1e6);
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(i);
  }
  const rails = [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, indices]) => indices.sort((a, b) => frontUv.getX(a) - frontUv.getX(b)));
  const xyz = (surface, i) => surface.positions.slice(i * 3, i * 3 + 3);
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const railLength = (surface, rail) => rail.slice(1).reduce((sum, index, offset) => sum + distance(xyz(surface, index), xyz(surface, rail[offset])), 0);
  const basisLengths = rails.map(rail => railLength(start[0], rail));
  const clamp = value => Math.max(0, Math.min(1, value));
  function segmentDistance(p, q, r, s) {
    const d1 = q.map((value, i) => value - p[i]), d2 = s.map((value, i) => value - r[i]), delta = p.map((value, i) => value - r[i]);
    const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
    const a = dot(d1, d1), e = dot(d2, d2), b = dot(d1, d2), c = dot(d1, delta), f = dot(d2, delta), denominator = a * e - b * b;
    let u = denominator > 1e-18 ? clamp((b * f - c * e) / denominator) : 0;
    let v = (b * u + f) / e;
    if (v < 0) { v = 0; u = clamp(-c / a); }
    else if (v > 1) { v = 1; u = clamp((b - c) / a); }
    return Math.hypot(...delta.map((value, i) => value + u * d1[i] - v * d2[i]));
  }
  let minimumThickness = Infinity, maximumThickness = 0, maximumRailLengthChange = 0, minimumNonlocalRailDistance = Infinity;
  const collisionRailIndices = [...new Set([0, Math.floor(rails.length / 4), Math.floor(rails.length / 2), Math.floor(rails.length * 3 / 4), rails.length - 1])];
  for (let phase = 0; phase <= physics.morphPoseCount; phase++) {
    const pose = sample(phase / physics.morphPoseCount);
    for (let i = 0; i < pairs.length; i++) {
      const thickness = distance(xyz(pose[0], i), xyz(pose[1], pairs[i]));
      minimumThickness = Math.min(minimumThickness, thickness); maximumThickness = Math.max(maximumThickness, thickness);
    }
    rails.forEach((rail, i) => { maximumRailLengthChange = Math.max(maximumRailLengthChange, Math.abs(railLength(pose[0], rail) / basisLengths[i] - 1)); });
    for (const rowIndex of collisionRailIndices) {
      const rail = rails[rowIndex];
      for (let a = 0; a < rail.length - 1; a++) for (let b = a + 3; b < rail.length - 1; b++) {
        minimumNonlocalRailDistance = Math.min(minimumNonlocalRailDistance, segmentDistance(xyz(pose[0], rail[a]), xyz(pose[0], rail[a + 1]), xyz(pose[0], rail[b]), xyz(pose[0], rail[b + 1])));
      }
    }
  }
  need(minimumThickness > physics.sheetThickness * .8 && maximumThickness < physics.sheetThickness * 1.2, 'Exported front/back sheet thickness collapsed or expanded beyond tolerance.');
  need(maximumRailLengthChange < .12, 'Sheet rail arc length changed by more than 12 percent during deformation.');
  need(minimumNonlocalRailDistance > physics.sheetThickness * .5, 'Sampled sheet rail folds intersect at physical thickness.');
  const deformationValidation = { gridRows: rails.length, gridColumns: rails[0].length, authoredPoseSamples: physics.morphPoseCount + 1,
    minimumThickness, maximumThickness, maximumRelativeRailArcLengthChange: maximumRailLengthChange, minimumNonlocalRailSegmentDistance: minimumNonlocalRailDistance,
    sampledCollisionRails: collisionRailIndices.length, limits: 'UV-matched front/back distances and five sampled non-neighbor surface rails; not an exhaustive triangle-pair self-collision proof.' };
  return { pairs, deformationValidation };
}
