/** SEC-filed agreement, not the announcement or a claim of present operations. */
export const IDAHO_AGREEMENT = {
  title: "US Americas Refining JV, LLC",
  effectiveDate: "February 10, 2026",
  url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926032049/uamy-20251231xex10d1.htm",
  source: "SEC Exhibit 10.1 · 2025 Form 10-K",
  overview: [
    ["Members", "U.S. Silver-Idaho holds 51%; USAC Galena holds 49% and serves as operator. Each appoints three committee representatives."],
    ["Purpose", "Construct an Idaho antimony refinery and laboratory, with later expansion to other metals."],
    ["Contributions", "The agreement provides for a project site and a technology sublicense."],
    ["Parent guarantees", "United States Antimony and Americas Gold and Silver guarantee their subsidiaries’ obligations."],
  ],
  guide: [
    ["Article III · §3.3", "Related agreements: 60-day negotiation goal; construction suspension rights after 90 days, subject to 30 days’ notice and cure."],
    ["Article IV", "Capital contributions, funding defaults and budgets."],
    ["Article VII · §7.3", "Major decisions require committee approval."],
    ["Articles X–XI", "Transfers, buy/sell provisions and dissolution."],
    ["Exhibit notice", "Some commercially sensitive information is omitted from the filed agreement."],
  ],
  note: "Summary of the original agreement; subsequent amendments, funding and construction status require separate evidence. Read the complete filed agreement for its full terms.",
} as const;
