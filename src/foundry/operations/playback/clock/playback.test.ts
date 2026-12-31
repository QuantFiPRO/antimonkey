import { describe, expect, it } from "vitest";
import { FOUNDRY_LEDGER } from "../../../../shared/data/foundryLedger";
import { DAY_MS, dayTime, reconstruct } from "../../production/model";
import { FoundryClock } from "./playback";

const start = dayTime("2026-01-01"), end = dayTime("2026-09-30");
const clock = () => new FoundryClock(start, end, FOUNDRY_LEDGER);
describe("deterministic elapsed-time playback", () => {
  it("advances equally under different frame chunking", () => {
    const a = clock(), b = clock(); a.play(); b.play();
    for (let i = 0; i < 300; i++) a.step(100);
    b.step(30_000);
    expect(a.at).toBeCloseTo(b.at, 0);
    expect(reconstruct(a.at, FOUNDRY_LEDGER)).toEqual(reconstruct(b.at, FOUNDRY_LEDGER));
  });
  it("scales historical speed, stops at the endpoint and restarts", () => {
    const player = clock(); player.setSpeed(4); player.play(); player.step(180_000);
    expect(player.at).toBe(end); expect(player.getSnapshot().playing).toBe(false);
    player.play(); expect(player.at).toBe(start); expect(player.getSnapshot().playing).toBe(true);
    expect(() => player.setSpeed(8)).toThrow();
  });
  it("freezes both the date and notification lifetime when paused or hidden", () => {
    const player = clock(); player.play(); player.step(11_000);
    const snapshot = player.getSnapshot(); expect(snapshot.toast?.id).toBe("radersburg-acquired");
    player.pause(); player.step(1_000_000);
    expect(player.at).toBe(snapshot.at); expect(player.getSnapshot().toast?.id).toBe(snapshot.toast?.id);
    player.play(); player.setActive(false); player.step(1_000_000);
    expect(player.at).toBe(snapshot.at); expect(player.getSnapshot().toast?.id).toBe(snapshot.toast?.id);
  });
  it("clears seek notifications and reconstructs after backward/forward jumps", () => {
    const player = clock(); player.play(); player.step(60_000);
    player.seek(end); expect(player.getSnapshot().queued).toBe(0); expect(player.getSnapshot().playing).toBe(false);
    const final = reconstruct(player.at, FOUNDRY_LEDGER);
    player.seek(start); player.seek(end);
    expect(reconstruct(player.at, FOUNDRY_LEDGER)).toEqual(final);
    expect(player.getSnapshot().revision).toBe(3);
    player.seek(NaN); expect(player.at).toBe(end);
    player.seek(start - DAY_MS); expect(player.at).toBe(start);
  });
  it("queues overlapping milestones one at a time and expires only during playback", () => {
    const player = clock(); player.seek(dayTime("2026-06-29")); player.play(); player.step(1500);
    expect(player.getSnapshot().queued).toBeGreaterThanOrEqual(2);
    const first = player.getSnapshot().toast?.id;
    player.step(5300);
    expect(player.getSnapshot().toast?.id).not.toBe(first);
    player.dismissToast();
    const event = FOUNDRY_LEDGER.find(event => event.id === "dla-accepted")!;
    player.seekMilestone(event);
    expect(player.getSnapshot().toast?.id).toBe("dla-accepted");
    expect(player.getSnapshot().queued).toBe(1);
  });
});
