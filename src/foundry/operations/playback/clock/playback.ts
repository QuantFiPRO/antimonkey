import { DAY_MS, crossedEvents, isPlanned, noticeTime } from "../../production/model";
import { Pacing } from "../../production/capacity/pacing";
import type { HistoricalEvent } from "../../types";

export interface PlaybackSnapshot {
  at: number;
  playing: boolean;
  speed: number;
  active: boolean;
  revision: number;
  toast: HistoricalEvent | null;
  /** Other milestones reported for the toast's own day, raised in the same notice. */
  toastAlso: readonly HistoricalEvent[];
  /** Milestones the notice system holds: the one on screen, its same-day companions and any still to show. */
  queued: number;
}
/**
 * How long a milestone notice may stay up. Both clocks count: real watching time, so a
 * notice is readable and then leaves, and historical time, so a notice never outlives the
 * date it announces. At 4× a month passes in about five seconds; a notice waiting its turn
 * behind others would otherwise surface months after its milestone.
 */
export const NOTICE = {
  /** Longest a notice stays up while playing, in real milliseconds. */
  maxMs: 5200,
  /** Shortest time a notice is up before a newer date may replace it. */
  minMs: 1600,
  /** Historical days after its date that a notice may still be shown. Older ones are dropped unseen; the timeline keeps them. */
  freshDays: 21,
  /**
   * V16: the notice of a featured window (the slowed DoD visit week) explains what is being drawn, so
   * it stays up while the playhead is inside that window, up to this long, unless dismissed.
   */
  featuredMaxMs: 30_000,
} as const;
const FRESH_MS = NOTICE.freshDays * DAY_MS;
const NONE: readonly HistoricalEvent[] = Object.freeze([]);
/** One milestone date: its first event, the others reported that day, and how long it has been up. */
interface Notice { readonly at: number; readonly events: readonly HistoricalEvent[]; readonly also: readonly HistoricalEvent[]; shownMs: number }
const notice = (events: readonly HistoricalEvent[]): Notice => ({ at: noticeTime(events[0]), events, also: events.length > 1 ? events.slice(1) : NONE, shownMs: 0 });

/** The RAF adapter owns time; the clock is injectable/testable and owns no business state. */
export class FoundryClock {
  private snapshot: PlaybackSnapshot;
  private listeners = new Set<() => void>();
  /** The notice on screen, if any. */
  private current: Notice | null = null;
  /** Dates crossed during playback and not yet shown, oldest first. */
  private pending: Notice[] = [];
  private publishElapsed = 0;
  private time: number;
  /**
   * `durationMs` is the playback length at 1× and the normal pace; `pacing` (V16) speeds quiet
   * stretches up and slows featured windows down on top of the reader's chosen speed.
   */
  constructor(readonly start: number, readonly end: number, private ledger: readonly HistoricalEvent[], private durationMs = 180_000, readonly pacing: Pacing = new Pacing()) {
    this.time = start;
    this.snapshot = { at: start, playing: false, speed: 1, active: true, revision: 0, toast: null, toastAlso: NONE, queued: 0 };
  }
  get at() { return this.time; }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(patch: Partial<PlaybackSnapshot> = {}) {
    this.snapshot = {
      ...this.snapshot, ...patch, at: this.time,
      toast: this.current?.events[0] ?? null, toastAlso: this.current?.also ?? NONE,
      queued: (this.current?.events.length ?? 0) + this.pending.reduce((sum, item) => sum + item.events.length, 0),
    };
    this.listeners.forEach(listener => listener());
    this.publishElapsed = 0;
  }
  private clearNotices() { this.current = null; this.pending = []; }
  private fresh(item: Notice) { return this.time - item.at <= FRESH_MS; }
  /** Real milliseconds a notice could still be up before its date goes stale, at the current speed and pacing. */
  private readableMs(item: Notice) {
    const stale = item.at + FRESH_MS;
    if (stale <= this.time) return 0;
    return this.pacing.units(this.time, stale) * this.durationMs / this.snapshot.speed / (this.end - this.start);
  }
  /** Oldest date first; one that could no longer be read before going stale gives way to a newer one. */
  private promote() {
    this.pending = this.pending.filter(item => this.fresh(item));
    while (!this.current && this.pending.length) {
      const next = this.pending.shift()!;
      if (this.pending.length && this.readableMs(next) < NOTICE.minMs) continue;
      this.current = { ...next, shownMs: 0 };
    }
  }
  setActive(active: boolean) { if (active !== this.snapshot.active) this.publish({ active }); }
  setSpeed(speed: number) {
    if (![0.5, 1, 2, 4].includes(speed)) throw new Error("Unsupported playback speed");
    this.publish({ speed });
  }
  play() {
    if (this.time >= this.end) this.seek(this.start);
    // Milestones dated on the first day (V16: August 15, 2024) are announced as history starts playing.
    if (this.time === this.start && !this.current) {
      const opening = this.ledger.filter(event => event.milestone && !event.quiet && !isPlanned(event) && noticeTime(event) === this.start);
      if (opening.length) this.current = notice(opening);
    }
    this.publish({ playing: true });
  }
  pause() { this.publish({ playing: false }); }
  /** A jump clears every notice: nothing crossed by scrubbing is announced, and nothing after the new date stays up. */
  seek(at: number) {
    if (!Number.isFinite(at)) return;
    this.time = Math.min(this.end, Math.max(this.start, at));
    this.clearNotices();
    this.publish({ playing: false, revision: this.snapshot.revision + 1 });
  }
  /** A milestone picked on the timeline: the playhead goes to it (its notice time) and it alone is shown, old or planned. */
  seekMilestone(event: HistoricalEvent) {
    this.seek(noticeTime(event));
    this.current = notice([event]);
    this.publish();
  }
  dismissToast() { this.current = null; this.promote(); this.publish(); }
  step(deltaMs: number) {
    if (!this.snapshot.playing || !this.snapshot.active || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
    const previous = this.time, shown = this.current, waiting = this.pending.length;
    this.time = Math.min(this.end, this.pacing.advance(previous, deltaMs * this.snapshot.speed * (this.end - this.start) / this.durationMs));
    // The notice on screen was up for this frame. It leaves at the end of its lifetime or once its date goes stale.
    if (this.current) {
      this.current.shownMs += deltaMs;
      const featured = this.pacing.featured(this.time)?.eventId === this.current.events[0].id;
      if (this.current.shownMs >= (featured ? NOTICE.featuredMaxMs : NOTICE.maxMs) || !this.fresh(this.current)) this.current = null;
    }
    // Newly crossed milestones, one notice per date.
    const crossed = crossedEvents(previous, this.time, this.ledger);
    for (let i = 0; i < crossed.length;) {
      const day = noticeTime(crossed[i]);
      let j = i + 1;
      while (j < crossed.length && noticeTime(crossed[j]) === day) j++;
      this.pending.push(notice(crossed.slice(i, j)));
      i = j;
    }
    // A newer date replaces a notice that has been up long enough to read.
    if (this.current && this.current.shownMs >= NOTICE.minMs && this.pending.some(item => this.fresh(item))) this.current = null;
    this.promote();
    this.publishElapsed += deltaMs;
    if (this.current !== shown || this.pending.length !== waiting || this.publishElapsed >= 100 || this.time >= this.end) {
      this.publish({ playing: this.time < this.end });
    }
  }
}
