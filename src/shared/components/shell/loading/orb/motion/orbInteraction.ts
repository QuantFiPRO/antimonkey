/** Smooth phase integration for the page orb's click boost.
 * Changing thinking-orbs' `speed` prop restarts its loop with absolute time and
 * jumps phase. Keep the speed fixed and integrate only the extra speed here.
 */
export const ORB_BOOST_MS = 1000;
const RISE = .18, HOLD = .18, FALL = .64, PEAK = 2.3;
const smooth = (u: number) => u * u * (3 - 2 * u);
const area = (u: number) => u ** 3 - u ** 4 / 2;

export function isolateOrbKey(event: { key: string; repeat: boolean; stopPropagation(): void; preventDefault(): void }) {
  if (event.key === "Enter" || event.key === " ") {
    event.stopPropagation();
    if (event.repeat) event.preventDefault();
  }
}

/**
 * The boost's phase maths alone: no timers, no DOM. The main-thread fallback
 * (`OrbInteraction`) and the page orb's worker (`orbWorkerLoop`) share it, so
 * both draw the same envelope.
 */
export class OrbPhase {
  private started = -Infinity;
  private initial = 1;
  private extra = 0;
  private reduced = false;
  constructor(private baseSpeed: number) {}

  private envelope(now: number) {
    const elapsed = Math.max(0, now - this.started);
    if (!Number.isFinite(elapsed)) return { speed: 1, area: 0 };
    const rise = Math.min(1, elapsed / RISE);
    let integral = (this.initial - 1) * Math.min(elapsed, RISE) + (PEAK - this.initial) * RISE * area(rise);
    if (elapsed < RISE) return { speed: this.initial + (PEAK - this.initial) * smooth(rise), area: integral };
    integral += (PEAK - 1) * Math.min(HOLD, elapsed - RISE);
    if (elapsed < RISE + HOLD) return { speed: PEAK, area: integral };
    const fall = Math.min(1, (elapsed - RISE - HOLD) / FALL);
    integral += (PEAK - 1) * FALL * (fall - area(fall));
    return { speed: 1 + (PEAK - 1) * (1 - smooth(fall)), area: integral };
  }

  /** `time` is the library's scaled clock: seconds × base speed. */
  frameTime(time: number) {
    return this.reduced ? time : time + this.baseSpeed * (this.extra + this.envelope(time / this.baseSpeed).area);
  }
  /** Start (or retrigger) a boost at `now` seconds; returns false when motion is reduced. */
  activate(now: number) {
    if (this.reduced) return false;
    const previous = this.envelope(now);
    this.extra += previous.area;
    this.initial = previous.speed;
    this.started = now;
    return true;
  }
  setReduced(reduced: boolean) { this.reduced = reduced; }
  get isReduced() { return this.reduced; }
}

/** The CSS half of a boost: `showBoost(true)` now, `showBoost(false)` after ORB_BOOST_MS, one timer. */
export class OrbBoostFlag {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private reduced = false;
  constructor(private showBoost: (active: boolean) => void) {}
  activate() {
    if (this.reduced) return false;
    clearTimeout(this.timer);
    this.showBoost(true);
    this.timer = setTimeout(() => { this.timer = undefined; this.showBoost(false); }, ORB_BOOST_MS);
    return true;
  }
  setReduced(reduced: boolean) {
    this.reduced = reduced;
    if (reduced) this.dispose();
  }
  dispose() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.showBoost(false);
  }
}

/** Main-thread interaction for the library-driven orb: phase plus CSS flag. */
export class OrbInteraction {
  private phase: OrbPhase;
  private flag: OrbBoostFlag;
  constructor(baseSpeed: number, showBoost: (active: boolean) => void) {
    this.phase = new OrbPhase(baseSpeed);
    this.flag = new OrbBoostFlag(showBoost);
  }
  frameTime(time: number) { return this.phase.frameTime(time); }
  activate(now: number) {
    if (this.phase.activate(now)) this.flag.activate();
  }
  setReduced(reduced: boolean) {
    this.phase.setReduced(reduced);
    this.flag.setReduced(reduced);
  }
  dispose() { this.flag.dispose(); }
}
