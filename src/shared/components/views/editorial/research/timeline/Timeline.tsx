import { useEffect,useLayoutEffect,useMemo,useRef,useState } from "react";
import { buildTimelineEntries } from "../../../../../data/editorial/timeline/timelineSources";
import type { TranscriptRecord } from "../../../../../support/model/types";
import { usePageData } from "../../../../../support/pageData/PageDataContext";
import { TranscriptModal } from "../transcripts/reader/TranscriptModal";
import {
chooseTodayLabelOffset,
estimateEventCardWidth,
eventCardWidthLimits,
layoutTimeline,
localDayKey,
openingScrollTop,
placeEventCardOffsets,
timelineFrame,
timelineGeometry,
type TimelineLoadState,
type TimelineRow,
} from "../../../../../utils/features/editorial/timeline/layout/timelineLayout";
import { UsacLockup } from "../../../../shell/navigation/branding/UsacLockup";
import { PageLoader } from "../../../../shell/loading/orb/LoadingOrb";
import { TodayMarker,EventCard, LINE_Y, ROW_H, TRACK } from "./TimelineMarkers";

/**
 * TIMELINE — the dp.gg UAMY timeline as one serpentine track: each row turns
 * down the edge it runs toward. Cards stand above the
 * track on three staggered heights; what is behind today is dimmed, what is
 * ahead runs red, and the TODAY marker sits where today falls between the
 * two events around it.
 *
 * Catalysts and transcripts enter through separate sources. The public and
 * desktop editions supply their own transcript provider.
 */

/** Today as a calendar day, rolling over at midnight while the page is open. */
function useTodayKey(): string {
  const [key, setKey] = useState(() => localDayKey());
  useEffect(() => {
    const id = window.setInterval(() => setKey(localDayKey()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return key;
}

interface Segment {
  from: number;
  to: number;
  past: boolean;
}

/** The row's stretch of track, split where today falls on it. */
function trackSegments(row: TimelineRow, todayRow: number, todayX: number, width: number): Segment[] {
  if (row.index < todayRow) return [{ from: 0, to: width, past: true }];
  if (row.index > todayRow) return [{ from: 0, to: width, past: false }];
  return row.reversed
    ? [
        { from: 0, to: todayX, past: false },
        { from: todayX, to: width, past: true },
      ]
    : [
        { from: 0, to: todayX, past: true },
        { from: todayX, to: width, past: false },
      ];
}

export function Timeline() {
  const data = usePageData();
  const [transcripts, setTranscripts] = useState<TranscriptRecord[]>([]);
  const [transcriptsState, setTranscriptsState] = useState<TimelineLoadState>("loading");
  const [selected, setSelected] = useState<TranscriptRecord | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const initiallyScrolled = useRef(false);
  const todayRowRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const today = useTodayKey();
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    data.transcripts(controller.signal).then(records => {
      if (active) { setTranscripts(records); setTranscriptsState("ready"); }
    }, () => { if (active) setTranscriptsState("failed"); });
    return () => { active = false; controller.abort(); };
  }, [data]);
  const { entries, undated } = useMemo(() => buildTimelineEntries(transcripts), [transcripts]);

  // Measured before the first paint, so the ready frame is laid out at its real width.
  // The scroller's gutter is reserved (timeline.css), so its bar appearing never changes it.
  useLayoutEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.clientWidth));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { pad, perRow, spacing } = timelineGeometry(width, entries.length);
  const layout = useMemo(() => layoutTimeline(entries, today, perRow), [entries, today, perRow]);
  const frame = timelineFrame(transcriptsState, width, false);

  useLayoutEffect(() => {
    // The first drawn frame is the full history: open it with today's row in view
    // before it paints. Later resizes, refreshes and date updates never move the reader.
    if (!timelineFrame(transcriptsState, width, initiallyScrolled.current).openAtToday) return;
    const scroll = scrollRef.current;
    const todayRow = todayRowRef.current;
    if (!scroll || !todayRow) return;
    const todayTop = todayRow.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
    scroll.scrollTop = openingScrollTop({
      content: scroll.scrollHeight,
      viewport: scroll.clientHeight,
      todayTop,
      todayHeight: todayRow.offsetHeight,
    });
    initiallyScrolled.current = true;
  }, [transcriptsState, width]);

  const cardWidthLimits = eventCardWidthLimits(width, spacing, perRow, pad);
  const xOf = (column: number) => (perRow > 1 ? Math.min(width, Math.max(0, pad + column * spacing)) : width / 2);
  const cardPlacements = layout.events.map((placed) => ({
    row: placed.row,
    level: placed.level,
    anchorX: xOf(placed.column),
    width: estimateEventCardWidth(placed.event.title, cardWidthLimits.max),
  }));
  const cardOffsets = placeEventCardOffsets(cardPlacements, width, cardWidthLimits.edgeInset);

  const todayX = xOf(layout.today.column);

  const todayAnchors: number[] = [];
  const eventsByRow = new Map<number, Array<(typeof layout.events)[number]>>();
  for (const event of layout.events) {
    if (event.row === layout.today.row) todayAnchors.push(xOf(event.column));
    const rowEvents = eventsByRow.get(event.row) ?? [];
    rowEvents.push(event);
    eventsByRow.set(event.row, rowEvents);
  }
  const yearsByRow = new Map<number, Array<(typeof layout.years)[number]>>();
  for (const year of layout.years) {
    if (layout.today.row === year.row && Math.abs(xOf(year.column) - todayX) <= 72) continue;
    const rowYears = yearsByRow.get(year.row) ?? [];
    rowYears.push(year);
    yearsByRow.set(year.row, rowYears);
  }

  const todayLabelWidth = 104;
  const todayLabelOffset = chooseTodayLabelOffset(todayX, todayLabelWidth, width, todayAnchors);

  return (
    <div className="timeline-page">
      {frame.loader && <PageLoader label="Loading timeline" />}
      {transcriptsState === "failed" && <div className="timeline-load-status" role="alert">Could not load transcripts. Showing catalysts only.</div>}
      {selected && <TranscriptModal transcript={selected} onClose={() => setSelected(null)}/>}
      <div className="timeline-scroll am-edge-scroll" ref={scrollRef}>
        <div className="timeline-board" ref={boardRef} role="list" aria-label="UAMY timeline" aria-busy={frame.loader}>
          {frame.rows && <div className="timeline-brand" aria-hidden="true">
            <UsacLockup width={52} label={false} />
          </div>}
          {frame.rows &&
            layout.rows.map((row) => {
              const lastRow = row.index === layout.rows.length - 1;
              // The track turns down the edge the row runs toward.
              const connector = { top: LINE_Y, width: TRACK, height: ROW_H + TRACK };
              return (
                <div key={row.index} ref={row.index === layout.today.row ? todayRowRef : undefined} className="timeline-row" role="none" style={{ height: ROW_H }}>
                  {trackSegments(row, layout.today.row, todayX, width).map((s) =>
                    s.to > s.from ? (
                      <div
                        key={`${s.from}-${s.past}`}
                        className={`timeline-track${s.past ? " past" : ""}`}
                        style={{ left: s.from, width: s.to - s.from, top: LINE_Y, height: TRACK }}
                      />
                    ) : null,
                  )}
                  {!lastRow && (
                    <div
                      className={`timeline-connector${row.index < layout.today.row ? " past" : ""}`}
                      style={row.reversed ? { ...connector, left: 0 } : { ...connector, right: 0 }}
                    />
                  )}

                  {(yearsByRow.get(row.index) ?? []).map((y) => (
                      <div key={y.year} className="timeline-year" style={{ left: xOf(y.column), top: LINE_Y + TRACK }}>
                        <span className="timeline-year-tick" />
                        <span className="timeline-year-label">{y.year}</span>
                      </div>
                    ))}

                  {layout.today.row === row.index && (
                    <TodayMarker x={todayX} dayKey={today} labelOffset={todayLabelOffset} />
                  )}

                  {(eventsByRow.get(row.index) ?? []).map((placed) => (
                      <EventCard
                        key={placed.event.id}
                        placed={placed}
                        x={xOf(placed.column)}
                        cardOffset={cardOffsets[placed.index]}
                        widthLimits={cardWidthLimits}
                        onOpen={placed.event.transcript ? () => setSelected(placed.event.transcript!) : undefined}
                      />
                    ))}
                </div>
              );
            })}
        </div>
        {frame.rows && undated.length > 0 && <div className="timeline-undated"><span>Undated transcripts</span>
          {undated.map(transcript => <button type="button" key={transcript.id} className="timeline-card" onClick={() => setSelected(transcript)}>{transcript.title || "Transcript"}</button>)}
        </div>}
      </div>
    </div>
  );
}
