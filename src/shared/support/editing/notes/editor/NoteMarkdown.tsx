import { memo, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import { matchTags, shortenUrl } from "../../../../utils/features/editorial/content/text/noteText";
import { AmButton } from "../../../../components/ui";
import { htmlImage } from "../media/noteMedia.mjs";

const TAG_HREF = "antimonkey-tag:";

interface MdNode {
  type: string;
  value?: string;
  url?: string;
  alt?: string;
  title?: string;
  data?: { hName?: string; hProperties?: Record<string, unknown> };
  children?: MdNode[];
}

function splitTags(value: string): MdNode[] | null {
  const found = matchTags(value);
  if (!found.length) return null;
  const out: MdNode[] = [];
  let last = 0;
  for (const { start, end, tag } of found) {
    if (start > last) out.push({ type: "text", value: value.slice(last, start) });
    out.push({
      type: "link",
      url: `${TAG_HREF}${tag}`,
      children: [{ type: "text", value: value.slice(start, end) }],
    });
    last = end;
  }
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

const OPAQUE = new Set(["link", "linkReference", "definition", "code", "inlineCode"]);

function tagWalk(node: MdNode): void {
  const children = node.children;
  if (!Array.isArray(children)) return;
  let rebuilt: MdNode[] | null = null;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === "text" && child.value?.includes("#")) {
      const split = splitTags(child.value);
      if (split) {
        if (!rebuilt) rebuilt = children.slice(0, i);
        rebuilt.push(...split);
        continue;
      }
    }
    if (!OPAQUE.has(child.type)) tagWalk(child);
    if (rebuilt) rebuilt.push(child);
  }
  if (rebuilt) node.children = rebuilt;
}

function remarkTags() {
  return (tree: unknown) => tagWalk(tree as MdNode);
}

function remarkNoteMedia() {
  return (tree: unknown) => {
    const walk = (node: MdNode) => {
      if (!node.children) return;
      node.children = node.children.flatMap(child => {
        if (child.type === "html" && child.value) {
          const tags = child.value.trim().match(/<img\b[^>]*>/gi);
          if (tags && child.value.replace(/<img\b[^>]*>/gi, "").trim() === "") {
            const images: MdNode[] = tags.flatMap(tag => {
              const image = htmlImage(tag);
              return image ? [{ type: "image", url: image.src, alt: image.alt, title: image.title,
                data: { hProperties: { width: image.width, height: image.height } } }] : [];
            });
            return node.type === "paragraph" ? images : [{ type: "paragraph", children: images,
              data: { hName: "div", hProperties: { className: "note-media-row" } } }];
          }
        }
        walk(child);
        return [child];
      });
      if (node.type === "paragraph" && node.children.some(child => child.type === "image")
        && node.children.every(child => child.type === "image" || child.type === "text" && !child.value?.trim())) {
        node.data = { hName: "div", hProperties: { className: "note-media-row" } };
      }
    };
    walk(tree as MdNode);
  };
}

type RemarkPlugins = ComponentProps<typeof ReactMarkdown>["remarkPlugins"];

const passThroughUrl = (url: string) => url;
const NOTE_PLUGINS = [remarkGfm, remarkBreaks, remarkTags, remarkNoteMedia] as RemarkPlugins;
const DOC_PLUGINS = [remarkGfm, remarkTags, remarkNoteMedia] as RemarkPlugins;

export function safeLink(href: string | undefined): string | undefined {
  if (!href) return undefined;
  if (href.startsWith("#")) return href;
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? href : undefined;
  } catch {
    return undefined;
  }
}

function safeImage(src: string | undefined): string | undefined {
  if (!src) return undefined;
  if (src.startsWith("data:image/")) return src;
  if (src.startsWith("asset:")) return src;
  if (/^\/data\/public\/files\/notes\/[a-z0-9]{15}\/[A-Za-z0-9._-]+$/.test(src)) return src;
  if (/^\/api\/notes\/files\/[a-z0-9]{15}\/[A-Za-z0-9._-]+$/.test(src)) return src;
  return safeLink(src);
}

function defaultOpenLink(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

function flattenText(children: ReactNode): string {
  if (typeof children === "string") return children;
  if (Array.isArray(children)) return children.every((c) => typeof c === "string") ? children.join("") : "";
  return "";
}

function ExternalGlyph() {
  return (
    <svg className="content-link-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

export interface NoteMarkdownProps {
  children: string;
  compact?: boolean;
  breaks?: boolean;
  className?: string;
  onTagClick?: (tag: string) => void;
  openLink?: (url: string) => void;
}

function NoteMarkdownImpl({ children, compact = false, breaks = true, className, onTagClick, openLink }: NoteMarkdownProps) {
  const open = openLink ?? defaultOpenLink;
  return (
    <div className={className ?? "content-markdown"}>
      <ReactMarkdown
        remarkPlugins={breaks ? NOTE_PLUGINS : DOC_PLUGINS}
        urlTransform={passThroughUrl}
        skipHtml
        components={{
          a: ({ href, children: label }) => {
            if (href?.startsWith(TAG_HREF)) {
              const tag = href.slice(TAG_HREF.length);
              if (compact || !onTagClick) return <span className="content-tag-chip">#{tag}</span>;
              return (
                <AmButton
                  className="content-tag-chip content-tag-chip-btn"
                  title={`Filter by #${tag}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTagClick(tag);
                  }}
                >
                  #{tag}
                </AmButton>
              );
            }

            const safeHref = safeLink(href);
            if (!safeHref) return <span className="content-markdown-link">{label}</span>;

            const text = flattenText(label);
            const bare = text === href || text === safeHref || `https://${text}` === safeHref;
            const body = (
              <>
                <span className="content-link-chip-label">{bare ? shortenUrl(safeHref) : text || safeHref}</span>
                <ExternalGlyph />
              </>
            );

            if (compact) return <span className="content-link-chip">{body}</span>;
            return (
              <a
                href={safeHref}
                className="content-link-chip content-link-chip-live"
                title={safeHref}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  open(safeHref);
                }}
              >
                {body}
              </a>
            );
          },
          table: ({ children: rows }) => <div className="note-table-scroll" tabIndex={compact ? undefined : 0} role="region" aria-label="Note table"><table>{rows}</table></div>,
          img: ({ src, alt, width, height }) => {
            const safeSrc = safeImage(typeof src === "string" ? src : undefined);
            if (!safeSrc) return null;
            return <img className="content-md-image" src={safeSrc} alt={alt ?? ""} width={width} height={height}
              style={width ? { width: Number(width) } : undefined} loading={compact ? "eager" : "lazy"} draggable={false} />;
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

export const NoteMarkdown = memo(NoteMarkdownImpl);
