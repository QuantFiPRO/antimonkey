import type { KeyboardEvent } from "react";
import { ROUTES, ROUTE_ORDER, routeVisible, type RouteProgress } from "../../../operations/playback/routes/routes";
import { routeStatus } from "../../status/readouts/copy";
import type { FoundryState, RouteId } from "../../../operations/types";

/** Short segment labels; the full route title lives in the tooltip and the accessible name. */
export const ROUTE_SHORT: Record<RouteId, string> = { purchased: "Purchased", bolivia: "Bolivia", stibnite: "Stibnite Hill" };

/** The material each route carries, as a small monochrome mark that takes the segment's text colour. */
export function MaterialGlyph({ route }: { route: RouteId }) {
  return <svg className="foundry-glyph" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
    {route === "purchased" && <><path d="M3 15 7 8l4 3 2-4 4 8z" fillOpacity={0.55} /><path d="M7 8l4 3-3 4H3z" /></>}
    {route === "bolivia" && <><rect x="3" y="6" width="12" height="3" transform="rotate(-8 9 7)" /><rect x="5" y="11" width="12" height="3" fillOpacity={0.55} transform="rotate(6 11 12)" /></>}
    {route === "stibnite" && <><path d="M2 16h16L13 6l-3 4-2-2z" fillOpacity={0.6} /><circle cx="15" cy="5" r="1.8" /></>}
  </svg>;
}
/**
 * Feed source: a view filter for which material route the scene traces. One segmented strip in
 * the same glass and hairlines as the view tools, top right; routes not yet held stay out of it.
 */
export function RouteTabs({ selected, state, progress, forecast = false, onSelect }: {
  selected: RouteId; state: FoundryState; progress: Record<RouteId, RouteProgress>; forecast?: boolean; onSelect: (route: RouteId) => void;
}) {
  // A route is not offered at all before its sites are held (Stibnite Hill, Radersburg) or its material has landed.
  const available = ROUTE_ORDER.filter(id => routeVisible(id, state));
  const enabled = available.filter(id => id !== "stibnite" || progress.stibnite.reachable > 0);
  const move = (event: KeyboardEvent, route: RouteId) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const next = enabled[(enabled.indexOf(route) + step + enabled.length) % enabled.length];
    onSelect(next);
    (event.currentTarget.parentElement?.querySelector(`[data-route="${next}"]`) as HTMLElement | null)?.focus();
  };
  return <div className="foundry-routes" role="radiogroup" aria-label="Feed source">
    <span className="foundry-routes-caption" aria-hidden="true">Feed</span>
    {available.map(id => {
      const route = ROUTES[id], live = progress[id].reachable > 0, key = ROUTE_ORDER.indexOf(id) + 1;
      return <button key={id} type="button" role="radio" data-route={id} aria-checked={selected === id} tabIndex={selected === id ? 0 : -1} disabled={id === "stibnite" && !live}
        className={`foundry-route${live ? " is-live" : ""}`} aria-label={route.title}
        onClick={() => onSelect(id)} onKeyDown={event => move(event, id)}
        title={`${route.title} (${key}) · ${routeStatus(id, state, progress[id])}${forecast ? " · forecast" : ""}`}>
        <MaterialGlyph route={id} />
        <span>{ROUTE_SHORT[id]}</span>
      </button>;
    })}
  </div>;
}
