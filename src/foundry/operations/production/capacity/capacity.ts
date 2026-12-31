import { FOUNDRY_SOURCES } from "../../../../shared/data/foundryLedger";
import { dateBounds, dateLabel } from "../model";
import type { HistoricalDate } from "../../types";

/**
 * The company-total capacity readout under the furnace hall: one measure, said once.
 *
 * MEASURE  Smelter nameplate capacity: what the company says its smelters can turn out.
 *          Never output (site output is undisclosed) and never feed supply.
 * UNIT     Tons per month exactly as the company states them. No disclosure here gives the
 *          ton type, so nothing is converted; tons per year is the same figure × 12.
 * SCOPE    The two smelters: Thompson Falls and Madero, both wholly owned, so gross and
 *          company-attributable are the same number.
 * NEVER    Feed streams. Bolivian flake, the Idaho JV's flake, Radersburg concentrate and
 *          Stibnite Hill ore all go INTO these smelters; adding them would count the same
 *          antimony twice. A plant's later figure replaces its earlier one, so Thompson
 *          Falls' 230 t new plant and 75 t old plant are never added together either.
 */
export type CapacityPlant = "thompson-falls" | "madero";
export type CapacitySourceId = keyof typeof FOUNDRY_SOURCES;
export interface CapacityStep {
  readonly plant: CapacityPlant;
  /** Applies at the end of the window, like every uncertain date in the model. */
  readonly when: HistoricalDate;
  readonly tonsPerMonth: number;
  /** "300+": the company's floor, not an estimate. */
  readonly atLeast?: boolean;
  readonly sourceId: CapacitySourceId;
  readonly quote: string;
  readonly note?: string;
}

export const CAPACITY_PLANT_LABEL: Record<CapacityPlant, string> = { "thompson-falls": "Thompson Falls", madero: "Madero" };

export const CAPACITY_STEPS: readonly CapacityStep[] = Object.freeze([
  {
    plant: "thompson-falls", when: { kind: "day", date: "2026-01-01" }, tonsPerMonth: 75, sourceId: "q1call",
    quote: "the old plant with about a 75 ton per month capacity",
    note: "The plant that ran before the expansion, as described on May 14, 2026. An April 2025 release implied about 50 short tons; the conflict is unresolved.",
  },
  {
    plant: "thompson-falls", when: { kind: "month", month: "2026-06" }, tonsPerMonth: 300, atLeast: true, sourceId: "deck",
    quote: "Smelter capacity to operate 300+ tons per month or 11 tons per day beginning June 2026",
    note: "The whole Thompson Falls platform; it replaces, and is never added to, the 75 t figure. Whether all nine new furnaces ran together is undisclosed.",
  },
  {
    plant: "madero", when: { kind: "day", date: "2026-01-01" }, tonsPerMonth: 200, sourceId: "febDeck",
    quote: "Smelter capacity of 200 tons per month or 7 tons per day",
    note: "Madero restarted in late April 2025. One management statement calls the 200 t \"material\" processed; the decks call it smelter capacity.",
  },
] satisfies CapacityStep[]);

/** What the readout deliberately leaves out, and why. */
export const CAPACITY_EXCLUDED: readonly { stream: string; reason: string; grossTonsPerMonth?: number; share?: number }[] = Object.freeze([
  { stream: "Bolivian flake", reason: "a partner's hydromet plant; ~150 t/month planned is feed for Thompson Falls" },
  { stream: "Idaho JV", grossTonsPerMonth: 1000, share: 0.49, reason: "planned flake for Thompson Falls: 1,000 t/month design gross, 490 attributable to UAMY's 49%" },
  { stream: "Radersburg mill", reason: "a flotation concentrator rated in ore tons per day; its concentrate feeds the smelters" },
  { stream: "Stibnite Hill", reason: "ore hauled to Radersburg" },
]);

export interface CompanyCapacity {
  tonsPerMonth: number;
  tonsPerYear: number;
  atLeast: boolean;
  plants: Record<CapacityPlant, CapacityStep | null>;
  /** After the last reported day: the figure is carried forward, not observed. */
  projected: boolean;
}

/** The latest stated figure for each smelter at `at`, summed. Pure; feed streams are not inputs. */
export function companyCapacity(at: number, reportedThrough: number, steps: readonly CapacityStep[] = CAPACITY_STEPS): CompanyCapacity {
  const plants: Record<CapacityPlant, CapacityStep | null> = { "thompson-falls": null, madero: null };
  const applies = (step: CapacityStep) => dateBounds(step.when)[1];
  for (const step of [...steps].sort((a, b) => applies(a) - applies(b))) {
    if (applies(step) <= at) plants[step.plant] = step;
  }
  const stated = Object.values(plants).filter((step): step is CapacityStep => step !== null);
  const tonsPerMonth = stated.reduce((sum, step) => sum + step.tonsPerMonth, 0);
  return { tonsPerMonth, tonsPerYear: tonsPerMonth * 12, atLeast: stated.some(step => step.atLeast), plants, projected: at > reportedThrough };
}

const tons = (value: number, atLeast: boolean) => `${value.toLocaleString("en-US")}${atLeast ? "+" : ""}`;
/** The readout's two figures, stacked under the label: ["500+ TPM", "6,000+ TPY"]. */
export const capacityLines = (capacity: CompanyCapacity): [string, string] =>
  [`${tons(capacity.tonsPerMonth, capacity.atLeast)} TPM`, `${tons(capacity.tonsPerYear, capacity.atLeast)} TPY`];
/** The same figures on one line: "500+ TPM · 6,000+ TPY". */
export const capacityFigures = (capacity: CompanyCapacity) => capacityLines(capacity).join(" · ");

/** Everything the one line cannot say: basis, components, sources and exclusions. */
export function capacityExplanation(capacity: CompanyCapacity): string {
  const parts = (Object.keys(capacity.plants) as CapacityPlant[]).map(plant => {
    const step = capacity.plants[plant];
    if (!step) return `${CAPACITY_PLANT_LABEL[plant]}: not stated`;
    const source = FOUNDRY_SOURCES[step.sourceId];
    return `${CAPACITY_PLANT_LABEL[plant]} ${tons(step.tonsPerMonth, !!step.atLeast)} t/month from ${dateLabel(step.when)} ("${step.quote}", ${source.title})`;
  });
  return [
    `Company smelter nameplate capacity, ${capacityFigures(capacity)}${capacity.projected ? ", projected: no change stated after the last reported day" : ""}.`,
    "Capacity, not output; tons as stated, ton type not given; tons per year = tons per month × 12; both smelters wholly owned, so gross = attributable.",
    ...parts,
    `Not added: ${CAPACITY_EXCLUDED.map(item => `${item.stream} (${item.reason})`).join("; ")}.`,
  ].join(" ");
}
