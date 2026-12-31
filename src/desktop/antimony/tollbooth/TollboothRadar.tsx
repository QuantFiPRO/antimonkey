import { useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useReducedMotion } from "motion/react";
import { RADAR_SECTORS, RELATIONSHIP_ORDER, type Relationship } from "./tollboothChain";
import { hostLabel, type OfftakeRow } from "./tollboothLine";
import { compactUsd, primaryRelationship, radarPoints, scoreRadius, type RadarPoint } from "./tollboothMarket";
import { SectionHead, SourceLink, Stat, useMeasuredWidth } from "./tollboothUi";

const RINGS = [90, 75, 60, 45];
const LABEL_MIN_SCORE = 55;
const RING_LABEL_BEARING = (142 * Math.PI) / 180;
const SECTOR_LABEL = new Map(RADAR_SECTORS.map((s) => [s.key, s.label]));
const MARKER_CLASS: Record<Relationship, string> = {
  "Confirmed Partner": "is-confirmed",
  "Acquisition Target": "is-target",
  "Past Partner": "is-past",
  Competitor: "is-competitor",
  "Potential Partner": "is-potential",
};

function Marker({ relationship, r, cx, cy }: { relationship: Relationship; r: number; cx: number; cy: number }) {
  const className = `tb-marker ${MARKER_CLASS[relationship]}`;
  if (relationship === "Competitor") {
    const d = r * 1.25;
    return <path className={className} d={`M${cx},${cy - d} L${cx + d},${cy} L${cx},${cy + d} L${cx - d},${cy} Z`} />;
  }
  return <circle className={className} cx={cx} cy={cy} r={r} />;
}

function RadarLegend() {
  return (
    <div className="tb-legend">
      {RELATIONSHIP_ORDER.map((relationship) => (
        <span key={relationship}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><Marker relationship={relationship} r={4} cx={6} cy={6} /></svg>
          {relationship.charAt(0) + relationship.slice(1).toLowerCase()}
        </span>
      ))}
    </div>
  );
}

export function TollboothRadar({ offtake }: { offtake: readonly OfftakeRow[] }) {
  const points = useMemo(() => radarPoints(offtake), [offtake]);
  const ranked = useMemo(() => [...points].sort((a, b) => b.row.Tollbooth_Score - a.row.Tollbooth_Score), [points]);
  const downstream = useMemo(() => offtake.filter((r) => !(r.Tollbooth_Score > 0)), [offtake]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const activeId = hoveredId ?? selectedId ?? ranked[0]?.row.id ?? null;
  const active = points.find((p) => p.row.id === activeId) ?? null;

  return (
    <section className="tb-section">
      <SectionHead id="tb-radar" index="03" title="Feed Radar" aside={<RadarLegend />} />
      <div className="tb-panel tb-radar">
        <RadarPlot points={points} activeId={activeId} onHover={setHoveredId} onSelect={setSelectedId} />
        <div className="tb-radar-side">
          {active && <CandidateReadout key={active.row.id} point={active} />}
          <div>
            <span className="tb-cap">Tollbooth score</span>
            <div className="tb-rank">
              {ranked.map((point) => (
                <button key={point.row.id} type="button" className={point.row.id === activeId ? "is-active" : ""}
                  onClick={() => setSelectedId(point.row.id)} onPointerEnter={() => setHoveredId(point.row.id)} onPointerLeave={() => setHoveredId(null)}>
                  <b className="tb-num">{point.row.Tollbooth_Score}</b>
                  <span>{point.row.Ticker}</span>
                  <i style={{ width: `${point.row.Tollbooth_Score}%` }} />
                </button>
              ))}
            </div>
          </div>
        </div>
        {downstream.length > 0 && (
          <div className="tb-downstream">
            <span className="tb-cap">Downstream and trade</span>
            <div className="tb-downstream-grid">
              {downstream.map((row) => (
                <div key={row.id}><b>{row.Business_Name.trim()}</b> <span>{primaryRelationship(row.Relationship).toLowerCase()}{row.Offtake ? `, ${row.Offtake.toLowerCase()}` : ""}</span></div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function RadarPlot({ points, activeId, onHover, onSelect }: { points: readonly RadarPoint[]; activeId: string | null; onHover: (id: string | null) => void; onSelect: (id: string) => void }) {
  const [measureRef, width] = useMeasuredWidth<HTMLDivElement>();
  const reduced = useReducedMotion() ?? false;
  const size = Math.min(width, 560);
  const center = size / 2;
  const narrow = size < 420;
  const outer = Math.max(0, center - (narrow ? 40 : 76));
  const at = (angle: number, radius: number) => ({ x: center + Math.sin(angle) * radius * outer, y: center - Math.cos(angle) * radius * outer });
  const placed = points.map((point) => ({ point, ...at(point.angle, point.radius) }));

  const nearest = (event: ReactMouseEvent<HTMLDivElement>): string | null => {
    const rect = event.currentTarget.getBoundingClientRect();
    let best: (typeof placed)[number] | null = null;
    let bestDistance = Infinity;
    for (const entry of placed) {
      const distance = Math.hypot(entry.x - (event.clientX - rect.left), entry.y - (event.clientY - rect.top));
      if (distance < bestDistance) { best = entry; bestDistance = distance; }
    }
    return best && bestDistance <= Math.max(16, best.point.size + 8) ? best.point.row.id : null;
  };

  return (
    <div ref={measureRef} className="tb-radar-wrap">
      {size > 0 && (
        <div className="tb-radar-plot" style={{ width: size, height: size }} onMouseMove={(event) => onHover(nearest(event))}
          onMouseLeave={() => onHover(null)} onClick={(event) => { const hit = nearest(event); if (hit) onSelect(hit); }}>
          {!reduced && <div aria-hidden="true" className="tb-sweep" style={{ left: center - outer, top: center - outer, width: outer * 2, height: outer * 2 }} />}
          <svg width={size} height={size} aria-hidden="true">
            <circle className="tb-ring is-outer" cx={center} cy={center} r={outer} />
            {RINGS.map((score) => <circle key={score} className="tb-ring" cx={center} cy={center} r={scoreRadius(score) * outer} />)}
            {RADAR_SECTORS.map((sector) => {
              const end = at((sector.bearing * Math.PI) / 180, 1);
              return <line key={sector.key} className="tb-spoke" x1={center} y1={center} x2={end.x} y2={end.y} />;
            })}
            {placed.map(({ point, x, y }) => point.row.id === activeId && <line key="ray" className="tb-ray" x1={center} y1={center} x2={x} y2={y} />)}
            <rect className="tb-hub" x={center - 4} y={center - 4} width={8} height={8} />
            {placed.map(({ point, x, y }) => (
              <g key={point.row.id}>
                {point.row.id === activeId && <circle className="tb-halo" cx={x} cy={y} r={point.size + 5} />}
                <Marker relationship={point.relationship} r={point.size} cx={x} cy={y} />
              </g>
            ))}
          </svg>
          {RINGS.map((score) => {
            const p = at(RING_LABEL_BEARING, scoreRadius(score));
            return <span key={score} className="tb-ring-label tb-num" style={{ left: p.x, top: p.y }}>{score}</span>;
          })}
          {RADAR_SECTORS.map((sector) => {
            const angle = (sector.bearing * Math.PI) / 180;
            const p = at(angle, 1);
            const sx = Math.sin(angle);
            const cy = -Math.cos(angle);
            return (
              <span key={sector.key} className="tb-sector" style={{
                left: p.x + sx * 10, top: p.y + cy * 10, textAlign: sx > 0.3 ? "left" : sx < -0.3 ? "right" : "center",
                transform: `translate(${sx > 0.3 ? "0%" : sx < -0.3 ? "-100%" : "-50%"}, ${cy > 0.3 ? "0%" : cy < -0.3 ? "-100%" : "-50%"})`,
              }}>{narrow ? sector.short : sector.label}</span>
            );
          })}
          <span className="tb-hub-label" style={{ left: center + 8, top: center + 4 }}>Thompson Falls</span>
          {placed.map(({ point, x, y }) => (point.row.Tollbooth_Score >= LABEL_MIN_SCORE || point.row.id === activeId) && (
            <span key={point.row.id} className={`tb-point-label${point.row.id === activeId ? " is-active" : ""}`} style={{ left: x + point.size + 4, top: y - 7 }}>{point.row.Ticker}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function CandidateReadout({ point }: { point: RadarPoint }) {
  const { row } = point;
  return (
    <div className="tb-candidate">
      <div className="tb-readout-head"><h3>{row.Business_Name.trim()}</h3><span className="tb-readout-place">{row.Ticker}</span></div>
      <div className="tb-pills">
        {row.Relationship.map((relationship) => <span key={relationship} className={`tb-pill${relationship === "Confirmed Partner" ? " is-live" : ""}`}>{relationship}</span>)}
        {row.DoD && <span className="tb-pill is-amber">DoD</span>}
      </div>
      <div className="tb-readout-grid is-two">
        <Stat label="Tollbooth score"><span className="tb-big is-green">{row.Tollbooth_Score}</span></Stat>
        <Stat label="Market cap">{compactUsd(row.Market_Cap) || "n/a"}</Stat>
        <Stat label="Sector">{SECTOR_LABEL.get(point.sector) ?? ""}</Stat>
        <Stat label="Minerals">{row.Primary_Minerals}</Stat>
      </div>
      {row.Projects_Asset && <Stat label="Asset" className="tb-readout-wide">{row.Projects_Asset}</Stat>}
      <p className="tb-readout-text">{row.UAMY_Relevance}</p>
      {row.Link && <SourceLink href={row.Link}>{hostLabel(row.Link)}</SourceLink>}
    </div>
  );
}
