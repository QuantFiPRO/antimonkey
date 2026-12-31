import { useEffect,useMemo } from "react";
import type { DailyPrice,TimelineRecord } from "../../../../../support/model/types";
import { buildMonths } from "../shared/calendarShared";
import type { PageData } from "../../../../../support/pageData/contract";
import { showAppToast } from "../../../../../utils/ui/toast";
import { readCalendarLoad, writeCalendarLoad } from "../../../../../utils/features/calendar/calendarLoadCache";

const priceMapOf = (dailyPrices: DailyPrice[]) => new Map(dailyPrices.map((price) => [price.date, price] as const));

interface UseCalendarMonthsOptions {
  data: PageData;
  setEvents: React.Dispatch<React.SetStateAction<TimelineRecord[]>>;
  setPrices: React.Dispatch<React.SetStateAction<Map<string, DailyPrice>>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  spotlightImage: { src: string; alt: string; } | null;
  setSpotlightImage: React.Dispatch<React.SetStateAction<{ src: string; alt: string; } | null>>;
  events: TimelineRecord[];
  prices: Map<string, DailyPrice>;
  selectedMonth: string | null;
  setSelectedMonth: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useCalendarMonths({
  data, setEvents, setPrices, setLoading, spotlightImage, setSpotlightImage, events, prices,
  selectedMonth, setSelectedMonth,
}: UseCalendarMonthsOptions) {
  useEffect(() => {
    let active = true;
    // The desktop draws its last good load at once; the server's answer replaces it.
    const cached = data.edition === "web" ? null : readCalendarLoad();
    if (cached) {
      setEvents(cached.events);
      setPrices(priceMapOf(cached.prices));
      setLoading(false);
    }
    Promise.all([
      data.timeline(),
      data.dailyPrices("UAMY"),
    ]).then(([evts, dailyPrices]) => {
      if (!active) return;
      if (cached && evts.length === 0) return;
      setEvents(evts);
      setPrices(priceMapOf(cached && dailyPrices.length === 0 ? cached.prices : dailyPrices));
      if (data.edition !== "web") writeCalendarLoad({ events: evts, prices: dailyPrices.length ? dailyPrices : cached?.prices ?? [] });
    }).catch(error => {
      if (!active) return;
      console.error("[Calendar] could not load the calendar:", error);
      showAppToast("Could not load the calendar", "error");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [data]);

  useEffect(() => {
    if (data.edition !== "web") return;
    let active = true;
    const refresh = () => { if (document.visibilityState === "visible") void data.timeline().then(next => { if (active) setEvents(next); }); };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [data]);

  useEffect(() => {
    if (!spotlightImage) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSpotlightImage(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [spotlightImage]);

  const months = useMemo(() => buildMonths(events, prices), [events, prices]);
  const activeMonths = months.filter((m) => m.eventCount > 0).length;
  const zoomedIdx = selectedMonth ? months.findIndex((m) => m.label === selectedMonth) : -1;
  const zoomed = zoomedIdx >= 0 ? months[zoomedIdx] : null;
  const hasPrev = zoomedIdx > 0;
  const hasNext = zoomedIdx >= 0 && zoomedIdx < months.length - 1;
  const goPrev = () => { if (hasPrev) setSelectedMonth(months[zoomedIdx - 1].label); };
  const goNext = () => { if (hasNext) setSelectedMonth(months[zoomedIdx + 1].label); };

  return {
    months, activeMonths, zoomed, hasPrev, hasNext, goPrev, goNext,
  };
}
