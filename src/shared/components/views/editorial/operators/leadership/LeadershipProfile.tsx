function PencilIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

import { useEffect,useState } from "react";
import type { LeadershipRecord,QuoteData } from "../../../../../support/model/types";
import type { LeadershipGroup } from "../../../../../utils/market/people/leadership/leadershipDirectory";
import { joinedDisplay,monthsBetween,parseJoined } from "../../../../../utils/market/people/tenure";
import { AmButton } from "../../../../ui";
import type { RecordPriceBar } from "../../../../../utils/market/sessions/prices/history/recordPrices";
import { compensationLabel,latestCompensationFor,stockChangeSinceJoined,type ExecutiveCompensationRecord } from "../../../../../utils/market/people/leadership/leadershipMetrics";
import { formatClose } from "../../../../../utils/market/sessions/prices/history/closeOnDate";
import { moveTone } from "../../../../../utils/market/historical/historical";

/** name -> image path. Empty in this copy: initials are drawn instead. */
const OFFICIAL_PORTRAITS: Record<string, string> = {};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Portrait({ person, size }: { person: LeadershipRecord; size: "row" | "detail" }) {
  const src = OFFICIAL_PORTRAITS[person.name];
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  return (
    <span className={"lead-portrait lead-portrait-" + size} role="img" aria-label={"Portrait of " + person.name}>
      <span className="lead-portrait-fallback" aria-hidden="true">{initials(person.name)}</span>
      {src && !failed && (
        <img src={src} alt="" draggable={false} onError={() => setFailed(true)} />
      )}
    </span>
  );
}

function elapsedSince(joined: string): string | null {
  const start = parseJoined(joined)?.date;
  if (!start) return null;
  const months = monthsBetween(start, new Date());
  if (months < 0) return null;
  if (months < 1) return "Less than a month";
  if (months < 12) return months === 1 ? "1 month" : months + " months";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return years + (years === 1 ? " year" : " years") + (rest ? ", " + rest + (rest === 1 ? " month" : " months") : "");
}

export function PersonInspector({
  person, group, onEdit, priceBars, compensation, currentDay, quote,
}: {
  person: LeadershipRecord;
  group: LeadershipGroup;
  onEdit?: () => void;
  priceBars: RecordPriceBar[] | null;
  compensation: ExecutiveCompensationRecord[] | null;
  currentDay: string;
  quote?: QuoteData | null;
}) {
  const elapsed = elapsedSince(person.joined);
  const historical = group === "Founder & Historical" || /passed away|deceased/i.test(person.notes);
  const stockChange = priceBars ? stockChangeSinceJoined(priceBars, person.joined, currentDay, quote) : null;
  const pay = compensation ? latestCompensationFor(person.name, compensation) : null;
  const payLabel = compensationLabel(pay);
  const stockTitle = stockChange
    ? `${stockChange.approximate ? "Approximate: month, quarter or year starts on its first day. " : ""}UAMY ${formatClose(stockChange.baseline.close)} close on ${stockChange.baseline.date} → ${formatClose(stockChange.latest.close)} ${stockChange.liveQuote ? "quote" : "close"} on ${stockChange.latest.date}; price return, excluding dividends`
    : "No usable price history for the recorded date and current session";

  return (
    <>
      <div className="lead-inspector-head">
        <Portrait person={person} size="detail" />
        <div className="lead-inspector-identity">
          <span className="lead-eyebrow">{group}</span>
          <h2>{person.name}</h2>
          {(person.position ?? "").trim().toLowerCase() !== "board" && <p>{person.position || "Position not recorded"}</p>}
        </div>
        {onEdit && <AmButton className="am-icon-btn lead-edit-btn" aria-label="Edit person" title="Edit person" onClick={onEdit}>
          <PencilIcon />
        </AmButton>}
      </div>
      <div className="lead-inspector-scroll">
        <div className="lead-facts">
          <div>
            <span className="lead-fact-label">Appointment / joined</span>
            <strong>{joinedDisplay(person.joined) || "Not recorded"}</strong>
          </div>
          {elapsed && !historical && (
            <div>
              <span className="lead-fact-label">Since recorded date</span>
              <strong>{elapsed}</strong>
            </div>
          )}
          <div title={stockTitle}>
            <span className="lead-fact-label">Stock since recorded</span>
            <strong className={stockChange ? `lead-stock-change is-${moveTone(stockChange.percent)}` : undefined}>
              {priceBars === null ? "Loading…" : stockChange
                ? `${stockChange.approximate ? "≈ " : ""}${stockChange.percent > 0 ? "+" : ""}${stockChange.percent.toFixed(2)}%`
                : "Not available"}
            </strong>
          </div>
          {(compensation === null || payLabel !== "Not available") && <div title="Reported annual total compensation, including grant-date stock and option awards; not take-home cash">
            <span className="lead-fact-label">Compensation</span>
            <strong>{compensation === null ? "Loading…" : payLabel}</strong>
          </div>}
        </div>
        <section className="lead-detail-section">
          <h3>Background</h3>
          <p className={person.background ? "lead-prose" : "lead-empty-copy"}>
            {person.background || "No background recorded."}
          </p>
        </section>
        <section className="lead-detail-section">
          <h3>Research notes</h3>
          <p className={person.notes ? "lead-prose lead-notes" : "lead-empty-copy"}>
            {person.notes || "No research notes recorded."}
          </p>
        </section>
      </div>
    </>
  );
}
