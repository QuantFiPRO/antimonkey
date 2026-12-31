/** Deterministic noise shared by the terrain, the planting and the ground textures. */

/** Lattice hash in [0, 1). */
export function hash2(ix: number, iz: number, seed: number) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise in [0, 1]. */
export function valueNoise(x: number, z: number, seed: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
/** Three octaves of value noise, normalised to [0, 1]. */
export function fbm(x: number, z: number, seed: number) {
  return (valueNoise(x, z, seed) * 0.5714 + valueNoise(x * 2.03 + 17.1, z * 2.03 + 9.7, seed + 1) * 0.2857 + valueNoise(x * 4.1 + 3.3, z * 4.1 + 21.9, seed + 2) * 0.1429);
}
/** Ridged noise in [0, 1]: sharp crests, for spurs and rock ribs. */
export function ridged(x: number, z: number, seed: number) {
  return 1 - Math.abs(fbm(x, z, seed) * 2 - 1);
}
