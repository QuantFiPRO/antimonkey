import builtPhotoUrls from "virtual:foundry-milestone-photos";

/**
 * V16: a small historical exhibit. A few milestone notices carry the photograph published with
 * that milestone. This manifest is the one source of truth for which notice shows which
 * photograph, how it is credited and on what basis it is shown; it holds no image bytes and no
 * local paths.
 *
 * The bytes come from `virtual:foundry-milestone-photos`: both the desktop and the public build
 * resolve the same three committed, web-optimized derivatives, named by the allowlist in scripts/research/foundry/photos/manifest/foundry-milestone-approved-photos.mjs. The full rights
 * record for each is in docs/foundry-milestone-photo-rights.md.
 */
export interface MilestonePhotoSource { readonly title: string; readonly url: string; readonly published: string }
/**
 * Why a photograph may be shown publicly. No licence is claimed: each is an image its publisher
 * issued to the press or investors with the milestone, shown small, credited and linked to that
 * publisher's own release, as a historical illustration of the event it records.
 */
export interface MilestonePhotoRights {
  readonly basis: "press-release-editorial-reuse";
  readonly licensed: false;
  /** Who issued the image. */
  readonly publisher: string;
  readonly reviewed: string;
  /** The specific facts the basis rests on. */
  readonly note: string;
}
export interface MilestonePhotoEntry {
  /** The ledger event (src/shared/data/foundryLedger.ts) whose notice shows the photograph. */
  readonly eventId: string;
  readonly photoId: string;
  /** The day the photographed event took place; always the ledger event's own day. */
  readonly eventDate: string;
  readonly alt: string;
  /** Shown beside the credit: a few words, plain and confident. */
  readonly caption: string;
  readonly credit: string;
  readonly source: MilestonePhotoSource;
  /** CSS object-position of the subject; the zoom is centred on the same point. */
  readonly focus: string;
  /** Optional enlargement about `focus`, so a small figure in a wide frame still reads. */
  readonly zoom?: number;
  readonly rights: MilestonePhotoRights;
}
export interface MilestonePhoto extends MilestonePhotoEntry { readonly url: string }

const REVIEWED = "2026-10-14";

const ENTRIES: readonly MilestonePhotoEntry[] = [
  {
    eventId: "expansion-ceremony", photoId: "thompson-falls-groundbreaking", eventDate: "2025-09-25",
    alt: "Governor Greg Gianforte speaks at a USAC podium beside flags and a crane at the Thompson Falls groundbreaking ceremony.",
    caption: "Gov. Gianforte at the groundbreaking",
    credit: "Montana Governor's Office",
    source: { title: "Governor Gianforte Celebrates Expansion of U.S. Antimony in Thompson Falls", url: "https://news.mt.gov/Governors-Office/Governor_Gianforte_Celebrates_Expansion_of_US_Antimony_in_Thompson_Falls", published: "2025-09-25" },
    focus: "62% 50%", zoom: 1.6,
    rights: { basis: "press-release-editorial-reuse", licensed: false, publisher: "Montana Governor's Office", reviewed: REVIEWED,
      note: "News photograph in the Governor's release of that day (news.mt.gov); the page states no licence or restriction. A state agency work, not a federal public-domain one." },
  },
  {
    eventId: "radersburg-wet", photoId: "radersburg-ribbon-cutting", eventDate: "2026-07-07",
    alt: "Gary C. Evans speaks at a USAC podium before the company banner, U.S. and Montana flags, sledgehammers and a rock pile at the Radersburg mill.",
    caption: "Rock breaking and ribbon cutting at Radersburg",
    credit: "Company photograph",
    source: { title: "United States Antimony Corporation Announces Today \"Wet Commissioning\" of Its Radersburg Flotation Mill", url: "https://www.accessnewswire.com/newsroom/en/metals-and-mining/united-states-antimony-corporation-announces-today-%22wet-commissioning%22-of-its-rad-1187169", published: "2026-07-07" },
    focus: "42% 45%", zoom: 1.4,
    rights: { basis: "press-release-editorial-reuse", licensed: false, publisher: "U.S. Antimony Corporation", reviewed: REVIEWED,
      note: "Company photograph of its own ceremony, supplied by the Antimonkey owner and already published on the public Calendar; the company's release of that day announces the event." },
  },
  {
    eventId: "stibnite-haul", photoId: "stibnite-hill-vein", eventDate: "2026-08-25",
    alt: "A yellow CAT excavator arm works a layered rock face on Stibnite Hill, with the stibnite vein circled and labelled.",
    caption: "Working the stibnite vein on Stibnite Hill",
    credit: "US Antimony · SEC Exhibit 99.1",
    source: { title: "United States Antimony Provides Update on Mining Success at Stibnite Hill, Montana", url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926100539/tm2623553d2_ex99-1.htm", published: "2026-08-25" },
    focus: "50% 45%",
    rights: { basis: "press-release-editorial-reuse", licensed: false, publisher: "U.S. Antimony Corporation", reviewed: REVIEWED,
      note: "Image furnished publicly by the company in its Form 8-K Exhibit 99.1 (second image); EDGAR carries no reuse licence for it." },
  },
];
export const MILESTONE_PHOTOS: readonly MilestonePhotoEntry[] = Object.freeze(ENTRIES.map(entry => Object.freeze({ ...entry, source: Object.freeze({ ...entry.source }) })));

const BY_EVENT = new Map(MILESTONE_PHOTOS.map(entry => [entry.eventId, entry]));

/** The photograph a milestone notice shows, with its bundled URL, or null when this milestone has none. */
export function milestonePhoto(eventId: string, urls: Readonly<Record<string, string>> = builtPhotoUrls): MilestonePhoto | null {
  const entry = BY_EVENT.get(eventId);
  const url = entry ? urls[entry.photoId] : undefined;
  return entry && typeof url === "string" && url.length > 0 ? { ...entry, url } : null;
}
