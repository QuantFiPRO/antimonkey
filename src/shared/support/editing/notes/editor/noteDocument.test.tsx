import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NoteMarkdown } from "./NoteMarkdown";
import { noteDocument } from "./noteDocument";
import { htmlImage, imageTag, mapNoteImages, noteImageSources } from "../media/noteMedia.mjs";
import { ideaFromNote, noteMetadata, rewriteNoteImages, type NoteRecord } from "../record/noteRecord";
import { imageOnlyNoteSource } from "../media/noteImage";
import { preserveDraggedImageSize, IMAGE_DRAG_TYPE } from "./editorImageDrag";
import { NoteCardBody } from "../board/NoteCard";

const source = 'Before\n\n<img src="https://example.com/one.png" width="480" height="240" alt="Chart" />\n\nAfter\n\n![](https://example.com/two.png)';
const render = (markdown: string, compact = false) => renderToStaticMarkup(<NoteMarkdown compact={compact}>{markdown}</NoteMarkdown>);

describe("Notes document media", () => {
  it("renders an eight-image card without whole-document scaling or a clipping mask", () => {
    const idea = { id: "gallery", text: "Humanities Last Exams", created: "", images: Array.from({ length: 8 }, (_, i) => `https://example.com/${i}.png`) };
    const html = renderToStaticMarkup(<NoteCardBody idea={idea} srcFor={src => src} />);
    expect(html.match(/<img /g)).toHaveLength(8);
    expect(html.match(/loading="eager"/g)).toHaveLength(8);
    expect(html).not.toMatch(/transform:|clip-path:|scale\(/);
  });
  it("keeps text previews at normal flow width and eagerly loads card media", () => {
    const idea = { id: "text", text: "Readable preview", created: "", description: "A paragraph followed by media.\n\n![](https://example.com/chart.png)" };
    const html = renderToStaticMarkup(<NoteCardBody idea={idea} srcFor={src => src} />);
    expect(html).toContain("A paragraph followed by media.");
    expect(html).toContain('loading="eager"');
    expect(render(idea.description)).toContain('loading="lazy"');
    expect(html).not.toContain("clip-path");
  });
  it("keeps authored positions and dimensions in both card and expanded Markdown", () => {
    for (const compact of [true, false]) {
      const html = render(source, compact);
      expect(html.indexOf("Before")).toBeLessThan(html.indexOf('alt="Chart"'));
      expect(html.indexOf('alt="Chart"')).toBeLessThan(html.indexOf("After"));
      expect(html.indexOf("After")).toBeLessThan(html.indexOf('src="https://example.com/two.png"'));
      expect(html).toContain('width="480" height="240"');
      expect(html).toContain('style="width:480px"');
    }
  });
  it("supports adjacent authored media without forcing separated images into a gallery", () => {
    expect(render('<img src="https://example.com/a.png" width="400" /> <img src="https://example.com/b.png" width="260" />')).toContain('class="note-media-row"');
    const html = render('![](https://example.com/a.png)\n\nMiddle\n\n![](https://example.com/b.png)');
    expect(html.indexOf('src="https://example.com/a.png"')).toBeLessThan(html.indexOf("Middle"));
    expect(html.indexOf("Middle")).toBeLessThan(html.indexOf('src="https://example.com/b.png"'));
  });
  it("does not enable arbitrary HTML, handlers, styles or unsafe image sources", () => {
    const html = render('<script>alert(1)</script>\n\n<img src="https://example.com/safe.png" width="320" onerror="bad()" style="position:absolute" />\n\n<img src="javascript:bad()" />');
    expect(html).toContain('width="320"');
    expect(html).not.toMatch(/<script|onerror|position:absolute|javascript:/);
    expect(htmlImage('<img data-src="wrong" onerror="src=bad" src="good" width="-2" />')).toMatchObject({ src: "good", width: undefined });
  });
  it("reads legacy attachments without mutating them or duplicating inline images", () => {
    const idea = { id: "note", text: "Title", created: "", image: "one.png", images: ["one.png", "two.png"], description: '![](one.png)\n\nBody' };
    const original = structuredClone(idea);
    const document = noteDocument(idea);
    expect(noteImageSources(document)).toEqual(["two.png", "one.png"]);
    expect(document.endsWith(idea.description)).toBe(true);
    expect(idea).toEqual(original);
  });
  it("rewrites both image formats without changing layout or code examples", () => {
    const before = '```html\n<img src="one.png" />\n```\n\n`![](one.png)`\n\n<img src="one.png" width="480" height="240" />\n\n![Second](two.png)';
    const after = rewriteNoteImages(before, { "one.png": "saved.png", "two.png": "other.png" }, name => `https://example.com/${name}`);
    expect(after).toContain('```html\n<img src="one.png" />\n```');
    expect(after).toContain('`![](one.png)`');
    expect(after).toContain('src="https://example.com/saved.png" alt="" width="480" height="240"');
    expect(noteImageSources(after)).toEqual(["https://example.com/saved.png", "https://example.com/other.png"]);
  });
  it("round-trips resized media through record reloads without reattaching deleted media", () => {
    const idea = { id: "source", text: "Title", description: '<img src="https://example.com/one.png" width="480" height="240" />', created: "", images: [] };
    const record: NoteRecord = { id: "100000000000400", title: idea.text, markdown: idea.description, editor: "", file: ["saved.png"], metadata: noteMetadata(idea, 0, { "one.png": "saved.png" }), isPublic: true, created: "", updated: "" };
    const loaded = ideaFromNote(record, name => `https://example.com/${name}`);
    expect(loaded.images).toBeUndefined();
    expect(noteDocument(loaded)).toContain('src="https://example.com/saved.png" alt="" width="480" height="240"');
    expect(imageOnlyNoteSource({ ...loaded, text: "" })).toBe("https://example.com/saved.png");
  });
  it("preserves saved dimensions when MDXEditor recreates a dragged image", () => {
    let payload = JSON.stringify({ type: "image", data: { src: "one.png", altText: "Chart" } });
    const transfer = { getData: () => payload, setData: (type: string, data: string) => { expect(type).toBe(IMAGE_DRAG_TYPE); payload = data; } };
    preserveDraggedImageSize(transfer, { getAttribute: (key: string) => ({ width: "480", height: "240" })[key] ?? null } as HTMLImageElement);
    expect(JSON.parse(payload).data).toEqual({ src: "one.png", altText: "Chart", width: 480, height: 240 });
  });
  it("escapes image attributes and scroll-wraps real tables with consistent markup", () => {
    expect(htmlImage(imageTag({ src: 'https://example.com/a.png?a=1&b=2', alt: 'A "quote"', width: 320 }))).toMatchObject({ src: 'https://example.com/a.png?a=1&b=2', alt: 'A "quote"', width: 320 });
    for (const compact of [true, false]) expect(render('| Model | Input $/1M |\n| --- | --- |\n| Claude Opus | 4.00 |', compact)).toContain('class="note-table-scroll"');
    expect(mapNoteImages(source, src => src)).toBe(source);
  });
});
