import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { FOUNDRY_LEDGER, FOUNDRY_RANGE } from "../../../shared/data/foundryLedger";
import { DAY_MS, dayTime } from "../../operations/production/model";
import { FoundryClock } from "../../operations/playback/clock/playback";
import { FOUNDRY_PACING } from "../../operations/production/capacity/pacing";

export function useFoundryPlayback(host: RefObject<HTMLElement | null>, ready: boolean, reduced: boolean) {
  const [clock] = useState(() => {
    const start = dayTime(FOUNDRY_RANGE.start), end = dayTime(FOUNDRY_RANGE.end);
    // The original pace, 20 s per month at 1×, held over the longer range; V16 pacing on top.
    return new FoundryClock(start, end, FOUNDRY_LEDGER, (end - start) / (30.4375 * DAY_MS) * 20_000, FOUNDRY_PACING);
  });
  const snapshot = useSyncExternalStore(clock.subscribe, clock.getSnapshot);
  useEffect(() => {
    let frame = 0;
    let last: number | null = null;
    let intersecting = true;
    const tick = (now: number) => {
      frame = 0;
      if (document.hidden || !intersecting || !clock.getSnapshot().playing) return;
      if (last !== null) clock.step(now - last);
      last = now;
      if (clock.getSnapshot().playing) frame = requestAnimationFrame(tick);
    };
    const reconcile = () => {
      const active = !document.hidden && intersecting;
      clock.setActive(active);
      if (!active || !clock.getSnapshot().playing) {
        cancelAnimationFrame(frame); frame = 0; last = null;
      } else if (!frame) { last = null; frame = requestAnimationFrame(tick); }
    };
    const unsubscribe = clock.subscribe(reconcile);
    document.addEventListener("visibilitychange", reconcile);
    const observer = new IntersectionObserver(entries => {
      intersecting = entries[entries.length - 1]?.isIntersecting ?? false;
      reconcile();
    });
    if (host.current) observer.observe(host.current);
    reconcile();
    return () => { unsubscribe(); observer.disconnect(); document.removeEventListener("visibilitychange", reconcile); cancelAnimationFrame(frame); };
  }, [clock, host]);
  useEffect(() => { if (ready && !reduced) clock.play(); }, [ready, clock]); // preference handled separately below
  useEffect(() => { if (reduced) clock.pause(); }, [reduced, clock]);
  return { clock, snapshot };
}
