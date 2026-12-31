import {
formatCompactUsd,
formatCompactVolume,
formatMultiple,
moveTone,
rangeTier,
sigmaTier,
volumeMultipleTier,
volumeTrend,
} from "../../../../utils/market/historical/historical";
import { Range52Week } from "../quote/Range52Week";
import type { Tier } from "../../../../utils/market/historical/ranking/historicalSignals";
import type { PageData } from "../../../../support/pageData/contract";
import type { DisplayHistoricalRow } from "../../../../utils/market/historical/series/historicalRows";

export type { DisplayHistoricalRow };

const money = (v: number) => `${v.toFixed(v < 1 ? 4 : 2)}`;

function formatSessionDate(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

const STREAK_MIN = 4; // "more than 3 days"

interface PrepareHistoricalPriceRowsOptions {
  latestDate: string;
  dollarRecords: Map<string, Tier>;
  data: PageData;
}

export function prepareHistoricalPriceRows({
  latestDate, dollarRecords, data,
}: PrepareHistoricalPriceRowsOptions) {
  function renderRow(row: DisplayHistoricalRow) {
    const current = row.date === latestDate;
    const tone = moveTone(row.pctChange);
    const showStreak = row.streak >= STREAK_MIN && tone !== "flat";
    const dollarRecord = dollarRecords.get(row.date) ?? 0;

    return (
      <tr
        key={row.date}
        className={`${current ? "current" : ""} ${row.suspectSplit ? "suspect" : ""}`.trim()}
      >
        <td className="c-date date-cell">
          <span className="date-text">{formatSessionDate(row.date)}</span>
          {showStreak && (
            <span className={`quote-change-pill hist-move-pill streak-chip ${tone}`}>
              {row.streak}-day {tone === "down" ? "decline" : "gain"} streak
            </span>
          )}
        </td>
        <td className="c-close num strong" title={`Prev close ${money(row.prevClose)}`}>
          {money(row.close)}
        </td>
        <td className="c-move num">
          <span className={`quote-change-pill hist-move-pill ${tone}`}>
            {row.pctChange >= 0 ? "+" : ""}{row.pctChange.toFixed(2)}%
          </span>
        </td>
        {data.sharesHistory && <>
          <td className="c-cap num" title={row.sharesDate ? `Estimate using ${row.shares?.toLocaleString("en-US")} common shares outstanding as of ${row.sharesDate} (SEC filing), carried forward; not a daily reported count` : "No dated share count available"}>{row.marketCap === null ? "N/A" : formatCompactUsd(row.marketCap)}</td>
          <td className={`c-capchange num ${row.marketCapChange === null ? "" : row.marketCapChange > 0 ? "cap-up" : row.marketCapChange < 0 ? "cap-down" : ""}`} title="Change from the preceding session estimate; includes share-count steps at quarter-end">{row.marketCapChange === null ? "N/A" : `${row.marketCapChange > 0 ? "+" : row.marketCapChange < 0 ? "−" : ""}${formatCompactUsd(Math.abs(row.marketCapChange))}`}</td>
        </>}
        <td
          className="c-r52"
          title={
            row.range52w
              ? `52W ${money(row.range52w.low)} – ${money(row.range52w.high)} · close at ${Math.round(row.range52w.position * 100)}% of range`
              : undefined
          }
        >
          <Range52Week range={row.range52w} />
        </td>
        <td
          className={`c-dollar num dollar t${dollarRecord}`}
          title={
            dollarRecord === 2
              ? "Largest dollar volume in the trailing year"
              : dollarRecord === 1
                ? "Largest dollar volume in the trailing 3 months"
                : undefined
          }
        >
          {row.dollarVolume > 0 ? formatCompactUsd(row.dollarVolume) : "N/A"}
        </td>
        <td className={`c-volume num vol t${volumeMultipleTier(row.volumeMultiple)}`} title={row.volumeMultiple > 0 ? `${formatMultiple(row.volumeMultiple)} the trailing 30-session average` : undefined}>
          {row.volume > 0 ? formatCompactVolume(row.volume) : "N/A"}
        </td>
        <td
          className={`c-rvol num vmult t${volumeMultipleTier(row.volumeMultiple)}`}
          title={row.avgVolume30 > 0 ? `30-session average ${formatCompactVolume(row.avgVolume30)}` : undefined}
        >
          {row.volumeMultiple > 0 ? formatMultiple(row.volumeMultiple) : "N/A"}
        </td>
        <td className={`c-avg5 num trend ${volumeTrend(row.avgVolume5, row.avgVolume30)}`}>
          {row.avgVolume5 > 0 ? formatCompactVolume(row.avgVolume5) : "N/A"}
        </td>
        <td className={`c-avg15 num trend ${volumeTrend(row.avgVolume15, row.avgVolume30)}`}>
          {row.avgVolume15 > 0 ? formatCompactVolume(row.avgVolume15) : "N/A"}
        </td>
        <td
          className={`c-range num range t${rangeTier(row.rangePct)}`}
          title={row.rangeNote ?? (row.rangePct === null && row.volume === 0 ? "No trades reported this session, so it has no high or low" : undefined)}
        >
          {row.rangePct === null ? "N/A" : `${row.rangePct.toFixed(1)}%`}
        </td>
        <td className={`c-sigma num sigma t${sigmaTier(row.zScore)}`}>
          {row.zScore === null ? "N/A" : row.zScore.toFixed(2)}
        </td>
      </tr>
    );
  }

  return {
    renderRow,
  };
}
