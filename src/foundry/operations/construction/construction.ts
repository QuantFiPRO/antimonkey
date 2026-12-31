import { dayTime } from "../production/model";

/** Visual dates are interpolation controls, NOT dated construction observations.
 * April contracting / May work / September ceremony are sourced in the ledger.
 * The episodes reuse undated foundation footage; release dates are not capture dates.
 * Winter work is supported by the March 19 call; exact geometry dates are unknown.
 * See docs/foundry-construction-audit.md. Neither renderer may show a complete shell
 * before the retained May 14 commissioning disclosure boundary.
 */
export const CONSTRUCTION_WINDOWS = {
  preparation: [dayTime("2025-05-01"), dayTime("2025-10-01")],
  foundation: [dayTime("2025-10-01"), dayTime("2025-12-01")],
  steel: [dayTime("2026-01-01"), dayTime("2026-03-19")],
  enclosure: [dayTime("2026-02-15"), dayTime("2026-05-14")],
  equipment: [dayTime("2026-04-01"), dayTime("2026-05-14")],
} as const;
export const CONSTRUCTION_COMPLETE_AT = CONSTRUCTION_WINDOWS.equipment[1];
/** Keep a visibly unfinished bay in BOTH renderers. The procedural shell has eight
 * bays and reveals at each bay's start, so merely capping below one is insufficient.
 * This is a visual evidence guard, not a sourced 83% progress measurement. */
export const INCOMPLETE_SHELL_LIMIT = 20 / 24;
export type ConstructionPhase = "preconstruction" | keyof typeof CONSTRUCTION_WINDOWS | "commissioning";
export interface ConstructionState {
  phase: ConstructionPhase; grading: number; slab: number; frames: number; walls: number; roof: number; equipment: number;
}
const fraction = (at: number, [start, end]: readonly [number, number]) => Math.max(0, Math.min(1, (at - start) / (end - start)));
const step = (value: number) => Math.floor(value * 24) / 24;
export function constructionAt(at: number): ConstructionState {
  const w = CONSTRUCTION_WINDOWS;
  const phase: ConstructionPhase = at < w.preparation[0] ? "preconstruction" : at < w.foundation[0] ? "preparation" : at < w.steel[0] ? "foundation" : at < w.enclosure[0] ? "steel" : at < w.equipment[0] ? "enclosure" : at < w.equipment[1] ? "equipment" : "commissioning";
  const shell = (amount: number) => Math.min(at < CONSTRUCTION_COMPLETE_AT ? INCOMPLETE_SHELL_LIMIT : 1, step(amount));
  return { phase, grading: step(fraction(at, w.preparation)), slab: step(fraction(at, w.foundation)), frames: shell(fraction(at, w.steel)),
    walls: shell(fraction(at, w.enclosure)), roof: shell(fraction(at, w.enclosure)), equipment: step(fraction(at, w.equipment)) };
}
/** Bounded geometry changes; animation itself reads the unquantized Foundry clock. */
export function constructionKey(state: ConstructionState) {
  return `${state.phase}:${[state.grading, state.slab, state.frames, state.walls, state.roof, state.equipment].map(n => Math.floor(n * 24)).join(":")}`;
}
export const CONSTRUCTION_LABEL: Record<ConstructionPhase, string> = {
  preconstruction: "Before expansion", preparation: "Site preparation", foundation: "Reinforcement & concrete", steel: "Red steel frame",
  enclosure: "Wall & roof enclosure", equipment: "Equipment installation", commissioning: "Commissioning era",
};
/**
 * What the expansion inspector says for each phase: plain sentences, the facts and their dates.
 * The evidence rules stay in the geometry: the slab stays flat through 2025 (episode release
 * dates are not filming dates) and the shell stays visibly unfinished until May 14, 2026.
 */
export function constructionNote(state: ConstructionState): string {
  const notes: Record<ConstructionPhase, string> = {
    preconstruction: "The legacy smelter is running. The future expansion site is a working yard with a few trees and brush along its edges, as the 2021 aerial survey shows it.",
    preparation: "Clearing, grading and staging on the expansion site: brush and trees come out first, the timber is decked and hauled, then the pad is graded. Work was underway by May; the September 25 ceremony marked the project rather than starting it.",
    foundation: "Reinforcement and concrete through the fall. The pad stays a flat slab through the end of 2025; episode release dates are not filming dates.",
    steel: "The steel frame rises through the winter, slowed by the building and weather delays described on the March 19 call.",
    enclosure: "Walls and roof close in through late winter and spring, alongside the remaining steel and site work.",
    equipment: "Process equipment goes in while the building is finished. The plant is shown complete from May 14, when the furnaces were reported installed.",
    commissioning: "May 14: nine furnaces installed and three functional lines running manually. How many furnaces run at once is not disclosed.",
  };
  return `${notes[state.phase]} Progress between reported dates is drawn as steady work.`;
}

/** Early November is a disclosed window. November 1 is a conservative visual stop,
 * not the actual last working day. Never extrapolate activity into the forecast. */
const first = dayTime("2025-10-07"), hammer = dayTime("2025-10-08"), winter = dayTime("2025-11-01"), acquired = dayTime("2026-01-16"), restart = dayTime("2026-04-02"), end = dayTime("2026-10-01");
export function miningAt(at: number) {
  const active = (at >= first && at < winter) || (at >= restart && at < end);
  return { disturbed: at >= first, active, hammer: active && at >= hammer,
    status: at < first ? "Undisturbed hillside" : at < winter ? "Exploration & bulk sampling" : at < restart ? "Closed for winter" : at < end ? "Mining resumed" : "Last reported work",
    destination: at < acquired ? "the flotation mill near Radersburg, not yet owned by UAMY" : "UAMY's Radersburg flotation mill" };
}
