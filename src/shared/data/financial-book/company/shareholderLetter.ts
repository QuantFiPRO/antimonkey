/**
 * Reviewed archival correspondence, separate from the audited financial snapshot.
 * Each letter is filed under the year it reviews, which its binder tab names: the
 * January 5, 2026 letter looks back at 2025 (the company's own PDF is titled 2025).
 * Both print their SEC Exhibit 99.1 text; the desktop adapter replaces the 2025
 * letter with the supplied PDF's facsimile. See docs/financial-book/SHAREHOLDER-LETTER.md.
 */
export const shareholderLetter = {
  id: "usac-shareholder-letter-2026-01-05",
  companyName: "United States Antimony Corporation",
  date: "2026-01-05",
  dateLabel: "January 5, 2026",
  salutation: "Dear Shareholder:",
  signatory: { name: "Gary C. Evans", title: "Chairman & CEO", closing: "Very truly yours," },
  source: {
    id: "sec-8k-2026-01-05-ex99-1",
    title: "January 5, 2026 shareholder letter · SEC Exhibit 99.1",
    url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926000409/tm261769d1_ex99-1.htm",
    accession: "0001104659-26-000409",
    publicationDate: "2026-01-05",
    filingUrl: "https://www.sec.gov/Archives/edgar/data/101538/000110465926000409/tm261769d1_8k.htm",
    filingStatus: "furnished-under-item-7.01",
    letterheadArtworkUrl: "https://www.sec.gov/Archives/edgar/data/101538/000110465926000409/tm261769d1_ex99-1img01.jpg",
    signatureArtworkUrl: "https://www.sec.gov/Archives/edgar/data/101538/000110465926000409/tm261769d1_ex99-1imgsig.jpg",
    reviewedOn: "2026-10-13",
  },
  historicalNote: "Management's views and forecasts as of January 5, 2026. Archived correspondence; not current guidance or verified outcomes.",
  omitted: "The handwritten signature and the forward-looking statements notice appear only in the original at sec.gov.",
  reproduction: {
    treatment: "sec-exhibit-text-with-source",
    /** The letter body as furnished in SEC Exhibit 99.1; the forward-looking notice is linked, not printed. */
    completeLetterReproduced: true,
    signatureReproduced: false,
    letterheadFacsimileReproduced: false,
    artworkPermission: "not-established-by-SEC-text-reuse-policy",
    policyUrls: [
      "https://www.sec.gov/files/about/webmaster-faq.htm",
      "https://www.sec.gov/about/privacy-information",
      "https://www.usa.gov/government-copyright",
    ],
  },
} as const;

/** The letter for 2026, dated and furnished December 30, 2026; text in shareholderLetter2026SecText.ts. */
export const shareholderLetter2026 = {
  id: "usac-shareholder-letter-2026-12-30",
  companyName: "United States Antimony Corporation",
  date: "2026-12-30",
  dateLabel: "December 30, 2026",
  salutation: "Dear Shareholder:",
  signatory: { name: "Gary C. Evans", title: "Chairman and CEO", closing: "Very truly yours," },
  source: {
    url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926141493/tm2632927d1_ex99-1.htm",
    accession: "0001104659-26-141493",
    publicationDate: "2026-12-30",
    filingUrl: "https://www.sec.gov/Archives/edgar/data/101538/000110465926141493/tm2632927d1_8k.htm",
    filingStatus: "furnished-under-item-7.01",
    reviewedOn: "2026-12-30",
  },
  historicalNote: "Management's views and forecasts as of December 30, 2026. Company correspondence; not verified outcomes.",
  /** What the exhibit carries beyond the letter. */
  omitted: "The forward-looking statements notice appears only in the original at sec.gov.",
} as const;

/** What a printed letter needs from its record. */
export type PrintedShareholderLetter = Pick<typeof shareholderLetter | typeof shareholderLetter2026,
  "companyName" | "date" | "dateLabel" | "salutation" | "signatory" | "historicalNote" | "omitted"> & { source: { url: string; accession: string; publicationDate: string } };

/** The 2026 letter's binder pages. */
export const SHAREHOLDER_LETTER_2026_PAGE_IDS = ["shareholder-letter-2026-1", "shareholder-letter-2026-2", "shareholder-letter-2026-3", "shareholder-letter-2026-4"] as const;

/** The 2025 letter's four source pages, one binder page each. */
export const SHAREHOLDER_LETTER_PAGE_IDS = ["shareholder-letter-1", "shareholder-letter-2", "shareholder-letter-3", "shareholder-letter-4"] as const;

/** One typeset line fragment in print units; positions are final, never re-flowed by the renderer. */
export interface ShareholderLetterBlock {
  kind: "paragraph" | "heading" | "bullet" | "subbullet" | "disclosure";
  role?: "blessing" | "valediction" | "signature" | "cc";
  text: string;
  sourceParagraph: number;
  continued: boolean;
  lines: readonly string[];
  /** First baseline; later lines advance by `leading` unless `lineYs` gives each baseline. */
  y: number;
  x: number;
  size: number;
  leading: number;
  face: "serif" | "serifBold" | "serifItalic" | "letter" | "letterAlt" | "letterAltItalic";
  align: "start" | "middle";
  /** Each line's baseline, as the source sets it. */
  lineYs?: readonly number[];
  /** Extra space per word gap that justifies each line to the measure; 0 leaves it ragged. */
  wordSpacing?: readonly number[];
  /** The bullet glyph's position on a bullet's first line. */
  bulletX?: number;
  /** Underlined words as [line index, start, end] advances measured with the print metrics. */
  underlines?: readonly { line: number; x: number; width: number }[];
}

export interface ShareholderLetterPage {
  id: typeof SHAREHOLDER_LETTER_PAGE_IDS[number] | typeof SHAREHOLDER_LETTER_2026_PAGE_IDS[number];
  heading: string;
  paragraphs: readonly string[];
  includesSalutation: boolean;
  includesAttribution: boolean;
  treatment: "private-full-text" | "sec-exhibit-text";
  blocks?: readonly ShareholderLetterBlock[];
}
