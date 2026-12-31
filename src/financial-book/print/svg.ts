import { pageActions, pagePosition, pageTurnLabel, punchHoles, type FinancialBookPageId, type PrintRect } from "../edition/state/config";
import type { PrintFace } from "./fontMetrics";
import { breakLines, escapeXml, measureText } from "./typeset";
import { DARK, FOLIO_BASELINE, LETTER_ALT, LETTER_SANS, LIGHT, MARGIN, PAGE_HEIGHT, PAGE_WIDTH, SANS, SERIF, TYPE } from "./theme";

export interface TextStyle {
  face?: PrintFace;
  fill?: string;
  anchor?: "start" | "middle" | "end";
  spacing?: number;
  opacity?: number;
  attributes?: string;
}

export const FACE_ATTRIBUTES: Record<PrintFace, string> = {
  serif: `font-family="${SERIF}"`,
  serifItalic: `font-family="${SERIF}" font-style="italic"`,
  serifBold: `font-family="${SERIF}" font-weight="700"`,
  sans: `font-family="${SANS}"`,
  sansSemibold: `font-family="${SANS}" font-weight="600"`,
  sansBold: `font-family="${SANS}" font-weight="700"`,
  letter: `font-family="${LETTER_SANS}"`,
  letterAlt: `font-family="${LETTER_ALT}"`,
  letterAltItalic: `font-family="${LETTER_ALT}" font-style="italic"`,
};

const round = (value: number) => Math.round(value * 10) / 10;

/** Relative luminance of a #rrggbb ink. */
function luminance(color: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) return 1;
  const [r, g, b] = match.slice(1).map((channel) => { const value = parseInt(channel, 16) / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
}

/**
 * Dark ink on paper gains a hairline stroke in its own colour, as printed ink
 * spreads into stock. It gives serif hairlines and small sans text body at
 * desktop sizes without changing letterforms or measured advance widths.
 */
function inkGain(fill: string | undefined, size: number, face: PrintFace): string {
  if (!fill || size > 120 || luminance(fill) > .12) return "";
  const width = Math.round(size * (face.startsWith("serif") ? .018 : .012) * 100) / 100;
  return ` stroke="${fill}" stroke-width="${width}" stroke-linejoin="round"`;
}

export function text(value: string, x: number, y: number, size: number, style: TextStyle = {}): string {
  const face = style.face ?? "serif";
  return `<text x="${round(x)}" y="${round(y)}" font-size="${size}" ${FACE_ATTRIBUTES[face]}`
    + (style.fill ? ` fill="${style.fill}"` : "") + inkGain(style.fill, size, face)
    + (style.anchor && style.anchor !== "start" ? ` text-anchor="${style.anchor}"` : "")
    + (style.spacing ? ` letter-spacing="${style.spacing}"` : "")
    + (style.opacity !== undefined ? ` opacity="${style.opacity}"` : "")
    + (style.attributes ? ` ${style.attributes}` : "")
    + `>${escapeXml(value)}</text>`;
}

/** Uppercase tracked label; the measured width includes its tracking. */
export function label(value: string, x: number, y: number, size: number, fill: string, anchor: TextStyle["anchor"] = "start", spacing = Math.round(size * .11), face: PrintFace = "sansSemibold", attributes = "") {
  return text(value.toUpperCase(), x, y, size, { face, fill, anchor, spacing, attributes });
}
export const labelWidth = (value: string, size: number, spacing = Math.round(size * .11), face: PrintFace = "sansSemibold") =>
  measureText(value.toUpperCase(), size, face, spacing);

export function hairline(x1: number, y: number, x2: number, stroke: string, width = 2.4, opacity = 1) {
  return `<path d="M${round(x1)} ${round(y)}H${round(x2)}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}"/>`;
}

export function paragraph(value: string, x: number, y: number, width: number, size: number, leading: number, style: TextStyle = {}) {
  const lines = breakLines(value, width, { size, face: style.face ?? "serif", balanced: true });
  return { svg: lines.map((line, index) => text(line, x, y + index * leading, size, style)).join(""), bottom: y + (lines.length - 1) * leading, lines };
}

/** Open arrow drawn as a path so every platform prints the same glyph. */
export function arrow(x: number, y: number, direction: 1 | -1, stroke: string, length = 132, weight = 5.5) {
  const tip = direction === 1 ? x + length : x - length, back = tip - direction * 24;
  return `<path d="M${round(x)} ${round(y)}H${round(tip)}M${round(back)} ${round(y - 17)}L${round(tip)} ${round(y)}L${round(back)} ${round(y + 17)}" fill="none" stroke="${stroke}" stroke-width="${weight}" stroke-linecap="square"/>`;
}

export const palette = (tone: "light" | "dark") => tone === "dark" ? DARK : LIGHT;

/** Left/right text edges for a page side: the gutter margin is always inner. */
export function textColumn(pageId: FinancialBookPageId) {
  const side = pagePosition(pageId).side;
  const left = side === "left" ? MARGIN.outer : MARGIN.inner;
  const right = side === "left" ? PAGE_WIDTH - MARGIN.inner : PAGE_WIDTH - MARGIN.outer;
  return { side, left, right, width: right - left, inner: side === "left" ? right : left, outer: side === "left" ? left : right };
}

function grain(seed: number, tone: "light" | "dark") {
  let value = seed; const random = () => { value = value * 16807 % 2147483647; return value / 2147483647; };
  const fill = tone === "light" ? "#5c5c58" : "#8a8a86";
  return Array.from({ length: 120 }, () => `<circle cx="${(random() * 384).toFixed(1)}" cy="${(random() * 384).toFixed(1)}" r="${(.35 + random() * .7).toFixed(2)}" fill="${fill}" opacity="${(.04 + random() * .08).toFixed(2)}"/>`).join("");
}

export function definitions(tone: "light" | "dark", side: "left" | "right") {
  const p = palette(tone);
  // Gutter-side paper darkens slightly toward the binding; the fore-edge stays clean.
  const gutterFirst = side === "right";
  const stops = tone === "light"
    ? [[0, "#e4e1d9"], [.03, "#eeebe4"], [.09, p.paper], [.94, p.paper], [1, "#f0eee7"]]
    : [[0, "#070707"], [.045, p.paper], [1, p.paper]];
  const ordered = gutterFirst ? stops : stops.map(([offset, color]) => [1 - (offset as number), color]).reverse();
  return `<defs>
    <pattern id="grain" width="384" height="384" patternUnits="userSpaceOnUse">${grain(tone === "light" ? 137 : 211, tone)}</pattern>
    <linearGradient id="paper" x1="0" x2="1">${ordered.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join("")}</linearGradient>
    <radialGradient id="hole" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#090909"/><stop offset=".72" stop-color="${p.hole}"/><stop offset="1" stop-color="#454545"/></radialGradient>
    <linearGradient id="photoFadeTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${DARK.paper}" stop-opacity=".97"/><stop offset=".55" stop-color="${DARK.paper}" stop-opacity=".6"/><stop offset="1" stop-color="${DARK.paper}" stop-opacity="0"/></linearGradient>
    <linearGradient id="photoFadeBottom" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${DARK.paper}" stop-opacity="0"/><stop offset=".6" stop-color="${DARK.paper}" stop-opacity=".72"/><stop offset="1" stop-color="${DARK.paper}" stop-opacity=".96"/></linearGradient>
    <radialGradient id="mottleLight"><stop offset="0" stop-color="#ffffff" stop-opacity=".035"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <radialGradient id="mottleDark"><stop offset="0" stop-color="#000000" stop-opacity=".22"/><stop offset="1" stop-color="#000000" stop-opacity="0"/></radialGradient>
    <filter id="paperShadow" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="10" dy="16" stdDeviation="16" flood-color="#000" flood-opacity=".28"/></filter>
    <!-- Lockup on black to paper: black clears, white type becomes ink, brand red (214, 24, 24) stays red. -->
    <filter id="letterhead" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 -.486 -.486 0 .052  0 -.02 0 0 .092  0 0 -.03 0 .09  1.25 0 0 0 0"/></filter>
  </defs>`;
}

/**
 * Black stock is never one flat value: a few broad, soft density variations,
 * placed from the page's own seed, give it the slight unevenness of printed
 * paper. Fine fibre grain is added by the page shader at display resolution.
 */
function mottle(seed: number) {
  let value = seed; const random = () => { value = value * 16807 % 2147483647; return value / 2147483647; };
  return Array.from({ length: 7 }, (_, index) => {
    const cx = random() * PAGE_WIDTH, cy = random() * PAGE_HEIGHT, r = 700 + random() * 1100;
    const light = index % 2 === 0;
    return `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(r)}" fill="url(#${light ? "mottleLight" : "mottleDark"})" opacity="${(.5 + random() * .5).toFixed(2)}"/>`;
  }).join("");
}

export function paperBackground(tone: "light" | "dark", seed = 1) {
  let svg = `<rect width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" fill="url(#paper)"/>`;
  if (tone === "dark") svg += `<g id="stock-mottle">${mottle(seed * 7919 + 13)}</g>`;
  return svg + `<rect width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" fill="url(#grain)" opacity=".3"/>`;
}

/** Punched binder holes, printed exactly where the physical rings pass through the sheet. */
export function binderHoles(pageId: FinancialBookPageId, tone: "light" | "dark") {
  const side = pagePosition(pageId).side;
  const p = palette(tone);
  return `<g id="binder-holes" data-binding="three-ring">${punchHoles(side).map((hole) =>
    `<circle cx="${round(hole.x)}" cy="${round(hole.y)}" r="${round(hole.radius + 14)}" fill="none" stroke="${tone === "light" ? "#d9d6ce" : "#272726"}" stroke-width="4"/>`
    + `<circle cx="${round(hole.x)}" cy="${round(hole.y)}" r="${round(hole.radius)}" fill="url(#hole)"/>`
    + `<path d="M${round(hole.x - hole.radius * .82)} ${round(hole.y + hole.radius * .5)}A${round(hole.radius)} ${round(hole.radius)} 0 0 0 ${round(hole.x + hole.radius * .82)} ${round(hole.y + hole.radius * .5)}" fill="none" stroke="${p.ink3}" stroke-width="3" opacity=".4"/>`).join("")}</g>`;
}

function chapterHeading(pageId: FinancialBookPageId) {
  const chapter = pagePosition(pageId).chapter;
  return chapter.id === "opening" ? "United States Antimony" : `${chapter.roman} · ${chapter.label}`;
}

/**
 * A quiet running head: the chapter at the gutter and the folio at the outer
 * corner, both set small and grey so the page title leads.
 */
export function runningHead(pageId: FinancialBookPageId, tone: "light" | "dark", options: { rule?: boolean; heading?: string } = {}) {
  const p = palette(tone), column = textColumn(pageId), position = pagePosition(pageId);
  const innerAnchor = column.side === "left" ? "end" : "start";
  const outerAnchor = column.side === "left" ? "start" : "end";
  let svg = options.heading === "" ? "" : label(options.heading ?? chapterHeading(pageId), column.inner, MARGIN.top, TYPE.runningHead, p.ink3, innerAnchor, 5, "sansSemibold", 'opacity=".86"');
  svg += text(String(position.folio), column.outer, FOLIO_BASELINE, TYPE.folio, { face: "serif", fill: p.ink2, anchor: outerAnchor, attributes: `id="folio" data-folio="${position.folio}"` });
  if (options.rule !== false) svg += hairline(column.left, MARGIN.top + 40, column.right, p.rule, 1.4, tone === "light" ? .22 : .26);
  return svg;
}

const rectMarkup = (id: string, rect: PrintRect, attributes = "") =>
  `<rect id="${id}" x="${round(rect.x * PAGE_WIDTH)}" y="${round(rect.y * PAGE_HEIGHT)}" width="${round(rect.width * PAGE_WIDTH)}" height="${round(rect.height * PAGE_HEIGHT)}" fill="transparent" ${attributes}/>`;

/** Printed turn label and arrow, one control at each outer lower corner. */
export function pageFooter(pageId: FinancialBookPageId, tone: "light" | "dark") {
  const p = palette(tone), column = textColumn(pageId);
  const baseline = 3488;
  let svg = "";
  for (const { action, rect } of pageActions(pageId)) {
    const forward = action === "next";
    const value = pageTurnLabel(pageId, action);
    const edge = column.outer, arrowLength = 84, gap = 24;
    const labelX = forward ? edge - arrowLength - gap : edge + arrowLength + gap;
    svg += `<g id="turn-${action}" data-action="${action}">`
      + label(value, labelX, baseline, TYPE.navigation, p.ink3, forward ? "end" : "start", 5, "sansSemibold", 'opacity=".86"')
      + arrow(forward ? edge - arrowLength : edge + arrowLength, baseline - 13, forward ? 1 : -1, p.ink3, arrowLength, 3.4)
      + rectMarkup(`action-${action}`, rect, `data-action="${action}"`) + "</g>";
  }
  return svg;
}

export { breakLines };
