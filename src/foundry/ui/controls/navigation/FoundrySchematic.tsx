import { useEffect, useRef, type CSSProperties } from "react";
import { DAY_MS } from "../../../operations/production/model";
import { ROUTES, routeParcel, type RouteProgress } from "../../../operations/playback/routes/routes";
import { FACILITY_LABEL } from "../../status/readouts/copy";
import type { FoundryClock } from "../../../operations/playback/clock/playback";
import type { FoundryState } from "../../../operations/types";

const route = ROUTES.stibnite;
const COUNT = 8;
/**
 * Radersburg is a separate mill. It is drawn as a schematic, never as part of the
 * Thompson Falls plant. Parcels follow the same playback clock as the 3D scene.
 */
export function FoundrySchematic({ state, progress, clock, running, reduced, forecast }: {
  state: FoundryState; progress: RouteProgress; clock: FoundryClock; running: boolean; reduced: boolean;
  /** Past the last reported day: nothing here was reported, so material is ghosted and the cells are still. */
  forecast: boolean;
}) {
  const parcels = useRef<(SVGGElement | null)[]>([]);
  const bubbles = useRef<SVGGElement>(null);
  useEffect(() => {
    let frame = 0;
    const paint = () => {
      const time = reduced ? 0 : clock.at;
      for (let i = 0; i < COUNT; i++) {
        const node = parcels.current[i];
        if (!node) continue;
        const parcel = routeParcel(route, time, i, COUNT, progress.reachable);
        node.style.display = parcel ? "" : "none";
        if (!parcel) continue;
        node.setAttribute("transform", `translate(${parcel.x.toFixed(1)} ${parcel.z.toFixed(1)})`);
        node.dataset.form = parcel.form;
      }
      if (bubbles.current) bubbles.current.style.transform = forecast ? "" : `translateY(${-((time / DAY_MS * 6) % 12)}px)`;
    };
    paint();
    // Paused or reduced: repaint only when the clock publishes (a seek). Playing: follow every frame.
    if (!running || reduced) return clock.subscribe(paint);
    const tick = () => { paint(); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [clock, running, reduced, forecast, progress.reachable]);
  const reach = (stage: number) => progress.stages[stage];
  const flotationLive = progress.reachable > 3;
  return <section className={`foundry-schematic${forecast ? " is-forecast" : ""}`} style={{ "--route": route.color } as CSSProperties} aria-label="Off-site route schematic: Stibnite Hill to Radersburg">
    <header><span>{forecast ? "Off-site · forecast · Stibnite evidence through September 30, 2026" : "Off-site · not at Thompson Falls"}</span><h3>Stibnite Hill → Radersburg flotation mill</h3></header>
    <svg viewBox="0 0 720 220" role="img" aria-label={`Ore from Stibnite Hill is hauled to the Radersburg mill for flotation; concentrate destination is Thompson Falls or Madero, split undisclosed. Mill status: ${FACILITY_LABEL[state.facilities.radersburg.status]}.`}>
      <g className="sch-site" data-state={reach(0)}>
        <path d="M18 160 L58 96 L78 118 L98 90 L130 160 Z" className="sch-hill" />
        <rect x="70" y="128" width="16" height="12" className="sch-adit" />
        <text x="72" y="182" textAnchor="middle">1 · STIBNITE HILL</text>
      </g>
      <g data-state={reach(1)}>
        <line x1="88" y1="130" x2="252" y2="130" className="sch-road" />
        <text x="170" y="118" textAnchor="middle">2 · HAUL ROAD</text>
      </g>
      <rect x="238" y="62" width="300" height="138" className="sch-boundary" />
      <text x="388" y="56" textAnchor="middle" className="sch-site-label">RADERSBURG, MONTANA · MILL {FACILITY_LABEL[state.facilities.radersburg.status].toUpperCase()}</text>
      <g data-state={reach(2)}>
        <path d="M268 150 L298 112 L330 150 Z" className="sch-pile" />
        <text x="299" y="172" textAnchor="middle">3 · STOCKPILE</text>
      </g>
      <g data-state={reach(3)}>
        {[0, 1, 2, 3].map(i => <rect key={i} x={345 + i * 21} y="113" width="18" height="34" className="sch-cell" />)}
        <g className="sch-bubble-clip" clipPath="url(#sch-cells)">
          <g ref={bubbles}>{flotationLive && !forecast && Array.from({ length: 16 }, (_, i) => <circle key={i} cx={349 + (i % 4) * 21 + (i % 3) * 3} cy={150 - Math.floor(i / 4) * 9} r="1.7" className="sch-bubble" />)}</g>
        </g>
        <text x="386" y="172" textAnchor="middle">4 · FLOTATION</text>
      </g>
      <defs><clipPath id="sch-cells"><rect x="345" y="113" width="81" height="34" /></clipPath></defs>
      <g data-state={reach(4)}>
        <rect x="458" y="118" width="26" height="24" className="sch-conc" />
        <text x="471" y="172" textAnchor="middle">5 · CONCENTRATE</text>
      </g>
      <g data-state={reach(5)} className="sch-fork">
        <path d="M494 130 H566 M566 130 L640 72 M566 130 L640 188" className="sch-branch" />
        <circle cx="566" cy="130" r="9" className="sch-gate" /><text x="566" y="134" textAnchor="middle" className="sch-q">?</text>
        <text x="648" y="68">THOMPSON FALLS</text><text x="648" y="80" className="sch-sub">smelter · share undisclosed</text>
        <text x="648" y="186">MADERO, MEXICO</text><text x="648" y="198" className="sch-sub">smelter · share undisclosed</text>
      </g>
      {Array.from({ length: COUNT }, (_, i) => <g key={i} ref={node => { parcels.current[i] = node; }} className="sch-parcel" style={{ display: "none" }}>
        <path d="M-5 3 L-2 -4 L4 -3 L6 3 Z" className="sch-ore" /><rect x="-4" y="-4" width="8" height="8" className="sch-conc-parcel" />
      </g>)}
    </svg>
  </section>;
}
