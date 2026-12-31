import { createElement, useMemo, type ReactNode } from "react";
import type { TranscriptRecord } from "../../../../../../support/model/types";

const TRANSCRIPT_TAGS = new Set([
  "a", "b", "blockquote", "br", "code", "div", "em", "h1", "h2", "h3", "h4",
  "hr", "i", "img", "li", "mark", "ol", "p", "pre", "span", "strong", "sub",
  "sup", "table", "tbody", "td", "th", "thead", "tr", "u", "ul",
]);
const DROP_CONTENT_TAGS = new Set([
  "base", "embed", "form", "iframe", "link", "math", "meta", "noscript",
  "object", "script", "style", "svg", "template",
]);

function safeUrl(value: string | null, image = false): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, document.baseURI);
    if (url.protocol === "https:" || url.protocol === "http:" || (!image && url.protocol === "mailto:")) return url.href;
  } catch { /* Expected fallback: Render malformed links without a clickable URL. */ }
  return undefined;
}

/** Highlight decoded text, preserving literal characters and escaping through React. */
export function highlightTranscriptText(text: string, search: string): ReactNode {
  if (!search) return text;
  const pattern = new RegExp(`(${search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
  return text.split(pattern).map((part, index) => index % 2
    ? createElement("mark", { key: index, className: "transcript-highlight", "data-transcript-match": "" }, part)
    : part);
}

/** Render stored HTML through React so untrusted elements and attributes never reach the DOM. */
function transcriptNodes(html: string, search: string): ReactNode {
  // This app uses client-only Vite entry points; keep server-side rendering safe too.
  if (typeof DOMParser === "undefined") return html;
  const root = new DOMParser().parseFromString(html, "text/html").body;
  const children = (parent: Node): ReactNode[] => Array.from(parent.childNodes, (node, index) => renderNode(node, index));
  const renderNode = (node: Node, key: number): ReactNode => {
    if (node.nodeType === 3) return highlightTranscriptText(node.textContent ?? "", search);
    if (node.nodeType !== 1) return null;
    const element = node as Element;
    const tag = element.localName;
    if (DROP_CONTENT_TAGS.has(tag)) return null;
    if (!TRANSCRIPT_TAGS.has(tag)) return children(element);
    if (tag === "a") {
      const href = safeUrl(element.getAttribute("href"));
      return href
        ? createElement("a", { key, href, target: "_blank", rel: "noopener noreferrer" }, ...children(element))
        : createElement("span", { key }, ...children(element));
    }
    if (tag === "img") {
      const src = safeUrl(element.getAttribute("src"), true);
      return src ? createElement("img", { key, src, alt: element.getAttribute("alt") ?? "" }) : null;
    }
    if (tag === "br" || tag === "hr") return createElement(tag, { key });
    const props: Record<string, string | number> = { key };
    if (tag === "mark") props.className = "transcript-highlight";
    if (tag === "td" || tag === "th") {
      const colspan = Number(element.getAttribute("colspan"));
      if (Number.isInteger(colspan) && colspan > 1 && colspan <= 20) props.colSpan = colspan;
    }
    return createElement(tag, props, ...children(element));
  };
  return children(root);
}

/** Shared reading content for the Transcripts page and timeline modal. */
export function TranscriptContent({ transcript, html = transcript.transcript, search = "" }: { transcript: TranscriptRecord; html?: string; search?: string }) {
  const content = useMemo(() => html ? transcriptNodes(html, search) : null, [html, search]);
  return <>
    {transcript.text && <p className="transcript-reader-summary">{transcript.text}</p>}
    {html ? <div className="transcript-body">{content}</div>
      : <div className="transcript-coming-soon"><span className="transcript-coming-title">Transcript Coming Soon</span>
        <span className="transcript-coming-desc">This transcript will be available once uploaded.</span></div>}
  </>;
}
