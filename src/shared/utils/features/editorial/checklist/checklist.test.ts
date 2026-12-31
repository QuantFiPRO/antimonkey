import { describe, expect, it } from "vitest";
import {
  isDueOn,
  isoWeek,
  periodKeyFor,
  pruneDoneState,
  resolveTierId,
  seedDefsFromTiers,
  toggleItemDone,
} from "./checklist";
import type { ChecklistItemDef, ChecklistTier } from "../../../../support/model/types";

function def(partial: Partial<ChecklistItemDef>): ChecklistItemDef {
  return {
    id: "x",
    label: "x",
    tierId: null,
    recurrence: { cadence: "daily", mode: "anchored" },
    ...partial,
  };
}

/** Local midnight, so the tests read as calendar dates rather than instants. */
function d(y: number, m: number, day: number): Date {
  return new Date(y, m - 1, day);
}

describe("isoWeek", () => {
  it("puts 2026-01-01 in the final ISO week of 2025", () => {
    // 2026-01-01 is a Thursday, so ISO says it belongs to week 1 of 2026.
    expect(isoWeek(d(2026, 1, 1))).toEqual({ year: 2026, week: 1 });
  });

  it("keeps a Sunday in the week that started the previous Monday", () => {
    // Sun 2026-09-20 closes the week that opened Mon 2026-09-14.
    expect(isoWeek(d(2026, 9, 20))).toEqual(isoWeek(d(2026, 9, 14)));
  });
});

describe("periodKeyFor", () => {
  it("names each cadence's bucket", () => {
    const day = d(2026, 9, 17);
    expect(periodKeyFor("daily", day)).toBe("d:2026-09-17");
    expect(periodKeyFor("monthly", day)).toBe("m:2026-09");
    expect(periodKeyFor("quarterly", day)).toBe("q:2026-Q3");
    expect(periodKeyFor("yearly", day)).toBe("y:2026");
    expect(periodKeyFor("weekly", day)).toMatch(/^w:2026-W\d\d$/);
    expect(periodKeyFor("biweekly", day)).toMatch(/^b:\d+$/);
  });

  it("holds a monthly bucket steady across the month but not past it", () => {
    expect(periodKeyFor("monthly", d(2026, 9, 3))).toBe(periodKeyFor("monthly", d(2026, 9, 28)));
    expect(periodKeyFor("monthly", d(2026, 9, 30))).not.toBe(periodKeyFor("monthly", d(2026, 10, 1)));
  });

  it("gives consecutive fortnights different biweekly buckets", () => {
    const a = periodKeyFor("biweekly", d(2026, 9, 17));
    const b = periodKeyFor("biweekly", d(2026, 10, 1));
    expect(a).not.toBe(b);
  });
});

describe("isDueOn", () => {
  it("shows daily items every day", () => {
    expect(isDueOn(def({}), d(2026, 9, 17))).toBe(true);
    expect(isDueOn(def({}), d(2026, 9, 20))).toBe(true);
  });

  it("shows a floating item every day of its period", () => {
    const monthly = def({ recurrence: { cadence: "monthly", mode: "floating" } });
    expect(isDueOn(monthly, d(2026, 9, 1))).toBe(true);
    expect(isDueOn(monthly, d(2026, 9, 23))).toBe(true);
  });

  it("pins an anchored weekly item to its weekdays", () => {
    const friday = def({ recurrence: { cadence: "weekly", mode: "anchored", weekdays: [5] } });
    expect(isDueOn(friday, d(2026, 9, 18))).toBe(true); // Friday
    expect(isDueOn(friday, d(2026, 9, 17))).toBe(false); // Thursday
  });

  it("fires an anchored biweekly item every other week on its weekday", () => {
    const item = def({
      recurrence: {
        cadence: "biweekly",
        mode: "anchored",
        weekday: 4, // Thursday
        anchorDate: "2026-09-17",
      },
    });
    expect(isDueOn(item, d(2026, 9, 17))).toBe(true);
    expect(isDueOn(item, d(2026, 9, 24))).toBe(false); // the skipped week
    expect(isDueOn(item, d(2026, 10, 1))).toBe(true);
    expect(isDueOn(item, d(2026, 9, 18))).toBe(false); // right week, wrong day
  });

  it("clamps an anchored monthly day into a short month", () => {
    const item = def({ recurrence: { cadence: "monthly", mode: "anchored", dayOfMonth: 31 } });
    expect(isDueOn(item, d(2026, 9, 30))).toBe(true); // September has 30 days
    expect(isDueOn(item, d(2026, 9, 29))).toBe(false);
    expect(isDueOn(item, d(2026, 10, 31))).toBe(true);
  });

  it("places an anchored quarterly item by its month within the quarter", () => {
    const item = def({
      recurrence: { cadence: "quarterly", mode: "anchored", monthOfQuarter: 3, dayOfMonth: 5 },
    });
    expect(isDueOn(item, d(2026, 9, 5))).toBe(true); // 3rd month of Q3
    expect(isDueOn(item, d(2026, 8, 5))).toBe(false); // 2nd month of Q3
    expect(isDueOn(item, d(2026, 12, 5))).toBe(true); // 3rd month of Q4
  });

  it("places an anchored yearly item on its calendar date", () => {
    const item = def({
      recurrence: { cadence: "yearly", mode: "anchored", month: 3, dayOfMonth: 2 },
    });
    expect(isDueOn(item, d(2026, 3, 2))).toBe(true);
    expect(isDueOn(item, d(2026, 3, 3))).toBe(false);
    expect(isDueOn(item, d(2027, 3, 2))).toBe(true);
  });
});

describe("seedDefsFromTiers", () => {
  const tiers: ChecklistTier[] = [
    {
      id: "anytime",
      label: "Anytime",
      timeLabel: "",
      startHour: null,
      endHour: null,
      items: [
        { id: "a", label: "A" },
        { id: "tungsten", label: "Tungsten spot", weekdays: [5] },
      ],
    },
  ];

  it("keeps every shipped item and its tier", () => {
    const defs = seedDefsFromTiers(tiers);
    expect(defs.map((x) => x.id)).toEqual(["a", "tungsten"]);
    expect(defs[0].tierId).toBe("anytime");
  });

  it("migrates a weekdays item to weekly-anchored", () => {
    const [, tungsten] = seedDefsFromTiers(tiers);
    expect(tungsten.recurrence).toEqual({ cadence: "weekly", mode: "anchored", weekdays: [5] });
    expect(isDueOn(tungsten, d(2026, 9, 18))).toBe(true);
  });
});

describe("toggleItemDone", () => {
  const monthly = def({ id: "m1", recurrence: { cadence: "monthly", mode: "floating" } });

  it("keeps a monthly tick for the rest of the month and drops it next month", () => {
    const done = toggleItemDone({}, monthly, d(2026, 9, 3));
    expect(done[periodKeyFor("monthly", d(2026, 9, 3))].m1).toBe(true);
    // Same bucket later in September, a different bucket in October.
    expect(done[periodKeyFor("monthly", d(2026, 9, 28))]?.m1).toBe(true);
    expect(done[periodKeyFor("monthly", d(2026, 10, 1))]?.m1).toBeUndefined();
  });

  it("unticks on a second toggle", () => {
    const on = toggleItemDone({}, monthly, d(2026, 9, 3));
    const off = toggleItemDone(on, monthly, d(2026, 9, 3));
    expect(off[periodKeyFor("monthly", d(2026, 9, 3))].m1).toBeUndefined();
  });
});

describe("pruneDoneState", () => {
  it("drops stale day buckets but keeps coarser ones", () => {
    const pruned = pruneDoneState(
      {
        "d:2026-09-16": { a: true },
        "d:2020-01-01": { a: true },
        "y:2020": { a: true },
        "m:2020-01": { a: true },
      },
      d(2026, 9, 17),
    );
    expect(Object.keys(pruned).sort()).toEqual(["d:2026-09-16", "m:2020-01", "y:2020"]);
  });
});

describe("resolveTierId", () => {
  const tiers: ChecklistTier[] = [
    { id: "anytime", label: "Anytime", timeLabel: "", startHour: null, endHour: null, items: [] },
    { id: "morning", label: "Morning", timeLabel: "9am", startHour: 9, endHour: 12, items: [] },
  ];

  it("keeps an explicit tier", () => {
    expect(resolveTierId(def({ tierId: "morning" }), tiers)).toBe("morning");
  });

  it("drops an untimed daily item into the untimed tier rather than nowhere", () => {
    expect(resolveTierId(def({ tierId: null }), tiers)).toBe("anytime");
  });

  it("leaves an untimed recurring item tierless — it belongs to Recurring", () => {
    const monthly = def({ tierId: null, recurrence: { cadence: "monthly", mode: "floating" } });
    expect(resolveTierId(monthly, tiers)).toBeNull();
  });

  it("falls back to the first tier when none is untimed", () => {
    const timedOnly = tiers.slice(1);
    expect(resolveTierId(def({ tierId: null }), timedOnly)).toBe("morning");
  });
});
