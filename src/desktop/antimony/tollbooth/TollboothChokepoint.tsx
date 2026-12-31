import { useMemo, useState } from "react";
import { fmtTons, oreSegments, supplyCells, type OreSegment, type SupplyCell } from "./tollboothMarket";
import { END_USES, IMPORT_SOURCES, RESERVES, US_SUPPLY, USGS_SOURCE_URL, WORLD_MINE_2024, WORLD_MINE_2025, WORLD_MINE_TOTAL_2025, type ShareSlice } from "./tollboothSupply";
import { TollboothPolicyClock } from "./TollboothPolicyClock";
import { SectionHead, SourceLink, Stat, pct } from "./tollboothUi";

const RAMP_LAST = 6;
const WORLD_SEGMENTS = oreSegments(WORLD_MINE_2025, WORLD_MINE_TOTAL_2025, 6);
const RESERVE_TOTAL = RESERVES.reduce((sum, r) => sum + r.tons, 0);
const RESERVE_SEGMENTS = oreSegments(RESERVES, RESERVE_TOTAL, 9);
const TOP_THREE_SHARE = WORLD_SEGMENTS.slice(0, 3).reduce((sum, s) => sum + s.share, 0);
const MAX_CELLS = Math.max(...US_SUPPLY.map((y) => Math.round(y.apparentConsumption / 100)));

export function TollboothChokepoint() {
  return (
    <section className="tb-section">
      <SectionHead id="tb-chokepoint" index="02" title="The Chokepoint" aside={<SourceLink href={USGS_SOURCE_URL}>USGS Mineral Commodity Summaries 2026</SourceLink>} />
      <div className="tb-stack">
        <WorldOutput />
        <UsSupply />
        <TollboothPolicyClock />
      </div>
    </section>
  );
}

function segmentNote(segment: OreSegment): string {
  if (segment.members) return segment.members.join(", ");
  const prior = WORLD_MINE_2024[segment.label];
  if (prior === undefined) return "";
  const delta = segment.tons - prior;
  if (delta === 0) return "unchanged from 2024";
  return `${delta > 0 ? "up" : "down"} ${Math.abs(delta).toLocaleString("en-US")} t from 2024`;
}

function WorldOutput() {
  const [active, setActive] = useState<string | null>(null);
  const world = WORLD_SEGMENTS.find((s) => s.label === active);
  const reserve = RESERVE_SEGMENTS.find((s) => s.label === active);
  const note = world ? segmentNote(world) : "";
  return (
    <div className="tb-panel">
      <div className="tb-panel-head">
        <div className="tb-hero-stat"><span className="tb-cap">World mine output 2025</span><b>{fmtTons(WORLD_MINE_TOTAL_2025)}</b></div>
        <div className="tb-hover-line">
          {world || reserve ? (
            <>
              <b>{active}</b>
              {world && <> {fmtTons(world.tons)} mined, {pct(world.share)}</>}
              {reserve && <>{world ? ";" : ""} {fmtTons(reserve.tons)} in reserve, {pct(reserve.share)}</>}
              {note && <span className="tb-faint">, {note}</span>}
            </>
          ) : "United States mine output withheld, one producer in Montana"}
        </div>
      </div>
      <div className="tb-world">
        <div className="tb-bracket" style={{ width: pct(TOP_THREE_SHARE, 3) }}><span>{pct(TOP_THREE_SHARE, 0)} from three countries</span></div>
        <SegmentBar segments={WORLD_SEGMENTS} active={active} onActive={setActive} />
      </div>
      <div className="tb-reserves">
        <span className="tb-cap">Reserves</span>
        <SegmentBar segments={RESERVE_SEGMENTS} active={active} onActive={setActive} compact highlight="United States" />
      </div>
    </div>
  );
}

function SegmentBar({ segments, active, onActive, compact = false, highlight }: {
  segments: readonly OreSegment[]; active: string | null; onActive: (label: string | null) => void; compact?: boolean; highlight?: string;
}) {
  return (
    <div className={`tb-segbar${compact ? " is-compact" : ""}`} onPointerLeave={() => onActive(null)}>
      {segments.map((segment, index) => {
        const rank = segment.members ? RAMP_LAST : Math.min(index, RAMP_LAST - 1);
        const showFull = !compact && segment.share >= 0.07;
        const showShort = compact && segment.share >= 0.12;
        return (
          <div key={segment.label} onPointerEnter={() => onActive(segment.label)}
            className={`tb-seg tb-ramp-${rank}${segment.label === highlight ? " is-us" : ""}${active && active !== segment.label ? " is-dim" : ""}`}
            style={{ flexGrow: segment.share, animationDelay: `${index * 45}ms` }}>
            {showFull && <><b>{segment.label}</b><span>{segment.tons.toLocaleString("en-US")} t, {pct(segment.share, 0)}</span></>}
            {showShort && <b>{segment.label}</b>}
          </div>
        );
      })}
    </div>
  );
}

function UsSupply() {
  const [year, setYear] = useState(US_SUPPLY[US_SUPPLY.length - 1].year);
  const [focus, setFocus] = useState<SupplyCell | null>(null);
  const row = US_SUPPLY.find((y) => y.year === year) ?? US_SUPPLY[US_SUPPLY.length - 1];
  const cells = useMemo(() => supplyCells(row), [row]);
  const imports = Math.max(0, row.apparentConsumption - row.primary - row.secondary);
  const legend: { kind: SupplyCell; label: string; tons: number }[] = [
    { kind: "primary", label: "UAMY smelter", tons: row.primary },
    { kind: "secondary", label: "Recycled", tons: row.secondary },
    { kind: "imports", label: "Imported", tons: imports },
  ];
  return (
    <div className="tb-panel tb-supply">
      <div className="tb-supply-main">
        <div className="tb-panel-head">
          <span className="tb-cap">US antimony, one square per 100 t</span>
          <div className="am-tabs" role="tablist" aria-label="Year">
            {US_SUPPLY.map((y) => (
              <button key={y.year} type="button" role="tab" className="am-tab" aria-selected={y.year === row.year} onClick={() => setYear(y.year)}>{y.year}</button>
            ))}
          </div>
        </div>
        <div className="tb-cells" role="img" aria-label={`${row.year} US apparent consumption in 100 ton squares`}>
          {Array.from({ length: MAX_CELLS }, (_, index) => {
            const kind = cells[index];
            return <span key={index} className={`tb-cell${kind ? ` is-${kind}` : " is-empty"}${kind && focus && focus !== kind ? " is-dim" : ""}`}
              style={{ transitionDelay: `${Math.min(index, 450) * 0.9}ms` }} />;
          })}
        </div>
        <div className="tb-cell-legend">
          {legend.map((item) => (
            <span key={item.kind} onPointerEnter={() => setFocus(item.kind)} onPointerLeave={() => setFocus(null)}>
              <i className={`tb-cell is-${item.kind}`} />{item.label}<b className="tb-num">{fmtTons(item.tons)}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="tb-supply-side">
        <div className="tb-readout-grid is-two">
          <Stat label="Import reliance"><span className="tb-big">{row.importReliance}%</span></Stat>
          <Stat label="UAMY share"><span className="tb-big is-green">{pct(row.primary / row.apparentConsumption)}</span></Stat>
          <Stat label="Apparent consumption"><span className="tb-mid">{fmtTons(row.apparentConsumption)}</span></Stat>
          <Stat label={row.estimate ? "Avg price / lb, est." : "Avg price / lb"}><span className="tb-mid">${row.pricePerLb.toFixed(2)}</span></Stat>
        </div>
        <ShareStrip title="Imports by origin, 2021 to 2024" slices={IMPORT_SOURCES} />
        <ShareStrip title="US end uses" slices={END_USES} />
      </div>
    </div>
  );
}

function ShareStrip({ title, slices }: { title: string; slices: readonly ShareSlice[] }) {
  const [active, setActive] = useState<number | null>(null);
  return (
    <div className="tb-share">
      <span className="tb-cap">{title}</span>
      <div className="tb-share-bar" onPointerLeave={() => setActive(null)}>
        {slices.map((slice, index) => (
          <span key={slice.label} onPointerEnter={() => setActive(index)} className={`tb-ramp-${Math.min(index, RAMP_LAST)}${active !== null && active !== index ? " is-dim" : ""}`} style={{ flexGrow: slice.pct }} />
        ))}
      </div>
      <div className="tb-share-labels">
        {slices.map((slice, index) => <span key={slice.label} className={active === index ? "is-active" : ""}>{slice.label} <b>{slice.pct}%</b></span>)}
      </div>
    </div>
  );
}
