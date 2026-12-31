import type { ChecklistDoneState,ChecklistItemDef,ChecklistState,ChecklistTier } from "../../../../support/model/types";
import { CHECKLIST_TIERS } from "../../../../../desktop/shell/navigation/constants";
import { CADENCES,dateKey,dayNumber,periodKeyFor } from "./checklistCadence";

const KEY_PREFIX = "antimonkey:checklist:";
const DEFS_KEY = `${KEY_PREFIX}defs:v1`;
const DONE_KEY = `${KEY_PREFIX}done:v1`;

/** How long `d:` completion keys are kept. Coarser keys are self-bounded. */
const DAY_KEY_RETENTION = 90;

// ─── Seeding from the shipped tiers ──────────────────────────────────────────

/**
 * First-run definitions, taken from the hardcoded tiers so an existing install
 * sees exactly the list it had. An item with `weekdays` becomes weekly-anchored;
 * everything else is daily.
 */
export function seedDefsFromTiers(tiers: ChecklistTier[] = CHECKLIST_TIERS): ChecklistItemDef[] {
  const defs: ChecklistItemDef[] = [];
  for (const tier of tiers) {
    for (const item of tier.items) {
      defs.push({
        id: item.id,
        label: item.label,
        tierId: tier.id,
        recurrence: item.weekdays?.length
          ? { cadence: "weekly", mode: "anchored", weekdays: [...item.weekdays] }
          : { cadence: "daily", mode: "anchored" },
      });
    }
  }
  return defs;
}

function isValidDef(value: unknown): value is ChecklistItemDef {
  if (!value || typeof value !== "object") return false;
  const d = value as Partial<ChecklistItemDef>;
  return (
    typeof d.id === "string" &&
    d.id.length > 0 &&
    typeof d.label === "string" &&
    !!d.recurrence &&
    typeof d.recurrence === "object" &&
    CADENCES.includes(d.recurrence.cadence)
  );
}

export function loadDefs(): ChecklistItemDef[] {
  try {
    const raw = localStorage.getItem(DEFS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const defs = parsed.filter(isValidDef);
        if (defs.length) return defs;
      }
    }
  } catch {
    // Expected fallback: Load the shipped checklist definitions if local definitions cannot be read.
  }
  const seeded = seedDefsFromTiers();
  saveDefs(seeded);
  return seeded;
}

export function saveDefs(defs: ChecklistItemDef[]): void {
  try {
    localStorage.setItem(DEFS_KEY, JSON.stringify(defs));
  } catch {
    // Expected fallback: Keep the edited definitions in memory if localStorage is full or disabled.
  }
}

export function newItemId(): string {
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// ─── Completion state ────────────────────────────────────────────────────────

/** The legacy per-day key this state used before periods existed. */
function getTodayKey(now: Date = new Date()): string {
  return `${KEY_PREFIX}${dateKey(now)}`;
}

/** Legacy reader, kept so a mid-day rebuild does not lose today's ticks. */
function loadTodayState(now: Date = new Date()): ChecklistState {
  try {
    const raw = localStorage.getItem(getTodayKey(now));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as ChecklistState) : {};
  } catch {
    // Expected fallback: Use the period-based completion state if legacy data cannot be read.
    return {};
  }
}

/** Drop `d:` buckets older than the retention window; coarser keys are kept. */
export function pruneDoneState(done: ChecklistDoneState, now: Date): ChecklistDoneState {
  const cutoff = dayNumber(now) - DAY_KEY_RETENTION;
  const out: ChecklistDoneState = {};
  for (const [key, value] of Object.entries(done)) {
    if (key.startsWith("d:")) {
      const d = new Date(`${key.slice(2)}T00:00:00`);
      if (Number.isNaN(d.getTime()) || dayNumber(d) < cutoff) continue;
    }
    out[key] = value;
  }
  return out;
}

export function loadDoneState(now: Date = new Date()): ChecklistDoneState {
  let done: ChecklistDoneState = {};
  try {
    const raw = localStorage.getItem(DONE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object") done = parsed as ChecklistDoneState;
    }
  } catch {
    done = {};
  }

  // One-way migration of the old per-day blob into today's `d:` bucket, so a
  // rebuild part-way through a day does not appear to wipe the checklist.
  const todayKey = `d:${dateKey(now)}`;
  if (!done[todayKey]) {
    const legacy = loadTodayState(now);
    const ticked = Object.entries(legacy).filter(([, v]) => v);
    if (ticked.length) {
      done[todayKey] = Object.fromEntries(ticked.map(([k]) => [k, true]));
    }
  }

  return pruneDoneState(done, now);
}

export function saveDoneState(done: ChecklistDoneState): void {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(done));
  } catch {
    // Expected fallback: Keep the current completion state in memory if localStorage is full or disabled.
  }
}

export function isItemDone(done: ChecklistDoneState, def: ChecklistItemDef, now: Date): boolean {
  return !!done[periodKeyFor(def.recurrence.cadence, now)]?.[def.id];
}

/** Returns a new state with `def` toggled inside its own period bucket. */
export function toggleItemDone(
  done: ChecklistDoneState,
  def: ChecklistItemDef,
  now: Date,
): ChecklistDoneState {
  const key = periodKeyFor(def.recurrence.cadence, now);
  const bucket = { ...(done[key] ?? {}) };
  if (bucket[def.id]) delete bucket[def.id];
  else bucket[def.id] = true;
  return { ...done, [key]: bucket };
}

// ─── Tier timing (unchanged) ─────────────────────────────────────────────────

export function getActiveTierId(now: Date, tiers: ChecklistTier[]): string | null {
  const hour = now.getHours();
  for (const t of tiers) {
    if (t.startHour === null || t.endHour === null) continue;
    if (hour >= t.startHour && hour < t.endHour) return t.id;
  }
  return null;
}

export function isTierPast(now: Date, tier: ChecklistTier): boolean {
  if (tier.endHour === null) return false;
  return now.getHours() >= tier.endHour;
}

/**
 * Which tier an item is drawn under.
 *
 * A tier is optional — "time shouldn't be required" — and a recurring item with
 * no tier lives in the Recurring section, which needs no answer here. But a
 * *daily* item with no tier would otherwise match no section at all and vanish
 * from the rail entirely, so it falls back to the untimed tier ("Anytime"),
 * which is what a daily item with no time window means anyway.
 *
 * The settings modal groups by the same rule, so what the rail shows and what
 * the modal lists can never disagree.
 */
export function resolveTierId(
  def: ChecklistItemDef,
  tiers: ChecklistTier[] = CHECKLIST_TIERS,
): string | null {
  if (def.tierId !== null) return def.tierId;
  if (def.recurrence.cadence !== "daily") return null;
  const untimed = tiers.find((tier) => tier.startHour === null) ?? tiers[0];
  return untimed?.id ?? null;
}

export { CADENCES, CADENCE_BADGE, CADENCE_LABEL, isoWeek, periodKeyFor, isDueOn } from "./checklistCadence";
