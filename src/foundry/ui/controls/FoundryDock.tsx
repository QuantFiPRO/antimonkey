import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ChevronDown, ChevronUp, History, Pause, Play } from "lucide-react";
import { FOUNDRY_LEDGER, REPORTED_THROUGH } from "../../../shared/data/foundryLedger";
import { dateBounds, dateLabel, formatDay, isPlanned, noticeTime } from "../../operations/production/model";
import { compactDateLabel, eventCategory, evidenceLabel, isImprecise, plannedLabel } from "../status/readouts/copy";
import { FOUNDRY_PACING, type Pacing } from "../../operations/production/capacity/pacing";
import type { FoundryClock, PlaybackSnapshot } from "../../operations/playback/clock/playback";
import type { HistoricalEvent } from "../../operations/types";
const milestones = FOUNDRY_LEDGER.filter(event => event.milestone);
const SPEEDS = [0.5, 1, 2, 4] as const;
/** The speed after this one, wrapping from 4× back to 0.5×. */
export function nextSpeed(speed: number): number {
  return SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
}
/** Back/forward step: a fixed interval of SIMULATED historical time, not playback seconds. */
export const SEEK_DAYS = 14;
export const SEEK_MS = SEEK_DAYS * 86_400_000;
/** Clamp a stepped seek into the playback range (the clock clamps too; tests use this). */
export function steppedTime(at: number, direction: -1 | 1, start: number, end: number): number {
  return Math.min(end, Math.max(start, at + direction * SEEK_MS));
}
const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
/**
 * The playback date as the dock shows it. Inside a featured window (the DoD visit week, which the
 * source dates only as "last week") it names the window, never a day the record does not give.
 */
export function playbackDateLabel(at: number, pacing: Pacing = FOUNDRY_PACING): string {
  const featured = pacing.featured(at), event = featured && FOUNDRY_LEDGER.find(item => item.id === featured.eventId);
  return event ? compactDateLabel(event.when) : formatDay(at);
}

export interface TimelineTick { at: number; label: string | null; year: boolean }
/** Width of a tick label in px: 8.5 px uppercase with 0.08 em tracking, plus its 3 px inset and rule. */
export const tickLabelWidth = (label: string) => label.length * 6.1 + 6;
const LABEL_GAP = 8;
/**
 * Quarter ticks across the playback range. Every tick keeps its rule; labels appear only where
 * they fit, so no two ever touch or overflow the end. Years come first ("2026"), then the
 * opening month ("Apr 2025", or just "2025" where that is all that fits), then quarter months,
 * and a month is only named inside a year that is. Without a measured width every quarter is
 * labelled.
 */
export function timelineTicks(start: number, end: number, width = Infinity): TimelineTick[] {
  const ticks: (TimelineTick & { texts: string[]; x: number; calendarYear: number })[] = [];
  // A start between quarter months (V16: August 15, 2024) still opens the track with its month.
  const first = new Date(start);
  if (first.getUTCDate() !== 1 || first.getUTCMonth() % 3) ticks.push({ at: start, label: null, year: true, calendarYear: first.getUTCFullYear(), x: 0, texts: [`${MONTH.format(start)} ${first.getUTCFullYear()}`, String(first.getUTCFullYear())] });
  for (let year = new Date(start).getUTCFullYear(); year <= new Date(end).getUTCFullYear(); year++) {
    for (const month of [0, 3, 6, 9]) {
      const at = Date.UTC(year, month, 1);
      if (at < start || at > end) continue;
      const opening = at === start;
      ticks.push({ at, label: null, year: month === 0 || opening, calendarYear: year, x: (at - start) / (end - start) * width,
        texts: opening && month !== 0 ? [`${MONTH.format(at)} ${year}`, String(year)] : [month === 0 ? String(year) : MONTH.format(at)] });
    }
  }
  if (!Number.isFinite(width)) return ticks.map(({ at, texts, year }) => ({ at, year, label: texts[0] }));
  const placed: { from: number; to: number }[] = [];
  const place = (tick: (typeof ticks)[number]) => {
    for (const text of tick.texts) {
      const from = tick.x, to = tick.x + tickLabelWidth(text);
      if (to <= width && placed.every(other => to + LABEL_GAP <= other.from || from >= other.to + LABEL_GAP)) { tick.label = text; placed.push({ from, to }); return; }
    }
  };
  const isOpening = (tick: (typeof ticks)[number]) => tick.at === start;
  for (const tick of ticks) if (tick.year && !isOpening(tick)) place(tick);
  for (const tick of ticks) if (isOpening(tick)) place(tick);
  const namedYears = new Set(ticks.filter(tick => tick.year && tick.label).map(tick => tick.calendarYear));
  for (const tick of ticks) if (!tick.year && namedYears.has(tick.calendarYear)) place(tick);
  return ticks.map(({ at, label, year }) => ({ at, label, year }));
}
/** The live width of an element (ResizeObserver), 0 until measured. */
function useWidth(element: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = element.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => setWidth(previous => (Math.abs(previous - node.clientWidth) < .5 ? previous : node.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [element]);
  return width;
}
function PlaybackIcon({ pause }: { pause: boolean }) {
  return pause ? <Pause size={16} strokeWidth={0} fill="currentColor" aria-hidden="true" /> : <Play size={16} strokeWidth={0} fill="currentColor" aria-hidden="true" style={{ marginLeft: 2 }} />;
}
/**
 * Skip back / skip forward: the media-player glyph for a fixed jump, a circling arrow around
 * the size of the step (14 days of history).
 */
export function SkipIcon({ direction }: { direction: -1 | 1 }) {
  const back = direction < 0;
  return <svg className="foundry-skip-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
    <path d={back ? "M5.2 7.6A8 8 0 1 1 4 12" : "M18.8 7.6A8 8 0 1 0 20 12"} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d={back ? "M5.4 3.9v3.9h3.9" : "M18.6 3.9v3.9h-3.9"} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <text x="12" y="12.4" textAnchor="middle" dominantBaseline="middle" fontSize="7.4" fontWeight="700" fill="currentColor">{SEEK_DAYS}</text>
  </svg>;
}
function Marker({ event, clock, onHover }: { event: HistoricalEvent; clock: FoundryClock; onHover: (event: HistoricalEvent | null) => void }) {
  const [start, end] = dateBounds(event.when), span = clock.end - clock.start;
  const from = (start - clock.start) / span * 100, to = (end - clock.start) / span * 100, left = (noticeTime(event) - clock.start) / span * 100;
  const category = eventCategory(event), imprecise = isImprecise(event), planned = isPlanned(event);
  return <>
    {imprecise && <span className={`foundry-span is-${category}${planned ? " is-planned" : ""}`} style={{ left: `${from}%`, width: `${Math.max(0.6, to - from)}%` }} aria-hidden="true" />}
    <button type="button" className={`foundry-marker is-${category}${imprecise ? " is-uncertain" : ""}${planned ? " is-planned" : ""}`} style={{ left: `clamp(5px, ${left}%, calc(100% - 5px))` } as CSSProperties}
      aria-label={`${planned ? `${plannedLabel(event)}: ` : ""}${event.title}, ${dateLabel(event.when)}${imprecise ? (event.notice === "start" ? ", placed at the start of the window" : ", placed at the end of the window") : ""}`}
      onClick={() => clock.seekMilestone(event)} onPointerEnter={() => onHover(event)} onPointerLeave={() => onHover(null)} onFocus={() => onHover(event)} onBlur={() => onHover(null)} />
  </>;
}
export function Timeline({ clock, snapshot }: { clock: FoundryClock; snapshot: PlaybackSnapshot }) {
  const [hovered, setHovered] = useState<HistoricalEvent | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const width = useWidth(host);
  // Labels depend only on the range and the measured width, never on the playhead.
  const ticks = useMemo(() => timelineTicks(clock.start, clock.end, width || Infinity), [clock.start, clock.end, width]);
  const span = clock.end - clock.start, progress = (snapshot.at - clock.start) / span;
  const reported = Math.min(100, Math.max(0, (REPORTED_THROUGH - clock.start) / span * 100));
  return <div className="foundry-timeline" ref={host}>
    <div className="foundry-months" aria-hidden="true">{ticks.map(tick =>
      <span key={tick.at} className={`${tick.year ? "is-year" : ""}${tick.label ? "" : " is-quiet"}`.trim() || undefined} style={{ left: `${(tick.at - clock.start) / span * 100}%` }}>{tick.label}</span>)}</div>
    {/* Everything right of the last reported day is planned or assumed, and says so. */}
    {reported < 100 && <div className="foundry-forecast-zone" style={{ left: `${reported}%` }} aria-hidden="true" />}
    <div className="foundry-track">
      <div className="foundry-track-fill" style={{ width: `${progress * 100}%` }} />
      <input type="range" min={clock.start} max={clock.end} step={86_400_000} value={snapshot.at} aria-label="Historical date" aria-valuetext={playbackDateLabel(snapshot.at, clock.pacing)} onChange={event => clock.seek(Number(event.target.value))} />
    </div>
    <div className="foundry-markers">{milestones.map(event => <Marker key={event.id} event={event} clock={clock} onHover={setHovered} />)}</div>
    {hovered && <div className="foundry-marker-tooltip" role="tooltip"
      style={{ left: `clamp(110px, ${(noticeTime(hovered) - clock.start) / span * 100}%, calc(100% - 110px))` }}>
      <strong>{hovered.title}</strong><span>{dateLabel(hovered.when)}</span><span>{evidenceLabel(hovered.evidence)}</span>
    </div>}
  </div>;
}
/** Whether the reader minimized the media controls. They are up until that happens. */
const CONTROLS_MINIMIZED_KEY = "antimonkey:foundry:controlsMinimized";
export function readControlsMinimized(): boolean {
  try { return window.localStorage.getItem(CONTROLS_MINIMIZED_KEY) === "1"; } catch { /* Expected fallback: Show the controls if the saved preference is unavailable. */ return false; }
}
export function writeControlsMinimized(minimized: boolean) {
  try { window.localStorage.setItem(CONTROLS_MINIMIZED_KEY, minimized ? "1" : "0"); } catch { /* Expected fallback: Keep the choice for this session if localStorage is disabled. */ }
}
function ChevronIcon({ up }: { up: boolean }) {
  return up ? <ChevronUp size={14} strokeWidth={2} aria-hidden="true" /> : <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />;
}
/** The controls folded down to play/pause, the date and a way back; never hidden by a timer. */
export function MinimizedPlayback({ clock, snapshot, ready, onRestore, status }: { clock: FoundryClock; snapshot: PlaybackSnapshot; ready: boolean; onRestore: () => void; status?: ReactNode }) {
  const { at, playing } = snapshot;
  return <div className="foundry-controls foundry-mini" role="group" aria-label="Playback (minimized)">
    <div className="foundry-transport">
      <button type="button" className="foundry-play" onClick={() => (playing ? clock.pause() : clock.play())} aria-label={playing ? "Pause history" : "Play history"} disabled={!ready}><PlaybackIcon pause={playing} /></button>
    </div>
    <strong>{playbackDateLabel(at, clock.pacing)}</strong>
    {at > REPORTED_THROUGH && <small className="foundry-mini-forecast">Forecast</small>}
    <button type="button" className="foundry-mini-restore" onClick={onRestore} aria-label="Show playback controls" title="Show playback controls"><ChevronIcon up /></button>
    {status && <div className="foundry-dock-status">{status}</div>}
  </div>;
}
/** BACK | PLAY/PAUSE | FORWARD | DATE | RESET | TIMELINE | speed | minimize. Phones regrid the same parts (foundry-responsive.css). */
export function PlaybackBar({ clock, snapshot, ready, reduced, onMinimize, status }: { clock: FoundryClock; snapshot: PlaybackSnapshot; ready: boolean; reduced: boolean; onMinimize: () => void; status?: ReactNode }) {
  const { at, playing, speed } = snapshot;
  const back = `Back ${SEEK_DAYS} days of history`, forward = `Forward ${SEEK_DAYS} days of history`;
  // A skip keeps playing if history was playing, like any media transport.
  const skip = (direction: -1 | 1) => { clock.seek(steppedTime(at, direction, clock.start, clock.end)); if (playing) clock.play(); };
  return <div className="foundry-playbar">
    <div className="foundry-transport">
      <button type="button" className="foundry-step" onClick={() => skip(-1)} aria-label={back} title={`Back ${SEEK_DAYS} days (←)`} disabled={!ready || at <= clock.start}><SkipIcon direction={-1} /></button>
      <button type="button" className="foundry-play" onClick={() => (playing ? clock.pause() : clock.play())} aria-label={playing ? "Pause history" : "Play history"} title={playing ? "Pause (Space)" : "Play (Space)"} disabled={!ready}><PlaybackIcon pause={playing} /></button>
      <button type="button" className="foundry-step" onClick={() => skip(1)} aria-label={forward} title={`Forward ${SEEK_DAYS} days (→)`} disabled={!ready || at >= clock.end}><SkipIcon direction={1} /></button>
    </div>
    <div className="foundry-date"><strong>{playbackDateLabel(at, clock.pacing)}</strong><small className={at > REPORTED_THROUGH ? "is-forecast" : undefined}>{at > REPORTED_THROUGH ? "Forecast" : playing ? "Playing" : "Paused"}</small></div>
    <span className="foundry-rule" aria-hidden="true" />
    <button type="button" className="foundry-restart" onClick={() => { clock.seek(clock.start); if (!reduced) clock.play(); }} aria-label={`Restart history from ${formatDay(clock.start)}`} title={`Restart from ${formatDay(clock.start)}`}><History size={15} strokeWidth={1.8} aria-hidden="true" /></button>
    {status && <div className="foundry-dock-status">{status}</div>}
    <Timeline clock={clock} snapshot={snapshot} />
    <span className="foundry-rule" aria-hidden="true" />
    <div className="foundry-speed" role="radiogroup" aria-label="Playback speed">
      {SPEEDS.map(value => <button key={value} type="button" role="radio" aria-checked={speed === value} onClick={() => clock.setSpeed(value)}>{value}×</button>)}
    </div>
    {/* Phones: the same four speeds as one button that steps through them. */}
    <button type="button" className="foundry-speed-cycle" onClick={() => clock.setSpeed(nextSpeed(speed))} aria-label={`Playback speed ${speed}×, change to ${nextSpeed(speed)}×`}>{speed}×</button>
    <button type="button" className="foundry-minimize" onClick={onMinimize} aria-label="Minimize playback controls" title="Minimize playback controls"><ChevronIcon up={false} /></button>
  </div>;
}
