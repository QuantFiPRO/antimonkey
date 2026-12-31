// Text analysis shared by content note cards, the spotlight, and the editor.

// Bare URLs as GFM autolinks them, plus the markdown-link form so [foo](url) counts too.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()[\]"']+[^\s<>()[\]"'.,;:!?]/gi;
// A tag is #word starting with a letter, at a word boundary: "#123" and a mid-word
// "a#b" are both excluded, and a markdown heading needs "# " with a space so it
// never matches. Hex colours normally sit in code spans, which the renderer skips.
const TAG_RE = /(^|[\s(])#([a-z][\w-]{0,31})\b/gi;

export function extractLinks(...sources: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  for (const source of sources) {
    if (!source) continue;
    for (const match of source.matchAll(URL_RE)) {
      const url = match[0].startsWith("www.") ? `https://${match[0]}` : match[0];
      seen.add(url);
    }
  }
  return [...seen];
}

export interface TagMatch {
  /** Index of the "#", after any leading separator the pattern consumed. */
  start: number;
  end: number;
  tag: string;
}

// The single tag scanner. The tag bar and the markdown renderer both go through
// here, so the chips shown in a note can never disagree with the chips you filter by.
export function matchTags(value: string): TagMatch[] {
  const out: TagMatch[] = [];
  for (const match of value.matchAll(TAG_RE)) {
    const start = (match.index ?? 0) + (match[1]?.length ?? 0);
    out.push({ start, end: start + 1 + match[2].length, tag: match[2].toLowerCase() });
  }
  return out;
}

export function extractTags(...sources: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  for (const source of sources) {
    if (!source) continue;
    for (const match of matchTags(source)) seen.add(match.tag);
  }
  return [...seen];
}

// Collapse a URL to something readable in a chip: host, then the most identifying
// path segment. "https://www.iea.org/reports/x/executive-summary" -> "iea.org/…/executive-summary"
export function shortenUrl(url: string, maxLength = 46): string {
  let parsed: URL;
  try {
    parsed = new URL(url.startsWith("www.") ? `https://${url}` : url);
  } catch {
    return url.length > maxLength ? `${url.slice(0, maxLength - 1)}…` : url;
  }

  const host = parsed.hostname.replace(/^www\./, "");
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (!segments.length) return host + (parsed.search ? "?…" : "");

  const full = `${host}/${segments.join("/")}`;
  if (full.length <= maxLength) return full + (parsed.search ? "?…" : "");

  const last = segments[segments.length - 1];
  const tail = last.length > maxLength - host.length - 4 ? `${last.slice(0, Math.max(8, maxLength - host.length - 5))}…` : last;
  return segments.length > 1 ? `${host}/…/${tail}` : `${host}/${tail}`;
}

// Strip markdown punctuation so counts and search match what the user sees.
function plainText(source: string): string {
  return source
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_~>#|-]+/g, " ");
}

export function wordCount(...sources: (string | undefined)[]): number {
  const text = plainText(sources.filter(Boolean).join(" ")).trim();
  return text ? text.split(/\s+/).length : 0;
}

export function relativeTime(iso: string | undefined): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (days < 365) return `${Math.round(days / 7)}w ago`;
  return `${Math.round(days / 365)}y ago`;
}

// Case- and punctuation-insensitive haystack for the search box.
export function searchHaystack(...sources: (string | undefined)[]): string {
  return sources.filter(Boolean).join(" ").toLowerCase();
}

/** Merge a markdown document into a note body. Markdown files used to be stored as a
 *  separate attachment, which gave the same content a second storage path and a second
 *  editor; dropping one now just adds to the note's text. Appends rather than replaces
 *  so a body the user has already typed is never clobbered. */
export function appendMarkdown(body: string, markdown: string): string {
  const addition = markdown.trim();
  if (!addition) return body;
  const existing = body.trim();
  return existing ? `${existing}\n\n${addition}` : addition;
}
