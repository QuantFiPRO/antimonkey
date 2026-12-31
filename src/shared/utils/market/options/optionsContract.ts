// Human-readable option contracts and one time format for the whole flow page.
//
// The tape stores contracts as OCC symbols (`O:UAMY280121C00005000`). That
// string is the right key to hold and the wrong thing to show: nothing about
// "280121C00005000" tells you it is a January 2028 five-dollar call. The raw
// symbol stays the identity used for filtering; it is never what gets shown.

const ET = "America/New_York";

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** `O:UAMY280121C00005000` — optional prefix, root, YYMMDD, C/P, strike×1000. */
const OCC_RE = /^(?:O:)?([A-Z]{1,6})(\d{6})([CP])(\d{8})$/;

export interface ParsedContract {
  root: string;
  /** ISO calendar date, `YYYY-MM-DD`. */
  expiration: string;
  right: "call" | "put";
  strike: number;
}

/**
 * Split an OCC symbol. Returns null for anything that does not match, so a
 * caller can fall back to showing the raw string rather than a wrong one.
 */
export function parseOccSymbol(symbol: string): ParsedContract | null {
  const match = OCC_RE.exec(symbol.trim().toUpperCase());
  if (!match) return null;
  const [, root, yymmdd, rightCode, strikeDigits] = match;
  const year = 2000 + Number(yymmdd.slice(0, 2));
  const month = Number(yymmdd.slice(2, 4));
  const day = Number(yymmdd.slice(4, 6));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return {
    root,
    expiration: `${year}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`,
    right: rightCode === "C" ? "call" : "put",
    strike: Number(strikeDigits) / 1000,
  };
}

/** `$5`, `$7.50` — whole dollars stay whole. */
export function formatStrike(strike: number): string {
  return Number.isInteger(strike) ? `$${strike}` : `$${strike.toFixed(2)}`;
}

/** `Jan 21 '28` from an ISO date. Falls back to the input if it is not one. */
export function formatExpiry(expiration: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiration);
  if (!match) return expiration;
  const [, year, month, day] = match;
  const name = MONTH_SHORT[Number(month) - 1];
  if (!name) return expiration;
  return `${name} ${Number(day)} '${year.slice(2)}`;
}

/** `Jan 21 '28 $5 C` — the page's one contract label. */
export function formatContract(
  expiration: string,
  strike: number,
  right: "call" | "put",
): string {
  return `${formatExpiry(expiration)} ${formatStrike(strike)} ${right === "call" ? "C" : "P"}`;
}

/** The same label straight from an OCC symbol, raw string if it will not parse. */
export function contractLabel(symbol: string): string {
  const parsed = parseOccSymbol(symbol);
  if (!parsed) return symbol.replace(/^O:/, "");
  return formatContract(parsed.expiration, parsed.strike, parsed.right);
}

// ─── One clock for the whole page ────────────────────────────────────────────

/**
 * `1:16:56 PM` — 12-hour Eastern, always with seconds.
 *
 * Every timestamp on the flow page goes through here so notable prints, the
 * tape, and hover labels name the same instant the same way.
 */
export function etClock(iso: string | number): string {
  const ms = typeof iso === "number" ? iso : Date.parse(iso);
  if (!Number.isFinite(ms)) return "N/A";
  return new Date(ms).toLocaleTimeString("en-US", {
    timeZone: ET,
    hour12: true,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** `09/17` — the date qualifier used when a window spans more than one session. */
function etDate(iso: string | number): string {
  const ms = typeof iso === "number" ? iso : Date.parse(iso);
  if (!Number.isFinite(ms)) return "N/A";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: ET,
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

/** The clock alone within one session, date-qualified across several. */
export function etStamp(iso: string | number, withDate = false): string {
  const clock = etClock(iso);
  if (!withDate || clock === "N/A") return clock;
  return `${etDate(iso)} ${clock}`;
}

/** `Sep 17` — axis and header dates, matching the rest of the app's date style. */
export function etDayLabel(iso: string | number): string {
  const ms = typeof iso === "number" ? iso : Date.parse(iso);
  if (!Number.isFinite(ms)) return "N/A";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: ET,
    month: "short",
    day: "numeric",
  }).format(new Date(ms));
}

/**
 * A bucket is a span, not an instant, so it gets the coarser label: `2:30 PM` for
 * an intraday bucket, `Sep 17` for a daily one. Instants — prints — always use
 * `etStamp`. Those are the page's only two time formats.
 */
export function etBucketLabel(start: number, bucketMs: number): string {
  if (!Number.isFinite(start)) return "N/A";
  // A day bucket is aligned to UTC midnight, which is 19:00 or 20:00 the
  // previous day in New York — labelling it by its start would name every
  // session a day early. Its midpoint sits in the morning of the ET day whose
  // session it actually holds.
  if (bucketMs >= 86_400_000) return etDayLabel(start + bucketMs / 2);
  return new Date(start).toLocaleTimeString("en-US", {
    timeZone: ET,
    hour12: true,
    hour: "numeric",
    minute: "2-digit",
  });
}
