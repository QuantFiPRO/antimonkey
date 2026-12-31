import { analystTarget } from "../../../../shared/data/financial-book/company/analystCoverage";
import { BOOK_EDITION } from "../../../../shared/data/financial-book/schema/edition";
import { ANALYST_LIBRARY, analystLibraryRows } from "../../../edition/content/research/analystLayout";
import { chapterFolios, chapterNavigation, FINANCIAL_BOOK_IMAGES, FINANCIAL_BOOK_PAGES, analystReportPageId, pagePosition, registerPageIndex, type FinancialBookImage } from "../../../edition/state/config";
import { hairline, label, text } from "../../svg";
import { fitSize } from "../../typeset";
import { PAGE_HEIGHT, PAGE_WIDTH } from "../../theme";
import { logoMarkup, longDate, photoMarkup, type PageContext } from "../common";

/** Retain the image area if an optional photograph cannot decode. */
export function publicationArtwork(x = 0, y = 1100, width = PAGE_WIDTH, height = 2200) {
  const contours = Array.from({ length: 26 }, (_, i) => {
    const dy = i * height / 30;
    return `<path d="M${x - 100} ${y + dy + height * .35}C${x + width * .15} ${y + dy - height * .1},${x + width * .3} ${y + dy + height * .2},${x + width * .47} ${y + dy}S${x + width * .75} ${y + dy + height * .45},${x + width + 100} ${y + dy + height * .12}" fill="none" stroke="#9a9a96" stroke-width="${i % 4 === 0 ? 5 : 2}" opacity="${i % 4 === 0 ? .4 : .18}"/>`;
  }).join("");
  return `<g id="original-publication-artwork">${contours}</g>`;
}

const ALIGN = { top: "xMidYMin", middle: "xMidYMid", bottom: "xMidYMax" } as const;

/**
 * A photograph across the full page width, framed by its image record: the
 * record decides which part of the frame survives a shallower band and how far
 * its head and foot dissolve into the dark stock. A clean edge stays clean.
 */
function photoBand(context: PageContext, y: number, height: number, defaults: NonNullable<FinancialBookImage["frame"]>) {
  const { options } = context;
  if (!options.photo) return publicationArtwork(0, y + 80, PAGE_WIDTH, height - 160);
  const record = FINANCIAL_BOOK_IMAGES.find((image) => image.id === options.photo!.imageId);
  const frame = { anchor: "middle" as const, fadeTop: 0, fadeBottom: 0, ...defaults, ...record?.frame };
  let svg = `<svg x="0" y="${y}" width="${PAGE_WIDTH}" height="${height}" overflow="hidden">${photoMarkup(options, 0, 0, PAGE_WIDTH, height, ALIGN[frame.anchor])}</svg>`;
  if (frame.fadeTop > 0) svg += `<rect y="${y - 1}" width="${PAGE_WIDTH}" height="${frame.fadeTop + 1}" fill="url(#photoFadeTop)"/>`;
  if (frame.fadeBottom > 0) svg += `<rect y="${y + height - frame.fadeBottom}" width="${PAGE_WIDTH}" height="${frame.fadeBottom + 1}" fill="url(#photoFadeBottom)"/>`;
  return svg;
}

/**
 * The contents page: the official lockup and the chapter list on black stock,
 * with the Thompson Falls photograph rising from the foot of the page.
 */
export function openingIndex(context: PageContext) {
  const { options, p, column } = context;
  const center = (column.left + column.right) / 2;
  const photoTop = 2520, idaho = pagePosition("idaho-jv-agreement").folio;
  let svg = options.photo
    ? `<svg x="0" y="${photoTop}" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT - photoTop}" overflow="hidden">${photoMarkup(options, 0, 0, PAGE_WIDTH, PAGE_HEIGHT - photoTop, "xMidYMax")}</svg>`
      + `<rect y="${photoTop - 1}" width="${PAGE_WIDTH}" height="520" fill="url(#photoFadeTop)"/>`
    : publicationArtwork(0, photoTop, PAGE_WIDTH, PAGE_HEIGHT - photoTop);
  svg += logoMarkup(options, center, 300, 1300);
  svg += text("United States Antimony Corporation", center, 790, 96, { face: "serif", fill: p.ink, anchor: "middle", attributes: 'id="company-heading"' });
  svg += hairline(center - 130, 900, center + 130, p.brand, 4, 1);
  svg += text(`Idaho JV Agreement · ${idaho}–${idaho + 1}`, column.right - 30, 1000, 48, { face: "sans", fill: p.ink2, anchor: "end" });
  svg += label("Contents", column.left + 30, 1080, 44, p.ink3, "start", 8);
  for (const chapter of chapterNavigation().filter((entry) => entry.indexRect)) {
    const rect = chapter.indexRect!;
    const { heading, baseline } = chapter.indexRow!;
    const folios = chapterFolios(chapter.id);
    svg += `<g id="index-row-${chapter.id}">`;
    // A section prints its numeral and name once; each year is a row beneath it.
    if (!chapter.section || heading !== null) svg += text(chapter.roman, column.left + 100, heading ?? baseline, 80, { face: "serif", fill: p.brand, anchor: "middle" })
      + text(chapter.section?.label ?? chapter.label, column.left + 230, heading ?? baseline, 92, { face: "serif", fill: p.ink });
    if (chapter.section) svg += text(chapter.section.year, column.left + 230, baseline, 72, { face: "serif", fill: p.ink2 });
    svg += text(`${folios.first}–${folios.last}`, column.right - 30, baseline, 72, { face: "serif", fill: p.ink2, anchor: "end" })
      + hairline(column.left + 230, baseline + (chapter.section ? 38 : 48), column.right - 30, p.rule, 1.4, .3)
      + `<rect id="index-${chapter.id}" x="${rect.x * PAGE_WIDTH}" y="${rect.y * PAGE_HEIGHT}" width="${rect.width * PAGE_WIDTH}" height="${rect.height * PAGE_HEIGHT}" fill="transparent" data-spread="${chapter.startSpread}"/></g>`;
  }
  return svg;
}

/**
 * The year on one page: the company photograph across the head of the page,
 * then the year's dated developments, one line each. Every line is a shortened
 * statement of its primary source; the full disclosures are in the detailed view.
 */
export function companyOverviewPage(context: PageContext) {
  const { options, p, column } = context;
  const photoTop = 300, photoHeight = 1420;
  let svg = options.photo
    ? `<svg x="0" y="${photoTop}" width="${PAGE_WIDTH}" height="${photoHeight}" overflow="hidden">${photoMarkup(options, 0, 0, PAGE_WIDTH, photoHeight, "xMidYMin")}</svg>`
    : `<rect y="${photoTop}" width="${PAGE_WIDTH}" height="${photoHeight}" fill="#1a1a1a"/>${publicationArtwork(0, photoTop + 80, PAGE_WIDTH, photoHeight - 160)}`;
  const entries = BOOK_EDITION.developments.entries;
  const top = photoTop + photoHeight + 200, bottom = 3330;
  const pitch = Math.min(232, (bottom - top) / Math.max(1, entries.length - 1 + .6));
  const dateX = column.left, bodyX = column.left + 400, width = column.right - bodyX;
  svg += label(String(BOOK_EDITION.year), dateX, top - 96, 46, p.brand, "start", 10);
  svg += hairline(bodyX - 60, top - 112, column.right, p.rule, 1.6, .35);
  entries.forEach((entry, index) => {
    const y = top + index * pitch;
    svg += `<g data-development="${entry.id}">`;
    svg += label(entry.dateLabel, dateX, y, 44, p.ink3, "start", 7);
    svg += `<rect x="${bodyX - 72}" y="${y - 30}" width="16" height="16" fill="${p.brand}"/>`;
    svg += text(entry.headline, bodyX, y, fitSize(entry.headline, width, 74, 62, "serif"), { face: "serif", fill: p.ink });
    svg += text(entry.printed, bodyX, y + 76, fitSize(entry.printed, width, 54, 46, "sans"), { face: "sans", fill: p.ink2 });
    svg += "</g>";
  });
  svg += `<path d="M${bodyX - 64} ${top - 50}V${top + (entries.length - 1) * pitch + 90}" stroke="${p.ink3}" stroke-width="2" opacity=".35"/>`;
  return svg;
}

/**
 * The pages a chapter opener lists, with their real folios. Consecutive
 * register pages print as one entry with their folio range.
 */
function sectionEntries(chapterId: string, openerId: string) {
  const entries: { title: string; first: number; last: number }[] = [];
  FINANCIAL_BOOK_PAGES.forEach((page, index) => {
    if (page.chapterId !== chapterId || page.id === openerId) return;
    const register = registerPageIndex(page.id) !== null;
    const title = register ? "Register of 13F Managers" : page.title;
    const previous = entries[entries.length - 1];
    if (register && previous?.title === title) previous.last = index + 1;
    else entries.push({ title, first: index + 1, last: index + 1 });
  });
  return entries;
}

const SECTION_PITCH = 112;

/**
 * Photographic chapter opener: numeral and title on solid stock, the
 * photograph as a band framed by its record, and the chapter's pages beneath.
 * The band ends where the list needs the page, so longer chapters still fit.
 */
export function chapterOpener(context: PageContext) {
  const { p, column, pageId } = context;
  const position = pagePosition(pageId);
  const entries = sectionEntries(position.chapter.id, pageId);
  const listTop = 3350 - (entries.length - 1) * SECTION_PITCH - 140;
  let svg = photoBand(context, 960, listTop - 960 - 170, { anchor: "middle", fadeTop: 380, fadeBottom: 420 });
  svg += text(position.chapter.roman, column.left - 8, 560, 300, { face: "serif", fill: p.brand });
  svg += text(position.chapter.label, column.left - 6, 800, 178, { face: "serif", fill: p.ink, attributes: 'data-role="chapter-title"' });
  svg += label("In this section", column.left, listTop, 44, p.ink3, "start", 7);
  entries.forEach((entry, index) => {
    const y = listTop + 130 + index * SECTION_PITCH;
    svg += text(entry.title, column.left, y, 72, { face: "serif", fill: p.ink });
    svg += text(entry.first === entry.last ? String(entry.first) : `${entry.first}–${entry.last}`, column.left + 1300, y, 72, { face: "serif", fill: p.ink2, anchor: "end" });
    svg += hairline(column.left, y + 32, column.left + 1300, p.rule, 1.3, .28);
  });
  return svg;
}

/**
 * The research library: the chapter title, the NYSE photograph with the UAMY
 * listing display in frame, and every supplied report as one row, newest
 * first, with the rating and target lines each report prints.
 */
export function analystLibraryPage(context: PageContext) {
  const { p, column, pageId } = context;
  const position = pagePosition(pageId);
  let svg = photoBand(context, 860, ANALYST_LIBRARY.top - 860 - 130, { anchor: "middle", fadeTop: 100, fadeBottom: 60 });
  svg += text(position.chapter.roman, column.left - 8, 520, 260, { face: "serif", fill: p.brand });
  svg += text(position.chapter.label, column.left - 6, 730, 160, { face: "serif", fill: p.ink, attributes: 'data-role="chapter-title"' });
  svg += label("Research library", column.left, ANALYST_LIBRARY.top - 40, 42, p.ink3, "start", 7) + label("Rating · target", column.right, ANALYST_LIBRARY.top - 40, 42, p.ink3, "end", 6);
  for (const row of analystLibraryRows()) {
    const { report, top, pitch, baseline } = row;
    const target = analystTarget(report);
    svg += `<g id="analyst-row-${report.id}" data-report="${report.id}" data-spread="${pagePosition(analystReportPageId(report.id)).spread}">`;
    svg += text(report.firm, column.left + 10, baseline, 72, { face: "serif", fill: p.ink });
    const meta = [longDate(report.reportDate), report.reportType, `${report.pages} pp`, `page ${pagePosition(analystReportPageId(report.id)).folio}`].filter(Boolean).join(" · ");
    svg += text(meta, column.left + 10, baseline + 68, 46, { face: "sans", fill: p.ink3 });
    svg += text(report.rating ?? "—", column.right - 10, baseline, 62, { face: "sansSemibold", fill: p.ink, anchor: "end" });
    svg += text(`${target.label === "Fair value" ? "FV " : "PT "}${target.value}`, column.right - 10, baseline + 68, 50, { face: "sansSemibold", fill: p.ink2, anchor: "end" });
    svg += hairline(column.left, top + pitch - 4, column.right, p.rule, 1.2, .25) + "</g>";
  }
  return svg;
}
