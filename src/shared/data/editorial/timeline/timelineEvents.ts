/**
 * The UAMY timeline, ported from the dp.gg timeline page and extended with
 * owner-supplied catalysts, in source order.
 *
 * Temporal precision is explicit. Estimated ranges, months, and year-level
 * targets retain their supplied precision rather than publishing an invented
 * representative day.
 *
 * The page also hard-coded "today" (2026-01-16) and flagged the Needham
 * conference as live. That was its today marker, not data about the event:
 * the Timeline page now places the marker from the real date.
 *
 * Owner-supplied corrections and additions are included below.
 *
 * Public-web safe: static, bundled, nothing private.
 */

import { UAMY_PRESENTATION_EVENTS } from "../../filings/presentation/uamyPresentationEvents";

export type TimelineWhen =
  | { kind: "day"; date: string }
  | { kind: "range"; start: string; end: string }
  | { kind: "month"; month: string }
  | { kind: "year"; year: number }
  | { kind: "year-end"; year: number };

export type TimelineCertainty = "confirmed" | "estimated" | "target";

export interface UamyTimelineEvent {
  when: TimelineWhen;
  title: string;
  certainty: TimelineCertainty;
  /** Fuller wording kept off the card; shown as a native tooltip when present. */
  detail?: string;
}

const MIN_TIMELINE_YEAR = 1900;
const MAX_TIMELINE_YEAR = 2200;

function validYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_TIMELINE_YEAR && year <= MAX_TIMELINE_YEAR;
}

function validDayKey(key: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return false;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (!validYear(year)) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function assertTimelineWhen(when: TimelineWhen): void {
  switch (when.kind) {
    case "day":
      if (!validDayKey(when.date)) throw new Error(`Invalid timeline date: ${when.date}`);
      return;
    case "range":
      if (!validDayKey(when.start)) throw new Error(`Invalid timeline date: ${when.start}`);
      if (!validDayKey(when.end)) throw new Error(`Invalid timeline date: ${when.end}`);
      if (when.end < when.start) {
        throw new Error(`Timeline range ${when.start}–${when.end} ends before it starts`);
      }
      return;
    case "month": {
      const match = /^(\d{4})-(\d{2})$/.exec(when.month);
      const year = Number(match?.[1]);
      const month = Number(match?.[2]);
      if (!match || !validYear(year) || month < 1 || month > 12) {
        throw new Error(`Invalid timeline month: ${when.month}`);
      }
      return;
    }
    case "year":
    case "year-end":
      if (!validYear(when.year)) throw new Error(`Invalid timeline year: ${when.year}`);
      return;
    default: {
      const unreachable: never = when;
      throw new Error(`Invalid timeline time kind: ${String((unreachable as { kind?: unknown }).kind)}`);
    }
  }
}

export const UAMY_OWNER_TIMELINE_EVENTS: readonly UamyTimelineEvent[] = [
  { when: { kind: "day", date: "2025-09-08" }, title: "VIP Site Visit", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-09-16" }, title: "Q3 Investor Summit", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-09-23" }, title: "Gen. Keane to Board", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-09-23" }, title: "$245M DoD Contract", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-09-26" }, title: "CEO Insider Buy", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-09-30" }, title: "$10M DoD Order", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-10-07" }, title: "Stibnite Mining Start", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-10-08" }, title: "First MT Ore Haul", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-10-20" }, title: "Bloomberg Interview", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-10-22" }, title: "Fox Business", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-10-24" }, title: "Payne Capital", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-10-28" }, title: "Centurion Summit", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-11-03" }, title: "Spartan Capital", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-11-11" }, title: "$106.7M Contract", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-11-12" }, title: "Q3 2025 Earnings", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-11-19" }, title: "IDEAS Conference", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-11-24" }, title: "800 Tons MT Ore", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-12-01" }, title: "NYSE Symposium", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-12-03" }, title: "B. Riley Conf", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-12-09" }, title: "Q4 Investor Summit", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-12-15" }, title: "BRZ Promotion", certainty: "confirmed" },
  { when: { kind: "day", date: "2025-12-30" }, title: "China Controls", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-01-05" }, title: "Shareholder Letter", certainty: "confirmed" },
  {
    when: { kind: "day", date: "2026-01-14" },
    title: "Section 232 Proclamation",
    certainty: "confirmed",
    // Replaces a "Section 232 Tariffs" card dated Jul 31, 2026: no tariff action was taken that day.
    detail:
      "Proclamation 11001 on processed critical minerals ordered negotiations instead of imposing tariffs, with an update due by July 13, 2026. Source: White House fact sheet, January 14, 2026.",
  },
  { when: { kind: "day", date: "2026-01-16" }, title: "Needham Conf", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-01-19" }, title: "VRIC Conference", certainty: "confirmed" },
  {
    when: { kind: "day", date: "2026-01-30" },
    title: "Nolan Creek Acquired",
    certainty: "confirmed",
    // Replaces "Alaska Excavation" (Feb 1): Nolan Creek was bought Jan 30 and mining began in October 2026.
    detail: "Nolan Creek, Alaska gold/antimony property bought at a trustee auction. Mining operations began in October 2026. Source: USAC 8-K, October 26, 2026.",
  },
  { when: { kind: "day", date: "2026-02-23" }, title: "MINEXCHANGE SME", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-03-19" }, title: "Q4 2025 Earnings", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-03-31" }, title: "Alaska Restart", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-04-15" }, title: "Alaska Ice Melts", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-05-14" }, title: "Q1 2026 Earnings", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-08-11" }, title: "Q2 2026 Earnings", certainty: "confirmed" },
  { when: { kind: "day", date: "2026-09-24" }, title: "Trump–Xi Summit", certainty: "confirmed" }, // owner
  {
    when: { kind: "day", date: "2026-10-19" },
    title: "NA Critical Minerals Summit",
    certainty: "confirmed",
  }, // owner
  {
    when: { kind: "day", date: "2026-10-21" },
    title: "LD Micro Main Event",
    certainty: "confirmed",
    detail: "USAC presented on October 21 at LD Micro XX in Los Angeles (October 19–21).",
  }, // owner; presentation day corrected from Oct 20
  {
    when: { kind: "range", start: "2026-11-11", end: "2026-11-18" },
    title: "Q3 2026 Earnings",
    certainty: "estimated",
  },
  {
    when: { kind: "day", date: "2026-11-26" },
    title: "Thompson Falls Furnaces Online",
    certainty: "target",
    // Replaces "Smelter 6x Done" (Jan 31): that end-January target slipped and no "6x" figure was published.
    detail:
      "Management's target, at LD Micro on October 21, 2026, for the last four Thompson Falls furnaces to be running by Thanksgiving. The January 5 letter had the expansion on track for end-January; Q2 results (August 11) called it substantially complete.",
  },
  {
    when: { kind: "day", date: "2026-11-27" },
    title: "MOFCOM Suspension Ends",
    certainty: "confirmed",
    // MOFCOM Announcement 2025 No. 72 (Nov 9, 2025) suspends Section 2 of
    // Announcement 2024 No. 46 (Dec 3, 2024) "from today until Nov 27, 2026".
    // The date is the scheduled end of that suspension, not a new ban.
    detail:
      "Scheduled end of China's suspension (MOFCOM No. 72, Nov 9, 2025) of Section 2 of MOFCOM No. 46 (Dec 3, 2024): the general denial of licenses for gallium, germanium, antimony and superhard-material dual-use exports to the US. Section 1, the ban on dual-use exports to US military end users and end uses, was not suspended. Commercial exports still need Chinese export licenses. Not a guaranteed new total ban; MOFCOM can extend or change it.",
  },
  {
    when: { kind: "day", date: "2026-11-30" },
    title: "Northern Miner Symposium",
    certainty: "confirmed",
  }, // owner
  { when: { kind: "day", date: "2026-12-02" }, title: "B. Riley Conf", certainty: "confirmed" }, // owner
  {
    when: { kind: "day", date: "2027-01-01" },
    title: "Tungsten DFARS Restriction",
    certainty: "confirmed",
    detail: "Tungsten DFARS Supply-Chain Restriction",
  },
  {
    when: { kind: "month", month: "2027-03" },
    title: "Q4/FY 2026 Earnings",
    certainty: "estimated",
  },
  {
    when: { kind: "year", year: 2027 },
    title: "Thompson Falls Renovation",
    certainty: "target",
    detail: "Thompson Falls Legacy Smelter Renovation",
  },
  {
    when: { kind: "year", year: 2027 },
    title: "Alaska Revenue Start",
    certainty: "estimated",
    detail: "Alaska Operations Revenue Contribution",
  },
  {
    when: { kind: "year-end", year: 2027 },
    title: "Idaho Hydromet Completion",
    certainty: "target",
    detail: "Idaho Hydromet Facility Target Completion",
  },
  {
    when: { kind: "year", year: 2028 },
    title: "Zeolite / SCM Strategic Offtake",
    certainty: "estimated",
  },
  {
    when: { kind: "year-end", year: 2028 },
    title: "Cobalt Revenue Start",
    certainty: "target",
    detail: "Cobalt Project Revenue Contribution",
  },
];

export const UAMY_TIMELINE_EVENTS: readonly UamyTimelineEvent[] = [...UAMY_OWNER_TIMELINE_EVENTS, ...UAMY_PRESENTATION_EVENTS];

for (const event of UAMY_TIMELINE_EVENTS) assertTimelineWhen(event.when);
