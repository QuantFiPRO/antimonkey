/**
 * Word counts for the "Source Reference" transcript records — UAMY appearances
 * whose only transcript is licensed (Quartr via StockAnalysis) or a recording.
 * Their PocketBase records hold metadata and links, never the text, and were
 * created with `length: 0`, so the list's Length column reads them from here.
 *
 * Counted 2026-10-15 from the source transcripts (the Noble recording from
 * YouTube's English captions); provenance is `scripts/research/imports/transcripts/uamy-transcript-refs.json`
 * (`words`). Keys are the records' deterministic ids (`referenceRecordId`).
 * Only the counts are kept.
 */
export const REFERENCE_TRANSCRIPT_WORDS: Readonly<Record<string, number>> = {
  "1aed53575b60927": 4696, // 2026-04-01 Lytham Partners Industrials & Basic Materials Summit
  "14878aad8993280": 904, // 2026-06-12 Annual Meeting of Shareholders
  "8f4a7de7e2bbe7d": 4716, // 2025-03-11 Q1 Investor Summit (Virtual)
  "1581fe540304b25": 3972, // 2025-03-19 Sidoti March Small-Cap Virtual Investor Conference
  "d47cdf8124b7dc2": 5805, // 2025-09-16 Q3 Investor Summit (Virtual)
  "526b507f1ba7f9a": 5112, // 2025-09-30 Lytham Partners Fall Investor Conference
  "95f5044436178cc": 2557, // 2024-09-10 H.C. Wainwright Global Investment Conference
  "f1919d575a147b1": 5443, // 2024-10-16 MicroCap Rodeo Fall Conference
  "2ce3b3691f597dd": 3989, // 2024-09-25 Noble Capital Markets Basic Industries (recording)
};
