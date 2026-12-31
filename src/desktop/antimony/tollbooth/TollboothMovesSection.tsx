import { useMemo } from "react";
import type { TimelineRecord } from "../../../shared/support/model/types";
import { fmtIsoDate, signedPct } from "./tollboothMarket";
import { buildReactions, type DailyClose, type LaneSummary, type ReactionStick } from "./tollboothMoves";
import { Seismograph, moveClass } from "./TollboothSeismograph";
import { SectionHead } from "./tollboothUi";

/** The timeline is sparse before the China licensing summer of 2024. */
const STUDY_SINCE = "2024-06-01";

export function TollboothMovesSection({ timeline, closes, closesFailed }: { timeline: readonly TimelineRecord[]; closes: readonly DailyClose[] | null; closesFailed: boolean }) {
  const model = useMemo(() => (closes ? buildReactions(timeline, closes, STUDY_SINCE) : null), [timeline, closes]);
  const lanes = useMemo(() => (model ? model.lanes.filter((lane) => lane.sessions > 0).sort((a, b) => b.intensity - a.intensity) : []), [model]);

  return (
    <section className="tb-section">
      <SectionHead id="tb-moves" index="04" title="What Moves UAMY"
        aside={model && <span className="tb-soft tb-num">Typical session <b>{"±"}{(model.baselineAbs * 100).toFixed(1)}%</b></span>} />
      {model && lanes.length ? (
        <>
          <Seismograph model={model} lanes={lanes} since={STUDY_SINCE} />
          <BiggestMoves sticks={model.sticks} lanes={lanes} />
        </>
      ) : closesFailed || (model && !lanes.length) ? (
        <div className="tb-panel tb-empty">No UAMY session closes are available.</div>
      ) : (
        <div className="tb-panel tb-skeleton" style={{ height: 420 }} role="status" aria-label="Loading UAMY session closes" />
      )}
    </section>
  );
}

function BiggestMoves({ sticks, lanes }: { sticks: readonly ReactionStick[]; lanes: readonly LaneSummary[] }) {
  const label = new Map(lanes.map((lane) => [lane.key, lane.label]));
  const groups = [
    { title: "Biggest up sessions", rows: sticks.filter((s) => s.ret > 0).sort((a, b) => b.ret - a.ret).slice(0, 5) },
    { title: "Biggest down sessions", rows: sticks.filter((s) => s.ret < 0).sort((a, b) => a.ret - b.ret).slice(0, 5) },
  ];
  return (
    <div className="tb-moves">
      {groups.map((group) => (
        <div key={group.title} className="tb-panel tb-moves-list">
          <div className="tb-cap tb-moves-title">{group.title}</div>
          {group.rows.map((stick) => (
            <div key={`${stick.lane}-${stick.session}`} className="tb-move">
              <span className="tb-num tb-soft">{fmtIsoDate(stick.session)}</span>
              <span className="tb-move-text">
                {stick.events[0]?.title}
                {stick.events.length > 1 && <span className="tb-faint"> and {stick.events.length - 1} more</span>}
                <small className="tb-cap">{label.get(stick.lane)}</small>
              </span>
              <b className={`tb-num ${moveClass(stick.ret)}`}>{signedPct(stick.ret)}</b>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
