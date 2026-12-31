import {
CASTING_LINE,
FURNACE_RADIUS,
FURNACE_SLOTS,
HALL,
HIGHWAY_Y,
HIGHWAY_Z,
KETTLES,
LEGACY_VESSEL,
TERRACES,
ZONES,
rowFeedZ,
rowLaunderZ,
type GroundPoint,
} from "../terrain/layout/layout";
import { DEG, type TerraceId } from "../../operations/site";
import { constructionAt } from "../../operations/construction/construction";
import { type Builder,C,type PlantInput,foundation,furnace,shed } from "./parts/plantParts";

function toLocalOn(terrace: TerraceId, x: number, z: number): GroundPoint {
  const frame = TERRACES[terrace].frame, c = Math.cos(frame.angle), s = Math.sin(frame.angle), dx = x - frame.cx, dz = z - frame.cz;
  return [dx * c + dz * s, -dx * s + dz * c];
}

// ─── Areas ───────────────────────────────────────────────────────────────────

export function highway(b: Builder) {
  b.run([-200, HIGHWAY_Z], [200, HIGHWAY_Z], HIGHWAY_Y - 0.05, 7.8, 0.08, "#5d5d50");
  b.run([-200, HIGHWAY_Z], [200, HIGHWAY_Z], HIGHWAY_Y, 7, 0.08, C.asphalt);
  for (let x = -196; x < 196; x += 8) b.box(x, HIGHWAY_Y + 0.085, HIGHWAY_Z, 3.2, 0.012, 0.12, C.lineYellow);
  for (const side of [-1, 1]) b.run([-200, HIGHWAY_Z + side * 2.9], [200, HIGHWAY_Z + side * 2.9], HIGHWAY_Y + 0.085, 0.09, 0.012, C.line);
}
export function expansionHall(b: Builder, input: PlantInput) {
  const state = input.construction ?? constructionAt(Date.parse(input.expansion === "installed" ? "2026-05-14" : "2026-01-15"));
  const { minX, maxX, minZ, maxZ, height } = HALL, w = maxX - minX, d = maxZ - minZ, x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
  if (state.phase === "preconstruction" || state.phase === "preparation") return;
  const bays = 8, pitch = w / bays;
  // The pour advances across reinforced bays; it never replays after the foundation era.
  for (let i = 0; i < bays; i++) {
    const bx = minX + (i + 0.5) * pitch;
    const poured = Math.max(0, Math.min(1, state.slab * bays - i));
    if (poured > 0) b.box(bx - pitch * (1 - poured) / 2, 0.02, z, pitch * poured, 0.28, d, poured < 1 ? "#777f7a" : C.slab, poured < 1 ? "metal" : "matte");
    if (state.slab < 1) {
      for (let j = 0; j < 4; j++) b.run([bx - pitch / 2 + .3 + j, minZ], [bx - pitch / 2 + .3 + j, maxZ], .12, .045, .045, C.steel, "metal");
      for (let j = 0; j < d; j += 1) b.box(bx, .13, minZ + j, pitch, .045, .045, C.steel, "metal");
    }
  }
  if (state.phase === "foundation") {
    for (const side of [minZ - .2, maxZ + .2]) {
      b.box(x, 0, side, w + .8, .65, .15, C.wood);
      for (let px = minX; px <= maxX; px += 2) b.incline([px, side], .6, [px, side + (side < z ? -1 : 1)], .05, .1, .13, C.pallet);
    }
    for (const side of [minX - .2, maxX + .2]) b.box(side, 0, z, .15, .65, d, C.wood);
    return;
  }
  // Photograph 3: red portal frames with pitched rafters, purlins and tall sheet walls.
  const red = "#85382f";
  for (let i = 0; i <= bays; i++) {
    if (i / (bays + 1) >= state.frames) continue;
    const px = minX + i * pitch;
    for (const pz of [minZ, maxZ]) {
      b.box(px, .3, pz, .3, height - .3, .38, red, "metal");
      b.box(px, .3, pz, .7, .12, .7, C.steelLight, "metal");
      // Flanges distinguish the steel from plain posts at the overhead scale.
      b.box(px - .22, .3, pz, .09, height - .3, .6, red, "metal");
      b.box(px + .22, .3, pz, .09, height - .3, .6, red, "metal");
      b.incline([px, pz], height, [px, z], height + 2.2, .32, .48, red);
    }
  }
  if (state.frames >= 1) for (let j = 0; j <= 10; j++) {
    const pz = minZ + j * d / 10, py = height + 2.2 * (1 - Math.abs(pz - z) / (d / 2));
    b.box(x, py, pz, w, .13, .11, C.steel, "metal");
  }
  for (let i = 0; i < bays; i++) {
    const bx = minX + (i + .5) * pitch;
    if (i / bays < state.walls) for (const pz of [minZ, maxZ]) {
      // South service opening remains traversable for installation and personnel.
      if (pz === maxZ && i === bays - 1) { b.box(bx, 4, pz, pitch, height - 4, .23, C.wallLight, "roof"); continue; }
      b.box(bx, .3, pz, pitch, height - .3, .23, C.wallLight, "roof");
    }
    if (i / bays < state.roof) {
      if (!input.cutaway) b.gable(bx, height, z, pitch + .04, 2.2, d + .7, i % 4 === 0 ? C.galvDull : C.galv);
      else for (const pz of [minZ, maxZ]) b.box(bx, height, pz, pitch, .15, .65, C.galv, "roof");
    }
  }
  if (state.walls >= 1) for (const px of [minX, maxX]) b.box(px, .3, z, .23, height - .3, d, C.wallLight, "roof");
  if (state.roof >= 1) {
    b.footprint(x, z, w, d); b.shade(x, z, w, d);
    if (!input.cutaway) for (let i = 0; i < 5; i++) b.box(minX + 4 + i * 6.5, height + 2.2, z, 1.5, .4, .8, C.galvDull, "metal");
  }
  if (state.phase === "equipment" || state.phase === "commissioning") {
    const count = input.expansion === "installed" ? 9 : Math.floor(state.equipment * 9);
    if (input.cutaway) {
      for (let i = count; i < FURNACE_SLOTS.length; i++) foundation(b, FURNACE_SLOTS[i].x, FURNACE_SLOTS[i].z);
      b.install(() => {
        if (count === 9) hallEquipment(b);
        else for (let i = 0; i < count; i++) furnace(b, FURNACE_SLOTS[i].x, FURNACE_SLOTS[i].z, true);
      });
    }
  }
}
/** The nine furnaces and the hall's feed, launder, fume and crane equipment, as installed by May 2026. */
export function hallEquipment(b: Builder) {
  const { minZ, maxZ, maxX } = HALL, d = maxZ - minZ, x = (HALL.minX + maxX) / 2, z = (minZ + maxZ) / 2, w = maxX - HALL.minX;
  for (const slot of FURNACE_SLOTS) furnace(b, slot.x, slot.z, true);
  b.run([HALL.feedX, -19.6], [HALL.feedX, -0.2], 2.6, 0.8, 0.25, C.belt);
  for (const row of [-16.5, -10, -3.5]) {
    b.run([HALL.feedX, rowFeedZ(row)], [0.6, rowFeedZ(row)], 3.1, 0.7, 0.18, C.belt);
    b.run([-24, rowLaunderZ(row)], [HALL.collectX, rowLaunderZ(row)], 1.5, 0.6, 0.3, C.launder);
    // Fume stubs to the north-running ducts between furnace columns.
    for (const column of [-24, -13, -2]) b.run([column + FURNACE_RADIUS * 0.7, row], [column + 4.4, row], 4.6, 0.6, 0.6, C.duct, "metal");
  }
  b.run([HALL.collectX, rowLaunderZ(-16.5)], [HALL.collectX, rowLaunderZ(-3.5)], 1.5, 0.7, 0.3, C.launder);
  b.run([HALL.collectX, -5], [maxX, -5], 1.5, 0.7, 0.3, C.launder);
  for (const column of [-24, -13, -2]) b.run([column + 4.4, -1], [column + 4.4, minZ], 5.6, 0.9, 0.9, C.duct, "metal");
  for (const rz of [minZ + 0.8, maxZ - 0.8]) b.box(x, 6, rz, w - 1, 0.3, 0.3, C.steel, "metal");
  b.box(-16, 6.3, z, 1.2, 0.5, d - 1.6, C.craneRed, "metal");         // overhead crane bridge
  b.box(-16, 6.8, -12, 1.9, 0.5, 2.2, C.craneRedDark, "metal");
}
/** Fume ducts from the hall's north wall east to the baghouse, the baghouse, and the stack. */
export function offgas(b: Builder, installed: boolean) {
  const { center: [x, z] } = ZONES.offgas;
  b.box(x, 0, z, 16, 0.15, 9, C.slab);
  if (installed) for (const column of [-24, -13, -2]) b.run([column + 4.4, HALL.minZ], [column + 4.4, -21.9], 5.6, 0.9, 0.9, C.duct, "metal");
  if (installed) b.run([-19.6, -21.9], [7.5, -21.9], 5.6, 1.0, 1.0, C.duct, "metal");
  b.run([7.5, -21.9], [7.5, -18], 4.6, 1.0, 1.0, C.duct, "metal");
  b.shade(x - 1, z, 12, 5.5);
  b.box(x - 1, 0, z, 12, 4.6, 5.5, "#7d8783", "metal");
  for (let i = 0; i < 5; i++) for (const row of [-1.2, 1.2]) b.box(x - 6 + 1.2 + i * 2.3, 4.6, z + row, 1.6, 0.14, 1.7, C.galv, "metal");
  for (let i = 0; i < 4; i++) b.heap(x - 5 + i * 2.6, 0, z + 3.7, 1.4, 0.9, 1.4, "#6e7672");    // hopper discharge
  b.box(x + 6.6, 0, z + 1.4, 2.4, 2.4, 2.4, C.steelLight, "metal");                                   // fan
  b.cyl(21, 0, -18.2, 1.1, 19, "#9ea5a2"); b.cyl(21, 19, -18.2, 1.2, 0.5, "#6d7471");                  // stack
  b.run([x + 6.6, z + 1.4], [21, -18.2], 2.6, 0.8, 0.8, C.duct, "metal");
}
export function legacy(b: Builder, cutaway: boolean) {
  const { center: [x, z], size: [w, d] } = ZONES.legacy;
  // Two older linked sheds in rust-brown sheet and the old stack.
  shed(b, { x: x + 3.5, z, w: w - 7, d, h: 5.5, wall: C.wallOld, roof: C.rustRoof, across: true, seed: 3, vents: 2 });
  shed(b, { x: x - 3.5, z, w: 7, d, h: 5.5, wall: C.wallOld, roof: C.brown, open: cutaway, trusses: [0], seed: 4 });
  if (cutaway) furnace(b, LEGACY_VESSEL[0], LEGACY_VESSEL[1], true, 1.8, true);
  b.cyl(x + 5, 0, z - 3.6, 0.85, 13, "#7d6555"); b.cyl(x + 5, 13, z - 3.6, 0.95, 0.4, "#5d4a3f");
}
export function preparation(b: Builder, cutaway: boolean, connected: boolean) {
  const { center: [x, z], size: [w, d] } = ZONES.preparation;
  shed(b, { x, z, w, d, h: 6.5, roof: C.galvDull, across: true, seed: 11, open: cutaway, trusses: [-2, 2], fans: 1 });
  // Crusher hopper outside the north door, a feed belt in, and the belt on to the hall's west lean-to.
  b.box(x - 2, 0, z - d / 2 - 2.2, 3, 3.2, 2.6, C.steelLight, "metal");
  b.incline([x - 2, z - d / 2 - 1], 3.2, [x - 2, z - d / 2 + 1.5], 4.6, 0.9, 0.3, C.belt);
  if (connected) b.incline([x + w / 2, -14.6], 2.4, [HALL.minX - 4.6, -14.6], 4.2, 1.0, 0.3, C.belt);
}
export function flakeStore(b: Builder, cutaway: boolean, arrived = false) {
  const { center: [cx, cz], size: [w, d] } = ZONES["flake-store"];
  // Drawn on the store yard, in its turned frame (the zone centre is in world space).
  const [x, z] = toLocalOn("store", cx, cz);
  b.on("store", () => {
    shed(b, { x, z, w, d, h: 4.6, roof: C.green, open: cutaway, trusses: [-2.2, 2.2], seed: 5, skylights: 2 });
    b.box(x, 0, z, w - 1, 0.1, d - 1, C.slab);
    for (const bz of [z - 1.6, z + 1.6]) b.box(x, 0.1, bz, w - 2.6, 0.02, 0.12, C.paint); // empty bays: no stock is drawn
    if (arrived) for (const bx of [x - 3.2, x + 3.2]) for (const bz of [z - 1.4, z + 1.4]) {
      b.box(bx, 0.12, bz, 2.1, 0.18, 1.8, C.wood);
      b.box(bx, 0.3, bz, 1.8, 1.2, 1.5, "#9aabad", "metal");
      for (const strap of [-0.55, 0.55]) b.box(bx + strap, 1.5, bz, 0.07, 0.025, 1.5, C.steel);
    }
  });
}
export function refining(b: Builder, cutaway: boolean) {
  const { center: [x, z], size: [w, d] } = ZONES.refining;
  b.box(x, 0, z, w + 1, 0.2, d + 1, C.slab);
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(x + cx * (w / 2 - 0.3), 0.2, z + cz * (d / 2 - 0.3), 0.4, 5, 0.4, C.steel, "metal");
  if (!cutaway) shed(b, { x, z, w, d: d - 0.01, h: 5, roof: C.galvDull, seed: 2, pitch: "mono" });
  for (const [kx, kz] of KETTLES) {
    b.cyl(kx, 0.2, kz, 1.3, 1.6, C.steel, "metal", "octagon");
    b.cyl(kx, 1.8, kz, 1.05, 0.1, C.brick, "matte");
    b.cyl(kx, 1.9, kz, 0.82, 0.04, C.crust, "matte");
    b.cyl(kx + 1.45, 0.2, kz, 0.28, 0.7, C.steelLight);
  }
}
export function casting(b: Builder) {
  const { from, to } = CASTING_LINE;
  b.run(from, to, 0.2, 1.8, 0.6, C.steel, "metal");
  for (let i = 0; i < 14; i++) b.box(from[0] + 0.45 + i * 0.7, 0.8, from[1], 0.45, 0.1, 1.3, "#3a3c3d", "metal");
  b.run([from[0], from[1] - 1.5], [to[0], to[1] - 1.5], 0.2, 0.6, 0.35, C.water, "metal");
  b.box(to[0] + 1.6, 0.2, to[1], 2, 0.8, 2.2, C.steelLight, "metal");
  // A light canopy on posts over the line: open-sided, so the moulds show.
  for (const px of [from[0], to[0]]) for (const pz of [from[1] - 2.4, from[1] + 2.2]) b.box(px, 0, pz, 0.25, 4, 0.25, C.steel, "metal");
}
export function finished(b: Builder, cutaway: boolean) {
  const { center: [x, z], size: [w, d] } = ZONES.finished;
  shed(b, { x, z, w, d, h: 5.8, roof: C.white, across: true, skylights: 2, seed: 9, open: cutaway, trusses: [-3, 3] });
  for (let i = 0; i < 3; i++) b.box(x - w / 2 - 0.05, 0, z - 3.5 + i * 3.5, 0.1, 3.4, 2.4, "#2f3534");
  if (cutaway) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    // Ingot bundles on pallets along the warehouse's east side, clear of the aisle the route uses.
    b.box(x + 3.2 + j * 1.6, 0, z - 4.5 + i * 2.2, 1.3, 0.16, 1.1, C.pallet);
    b.box(x + 3.2 + j * 1.6, 0.16, z - 4.5 + i * 2.2, 1.15, 0.55, 0.95, C.ingot, "metal");
  }
}
export function downslope(b: Builder) {
  // A long building stepping down the slope off the process bench's south-west corner onto its own pad: likely the incline.
  const { center: [x, z] } = ZONES.downslope, turn = 23;
  const along = (v: number): GroundPoint => [x + v * Math.sin(turn * DEG), z + v * Math.cos(turn * DEG)];
  const [ux, uz] = along(-4.4), [lx, lz] = along(3.6);
  shed(b, { x: ux, z: uz, w: 7, d: 6.6, h: 6.4, turn, roof: C.galv, seed: 37, vents: 1 });
  b.lift(TERRACES.annex.y, () => shed(b, { x: lx, z: lz, w: 7, d: 8.4, h: 7.4, turn, roof: C.galvDull, seed: 38, fans: 1 }));
}
