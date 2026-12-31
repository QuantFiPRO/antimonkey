import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTranscriptDay } from "./useTranscriptDay";

const hooks = vi.hoisted(() => ({ value: "", setup: null as null | (() => void | (() => void)) }));
vi.mock("react", () => ({
  useState: (initial: () => string) => { hooks.value = initial(); return [hooks.value, (value: string) => { hooks.value = value; }]; },
  useEffect: (setup: typeof hooks.setup) => { hooks.setup = setup; },
}));

describe("transcript day rollover", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", new EventTarget());
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("updates just after ET midnight without refetching and clears its timer", () => {
    vi.setSystemTime(new Date("2026-10-12T03:59:59Z"));
    useTranscriptDay();
    const cleanup = hooks.setup?.();
    expect(hooks.value).toBe("2026-10-11");
    vi.advanceTimersByTime(1025);
    expect(hooks.value).toBe("2026-10-12");
    if (cleanup) cleanup();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("catches up after foregrounding and removes event subscriptions", () => {
    vi.setSystemTime(new Date("2026-10-12T03:00:00Z"));
    useTranscriptDay();
    const cleanup = hooks.setup?.();
    vi.setSystemTime(new Date("2026-10-13T15:00:00Z"));
    window.dispatchEvent(new Event("focus"));
    expect(hooks.value).toBe("2026-10-13");
    vi.setSystemTime(new Date("2026-10-14T15:00:00Z"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(hooks.value).toBe("2026-10-14");
    if (cleanup) cleanup();
    vi.setSystemTime(new Date("2026-10-15T15:00:00Z"));
    window.dispatchEvent(new Event("focus"));
    expect(hooks.value).toBe("2026-10-14");
  });
});
