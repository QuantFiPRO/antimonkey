import { Color } from "three";
import { TERRAIN,creekZ,onBench,roadClearance,seededRandom,terrainHeight } from "../../terrain/layout/layout";
import { fbm,valueNoise } from "../../terrain/noise";
import { clearOfWorks,forestDensity,slopeAt,smoothstep,clamp01 } from "./landscapeTerrain";

// ─── Where things grow ───────────────────────────────────────────────────────

export type TreeKind = "fir" | "pine" | "broadleaf";
export interface Tree {
  readonly x: number; readonly z: number; readonly y: number;
  readonly height: number; readonly radius: number; readonly kind: TreeKind;
  readonly variant: number; readonly rotation: number;
  /** Linear RGB, the crown's own tone. */
  readonly color: readonly [number, number, number];
}
export interface Shrub {
  readonly x: number; readonly z: number; readonly y: number;
  readonly height: number; readonly radius: number; readonly variant: number; readonly rotation: number;
  readonly color: readonly [number, number, number];
}
/** Crown variants per kind: enough that no two neighbours read as copies once rotated and scaled. */
export const CROWN_VARIANTS = 4;

const tones = (...hex: string[]) => hex.map(value => new Color(value));
const TONES = {
  fir: tones("#33502f", "#2e4a30", "#3a5634", "#2f4c35", "#365234", "#2b4733", "#29432f"),
  larch: tones("#4a6236", "#52683a"),
  pine: tones("#3e4a2e", "#46512f", "#3a472d", "#4b5534", "#424f33"),
  broadleaf: tones("#475b30", "#516534", "#425630", "#58683a"),
  red: tones("#655036", "#6d5639"),
  grey: tones("#57544c", "#5d5a51"),
  shrub: tones("#4c5638", "#3a4731", "#55593b", "#465034", "#5a5c40"),
};
/** A tone with a little per-plant variation in brightness and warmth. */
function tone(palette: Color[], random: () => number): [number, number, number] {
  const base = palette[Math.floor(random() * palette.length)], lift = 0.88 + random() * 0.24, warm = (random() - 0.5) * 0.06;
  return [base.r * lift * (1 + warm), base.g * lift, base.b * lift * (1 - warm)];
}

/** Spatial hash for spacing checks. */
function spacing<T extends { x: number; z: number; radius: number }>(cell: number) {
  const grid = new Map<number, T[]>();
  const key = (ix: number, iz: number) => ix * 4099 + iz;
  return {
    fits(x: number, z: number, radius: number, overlap: number) {
      const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const other of grid.get(key(ix + a, iz + b)) ?? []) {
        const dx = other.x - x, dz = other.z - z, reach = (other.radius + radius) * overlap;
        if (dx * dx + dz * dz < reach * reach) return false;
      }
      return true;
    },
    add(item: T) { const k = key(Math.floor(item.x / cell), Math.floor(item.z / cell)); const list = grid.get(k); if (list) list.push(item); else grid.set(k, [item]); },
    near(x: number, z: number) { const ix = Math.floor(x / cell), iz = Math.floor(z / cell); const out: T[] = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(...(grid.get(key(ix + a, iz + b)) ?? [])); return out; },
  };
}

/** What the camera frames on any ordinary panel shape (overheadZoom keeps 150 × 100 in view); beyond it, planting thins out. */
const VIEW = { halfX: 125, halfZ: 72 } as const;

/** Every tree, deterministic. */
export function plantTrees(): Tree[] {
  const random = seededRandom(4219), trees: Tree[] = [], placed = spacing<Tree>(5);
  for (let i = 0; i < 100000 && trees.length < 7800; i++) {
    const x = (random() - 0.5) * TERRAIN.width, z = (random() - 0.5) * TERRAIN.depth;
    // The camera frames the valley floor; the far hills only show on extreme panel shapes, so they are planted thinly.
    if ((Math.abs(x) > VIEW.halfX || Math.abs(z) > VIEW.halfZ) && random() < 0.88) continue;
    // Nothing grows on a pad, its bank or a road cut; trees stand clear of the creek.
    if (onBench(x, z, 3.5) || roadClearance(x, z) < 2.4) continue;
    const clear = clearOfWorks(x, z);
    if (clear < 0.6) continue;
    const creek = Math.abs(z - creekZ(x));
    if (creek < 3.0) continue;
    const y = terrainHeight(x, z), riparian = creek < 9 && valueNoise(x * 0.09, z * 0.09, 51) > 0.35;
    if (random() > (riparian ? 0.85 : forestDensity(x, z) * (y > 52 ? 0.5 : 1))) continue;
    // Stands share an age, so sizes run in patches; young regrowth crowds the edge of the clearing.
    const age = valueNoise(x * 0.05, z * 0.05, 41), edge = clear < 9 && random() < 0.45;
    let scale = edge ? 0.48 + random() * 0.3 : 0.72 + age * 0.5 + random() * 0.3;
    if (!edge && random() < 0.05) scale *= 1.35; // an old emergent standing over the canopy
    const { dz } = slopeAt(x, z, 1.4);
    // Moisture: hollows, the creek and height are wetter; ground facing the sun to the south is drier.
    const moisture = fbm(x * 0.02 + 5, z * 0.02, 31) + (creek < 16 ? 0.22 : 0) + Math.min(0.25, Math.max(0, y) / 80) - Math.max(0, -dz) * 0.35 + Math.max(0, dz) * 0.2;
    let kind: TreeKind, radius: number, height: number, color: [number, number, number];
    if (riparian && random() < 0.8) { kind = "broadleaf"; radius = 1.85 * scale; height = 4.6 * scale; color = tone(TONES.broadleaf, random); }
    else if (moisture + (random() - 0.5) * 0.3 > 0.56) {
      kind = "fir"; radius = 1.45 * scale; height = 6.8 * scale;
      color = tone(random() < 0.1 ? TONES.larch : TONES.fir, random);
    } else { kind = "pine"; radius = 1.7 * scale; height = 7 * scale; color = tone(TONES.pine, random); }
    if (kind !== "broadleaf") {
      // Beetle kill: a few red-phase crowns and thinner grey snags, as in any western Montana stand.
      const dead = random();
      if (dead < 0.009) color = tone(TONES.red, random);
      // A grey snag keeps only its spire's silhouette; on a rounded pine crown grey would read as a boulder.
      else if (dead < 0.014 && kind === "fir") { color = tone(TONES.grey, random); radius *= 0.72; }
    }
    // Crowns may interlock in a closed stand, but trunks keep their distance.
    if (!placed.fits(x, z, radius, kind === "broadleaf" ? 0.62 : 0.56)) continue;
    const tree: Tree = { x, z, y, height, radius, kind, variant: Math.floor(random() * CROWN_VARIANTS), rotation: random() * Math.PI * 2, color };
    trees.push(tree); placed.add(tree);
  }
  return trees;
}

/** Sagebrush, bitterbrush and juniper scattered through the open grass and along the stand edges. */
export function plantShrubs(trees: readonly Tree[]): Shrub[] {
  const random = seededRandom(9157), shrubs: Shrub[] = [], placed = spacing<Shrub>(2), canopy = spacing<Tree>(5);
  for (const tree of trees) canopy.add(tree);
  for (let i = 0; i < 60000 && shrubs.length < 3600; i++) {
    const x = (random() - 0.5) * TERRAIN.width, z = (random() - 0.5) * TERRAIN.depth;
    if ((Math.abs(x) > VIEW.halfX || Math.abs(z) > VIEW.halfZ) && random() < 0.92) continue;
    if (onBench(x, z, 1.2) || roadClearance(x, z) < 1.1 || Math.abs(z - creekZ(x)) < 2.6) continue;
    // Scrub creeps back over the toe of a bank but not up its face.
    if (clearOfWorks(x, z) < -0.5) continue;
    // Understorey gathers along stand edges and in patches, not evenly through the grass.
    const forest = forestDensity(x, z), patch = valueNoise(x * 0.16, z * 0.16, 61), edge = 1 - Math.abs(forest - 0.45) * 2;
    if (random() > smoothstep(0.45, 0.8, patch) * (0.25 + 0.75 * clamp01(edge))) continue;
    if (canopy.near(x, z).some(tree => (tree.x - x) ** 2 + (tree.z - z) ** 2 < (tree.radius * 0.8) ** 2)) continue;
    const radius = 0.38 + random() * 0.55 * (0.6 + patch * 0.6);
    if (!placed.fits(x, z, radius, 0.9)) continue;
    const shrub: Shrub = { x, z, y: terrainHeight(x, z), radius, height: radius * (0.7 + random() * 0.4), variant: Math.floor(random() * CROWN_VARIANTS), rotation: random() * Math.PI * 2, color: tone(TONES.shrub, random) };
    shrubs.push(shrub); placed.add(shrub);
  }
  return shrubs;
}

/** A boulder or rock outcrop on the steep ground and along the foot of the cuts. */
export interface Boulder { readonly x: number; readonly z: number; readonly y: number; readonly size: number; readonly height: number; readonly rotation: number; readonly color: readonly [number, number, number] }
export function placeBoulders(trees: readonly Tree[]): Boulder[] {
  const random = seededRandom(7717), out: Boulder[] = [], canopy = spacing<Tree>(5);
  for (const tree of trees) canopy.add(tree);
  const greys = tones("#7a776d", "#6d6a61", "#857f71", "#625f57");
  for (let i = 0; i < 26000 && out.length < 900; i++) {
    const x = (random() - 0.5) * 230, z = (random() - 0.5) * 150;
    if (onBench(x, z, 0.8) || roadClearance(x, z) < 0.8 || Math.abs(z - creekZ(x)) < 2) continue;
    const { slope } = slopeAt(x, z), clear = clearOfWorks(x, z);
    // Talus on steep ground, spill along the toe of a cut, the odd boulder in the grass.
    const chance = clamp01((slope - 0.55) * 1.3) * 0.7 + (clear > -1 && clear < 2 ? 0.18 : 0) + 0.012;
    if (random() > chance) continue;
    if (canopy.near(x, z).some(tree => (tree.x - x) ** 2 + (tree.z - z) ** 2 < (tree.radius * 0.7) ** 2)) continue;
    const size = 0.35 + random() ** 2 * 1.6;
    out.push({ x, z, y: terrainHeight(x, z), size, height: size * (0.45 + random() * 0.35), rotation: random() * Math.PI, color: tone(greys, random) });
  }
  return out;
}
