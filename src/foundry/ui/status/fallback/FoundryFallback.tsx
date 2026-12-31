import { constructionAt, CONSTRUCTION_LABEL, miningAt } from "../../../operations/construction/construction";
import { useEffect } from "react";
import type { FoundryState, RouteId } from "../../../operations/types";
import { FALLBACK_VIEW, FURNACE_RADIUS, FURNACE_SLOTS, HALL, ROADS, TERRACES, ZONES, type GroundPoint, type ZoneId } from "../../../procedural/terrain/layout/layout";
import { ROUTES, stagePath } from "../../../operations/playback/routes/routes";
import type { FoundrySceneMode } from "../../../procedural/scene/state/sceneMode";

const points = (list: readonly GroundPoint[]) => list.map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join(" ");
/** A zone's footprint, turned with its yard. */
function footprint(id: ZoneId) {
  const { center: [cx, cz], size: [w, d], angle = 0 } = ZONES[id], c = Math.cos(angle), s = Math.sin(angle);
  return points(([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const).map(([u, v]) => [cx + u * c - v * s, cz + u * s + v * c] as GroundPoint));
}
/** Higher benches are drawn lighter, as the eye reads relief on a plan. */
const benchTone = (y: number) => `hsl(46 9% ${Math.round(38 + y * 1.4)}%)`;

/** Static overhead plan. The ledger, seeking and controls still work without WebGL. */
export function FoundryFallback({ state, route = "purchased", at = state.at, onReady, onMode }: { state: FoundryState; route?: RouteId; at?: number; onReady: () => void; onMode?: (mode: FoundrySceneMode) => void }) {
  useEffect(() => { onMode?.("plan"); onReady(); }, [onReady, onMode]);
  const construction = constructionAt(at);
  const installed = state.facilities.expansion.installedFurnaces !== null;
  const selected = ROUTES[route];
  const used = new Set<ZoneId>(selected.stages.flatMap(stage => stage.zones));
  const line = selected.scene === "thompson-falls" ? selected.stages.flatMap(stage => stagePath(stage, !installed).points).map(point => point.join(",")).join(" ") : "";
  const { minX, minZ, width, depth } = FALLBACK_VIEW;
  return <div className="foundry-fallback">
    <svg viewBox={`${minX} ${minZ} ${width} ${depth}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label="Static overhead plan of the illustrative Thompson Falls layout">
      <defs><pattern id="foundry-trees" width="7" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r="2" fill="#2b4132" /><circle cx="5.5" cy="6.5" r="1.7" fill="#36503d" /></pattern></defs>
      <rect x={minX} y={minZ} width={width} height={depth} fill="#26342a" /><rect x={minX} y={minZ} width={width} height={depth} fill="url(#foundry-trees)" />
      {Object.values(ROADS).map((road, i) => <polyline key={i} points={points(road.points)} fill="none" stroke={road.paved ? "#303534" : "#827d6c"} strokeWidth={road.width} strokeLinejoin="round" />)}
      {Object.values(TERRACES).map(pad => <polygon key={pad.id} points={points(pad.outline)} fill={benchTone(pad.y)} stroke="#5d594b" strokeWidth="0.4" />)}
      {(Object.keys(ZONES) as ZoneId[]).filter(id => id !== "smelting" && (id !== "mining" || miningAt(at).disturbed)).map(id => <polygon key={id} points={footprint(id)} fill={id === "smelting" ? "#9aa09b" : "#7f8782"} opacity={used.has(id) ? 1 : 0.55}
        stroke={used.has(id) ? selected.color : "none"} strokeWidth="0.5" />)}
      {construction.phase !== "preconstruction" && <rect x={HALL.minX} y={HALL.minZ} width={HALL.maxX - HALL.minX} height={HALL.maxZ - HALL.minZ} fill={construction.phase === "preparation" ? "#827457" : "#8a918b"} />}
      {construction.equipment > 0 && FURNACE_SLOTS.slice(0, Math.floor(construction.equipment * 9)).map(slot => <g key={slot.id}><circle cx={slot.x} cy={slot.z} r={FURNACE_RADIUS} fill={installed ? "#4b5251" : "#8f918a"} /><circle cx={slot.x} cy={slot.z} r={FURNACE_RADIUS * 0.6} fill={installed ? "#3a3431" : "#76786f"} /></g>)}
      {line && <polyline points={line} fill="none" stroke={selected.color} strokeWidth="0.8" strokeDasharray="1.6 1.2" />}
    </svg>
    <span className="foundry-fallback-note">Static plan · WebGL unavailable · {CONSTRUCTION_LABEL[construction.phase]} · illustrative</span>
  </div>;
}
