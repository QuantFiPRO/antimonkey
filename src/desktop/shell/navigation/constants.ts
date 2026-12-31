import type { ChecklistTier } from "../../../shared/support/model/types";
export { NAV_ITEMS } from "./navigation";

export const POLL_INTERVAL_MS = 60_000; // 60s heartbeat

export const CHECKLIST_TIERS: ChecklistTier[] = [
  {
    id: "anytime",
    label: "Anytime",
    timeLabel: "",
    startHour: null,
    endHour: null,
    items: [
      { id: "anytime-sec", label: "SEC Filings" },
      { id: "anytime-reddit", label: "Reddit Daily Discussion" },
      { id: "anytime-stocktwits", label: "StockTwits sentiment" },
      { id: "anytime-tungsten", label: "Tungsten spot", weekdays: [5] },
    ],
  },
  {
    id: "preopen",
    label: "Pre-open",
    timeLabel: "7–9am",
    startHour: 7,
    endHour: 9,
    items: [
      { id: "preopen-follows", label: "Did @NYSEUAMY follow anyone?" },
      { id: "preopen-fintel", label: "Fintel Short Interest & SVR" },
      { id: "preopen-newsroom", label: "UAMY newsroom for new posts" },
    ],
  },
  {
    id: "morning",
    label: "Morning",
    timeLabel: "9am–12pm",
    startHour: 9,
    endHour: 12,
    items: [
      { id: "morning-options", label: "Options flow" },
      { id: "morning-13f", label: "New 13F filers (Whale Wisdom)" },
      { id: "morning-volume", label: "Open volume vs avg" },
      { id: "morning-wsj", label: "WSJ" },
    ],
  },
  {
    id: "midday",
    label: "Midday",
    timeLabel: "12–3pm",
    startHour: 12,
    endHour: 15,
    items: [
      { id: "midday-short-inventory", label: "Short inventory availability" },
      { id: "midday-filings", label: "New SEC filings" },
      { id: "midday-dtc-borrow", label: "DTC + Short Borrow Rate %" },
      { id: "midday-samgov", label: "SAM.gov opportunities" },
      { id: "midday-usaspending", label: "USAspending.gov awards" },
      { id: "midday-dod-contracts", label: "DoD daily contract announcements" },
    ],
  },
  {
    id: "close",
    label: "Close + AH",
    timeLabel: "3–7pm",
    startHour: 15,
    endHour: 19,
    items: [
      { id: "close-options-flow", label: "Unusual options flow" },
      { id: "close-etf", label: "ETF exposure check" },
      { id: "close-darkpool", label: "Dark Pool exchange levels" },
    ],
  },
];
