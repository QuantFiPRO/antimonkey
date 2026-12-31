import { describe, expect, it } from "vitest";
import { STARTUP_INTRO_MAX_VIEWS, STARTUP_INTRO_VIEWS_KEY, claimStartupIntroView } from "./startupIntroViews";

const memoryStore = (initial?: string) => {
  const values = new Map<string, string>(initial === undefined ? [] : [[STARTUP_INTRO_VIEWS_KEY, initial]]);
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
};

describe("startup welcome view limit", () => {
  it("plays the welcome five times, then never again", () => {
    const store = memoryStore();
    const plays = Array.from({ length: STARTUP_INTRO_MAX_VIEWS + 3 }, () => claimStartupIntroView(store));
    expect(plays).toEqual([true, true, true, true, true, false, false, false]);
  });

  it("stops counting once the limit is reached", () => {
    const store = memoryStore();
    for (let load = 0; load < 10; load++) claimStartupIntroView(store);
    expect(store.getItem(STARTUP_INTRO_VIEWS_KEY)).toBe(String(STARTUP_INTRO_MAX_VIEWS));
  });

  it("treats a missing or garbled count as a first view", () => {
    for (const stored of [undefined, "", "abc", "-3"]) expect(claimStartupIntroView(memoryStore(stored))).toBe(true);
  });

  it("still plays the welcome when storage throws", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(claimStartupIntroView(broken)).toBe(true);
  });
});
