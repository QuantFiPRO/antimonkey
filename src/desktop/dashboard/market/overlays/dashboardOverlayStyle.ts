import { sessionSchedule } from "../../../../shared/utils/market/sessions/tradingSessions";

/** A daily observation stamped at the actual ET session midpoint so its bar centres on that session's price bars. */
export const midSession = (dateKey: string) => { const schedule = sessionSchedule(dateKey); return (schedule.open + schedule.close) / 2; };

/**
 * One colour per chart series. The overlay draws in it and its toolbar
 * toggle's swatch fills with it, so the row of toggles doubles as the legend.
 */
export const SERIES_COLORS = {
  volume: "#6366f1",
  shortvol: "#808892",
  eng: "#1d9bf0",
  irCadence: "#869aa8",
  opex: "#a855f7",
  vwap: "#f59e0b",
  rsi: "#818cf8",
  bb: "#7c8a99",
  bbBasis: "#5c6770",
} as const;
