import { describe, expect, it } from "vitest";
import { FOUNDRY_LEDGER, FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";
import { DAY_MS, crossedEvents, dayTime, isPlanned, noticeTime } from "../../production/model";
import { FOUNDRY_PACING } from "../../production/capacity/pacing";
import { FoundryClock, NOTICE } from "./playback";
import type { HistoricalEvent } from "../../types";
import { testTimeout } from "../../../../shared/support/lib/testTimeout";

/**
 * Notification chronology at every playback speed, on the page's real clock:
 * January 2026 to December 2028 at 20 s per month at 1×.
 */
const start = dayTime(FOUNDRY_RANGE.start), end = dayTime(FOUNDRY_RANGE.end);
// V16: the page's clock carries the playback pacing; a notice's time is its notice time (a window
// announced as it opens, like the DoD visit week, is shown before the window's effective end).
const appClock = () => new FoundryClock(start, end, FOUNDRY_LEDGER, (end - start) / (30.4375 * DAY_MS) * 20_000, FOUNDRY_PACING);
const SPEEDS = [0.5, 1, 2, 4] as const;
const FRESH = NOTICE.freshDays * DAY_MS;
/** Uneven but repeatable frame times (8–41 ms by default), like a real display under load. */
function frames(seed: number, min = 8, spread = 34) {
  let value = seed;
  return () => { value = (Math.imul(1664525, value) + 1013904223) | 0; return min + ((value >>> 0) % spread); };
}
interface Seen { at: number; toast: HistoricalEvent | null; also: readonly HistoricalEvent[]; queued: number }
/** Play from wherever the clock is until the displayed date reaches `until`, recording what is on screen each frame. */
function playUntil(clock: FoundryClock, until: number, seed = 7, onFrame?: (seen: Seen) => void, next = frames(seed)): Seen[] {
  const seen: Seen[] = [];
  if (!clock.getSnapshot().playing) clock.play();
  while (clock.getSnapshot().at < until && clock.getSnapshot().playing) {
    clock.step(next());
    const snapshot = clock.getSnapshot();
    const frame = { at: snapshot.at, toast: snapshot.toast, also: snapshot.toastAlso, queued: snapshot.queued };
    seen.push(frame);
    onFrame?.(frame);
  }
  return seen;
}
/** Each notice in the order it first appeared. */
const shown = (seen: Seen[]) => seen.map(frame => frame.toast?.id).filter((id, i, all): id is string => !!id && all.indexOf(id) === i);
const notifiable = (from: number, to: number) => crossedEvents(from, to, FOUNDRY_LEDGER);
const lastNotice = Math.max(...notifiable(start - 1, end).map(noticeTime));

describe("notification chronology", () => {
  it("cannot show August's Bolivian notice in January 2027 at 4× (the reported bug)", () => {
    const clock = appClock();
    clock.setSpeed(4);
    const seen = playUntil(clock, dayTime("2027-01-02"));
    const last = seen[seen.length - 1];
    expect(last.at).toBeGreaterThanOrEqual(dayTime("2027-01-02"));
    expect(last.toast).toBeNull();
    expect(last.queued).toBe(0);
    // Nothing from 2026 is on screen by January 2027, and "at sea" never outlives its window.
    const bolivia = seen.filter(frame => frame.toast?.id === "bolivia-on-water" || frame.also.some(event => event.id === "bolivia-on-water"));
    expect(bolivia.length).toBeGreaterThan(0);
    for (const frame of bolivia) expect(frame.at - dayTime("2026-08-11")).toBeLessThanOrEqual(FRESH);
    for (const frame of seen.filter(item => item.at >= dayTime("2026-12-01"))) expect(frame.toast).toBeNull();
  }, testTimeout(30_000));

  for (const speed of SPEEDS) {
    it(`keeps every notice current and in order at ${speed}×`, () => {
      const clock = appClock();
      clock.setSpeed(speed);
      // Three years of playback: coarser frames (16–65 ms) keep the run quick without skipping any crossing.
      const seen = playUntil(clock, end, 11 + speed * 4, undefined, frames(11 + speed * 4, 16, 50));
      let lastShown = -Infinity;
      const order: string[] = [];
      for (const frame of seen) {
        if (!frame.toast) continue;
        const when = noticeTime(frame.toast);
        // Never a future event, never a stale one, never an old one after a newer one.
        expect(when, frame.toast.id).toBeLessThanOrEqual(frame.at);
        expect(frame.at - when, `${frame.toast.id} at ${new Date(frame.at).toISOString()}`).toBeLessThanOrEqual(FRESH);
        expect(when).toBeGreaterThanOrEqual(lastShown);
        lastShown = when;
        if (order[order.length - 1] !== frame.toast.id) order.push(frame.toast.id);
        // Coalesced events share the notice's date.
        for (const other of frame.also) expect(noticeTime(other)).toBe(when);
      }
      // Each notice appears once per play-through: no duplicate after it has gone.
      expect(new Set(order).size).toBe(order.length);
      // The backlog is bounded by what happened in the freshness window, never the whole history.
      const windowMax = Math.max(...FOUNDRY_LEDGER.map(event => notifiable(noticeTime(event) - FRESH, noticeTime(event)).length));
      expect(Math.max(...seen.map(frame => frame.queued))).toBeLessThanOrEqual(windowMax);
      // After the last announcement has aged out, nothing historical appears as new.
      for (const frame of seen.filter(item => item.at > lastNotice + FRESH)) expect(frame.toast).toBeNull();
      for (const frame of seen) expect(frame.toast && isPlanned(frame.toast)).toBeFalsy();
    }, testTimeout(60_000));
  }

  it("still raises every reported milestone at the slower speeds", () => {
    const all = notifiable(start - 1, end).map(event => event.id);
    for (const speed of [0.5, 1] as const) {
      const clock = appClock();
      clock.setSpeed(speed);
      const seen = playUntil(clock, lastNotice + FRESH, 3, undefined, frames(3, 16, 50));
      const raised = new Set(seen.flatMap(frame => [frame.toast?.id, ...frame.also.map(event => event.id)]));
      expect(all.filter(id => !raised.has(id)), `${speed}×`).toEqual([]);
    }
  }, testTimeout(60_000));

  it("announces the Nolan Creek report when playback crosses October 26", () => {
    const clock = appClock();
    clock.seek(dayTime("2026-10-25"));
    const seen = playUntil(clock, dayTime("2026-10-26") + DAY_MS / 2);
    const event = FOUNDRY_LEDGER.find(item => item.id === "nolan-creek-bulk-sample")!;
    expect(event).toMatchObject({ when: { kind: "day", date: "2026-10-26" }, sourceId: "nolan", evidence: "company-disclosure", milestone: true, effects: [{ kind: "facility", facility: "nolan-creek", status: "bulk-sampling" }] });
    expect(event.detail).toContain("Arrival is unconfirmed.");
    expect(seen.some(frame => frame.toast?.id === event.id)).toBe(true);
  });

  it("coalesces milestones reported for the same day into one notice", () => {
    const clock = appClock();
    clock.seek(dayTime("2026-09-29"));
    const seen = playUntil(clock, dayTime("2026-09-30") + DAY_MS / 2);
    const notice = seen[seen.length - 1];
    const sameDay = notifiable(dayTime("2026-09-29"), dayTime("2026-09-30"));
    expect(sameDay.length).toBeGreaterThan(1);
    expect(notice.toast?.id).toBe(sameDay[0].id);
    expect(notice.also.map(event => event.id)).toEqual(sameDay.slice(1).map(event => event.id));
    expect(notice.queued).toBe(sameDay.length);
  });

  it("drops a notice once its date is more than the freshness window behind, whatever the elapsed time", () => {
    const clock = appClock();
    clock.seek(dayTime("2026-08-24"));
    clock.setSpeed(4);
    playUntil(clock, dayTime("2026-08-26"));
    expect(clock.getSnapshot().toast?.id).toBe("stibnite-haul");
    // Pausing for any length of time neither expires it nor duplicates it.
    clock.pause();
    for (let i = 0; i < 50; i++) clock.step(1000);
    expect(clock.getSnapshot().toast?.id).toBe("stibnite-haul");
    clock.play();
    clock.pause();
    clock.play();
    const seen = playUntil(clock, dayTime("2026-09-29"));
    expect(seen.filter(frame => frame.toast?.id === "stibnite-haul").every(frame => frame.at - dayTime("2026-08-25") <= FRESH)).toBe(true);
    expect(clock.getSnapshot().toast).toBeNull();
    expect(shown(seen).filter(id => id === "stibnite-haul")).toHaveLength(1);
  });

  it("lets a newer date replace a notice once it has been read, and caps any notice at its lifetime", () => {
    const clock = appClock();
    clock.seek(dayTime("2026-06-29"));
    clock.setSpeed(4);
    let firstUp = 0, replaced = false;
    const seen = playUntil(clock, dayTime("2026-07-12"), 5, frame => { if (frame.toast?.id === "dla-1-2-delivered") firstUp++; else if (firstUp && frame.toast) replaced = true; });
    expect(replaced).toBe(true);
    expect(shown(seen)).toEqual(["dla-1-2-delivered", "radersburg-wet"]);
    // At 1× a lone notice leaves after its lifetime even though its date is still fresh.
    const slow = appClock();
    slow.seek(dayTime("2026-07-06"));
    slow.play();
    let up = 0;
    while (slow.getSnapshot().toast?.id !== "radersburg-wet") slow.step(16);
    while (slow.getSnapshot().toast?.id === "radersburg-wet") { slow.step(16); up += 16; }
    expect(up).toBeGreaterThanOrEqual(NOTICE.maxMs - 16);
    expect(up).toBeLessThanOrEqual(NOTICE.maxMs + 16);
    expect(slow.at - dayTime("2026-07-07")).toBeLessThan(FRESH);
  });

  it("keeps order and freshness when the speed changes mid-burst", () => {
    const clock = appClock();
    clock.seek(dayTime("2026-06-20"));
    const speeds = [1, 4, 0.5, 2, 4, 1];
    let lastShown = -Infinity, frame = 0;
    clock.play();
    const next = frames(19);
    while (clock.at < dayTime("2026-10-31")) {
      if (frame++ % 90 === 0) clock.setSpeed(speeds[(frame / 90 | 0) % speeds.length]);
      clock.step(next());
      const { toast, at } = clock.getSnapshot();
      if (!toast) continue;
      expect(at - noticeTime(toast)).toBeLessThanOrEqual(FRESH);
      expect(noticeTime(toast)).toBeGreaterThanOrEqual(lastShown);
      lastShown = noticeTime(toast);
    }
  });

  it("clears notices on seek, restart and rewind, and never leaves a future event up", () => {
    const clock = appClock();
    clock.seek(dayTime("2026-09-25"));
    playUntil(clock, dayTime("2026-10-01"));
    expect(clock.getSnapshot().toast).not.toBeNull();
    // Rewind to before every one of them.
    clock.seek(dayTime("2026-06-01"));
    expect(clock.getSnapshot()).toMatchObject({ toast: null, toastAlso: [], queued: 0, playing: false });
    const replay = playUntil(clock, dayTime("2026-07-01"));
    for (const frame of replay) if (frame.toast) expect(noticeTime(frame.toast)).toBeLessThanOrEqual(frame.at);
    // Restart from the top.
    clock.seek(clock.start);
    expect(clock.getSnapshot()).toMatchObject({ toast: null, queued: 0 });
    // Scrubbing forward past a burst raises nothing for the dates skipped over.
    clock.seek(dayTime("2026-10-02"));
    expect(clock.getSnapshot()).toMatchObject({ toast: null, queued: 0 });
  });

  it("shows a milestone picked on the timeline on its own, even an old or planned one", () => {
    const clock = appClock();
    clock.setSpeed(4);
    playUntil(clock, dayTime("2027-03-01"));
    const pick = FOUNDRY_LEDGER.find(event => event.id === "bolivia-on-water")!;
    clock.seekMilestone(pick);
    expect(clock.getSnapshot()).toMatchObject({ toast: pick, toastAlso: [], queued: 1, playing: false, at: noticeTime(pick) });
    const target = FOUNDRY_LEDGER.find(event => event.id === "bolivia-test-cargo")!;
    clock.seekMilestone(target);
    expect(clock.getSnapshot().toast).toBe(target);
    // Played on from a picked milestone, the notice ages out like any other.
    const seen = playUntil(clock, noticeTime(target) + 40 * DAY_MS);
    expect(seen[seen.length - 1].toast).toBeNull();
  });
});
