import type { TranscriptRecord } from "../../../../../support/model/types";

/**
 * Shorter names, by record id, for titles too long to sit on one line on a
 * phone. The owner approved renaming them (Nov 13, 2026); the stored records
 * keep their original titles until PocketBase is updated to match.
 */
const SHORT_TITLES: Record<string, string> = {
  "43c9d5344f990de": "Investor Presentation Aug 2026",
  "1ytwaxj6ztxd6ca": "Businessweek: Minerals Investment",
  "xlykonzt6tri4rl": "Exploring Mining Podcast: Gary Evans",
  "565jxjolfxcshbq": "Schwab Network: NYSE Uplisting",
  "ww3okxb4tr71wj3": "Iran Mission and Munitions Supply",
  "4wgysc2o61qkc56": "Americas Gold & Silver JV",
  "n3yq6tzpyg66glm": "Fox Business: UAMY USAS JV",
  "7v7jjtooxa8xia9": "BAA Defense Stockpile Qualification",
  "gt9ek5q0r243ry9": "Progress on Government Contracts",
  "r9mzje65a9sdj9f": "17th Southwest IDEAS Conference",
  "1tvjouo7aqns6wk": "The Wild Ride of Gary Evans",
  "2u1p2e4gp4sz5s4": "Robert Friedland on Critical Minerals",
  "zs3gmk9ljn68vnv": "DLA Antimony Ingots Justification",
  "arz7ozxw73awt1i": "IDIQ Solicitation",
  "saqsm4yjz8b8fpa": "Hotter Commodities: DoD Talks",
  "2ce3b3691f597dd": "Noble Capital Markets Conference",
  "oot6s14txdcfl81": "Q3 2023 Review and Investor Update",
  "5n1d03066zcexhn": "Evans' First Presentation as Chairman",
};

/** The title a transcript is listed under: its short name when it has one. */
export function transcriptTitle(transcript: Pick<TranscriptRecord, "id" | "title">): string {
  return (SHORT_TITLES[transcript.id] ?? transcript.title ?? "").replace(/\s+/g, " ").trim();
}
