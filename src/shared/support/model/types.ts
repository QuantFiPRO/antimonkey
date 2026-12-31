export interface QuoteData {
  /** Genuine provider observation time, never the request time. */
  timestamp?: number;
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  volume: number;
  previousClose: number;
  high: number;
  low: number;
  open: number;
  vwap: number;
  date: string;
  marketCap: number;
  dayHigh: number;
  dayLow: number;
}

export interface KeyStats {
  marketCap: number;
  avgVolume: number;
  avgVolume10D: number;
  nextEarningsDate: Date | null;
  sharesShort: number;
  shortRatio: number;
  shortPercentOfFloat: number;
  sharesOutstanding: number;
  floatShares: number;
  heldPercentInsiders: number;
  heldPercentInstitutions: number;
}

export interface LeadershipRecord {
  id: string;
  name: string;
  position: string;
  joined: string;
  background: string;
  notes: string;
  created: string;
  updated: string;
}

/** Writable subset of LeadershipRecord — what create/update accept. */
export interface LeadershipDraft {
  name: string;
  position: string;
  joined: string;
  background: string;
  notes: string;
}

export interface ProjectRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  project_name: string;
  location: string;
  phase: string;
  status: string;
  percent_complete: number;
  capacity_size: string;
  target_completion: string;
  picture: string;
  created: string;
  updated: string;
}

export interface TranscriptRecord {
  id: string;
  title: string;
  text: string;
  type: string;
  date: string;
  datetime: string;
  length: number;
  transcript: string;
  created: string;
  updated: string;
}

export interface EcosystemRecord {
  id: string;
  created?: string;
  updated?: string;
  sourceAsOf?: string;
  Research_Note?: string;
  Ticker: string;
  Business_Name: string;
  Country: string;
  Market_Cap: number;
  Primary_Minerals: string;
  Projects_Asset: string;
  Region_District: string;
  Relationship: string | string[];
  UAMY_Relevance: string;
  Link: string;
  DoD: boolean;
  Offtake: string;
}

export interface TimelineRecord {
  id: string;
  collectionId: string;
  event: string;
  date: string;
  notes: string;
  type: string;
  /** The first image's file name, or "" (the field may hold several; see `images`). */
  image: string;
  /** Every image's file name, in PocketBase's order. */
  images?: string[];
  /** Public context/source text shown only in the opened-day view. Absent on older schemas. */
  details?: string;
  /** "x,y,zoom" crop of the image in a day cell ("" = centered). Absent on older schemas. */
  image_focus?: string;
  created: string;
  updated: string;
}

/** Writable subset of TimelineRecord — what create/update accept.
 *  `date` must come from utils/calendarDate: "YYYY-MM-DD HH:mm:ss.SSSZ". */
export interface TimelineDraft {
  event: string;
  date: string;
  notes: string;
  type: string;
  details?: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  weekdays?: number[];
}

export interface ChecklistTier {
  id: string;
  label: string;
  timeLabel: string;
  startHour: number | null;
  endHour: number | null;
  items: ChecklistItem[];
}

export type ChecklistState = Record<string, boolean>;

/** How often a checklist item comes back around. */
export type ChecklistCadence =
  | "daily"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "yearly";

/**
 * `anchored` pins an item to specific days ("the 1st of the month", "Fridays")
 * and it only shows on those days. `floating` means "once per period, whenever"
 * — the item shows every day of its period until it is checked off.
 */
export type ChecklistRecurrenceMode = "anchored" | "floating";

export interface ChecklistRecurrence {
  cadence: ChecklistCadence;
  mode: ChecklistRecurrenceMode;
  /** weekly + anchored: days of week (0=Sun) the item is due. */
  weekdays?: number[];
  /** biweekly + anchored: the single weekday the item lands on. */
  weekday?: number;
  /** biweekly + anchored: any date inside a "due" fortnight, sets the parity. */
  anchorDate?: string;
  /** monthly/quarterly/yearly + anchored: day of month, clamped to month length. */
  dayOfMonth?: number;
  /** quarterly + anchored: which month within the quarter (1–3). */
  monthOfQuarter?: 1 | 2 | 3;
  /** yearly + anchored: calendar month (1–12). */
  month?: number;
}

/** A user-editable checklist item. Supersedes the hardcoded `ChecklistItem`. */
export interface ChecklistItemDef {
  id: string;
  label: string;
  /** Time-of-day tier, or null for an item with no time. */
  tierId: string | null;
  recurrence: ChecklistRecurrence;
}

/**
 * Completion keyed by period rather than by day, so a monthly item checked on
 * the 3rd stays checked until the month turns over.
 * `{ periodKey: { itemId: true } }`
 */
export type ChecklistDoneState = Record<string, Record<string, boolean>>;

export type ContentAttachmentKind = "markdown" | "csv";
export type ContentIdeaSizeName = "compact" | "standard" | "wide" | "tall";
/** A card shape as `"<cols>x<rows>"` in the original 12-column track unit, e.g. `"6x4"`; half tracks end in .5, e.g. `"5.5x3.5"`. */
export type ContentIdeaSpan = `${number}x${number}`;
/** Persisted card shape: a span, or a legacy preset name from before spans existed. */
export type ContentIdeaSize = ContentIdeaSizeName | ContentIdeaSpan;

export interface ContentAttachment {
  kind: ContentAttachmentKind;
  file: string;          // generated filename inside content/files/
  name: string;          // original filename shown in the UI
  mime: string;
  preview?: string;      // bounded text used by compact cards without reading the full file
}

export interface ContentIdea {
  id: string;           // crypto.randomUUID()
  text: string;         // idea title or image caption; may be empty for image ideas
  description?: string; // longer free-form notes under the title
  image?: string;       // legacy single-image filename inside content/images/
  images?: string[];    // current ordered image filenames inside content/images/
  attachment?: ContentAttachment;
  created: string;      // ISO timestamp
  updated?: string;     // ISO timestamp of the last edit; absent means never edited
  pinned?: boolean;     // floats to the front of the board
  size?: ContentIdeaSize; // optional card shape; the default 6x4 stays implicit
  col?: number;          // board track (1-12) the card was dropped on; absent = auto-placed
  row?: number;          // 1-based board row; absent = legacy automatic placement
  isPublic?: boolean;    // the web Notes page lists a note only when this is true
}

/** One daily OHLCV bar as the stores return it: `time` is an ISO timestamp. */
export interface OHLCVPoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface DailyPrice {
  date: string; // "YYYY-MM-DD"
  close: number;
  pctChange: number;
}

export type TimeRange =
  | "1D"
  | "1W"
  | "1M"
  | "3M"
  | "6M"
  | "9M"
  | "1Y"
  | "2Y"
  | "3Y"
  | "5Y"
  | "10Y"
  | "15Y"
  | "MAX";
