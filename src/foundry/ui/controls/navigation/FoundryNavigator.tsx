import type { Ref } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";

/** Fixed 45° viewpoints around the plant (blenderOrbit ORBIT.stepDegrees). */
export const NAV_STATIONS = 8;
/**
 * Bearing of the photograph viewpoint from the plant, degrees clockwise from north. The ring is
 * a north-up map: station 0 sits here and every orbit step moves 45° from it. Checked against
 * the asset manifest in foundryV14Ui.test.ts; kept as a literal so the page chunk stays free of
 * the scene's manifest and three.js.
 */
export const PHOTO_BEARING = 64.7;
export const stationBearing = (station: number) => PHOTO_BEARING - station * 360 / NAV_STATIONS;
/** The camera's bearing from the plant for a compass heading reported by the scene. */
export const cameraBearing = (northHeading: number) => 180 - northHeading;
const C = 31, RING = 26;

/**
 * The view control: one compact dial on the dock's baseline. Its ring is a small north-up map
 * of the eight viewpoints around the plant, with a dot for the camera that follows every move.
 * The four arrows step the view (orbit left/right, closer/farther) and the centre resets it to
 * the photograph. It complements the quiet edge buttons rather than adding more of them.
 */
export function FoundryNavigator({ station, dialRef, onOrbit, onDolly, onReset }: {
  station: number; dialRef: Ref<SVGSVGElement>;
  onOrbit: (step: -1 | 1) => void; onDolly: (direction: -1 | 1) => void; onReset: () => void;
}) {
  const active = ((station % NAV_STATIONS) + NAV_STATIONS) % NAV_STATIONS;
  return <div className="foundry-nav" role="group" aria-label="Viewpoint">
    {/* `--camera` is written by the scene whenever the view moves, never by React, so a
        re-render cannot snap the dot ahead of an orbit that is still easing. */}
    <svg className="foundry-nav-dial" ref={dialRef} viewBox="0 0 62 62" width="62" height="62" aria-hidden="true">
      <defs><radialGradient id="foundry-nav-face" cx="50%" cy="42%" r="60%"><stop offset="0" stopColor="#101813" stopOpacity=".94" /><stop offset="1" stopColor="#060b09" stopOpacity=".86" /></radialGradient></defs>
      <circle className="foundry-nav-face" cx={C} cy={C} r={30.5} fill="url(#foundry-nav-face)" />
      {Array.from({ length: NAV_STATIONS }, (_, i) => {
        const angle = stationBearing(i) * Math.PI / 180, inner = i === active ? RING - 3.4 : RING - 2.4;
        return <line key={i} className={`foundry-nav-tick${i === active ? " is-active" : ""}`} x1={C + Math.sin(angle) * inner} y1={C - Math.cos(angle) * inner} x2={C + Math.sin(angle) * RING} y2={C - Math.cos(angle) * RING} />;
      })}
      <g className="foundry-nav-camera"><circle cx={C} cy={C - RING} r={2.4} /></g>
      <text className="foundry-nav-north" x={C} y={7.6} textAnchor="middle">N</text>
      <circle className="foundry-nav-target" cx={C} cy={C} r={3} />
    </svg>
    <button type="button" className="foundry-nav-step is-up" onClick={() => onDolly(1)} aria-label="Move closer (W)" title="Closer (W)"><ChevronUp size={13} strokeWidth={2} aria-hidden="true" /></button>
    <button type="button" className="foundry-nav-step is-down" onClick={() => onDolly(-1)} aria-label="Move farther (S)" title="Farther (S)"><ChevronDown size={13} strokeWidth={2} aria-hidden="true" /></button>
    <button type="button" className="foundry-nav-step is-left" onClick={() => onOrbit(-1)} aria-label="Orbit left (Q)" title="Orbit left (Q)"><ChevronLeft size={13} strokeWidth={2} aria-hidden="true" /></button>
    <button type="button" className="foundry-nav-step is-right" onClick={() => onOrbit(1)} aria-label="Orbit right (E)" title="Orbit right (E)"><ChevronRight size={13} strokeWidth={2} aria-hidden="true" /></button>
    <button type="button" className="foundry-nav-reset" onClick={onReset} aria-label="Reset view (R)" title="Back to the photograph viewpoint (R)" />
  </div>;
}
