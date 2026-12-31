import { TERRACES,type GroundPoint,type ZoneId } from "../../terrain/layout/layout";
import { toWorld,type Frame,type TerraceId } from "../../../operations/site";
import type { Finish,Part,Shape } from "./plantParts";

export const FINISHES: readonly Finish[] = ["matte", "metal", "roof", "shade"];
export type PartZone = ZoneId | "site";

/**
 * One palette. Roofs come in the finishes a real yard accumulates: bright and dulled
 * galvanised sheet, a few painted, an old rust-brown. Equipment carries the app's red
 * or plain steel; yellow is kept for the gas line and the highway's centre line.
 */
export const C = {
  slab: "#a3a59c", concrete: "#93958c", concreteDark: "#787a71", block: "#9c9d95", asphalt: "#2f3437", line: "#e2ddc8", lineYellow: "#d7b44c", paint: "#dcd8ca",
  wall: "#5f6c66", wallOld: "#6b6157", wallLight: "#a9aca4",
  galv: "#b3bab7", galvDull: "#9aa19d", galvDark: "#7f8784", white: "#cfcdc3", green: "#56664f", brown: "#7a5b47", rustRoof: "#7e5e48", charcoal: "#545a59",
  rib: "#a9b0ab", skylight: "#d3e0e3",
  steel: "#4d5554", steelLight: "#8a928e", duct: "#a6aeae", rust: "#7b4c31", brick: "#9a4c30", crust: "#3a3431",
  craneRed: "#b4231f", craneRedDark: "#741714", gas: "#c9a43e", belt: "#2b302e", launder: "#59392b", water: "#3f6066", wood: "#7a664c",
  pallet: "#8a7556", bag: "#e6e5de", bagWorn: "#d6d3c6", bagTan: "#c9bea3", ingot: "#c8ced1", tank: "#c4c8c4", pipe: "#7f8a8c",
};

interface Footprint { readonly x: number; readonly z: number; readonly w: number; readonly d: number; readonly ry: number; readonly y: number }
export function builder() {
  const parts: Part[] = [], footprints: Footprint[] = [];
  let zone: PartZone = "site", frame: Frame | null = null, level = 0, group: Part["group"] = undefined;
  const place = (x: number, z: number): GroundPoint => (frame ? toWorld(frame, x, z) : [x, z]);
  const turn = (ry: number) => (frame ? ry - frame.angle : ry);
  const push = (shape: Shape, finish: Finish, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number, color: string, rx = 0, rz = 0) => {
    const [wx, wz] = place(x, z);
    parts.push({ shape, finish, zone, x: wx, y: y + level, z: wz, sx, sy, sz, ry: turn(ry), color, ...(rx ? { rx } : {}), ...(rz ? { rz } : {}), ...(group ? { group } : {}) });
  };
  const b = {
    parts, footprints,
    zone(next: PartZone, draw: () => void) { const previous = zone; zone = next; draw(); zone = previous; },
    /** Tag what is drawn inside as the commissioning install group. */
    install(draw: () => void) { group = "install"; draw(); group = undefined; },
    /** Draw in a terrace's turned frame, standing on its level. */
    on(terrace: TerraceId | null, draw: () => void) {
      const previous = [frame, level] as const;
      if (terrace) { frame = TERRACES[terrace].frame; level = TERRACES[terrace].y; } else { frame = null; level = 0; }
      draw();
      [frame, level] = previous;
    },
    /** Raise or lower everything drawn inside (a building standing lower than its terrace). */
    lift(dy: number, draw: () => void) { level += dy; draw(); level -= dy; },
    footprint(x: number, z: number, w: number, d: number, ry = 0) { const [wx, wz] = place(x, z); footprints.push({ x: wx, z: wz, w, d, ry: turn(ry), y: level }); },
    /** Box resting on `y0`. */
    box(x: number, y0: number, z: number, w: number, h: number, d: number, color: string, finish: Finish = "matte", ry = 0) { push("box", finish, x, y0 + h / 2, z, w, h, d, ry, color); },
    gable(x: number, y0: number, z: number, w: number, rise: number, d: number, color: string, ry = 0) { push("gable", "roof", x, y0 + rise / 2, z, w, rise, d, ry, color); },
    /** A mono-pitch roof, high along its north (-Z) edge. */
    wedge(x: number, y0: number, z: number, w: number, rise: number, d: number, color: string, ry = 0) { push("wedge", "roof", x, y0 + rise / 2, z, w, rise, d, ry, color); },
    cyl(x: number, y0: number, z: number, r: number, h: number, color: string, finish: Finish = "metal", shape: Shape = "cylinder") { push(shape, finish, x, y0 + h / 2, z, r * 2, h, r * 2, 0, color); },
    /** A cylinder lying along heading `ry` (tanks, pipes). */
    lying(x: number, y0: number, z: number, r: number, length: number, ry: number, color: string) { push("cylinder", "metal", x, y0 + r, z, r * 2, length, r * 2, ry, color, 0, Math.PI / 2); },
    dome(x: number, y0: number, z: number, r: number, h: number, color: string) { push("dome", "metal", x, y0, z, r * 2, h, r * 2, 0, color); },
    rock(x: number, y0: number, z: number, w: number, h: number, d: number, color: string, ry = 0) { push("rock", "matte", x, y0 + h * 0.3, z, w, h, d, ry, color); },
    /** A stockpile: an oval heap with a rounded crown. */
    heap(x: number, y0: number, z: number, w: number, h: number, d: number, color: string, ry = 0) { push("cone", "matte", x, y0 + h / 2, z, w, h, d, ry, color); },
    bag(x: number, y0: number, z: number, size: number, h: number, color: string, ry = 0) { push("bag", "matte", x, y0 + h / 2, z, size, h, size, ry, color); },
    /** A straight member from a to b: belts, launders, ducts, walls. */
    run(a: GroundPoint, c: GroundPoint, y0: number, width: number, h: number, color: string, finish: Finish = "matte") {
      const dx = c[0] - a[0], dz = c[1] - a[1], length = Math.hypot(dx, dz);
      if (length > 0) push("box", finish, (a[0] + c[0]) / 2, y0 + h / 2, (a[1] + c[1]) / 2, width, h, length, Math.atan2(dx, dz), color);
    },
    /** An inclined member from a (at height ya) to c (at yc). */
    incline(a: GroundPoint, ya: number, c: GroundPoint, yc: number, width: number, h: number, color: string, finish: Finish = "metal") {
      const dx = c[0] - a[0], dz = c[1] - a[1], flat = Math.hypot(dx, dz), length = Math.hypot(flat, yc - ya);
      if (length > 0) push("box", finish, (a[0] + c[0]) / 2, (ya + yc) / 2, (a[1] + c[1]) / 2, width, h, length, Math.atan2(dx, dz), color, -Math.atan2(yc - ya, flat));
    },
    /** A feathered contact shadow so solids sit on the ground when seen from straight above. */
    shade(x: number, z: number, w: number, d: number, ry = 0) { push("shadow", "shade", x + 0.3, 0.04, z + 0.3, w + 2.6, 1, d + 2.6, ry, "#000000"); },
  };
  return b;
}
export type Builder = ReturnType<typeof builder>;
