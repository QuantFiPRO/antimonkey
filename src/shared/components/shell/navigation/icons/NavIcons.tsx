import type { JSX } from "react";
import { IconGrid, IconMic, IconTrendingUp, IconHammer, IconCalendar, IconGlobe, IconTimeline, IconFurnace, IconFinancials, IconTruck, IconElementPrice } from "./SharedNavIcons";



export function IconKanban() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="8" rx="1" />
    </svg>
  );
}

export function IconLayers() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" />
    </svg>
  );
}

export function IconHandshake() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 17a1 1 0 01-1 1H7a1 1 0 01-1-1v0a1 1 0 011-1h3a1 1 0 011 1zM14 14a1 1 0 01-1 1h-3a1 1 0 01-1-1v0a1 1 0 011-1h3a1 1 0 011 1z" />
      <path d="M17 11a1 1 0 01-1 1h-3a1 1 0 01-1-1v0a1 1 0 011-1h3a1 1 0 011 1z" />
      <path d="M2 11l4-4 3 3 4-4 3 3 4-4" />
      <path d="M22 11v5a2 2 0 01-2 2H4a2 2 0 01-2-2v-5" />
    </svg>
  );
}

/** Tollbooth: a gate arm across a lane. */
export function IconTollbooth() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="9" width="5" height="12" /><path d="M8 11h13" /><path d="M2 21h20" />
    </svg>
  );
}

export function IconLightbulb() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 006 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" /><path d="M9 18h6" /><path d="M10 22h4" />
    </svg>
  );
}

export const NAV_ICONS: Record<string, () => JSX.Element> = {
  grid: IconGrid,
  mic: IconMic,
  kanban: IconKanban,
  layers: IconLayers,
  "trending-up": IconTrendingUp,
  handshake: IconHandshake,
  hammer: IconHammer,
  calendar: IconCalendar,
  globe: IconGlobe,
  furnace: IconFurnace,
  timeline: IconTimeline,
  lightbulb: IconLightbulb,
  financials: IconFinancials,
  truck: IconTruck,
  element: IconElementPrice,
  tollbooth: IconTollbooth,
};
