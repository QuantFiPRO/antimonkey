// Deterministic keyword lanes for the "What moves UAMY" study. The event title
// decides first, then the notes, then the row's own type.
import type { TimelineRecord } from "../../../shared/support/model/types";

export type LaneKey =
  | "contracts"
  | "operations"
  | "policy"
  | "earnings"
  | "analysts"
  | "institutions"
  | "insiders"
  | "corporate"
  | "peers"
  | "media";

export const LANES: readonly { key: LaneKey; label: string; short: string }[] = [
  { key: "contracts", label: "Contracts", short: "Contracts" },
  { key: "operations", label: "Operations", short: "Operations" },
  { key: "policy", label: "China and policy", short: "Policy" },
  { key: "earnings", label: "Earnings", short: "Earnings" },
  { key: "analysts", label: "Analysts", short: "Analysts" },
  { key: "institutions", label: "Institutions", short: "Funds" },
  { key: "insiders", label: "Insiders", short: "Insiders" },
  { key: "corporate", label: "Capital and board", short: "Capital" },
  { key: "peers", label: "Peers and M&A", short: "Peers" },
  { key: "media", label: "Media", short: "Media" },
];

/** Entries that describe the tape itself: price records, positioning, options
 * whales, commodity spot prints. Their session return is the observation. */
const TAPE: readonly RegExp[] = [
  /\bath\b/i,
  /all[- ]time high/i,
  /worst day|best session|closes? (?:up|down)|\bfell ~?\d|intraday|bounces?\b|sma\b|sub-\$\d|double digits/i,
  /short interest|borrow|\bctb\b|off[- ]exchange|dark pool|gamma|opex|\biv%|whales?\b|unusual|\bdtc\b|russell|\bleaps\b|trading day|soar/i,
  /spot \$|\+\d+(?:\.\d+)?%/i,
];

const RULES: readonly (readonly [LaneKey, RegExp])[] = [
  ["media", /\bnma\b|association/i],
  ["institutions", /\b13[fg]s?\b|\bholder\b|raises stake|new stake|new position|blackrock|vanguard|state street|citadel|t\. ?rowe|\bubs\b|voya|van ?eck|goldman|ameriprise|truist|citigroup|marshall wace|kempner|frontier capital|\bxme\b|nuveen|swiss national|institutions\b|fund flow|pension|\betf\b/i],
  ["insiders", /\binsiders?\b|\bform (?:4|144)s?\b|\bbuys? [\d,.]+k? shares\b|\bcluster buys?\b/i],
  ["corporate", /\bshelf\b|\batm\b|at-the-market|securities purchase|\boffering\b|placement|institutional \$|repurchase|buyback|authorized shares|dilution|\bboard\b|\bdirector\b|appoint\w*|\bcfo\b|ceo agreement|promoted|\bnamed\b|\bvps?\b|reincorporat\w*|uplist\w*|nyse (?:classic|american)|nyse:american|14a\b|proxy|\bvote\b|auditor|investor presentation|registers/i],
  ["analysts", /\bpt\b|price target|\btarget\b|\bbuy\b|\brating|outperform|initiat\w*|coverage|reiterat\w*|upgrade\w*|downgrade\w*|research report|\banalysts?\b|equity report|\brerate/i],
  ["earnings", /earnings|guidance|\brevenue:|\beps\b/i],
  ["peers", /\bppta\b|perpetua|\busar\b|korea zinc|yeongpung|\bmbk\b|\bteck\b|\brmx\b|atmyf|bald hill|hammer metals|\blrv\b|jpmorgan/i],
  ["contracts", /\bdla\b|\bdod\b|\bdow\b|department of war|\bidiq\b|delivery order|\bgrant\b|\bexim\b|export-import|\bcontract\b|\baward\w*/i],
  ["policy", /china|chinese|beijing|mofcom|\bxi\b|trump|white house|administration|congress|house (?:passes|hearing)|senate|lawmakers|\bg7\b|\bg20\b|tariff|tarrif|export|\bban\b|stockpile|sanction|rubio|bessent|hegseth|\b232\b|zimbabwe|congo|\bdrc\b|rwanda|\bbis\b|\bdoe\b|\bdpas\b|price floors?|greenland|iran|japan|korea|saudi|\buae\b|qatar|malaysia|\be\.u\.|\beu\b|minister|defense bill|military budget|national emergency|truce|trade deal|mineral law|stargate|genesis mission/i],
  ["media", /conference|summit|podcast|interview|webinar|webcast|fireside|symposium|convention|\bexpo\b|luncheon|capital markets/i],
  ["operations", /smelt|\bmines?\b|mining|\bmill\b|flotation|hydromet|stibnite|thompson falls|tfalls|madero|bolivia|alaska|nolan|fostung|tungsten|cobalt|zeolite|\bbrz\b|claims|acres|permit|shipment|feedstock|ingots|capacity|expansion|\bjv\b|acquir|acquisition|groundbreaking|production|furnace|deliver|flake|\btpm\b|ownership|devils backbone|exploration|\bmontana\b/i],
  ["media", /\bfox\b|bloomberg|cnbc|nyse tv|docuseries|episode|presents?\b|roundtable|zerohedge|tweet|twitter|\bclip\b|facebook|pdac|bell ringing|media blitz|transcript|article|reuters|nikkei|\bclub\b|pitches/i],
];

const TYPE_FALLBACK: Readonly<Record<string, LaneKey | "tape">> = {
  pt: "analysts",
  "13f": "institutions",
  insider: "insiders",
  earnings: "earnings",
  conference: "media",
  investor: "media",
  interview: "media",
  tung: "tape",
};

function matchRules(text: string): LaneKey | null {
  if (!text.trim()) return null;
  for (const [lane, pattern] of RULES) if (pattern.test(text)) return lane;
  return null;
}

/** Lane for a timeline row, "tape" for rows that describe the move itself, null for nothing classifiable. */
export function classifyEvent(row: Pick<TimelineRecord, "event" | "notes" | "type">): LaneKey | "tape" | null {
  const event = (row.event ?? "").trim();
  const notes = (row.notes ?? "").trim();
  const lead = event || notes;
  if (!lead) return null;
  if (TAPE.some((pattern) => pattern.test(lead))) return "tape";
  const fallback = TYPE_FALLBACK[(row.type ?? "").toLowerCase()];
  if (fallback === "tape") return "tape";
  return matchRules(event) ?? matchRules(notes) ?? fallback ?? null;
}
