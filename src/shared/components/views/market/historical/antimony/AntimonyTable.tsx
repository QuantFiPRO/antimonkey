import { useMemo, useState } from "react";
import { POINTS, REAL_BASE, REAL_ESTIMATED_MONTHS, SERIES_BY_ID, THIN_IMPORT_TONNES, formatDate, formatPrice, type AntimonyPoint, type AntimonySeriesId, type PriceUnit } from "./antimonyData";
import { change, formatPercent, offHigh, tone, yearOverYear, type Comparison } from "./antimonyDerived";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    // Expected fallback: Show the raw text when a source is not a URL.
    return url;
  }
};

function detail(point: AntimonyPoint): string {
  if (point.series === "census") {
    const volume = `${point.tonnes?.toLocaleString("en-US")} t imported`;
    return point.thin ? `${volume} · under ${THIN_IMPORT_TONNES} t, not charted` : volume;
  }
  return point.note ?? "U.S. consumption";
}

/** A comparison cell. The only row with nothing earlier anywhere in the data is the first one: it says so. */
function ComparisonCell({ point, comparison, className }: { point: AntimonyPoint; comparison: Comparison | null; className: string }) {
  if (!comparison) return <td className={`num ${className} sb-first`}>First</td>;
  const other = comparison.series !== point.series;
  const title = `vs ${SERIES_BY_ID[comparison.series].label}, ${formatDate(comparison.date)}`;
  return <td className={`num ${className} ${tone(comparison.change)}${other ? " sb-cross" : ""}`} title={title}>{formatPercent(comparison.change)}</td>;
}

const REAL_TITLE = `Inflation-adjusted to ${formatDate(REAL_BASE)} dollars (U.S. CPI-U; 1900–1912 from the Minneapolis Fed historical index`
  + `${REAL_ESTIMATED_MONTHS.length ? `; ${REAL_ESTIMATED_MONTHS.map(formatDate).join(", ")} CPI was not published and uses the months either side` : ""})`;

/** Every observation behind the chart, newest first, with its own source. */
export function AntimonyTable({ unit, visible }: { unit: PriceUnit; visible: Set<AntimonySeriesId> }) {
  const [newestFirst, setNewestFirst] = useState(true);
  const rows = useMemo(() => {
    const kept = POINTS.filter((point) => visible.has(point.series));
    return newestFirst ? [...kept].reverse() : kept;
  }, [visible, newestFirst]);

  return (
    <section className="sb-ledger" aria-label="Antimony price observations">
      <table className="am-table sb-table">
        <thead>
          <tr>
            <th aria-sort={newestFirst ? "descending" : "ascending"}>
              <button type="button" className="sb-sort" onClick={() => setNewestFirst((value) => !value)}>Date {newestFirst ? "↓" : "↑"}</button>
            </th>
            <th className="num">Price</th>
            <th className="num sb-col-change" title="From the series' previous observation; a series' first one compares with another series over the period before">Change</th>
            <th>Series</th>
            <th className="sb-col-detail">Detail</th>
            <th className="num sb-col-yoy" title="From the same period a year earlier: same series, else another series over that period">Y/Y</th>
            <th className="num sb-col-real" title={REAL_TITLE}>Today's $</th>
            <th className="num sb-col-high" title="Below the series' highest price so far; 0.0% is a new high">Off high</th>
            <th className="sb-col-source">Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((point) => {
            const series = SERIES_BY_ID[point.series];
            const fromHigh = offHigh(point);
            return (
              <tr key={`${point.series}|${point.date}`} className={point.thin ? "thin" : undefined}>
                <td className="sb-date">{formatDate(point.date)}</td>
                <td className="num sb-price">{formatPrice(point.usdPerT, unit)}</td>
                <ComparisonCell point={point} comparison={change(point)} className="sb-col-change" />
                <td><span className="sb-series"><i style={{ background: series.color }} />{series.short}</span></td>
                <td className="sb-col-detail" title={detail(point)}>{detail(point)}</td>
                <ComparisonCell point={point} comparison={yearOverYear(point)} className="sb-col-yoy" />
                <td className="num sb-col-real">{formatPrice(point.realUsdPerT, unit)}</td>
                <td className={`num sb-col-high${fromHigh < -0.0005 ? " down" : ""}`}>{fromHigh < -0.0005 ? formatPercent(fromHigh) : "High"}</td>
                <td className="sb-col-source">
                  <a href={point.sourceUrl} target="_blank" rel="noopener noreferrer" title={point.sourceUrl}>
                    {host(point.sourceUrl)}
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
