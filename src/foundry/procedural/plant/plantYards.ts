import { MAIN_SHOP } from "../terrain/layout/layout";
import { DEG } from "../../operations/site";
import { type Builder,C,shed,bagBlock,container,forklift,tankV,bullet,loader } from "./parts/plantParts";

export function receiving(b: Builder) {
  b.on("upper", () => {
    // Truck scale and scale house, a pole canopy over the unloading spot, and a gate at the spur.
    b.box(-21, 0, 2.6, 15, 0.25, 3.6, C.concrete);
    for (const side of [-1.85, 1.85]) b.box(-21, 0.25, 2.6 + side, 15, 0.05, 0.16, C.paint);
    shed(b, { x: -23.5, z: -5.5, w: 3.2, d: 2.6, h: 2.8, roof: C.charcoal, pitch: "flat", seed: 43 });
    // Open-sided unloading canopy: posts, not solid shed walls across the truck aisle.
    for (const px of [-16, -9]) for (const pz of [.6, 6.6]) b.box(px, 0, pz, .22, 5.4, .22, C.steel, "metal");
    b.wedge(-12.5, 5.4, 3.6, 7.4, .8, 6.4, C.galvDull);
  });
}
export function bagYard(b: Builder) {
  b.on("upper", () => {
    // Feedstock in white bulk bags: blocks in rows with aisles a loader can work, more along the yard's back.
    bagBlock(b, 1, -4.4, 8, 4, 2, 101);
    bagBlock(b, 14.4, -4.6, 6, 4, 2, 102);
    bagBlock(b, 1, 4.4, 6, 3, 2, 103);
    bagBlock(b, 12.4, 4.6, 4, 3, 1, 104);
    bagBlock(b, -8.2, -5.4, 3, 4, 2, 105, 4);

    // A covered bag shed at the yard's north-west, open on its south side.
    shed(b, { x: -14, z: -5.4, w: 8, d: 4.6, h: 4.8, pitch: "mono", roof: C.galvDark, seed: 45 });
  });
}
export function storeYard(b: Builder) {
  b.on("store", () => {
    // Laydown and staging east of the flake store: containers, steel, drums, totes, a spare-parts rack.
    container(b, 11.5, -3.8, 4, "#4f6a74"); container(b, 14.4, -3.4, 2, "#7a4d3a");
    for (let i = 0; i < 4; i++) b.box(10.5 + i * 0.6, 0, 2.6, 0.45, 0.35, 7, i % 2 ? C.rust : C.steelLight, "metal", 88 * DEG);
    for (let i = 0; i < 8; i++) b.cyl(14 + (i % 4) * 0.66, 0, 1 + Math.floor(i / 4) * 0.66, 0.3, 0.9, i % 3 ? "#3f5866" : "#6b7a3a");
    for (let i = 0; i < 4; i++) { b.box(16.2, 0, -0.6 + i * 1.2, 1.1, 1.1, 1.05, "#d6dad8", "metal"); }
    bagBlock(b, -12, -3.6, 3, 3, 2, 111, 0);
    for (let i = 0; i < 3; i++) b.box(9.6 + i * 0.7, 0, 5.2, 0.5, 0.4, 5.5, C.steelLight, "metal", 92 * DEG);
  });
}
export function processYard(b: Builder) {
  // A pipe rack from the utility pad along the bench's north edge to the hall, and staged equipment.
  b.run([46, -16.8], [8, -21.6], 3.4, 0.8, 0.2, C.steelLight, "metal");
  for (const [px, pz] of [[42, -17.3], [34, -18.4], [26, -19.4], [18, -20.4], [10, -21.4]] as const) b.box(px, 0, pz, 0.3, 3.4, 0.9, C.steel, "metal", -7 * DEG);
  for (const offset of [-0.25, 0.1, 0.4]) b.run([46, -16.8 + offset], [8, -21.6 + offset], 3.62, 0.18, 0.18, C.pipe, "metal");
  // Laydown south of the baghouse: steel and spares on dunnage.
  for (let i = 0; i < 3; i++) b.box(24 + i * 0.8, 0, -11, 0.5, 0.45, 6, C.rust, "metal");
  b.heap(30, 0, -14, 3.4, 1.4, 2.4, "#6e6253");
  forklift(b, 28, -7.6, 90);
}
export function utilityPad(b: Builder) {
  b.on("east", () => {
    // Water storage, two propane bullets, a compressor house and a transformer yard.
    tankV(b, -1.5, -4.4, 2.6, 6.2);
    bullet(b, 2.6, 1.2, 1.1, 6, 0); bullet(b, 0, 1.2, 1.1, 6, 0);
    shed(b, { x: 0.8, z: 6.2, w: 5, d: 3.2, h: 3, pitch: "flat", roof: C.charcoal, seed: 47 });
    b.box(-2.6, 0, 6, 2.4, 0.06, 2.6, "#8a877d");
    for (let i = 0; i < 2; i++) { b.box(-3.2 + i * 1.2, 0.06, 6, 0.9, 1.6, 1.1, "#6f7774", "metal"); }
  });
}
export function lowerYard(b: Builder) {
  b.on("lower", () => {
    const { w, d } = MAIN_SHOP;
    // Offices, lab and shop in a linked row with mixed roofs, then parking.
    shed(b, { x: -14, z: -0.5, w, d, h: 5.2, roof: "#8f9692", seed: 19, vents: 2 });
    shed(b, { x: -26, z: 0.4, w: 9, d: 8, h: 6.6, roof: C.galvDull, across: true, seed: 13, fans: 2 });
    shed(b, { x: -4.4, z: 0.6, w: 5, d: 5, h: 3.8, roof: C.charcoal, pitch: "flat", seed: 17 });
    shed(b, { x: -33.6, z: 1.4, w: 5.2, d: 6, h: 4.4, roof: C.rustRoof, pitch: "mono", across: true, seed: 18 });
    b.box(9, 0, 1.4, 16, 0.06, 9, "#3a3f42");
    // Parking bays are occupied by the clock-driven arrival / dwell / departure pool.
    for (let i = 0; i < 8; i++) b.box(2 + i * 2.1, .07, -1.4, .07, .015, 4.2, C.paint);
    // Equipment staging east of the parking: totes, scrap, a parked loader.
    for (let i = 0; i < 6; i++) b.box(21 + (i % 3) * 1.3, 0, -3.6 + Math.floor(i / 3) * 1.3, 1.1, 1.1, 1.05, "#d6dad8", "metal");
    b.heap(25.6, 0, 2.2, 4, 1.3, 3, "#6a5c4f", 0.3);
    loader(b, 21.6, 3.2, -80);
    container(b, 28.6, -3.4, 90, "#55666e");
  });
}
export function dispatch(b: Builder) {
  b.on("lower", () => {
    b.box(37, 0, 0.5, 14, 0.12, 10, C.concrete);
    for (let i = 0; i < 4; i++) b.box(32 + i * 3.4, 0.12, 0.5, 0.12, 0.02, 8, C.line);
    shed(b, { x: 35, z: -3.4, w: 10, d: 3, h: 4.4, pitch: "mono", roof: C.galvDull, seed: 49 });
    forklift(b, 41.4, -2.6, 180);
  });
}
