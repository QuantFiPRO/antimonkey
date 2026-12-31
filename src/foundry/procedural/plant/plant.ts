import { FURNACE_SLOTS,LEGACY_VESSEL } from "../terrain/layout/layout";
import type { FoundryState } from "../../operations/types";
import { type ExpansionPhase,type Builder,type PlantInput,furnace,builder,retainingWalls,type Part } from "./parts/plantParts";
import {
highway,
expansionHall,
offgas,
legacy,
preparation,
flakeStore,
refining,
casting,
finished,
downslope,
hallEquipment,
} from "./plantProcessAreas";
import { processYard,utilityPad,receiving,bagYard,storeYard,lowerYard,dispatch } from "./plantYards";

/**
 * The plant as data: every static solid is a tagged part, rendered as a handful of
 * instanced meshes. Pure and deterministic, so the business rules about what the
 * picture may imply (furnace duty above all) are testable without WebGL.
 *
 * Seen straight down, a building is its roof: so roofs carry the detail (corrugated
 * sheet in several finishes and orientations, ridge caps, gutters, vents, patched
 * and rusted panels), and the yards carry the evidence of work (bulk bags on pallets,
 * stock, vehicles, tanks, piping). Footprints and equipment are art-directed after
 * aerial views of the site, not surveyed.
 */

export interface FurnaceDisplay {
  phase: ExpansionPhase;
  installed: number | null;
  functionalLines: number | null;
  functionalLinesAsOf: string | null;
  /** No disclosure measures simultaneous duty. Nothing in the picture may claim it. */
  utilization: "undisclosed";
  vessels: readonly { id: string; x: number; z: number; state: "foundation" | "installed" }[];
}
export function furnaceDisplay(state: FoundryState): FurnaceDisplay {
  const expansion = state.facilities.expansion, installed = expansion.installedFurnaces !== null;
  return {
    phase: installed ? "installed" : "construction",
    installed: expansion.installedFurnaces, functionalLines: expansion.functionalLines, functionalLinesAsOf: expansion.functionalLinesAsOf,
    utilization: "undisclosed",
    vessels: FURNACE_SLOTS.map(slot => ({ ...slot, state: installed ? "installed" : "foundation" })),
  };
}

/** Footprints of the roofed buildings, for the ground's ambient occlusion. */
export function plantFootprints() { const b = builder(); drawAll(b, { expansion: "installed", cutaway: false, boliviaArrived: false }); return b.footprints; }
function drawAll(b: Builder, input: PlantInput) {
  b.zone("site", () => { highway(b); retainingWalls(b); processYard(b); utilityPad(b); });
  b.zone("smelting", () => expansionHall(b, input));
  b.zone("offgas", () => offgas(b, input.expansion === "installed"));
  b.zone("legacy", () => legacy(b, input.cutaway));
  b.zone("receiving", () => receiving(b));
  b.zone("raw-yard", () => bagYard(b));
  b.zone("preparation", () => preparation(b, input.cutaway, !input.construction || input.construction.equipment > 0));
  b.zone("flake-store", () => { flakeStore(b, input.cutaway, input.boliviaArrived); storeYard(b); });
  b.zone("refining", () => refining(b, input.cutaway));
  b.zone("casting", () => casting(b));
  b.zone("finished", () => finished(b, input.cutaway));
  b.zone("downslope", () => downslope(b));
  b.zone("support", () => lowerYard(b));
  b.zone("dispatch", () => dispatch(b));
}
/** Every static solid in the scene, tagged by process zone. */
export function buildPlant(input: PlantInput): Part[] {
  const b = builder();
  drawAll(b, input);
  return b.parts;
}

/** Equipment-only adapter for authored environments. This deliberately avoids
 * buildPlant's procedural buildings/yards and their cold terrain sampler. */
export function buildIllustrativeInterior(equipmentCount: number): Part[] {
  const b = builder(), count = Math.max(0, Math.min(9, Math.floor(equipmentCount)));
  b.zone("smelting", () => b.install(() => {
    if (count === 9) hallEquipment(b);
    else for (let i = 0; i < count; i++) furnace(b, FURNACE_SLOTS[i].x, FURNACE_SLOTS[i].z, true);
  }));
  b.zone("legacy", () => furnace(b, LEGACY_VESSEL[0], LEGACY_VESSEL[1], true, 1.8, true));
  return b.parts;
}

export {
  type Shape, type Finish, FINISHES, type PartZone, type Part, type ExpansionPhase, type PlantInput, BATH_Y,
} from "./parts/plantParts";
