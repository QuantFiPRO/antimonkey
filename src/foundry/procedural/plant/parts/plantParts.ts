import { FURNACE_RADIUS,TERRACES,seededRandom,terrainHeight,type GroundPoint } from "../../terrain/layout/layout";
import { DEG } from "../../../operations/site";
import type { ConstructionState } from "../../../operations/construction/construction";
import { type PartZone,type Builder,C } from "./plantPartBuilder";

export type Shape = "box" | "gable" | "wedge" | "cylinder" | "octagon" | "rock" | "cone" | "shadow" | "bag" | "dome";
/** `roof` is corrugated sheet; no finish is emissive (heat is drawn only by the route illustration, never by the plant). */
export type Finish = "matte" | "metal" | "roof" | "shade";

export interface Part {
  readonly shape: Shape; readonly finish: Finish; readonly zone: PartZone;
  readonly x: number; readonly y: number; readonly z: number;
  readonly sx: number; readonly sy: number; readonly sz: number;
  readonly ry: number; readonly color: string;
  /** Pitch and roll, applied before the heading (for lying tanks and inclined belts). */
  readonly rx?: number; readonly rz?: number;
  /** The equipment installed in the hall at commissioning: drawn as one group so its arrival can be shown. */
  readonly group?: "install";
}
export type ExpansionPhase = "construction" | "installed";
export interface PlantInput { readonly expansion: ExpansionPhase; readonly cutaway: boolean; readonly boliviaArrived?: boolean; readonly construction?: ConstructionState }

/** Furnace vertical stack. The illustrated melt sits just above the cool crust. */
export const PLINTH_TOP = 0.7, SHELL_TOP = 3, BATH_Y = 3.37;

// ─── Buildings ───────────────────────────────────────────────────────────────

interface ShedSpec {
  x: number; z: number; w: number; d: number; h: number;
  /** Extra turn on its terrace, degrees. */
  turn?: number;
  wall?: string; roof?: string;
  /** Gable (ridge along the width), mono-pitch, or flat. */
  pitch?: "gable" | "mono" | "flat";
  /** Ridge (or a mono roof's fall) runs along the depth instead. */
  across?: boolean;
  /** Cut away: walls, eaves and trusses only, so the process inside reads from overhead. */
  open?: boolean;
  trusses?: readonly number[];
  skylights?: number; vents?: number; fans?: number; seed?: number;
  /** Panels left off: a roof still being clad. */
  unclad?: number;
}
/** Where a roof of pitch `rise` stands at offset `t` (−½…½) across its fall. */
const roofAt = (pitch: ShedSpec["pitch"], h: number, rise: number, t: number) =>
  pitch === "gable" ? h + rise * (1 - Math.min(1, Math.abs(t) * 2)) : pitch === "mono" ? h + rise * (0.5 - t) : h + 0.25;
export function shed(b: Builder, spec: ShedSpec) {
  const { x, z, w, d, h, wall = C.wall, roof = C.galv, pitch = "gable", across = false, open = false } = spec;
  const ry = (spec.turn ?? 0) * DEG, c = Math.cos(ry), s = Math.sin(ry);
  // Local building axes (u along the width, v along the depth), turned by `turn`.
  const at = (u: number, v: number): GroundPoint => [x + u * c + v * s, z - u * s + v * c];
  const box = (u: number, y0: number, v: number, bw: number, bh: number, bd: number, color: string, finish: Finish = "matte") => { const [px, pz] = at(u, v); b.box(px, y0, pz, bw, bh, bd, color, finish, ry); };
  const t = 0.3;
  b.footprint(x, z, w, d, ry);
  b.shade(x, z, w, d, ry);
  box(0, 0, -d / 2 + t / 2, w, h, t, wall); box(0, 0, d / 2 - t / 2, w, h, t, wall);
  box(-w / 2 + t / 2, 0, 0, t, h, d - 2 * t, wall); box(w / 2 - t / 2, 0, 0, t, h, d - 2 * t, wall);
  // The fall runs along v unless the ridge is turned across; span is the length of the ridge.
  const fall = across ? w : d, span = across ? d : w, rise = pitch === "flat" ? 0.25 : Math.min(2.2, fall * (pitch === "mono" ? 0.12 : 0.16));
  const roofTurn = ry + (across ? Math.PI / 2 : 0), rc = Math.cos(roofTurn), rs = Math.sin(roofTurn);
  /** Roof-local (along the ridge p, across the fall q) to building-local. */
  const roofPoint = (p: number, q: number): GroundPoint => [x + p * rc + q * rs, z - p * rs + q * rc];
  if (open) {
    // A cutaway: eaves strips and trusses only, plus a dashed ghost of the roof edge so it reads as drawn open, not missing.
    const eave = 1.0;
    box(0, h, -d / 2 + eave / 2, w + 0.4, 0.26, eave, roof, "roof"); box(0, h, d / 2 - eave / 2, w + 0.4, 0.26, eave, roof, "roof");
    box(-w / 2 + eave / 2, h, 0, eave, 0.26, d - 2 * eave, roof, "roof"); box(w / 2 - eave / 2, h, 0, eave, 0.26, d - 2 * eave, roof, "roof");
    for (const tu of spec.trusses ?? []) box(tu, h - 0.25, 0, 0.3, 0.4, d - 2 * eave, C.steel, "metal");
    return;
  }
  const overhang = 0.45;
  if (pitch === "flat") box(0, h, 0, w + overhang, 0.25, d + overhang, roof, "roof");
  else {
    const [px, pz] = roofPoint(0, 0);
    if (pitch === "gable") b.gable(px, h, pz, span + overhang * 2, rise, fall + overhang * 2, roof, roofTurn);
    else b.wedge(px, h, pz, span + overhang * 2, rise, fall + overhang * 2, roof, roofTurn);
  }
  const random = seededRandom(spec.seed ?? 7);
  const y = (q: number) => roofAt(pitch, h, rise, q / (fall + overhang * 2));
  if (pitch === "gable") { const [px, pz] = roofPoint(0, 0); b.box(px, h + rise, pz, span + 0.9, 0.14, 0.32, C.rib, "metal", roofTurn); } // ridge cap
  // Gutters and downpipes along the eaves.
  for (const side of pitch === "gable" ? [-1, 1] : [1]) {
    const [px, pz] = roofPoint(0, side * (fall / 2 + overhang));
    b.box(px, y(side * (fall / 2 + overhang)) - 0.16, pz, span + 0.9, 0.16, 0.22, C.galvDull, "metal", roofTurn);
  }
  // Translucent skylight sheets, in a line along each pitch.
  for (let i = 0; i < (spec.skylights ?? 0); i++) {
    const p = -span / 2 + (i + 1) * span / ((spec.skylights ?? 0) + 1);
    for (const q of pitch === "gable" ? [-fall * 0.22, fall * 0.22] : [0]) { const [px, pz] = roofPoint(p, q); b.box(px, y(q) + 0.06, pz, 1.1, 0.07, fall * 0.16, C.skylight, "roof", roofTurn); }
  }
  // Panels not yet on: dark gaps showing the purlins below.
  for (let i = 0; i < (spec.unclad ?? 0); i++) {
    const p = -span / 2 + 2 + random() * (span - 4), q = (random() - 0.5) * fall * 0.7, [px, pz] = roofPoint(p, q);
    b.box(px, y(q) + 0.03, pz, 1.8 + random() * 2.4, 0.06, fall * (0.18 + random() * 0.14), "#2a2f2f", "matte", roofTurn);
  }
  // Ridge vents and roof fans.
  for (let i = 0; i < (spec.vents ?? 0); i++) { const p = -span / 2 + (i + 1) * span / ((spec.vents ?? 0) + 1), [px, pz] = roofPoint(p, 0); b.box(px, y(0) + 0.05, pz, 1.4, 0.45, 0.9, C.galvDull, "metal", roofTurn); }
  for (let i = 0; i < (spec.fans ?? 0); i++) {
    const p = (random() - 0.5) * (span - 3), q = (random() - 0.5) * fall * 0.5, [px, pz] = roofPoint(p, q);
    b.cyl(px, y(q), pz, 0.45, 0.42, C.galvDull); b.cyl(px, y(q) + 0.42, pz, 0.52, 0.08, C.steelLight);
  }
}
export function furnace(b: Builder, x: number, z: number, cutaway: boolean, radius = FURNACE_RADIUS, old = false) {
  b.box(x, 0.2, z, radius * 2.5, PLINTH_TOP - 0.2, radius * 2.5, C.concreteDark);
  b.cyl(x, PLINTH_TOP, z, radius, SHELL_TOP - PLINTH_TOP, old ? C.rust : C.steel, "metal", "octagon");
  b.cyl(x, SHELL_TOP, z, radius + 0.12, 0.16, C.steelLight);
  if (cutaway) {
    // Refractory-lined opening and a cool crust. Heat is drawn only by the route illustration.
    b.cyl(x, SHELL_TOP + 0.16, z, radius * 0.78, 0.15, C.brick, "matte");
    b.cyl(x, SHELL_TOP + 0.31, z, radius * 0.6, 0.05, C.crust, "matte");
  } else {
    b.cyl(x, SHELL_TOP + 0.16, z, radius * 0.95, 0.5, C.galvDull);
    b.cyl(x, SHELL_TOP + 0.66, z, radius * 0.42, 0.35, C.steelLight);
  }
  b.box(x, 2.4, z - radius - 0.35, 1.2, 0.9, 0.8, C.steelLight, "metal");        // charge chute, from the feed belt
  b.box(x, 1.7, z + radius + 0.4, 0.5, 0.3, 1, C.brick);                          // tap spout, to the launder
  for (const side of [-1, 1]) b.cyl(x + side * (radius + 0.32), 1.2, z + 0.7, 0.28, 0.7, C.steelLight); // gas burners
  b.box(x - radius - 0.32, 1.4, z - 0.4, 0.12, 0.12, 2.1, C.gas, "metal");      // gas line: safety yellow
}
export function foundation(b: Builder, x: number, z: number) {
  b.box(x, 0.2, z, FURNACE_RADIUS * 2.5, 0.35, FURNACE_RADIUS * 2.5, C.concrete);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(x + dx * 1.5, 0.55, z + dz * 1.5, 0.22, 0.3, 0.22, C.rust, "metal");
  b.box(x, 0.56, z, FURNACE_RADIUS * 1.6, 0.04, FURNACE_RADIUS * 1.6, C.concreteDark);
}
/** Bulk bags on pallets, in a block of `columns` × `rows` stacks, up to `tiers` high, with a few gaps where stock has gone out. */
export function bagBlock(b: Builder, x: number, z: number, columns: number, rows: number, tiers: number, seed: number, turn = 0) {
  const random = seededRandom(seed), pitch = 1.32, ry = turn * DEG, c = Math.cos(ry), s = Math.sin(ry);
  const tones = [C.bag, C.bag, C.bagWorn, C.bag, C.bagTan];
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    const roll = random();
    if (roll < 0.08) continue;
    const u = (i - (columns - 1) / 2) * pitch, v = (j - (rows - 1) / 2) * pitch, px = x + u * c + v * s, pz = z - u * s + v * c;
    const jitter = (random() - 0.5) * 0.12;
    b.box(px, 0, pz, 1.22, 0.14, 1.12, C.pallet, "matte", ry + jitter);
    const stack = roll < 0.3 ? 1 : tiers;
    for (let k = 0; k < stack; k++) b.bag(px + (random() - 0.5) * 0.08, 0.14 + k * 1.02, pz + (random() - 0.5) * 0.08, 1.06, 1.02, tones[Math.floor(random() * tones.length)], ry + jitter + (random() - 0.5) * 0.1);
  }
  b.shade(x, z, columns * pitch, rows * pitch, ry);
}

// ─── Vehicles and yard equipment ─────────────────────────────────────────────

export function loader(b: Builder, x: number, z: number, heading: number) {
  const ry = heading * DEG, c = Math.cos(ry), s = Math.sin(ry), at = (v: number): GroundPoint => [x + v * s, z + v * c];
  b.shade(x, z, 2.6, 6.5, ry);
  const [a, bb] = at(-0.8); b.box(a, 0.35, bb, 2.3, 1.4, 3.4, C.craneRed, "metal", ry);
  const [cx, cz] = at(-0.4); b.box(cx, 1.75, cz, 1.5, 1.1, 1.6, "#2a3236", "metal", ry);
  const [bx, bz] = at(2.4); b.box(bx, 0.15, bz, 2.7, 0.8, 0.9, C.steel, "metal", ry);
  for (const side of [-1, 1]) for (const v of [-1.6, 1.1]) { const [wx, wz] = at(v); b.box(wx + side * 1.2 * c, 0, wz - side * 1.2 * s, 0.45, 1.1, 1.1, "#1f2321", "matte", ry); }
}
export function forklift(b: Builder, x: number, z: number, heading: number) {
  const ry = heading * DEG, at = (v: number): GroundPoint => [x + v * Math.sin(ry), z + v * Math.cos(ry)];
  b.shade(x, z, 1.4, 2.6, ry);
  b.box(x, 0.2, z, 1.2, 1.1, 2, C.steelLight, "metal", ry);
  const [mx, mz] = at(1.1); b.box(mx, 0.1, mz, 1.0, 2.0, 0.2, C.steel, "metal", ry);
  b.box(x, 1.3, z, 1.15, 0.08, 1.2, "#3a4044", "metal", ry);
}
export function container(b: Builder, x: number, z: number, heading: number, color: string, length = 6) {
  b.shade(x, z, 2.4, length, heading * DEG);
  b.box(x, 0, z, 2.44, 2.6, length, color, "metal", heading * DEG);
  for (let i = 0; i < Math.round(length / 0.5); i++) {
    const v = -length / 2 + 0.25 + i * 0.5, ry = heading * DEG;
    b.box(x + v * Math.sin(ry), 2.6, z + v * Math.cos(ry), 2.44, 0.03, 0.06, C.galvDark, "metal", ry);
  }
}
export function tankV(b: Builder, x: number, z: number, r: number, h: number, color = C.tank) {
  b.shade(x, z, r * 2, r * 2);
  b.cyl(x, 0, z, r, h, color);
  b.dome(x, h, z, r, r * 0.35, color);
  b.box(x + r * 0.7, h + r * 0.2, z, 0.5, 0.12, 0.9, C.steelLight, "metal");
}
export function bullet(b: Builder, x: number, z: number, r: number, length: number, heading: number) {
  const ry = heading * DEG;
  b.shade(x, z, r * 2, length + r * 2, ry);
  for (const v of [-length * 0.32, length * 0.32]) b.box(x + v * Math.sin(ry), 0, z + v * Math.cos(ry), r * 1.6, 0.6, 0.5, C.concrete, "matte", ry);
  b.lying(x, 0.5, z, r, length, ry, C.white);
}
/** Concrete retaining walls along a terrace's walled edges, from the ground below up to a short parapet. */
export function retainingWalls(b: Builder) {
  for (const terrace of Object.values(TERRACES)) for (const edge of terrace.edges) {
    if (!edge.wall) continue;
    const [ax, az] = edge.a, [bx, bz] = edge.b, length = Math.hypot(bx - ax, bz - az), nx = (bz - az) / length, nz = -(bx - ax) / length;
    // The wall's outer face looks away from the pad: sample the ground there for its foot.
    const inside = (px: number, pz: number) => terrace.y === terrainHeight(px, pz);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, out = inside(mx + nx * 0.3, mz + nz * 0.3) ? -1 : 1;
    const foot = Math.min(terrace.y, terrainHeight(mx + out * nx * 1.8, mz + out * nz * 1.8));
    const blocks = Math.max(1, Math.round(length / 2.4));
    for (let i = 0; i < blocks; i++) {
      const t0 = i / blocks, t1 = (i + 1) / blocks;
      const a: GroundPoint = [ax + (bx - ax) * t0 + out * nx * 0.35, az + (bz - az) * t0 + out * nz * 0.35];
      const c: GroundPoint = [ax + (bx - ax) * t1 + out * nx * 0.35, az + (bz - az) * t1 + out * nz * 0.35];
      b.run(a, [c[0] - (c[0] - a[0]) * 0.02, c[1] - (c[1] - a[1]) * 0.02], foot, 0.75, terrace.y - foot + 0.55, i % 3 === 1 ? C.concreteDark : C.block);
    }
  }
}

export { FINISHES, type PartZone, C, builder, type Builder } from "./plantPartBuilder";
