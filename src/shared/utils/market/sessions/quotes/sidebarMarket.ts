import type { ChartBar } from "../../../chart/series/chartSeries";
import { sameEtSession } from "../../../chart/series/chartSeries";
import { isMarketOpen } from "../../../ui/formatters";
import { estimateNextEarnings } from "./earningsEstimate";

export function averageSidebarVolume(bars: ChartBar[], days: number, now = Date.now()): number | null {
  const marketOpen = isMarketOpen(new Date(now));
  const volumes: number[] = [];
  for (const bar of bars) {
    if (bar.volume > 0 && (!marketOpen || !sameEtSession(bar.time, now))) volumes.push(bar.volume);
  }
  return volumes.length >= days ? Math.round(volumes.slice(-days).reduce((sum, value) => sum + value, 0) / days) : null;
}

export interface SidebarEarnings {
  dte: string;
  date: string;
  /** Month and day alone, for tight spaces. */
  short: string;
  /** True when no date is announced and this is projected from past report days. */
  estimated: boolean;
}

const dayDiff = (target: Date, now: number) => {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const event = new Date(target); event.setHours(0, 0, 0, 0);
  return Math.ceil((event.getTime() - today.getTime()) / 86_400_000);
};

/** The announced date while it is still ahead; otherwise an estimate from past
 * report days, so the rail never shows a gap or a stale "PASSED". */
export function sidebarEarnings(date: Date | null, now = Date.now()): SidebarEarnings {
  const announced = date && !Number.isNaN(date.getTime()) && dayDiff(date, now) >= 0 ? date : null;
  const target = announced ?? estimateNextEarnings(now);
  const days = dayDiff(target, now);
  // The estimate is a calendar day at UTC noon; format it in UTC so no zone moves it.
  const zone = announced ? {} : { timeZone: "UTC" };
  const short = target.toLocaleDateString("en-US", { month: "short", day: "numeric", ...zone });
  return {
    dte: days === 0 ? "TODAY" : `${days} DTE`,
    date: announced ? target.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : `Est. ${short}`,
    short,
    estimated: !announced,
  };
}
