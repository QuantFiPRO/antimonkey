/**
 * Records of the public transcript list that are verified copies of an SEC filing the company itself
 * furnished: the one case where full text of a corporate document is intentionally published.
 *
 * A record is only treated as an SEC disclosure while ALL of this holds, and the export and the public
 * bundle guard check the same things through this module:
 *   - its PocketBase id is listed here;
 *   - the SHA-256 of its normalized body text equals `bodySha256` (so an edited or replaced record
 *     is simply an unverified record again, and the ordinary private-text fingerprints apply to it);
 *   - the published copy ends with the footer built from this entry, naming the filing, its date and
 *     the sec.gov exhibit link, so a reader can always reach the original.
 *
 * The PocketBase record is read, never written. `bodySha256` was taken from the stored record on
 * 2026-10-14 after comparing its text word for word with the exhibit (every word of the letter body
 * matches; the exhibit header and the forward-looking statements notice are not in the record, and
 * the record adds the typed signature name). The exhibit file itself hashed to `exhibitSha256` on that day.
 * Reuse of the text is by the company's own public furnishing; the footer credits the company.
 */
import { createHash } from "node:crypto";

export const SEC_DISCLOSURES = Object.freeze({
  "17jbnlpm371djo6": Object.freeze({
    form: "8-K",
    exhibit: "99.1",
    exhibitTitle: "Letter to Shareholders",
    registrant: "United States Antimony Corporation",
    cik: "101538",
    accession: "0001104659-26-000409",
    disclosed: "2026-01-05",
    disclosedLabel: "January 5, 2026",
    filingUrl: "https://www.sec.gov/Archives/edgar/data/101538/000110465926000409/tm261769d1_8k.htm",
    exhibitUrl: "https://www.sec.gov/Archives/edgar/data/101538/000110465926000409/tm261769d1_ex99-1.htm",
    bodySha256: "bc7d05f811562d85ac6c8c52d7a15390d9a655750af8d4cd4722bbb73d146abb",
    exhibitSha256: "2c1af113169bf60f11b63766b39e27cc732ae996d73bbef92777a2323dde333b",
    omitted: "the exhibit header and its forward-looking statements notice",
  }),
});

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-" };

/** Visible text of an HTML body with entities, quote styles and whitespace made comparable. */
export function normalizeDisclosureBody(html) {
  return String(html ?? "")
    .replace(/<\s*(?:br\s*\/?|\/p|\/div|\/h\d|\/li)\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) =>
      dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (NAMED[name.toLowerCase()] ?? whole))
    .normalize("NFC")
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/ /g, " ")
    .replace(/\s+/g, " ").trim();
}

export const bodyDigest = html => createHash("sha256").update(normalizeDisclosureBody(html)).digest("hex");

/** The reader-facing source note appended to a verified record's body. Plain tags only: the page renders no classes. */
export function disclosureFooter(entry) {
  return `<hr><p><strong>Source:</strong> Form ${entry.form}, Exhibit ${entry.exhibit} (${entry.exhibitTitle}), furnished to the SEC by ${entry.registrant} on ${entry.disclosedLabel} (accession ${entry.accession}). ` +
    `Read the complete exhibit at <a href="${entry.exhibitUrl}">sec.gov</a> or the <a href="${entry.filingUrl}">Form ${entry.form}</a>. ` +
    `This copy omits ${entry.omitted}, which appear in the original. The letter is the company's.</p>`;
}

/**
 * The published body for a record: the stored body plus the source footer when the record is the
 * verified copy of its SEC exhibit, otherwise the stored body unchanged.
 */
export function withSecProvenance(id, html, disclosures = SEC_DISCLOSURES) {
  const entry = Object.hasOwn(disclosures, id) ? disclosures[id] : null;
  if (!entry || typeof html !== "string" || bodyDigest(html) !== entry.bodySha256) return html;
  return `${html}${disclosureFooter(entry)}`;
}

/**
 * Whether a published record is a verified SEC disclosure exactly as the export makes it: listed id,
 * the footer built from the listed entry at its end, and the remaining body hashing to the listed digest.
 */
export function isVerifiedSecDisclosure(record, disclosures = SEC_DISCLOSURES) {
  const id = typeof record?.id === "string" ? record.id : "";
  const entry = Object.hasOwn(disclosures, id) ? disclosures[id] : null;
  if (!entry || typeof record.transcript !== "string" || !String(record.date).startsWith(entry.disclosed)) return false;
  const footer = disclosureFooter(entry);
  return record.transcript.endsWith(footer) && bodyDigest(record.transcript.slice(0, -footer.length)) === entry.bodySha256;
}

/** The stored copy of the shareholder letter that was compared word for word with Exhibit 99.1. */
export const SEC_LETTER_ID = "17jbnlpm371djo6";
export const SEC_LETTER_FIXTURE = "scripts/fixtures/pocketbase-uamy-transcripts-17jbnlpm371djo6.html";

/** Words only: bullets and ellipsis styles made comparable, so a printed paragraph can be found in the stored body. */
export const letterWords = text => normalizeDisclosureBody(text)
  .replace(/&hellip;|…/g, "...").replace(/&bull;|•/g, " ").replace(/\s+/g, " ").trim();

/**
 * A checker for "this text is part of the verified SEC letter", or null when the stored copy no longer hashes to
 * the pinned digest (then nothing is treated as verified, and the public build fails closed).
 */
export function verifiedSecLetterText(storedHtml, disclosures = SEC_DISCLOSURES) {
  const entry = disclosures[SEC_LETTER_ID];
  if (!entry || typeof storedHtml !== "string" || bodyDigest(storedHtml) !== entry.bodySha256) return null;
  const body = letterWords(storedHtml);
  return text => { const words = letterWords(text); return words.length > 0 && body.includes(words); };
}
