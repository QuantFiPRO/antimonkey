import { shareholderLetter, type PrintedShareholderLetter, type ShareholderLetterPage } from "../../../../shared/data/financial-book/company/shareholderLetter";
import { SEC_LETTER_LAYOUT } from "../../../edition/content/print/secLetterLayout";
import { LETTER_PRINT_LAYOUT, letterPoint } from "../../../edition/content/print/letterLayout";
import { pagePosition } from "../../../edition/state/config";
import { hairline, label, labelWidth, paragraph, text } from "../../svg";
import { PAGE_WIDTH, TYPE } from "../../theme";
import { CONTENT_START, isRasterUri, letterheadMarkup, longDate, titleBlock, type PageContext } from "../common";

const L = LETTER_PRINT_LAYOUT;
/** Source artwork placement, in PDF points (measured from the supplied letter). */
const LETTERHEAD = { centerX: 306, top: 72, width: 132.5 } as const;
const SIGNATURE = { x0: 72.5, top: 243, width: 105, height: 48 } as const;
const DATE_LINE = { right: 540.15, baseline: 203.06 - .212 * 12 } as const;
const SALUTATION = { x0: 72, baseline: 234.86 - .212 * 12 } as const;

/** A folio at the foot, as letter pages carry no running head. */
function letterFolio(context: PageContext) {
  const { p } = context;
  return text(String(pagePosition(context.pageId).folio), PAGE_WIDTH / 2, 3486, 44, { face: "serif", fill: p.ink3, anchor: "middle", attributes: `id="folio" data-folio="${pagePosition(context.pageId).folio}"` });
}

/**
 * The binder's own chapter heading on the letter's first page: small, faint and
 * set in the publication's running-head style at the very head of the sheet,
 * well above the reproduced letterhead, so it never reads as part of the PDF.
 */
const HEADING_BASELINE = 104;
function publicationHeading(context: PageContext) {
  const { column } = context;
  const fill = "#8e8d88", size = 40, gap = 34;
  // "Gary C. Evans" prints as "Gary Evans": a chapter heading, not a signature block.
  const name = shareholderLetter.signatory.name.replace(/\s+[A-Z]\.\s+/, " ");
  const first = labelWidth(name, size, 5);
  return `<g id="letter-publication-heading" data-role="publication-heading">`
    + label(name, column.left, HEADING_BASELINE, size, fill, "start", 5)
    + `<path d="M${column.left + first + gap} ${HEADING_BASELINE - 32}V${HEADING_BASELINE + 4}" stroke="${fill}" stroke-width="2"/>`
    + label("Letter to Shareholders", column.left + first + gap * 2, HEADING_BASELINE, size, fill, "start", 5) + "</g>";
}

/** The complete supplied letter, on the source's own lines and positions. */
export function privateLetterPage(context: PageContext, page: ShareholderLetterPage, pageIndex: number) {
  const { options } = context;
  const ink = "#111111";
  let svg = pageIndex === 0 ? publicationHeading(context) : "";
  svg += `<g text-rendering="geometricPrecision" style="font-kerning:none">`;
  if (pageIndex === 0) {
    const head = letterPoint(pageIndex, LETTERHEAD.centerX, LETTERHEAD.top);
    svg += letterheadMarkup(options, head.x, head.y, LETTERHEAD.width * L.scale);
    const date = letterPoint(pageIndex, DATE_LINE.right, DATE_LINE.baseline);
    svg += text(shareholderLetter.dateLabel, date.x, date.y, L.bodySize, { face: "letter", fill: ink, anchor: "end", attributes: 'data-role="letter-date"' });
    const salutation = letterPoint(pageIndex, SALUTATION.x0, SALUTATION.baseline);
    svg += text(shareholderLetter.salutation, salutation.x, salutation.y, L.bodySize, { face: "letter", fill: ink, attributes: 'data-role="salutation"' });
  }
  for (const block of page.blocks ?? []) {
    if (block.bulletX !== undefined) svg += text("•", block.bulletX, block.y, block.size, { face: "letter", fill: ink });
    if (block.role === "signature" && !block.continued && isRasterUri(options.signatureDataUri) && options.destination !== "public") {
      const at = letterPoint(pageIndex, SIGNATURE.x0, SIGNATURE.top);
      svg += `<image id="letter-signature" x="${at.x}" y="${at.y}" width="${SIGNATURE.width * L.scale}" height="${SIGNATURE.height * L.scale}" href="${options.signatureDataUri}"/>`;
    }
    block.lines.forEach((line, index) => {
      const y = block.lineYs?.[index] ?? block.y + index * block.leading;
      const spacing = block.wordSpacing?.[index] ?? 0;
      svg += text(line, block.x, y, block.size, {
        face: block.face, fill: ink, anchor: block.align === "middle" ? "middle" : "start",
        attributes: `data-source-paragraph="${block.sourceParagraph}"${block.role ? ` data-role="${block.role}"` : ""}${spacing ? ` word-spacing="${spacing}"` : ""}`,
      });
    });
    for (const mark of block.underlines ?? []) {
      const y = (block.lineYs?.[mark.line] ?? block.y + mark.line * block.leading) + block.size * .11;
      svg += hairline(block.x + mark.x, y, block.x + mark.x + mark.width, ink, block.size * .07, 1);
    }
  }
  svg += "</g>";
  return svg + letterFolio(context);
}

/**
 * A letter's SEC text (Form 8-K Exhibit 99.1) in the book's own typography, laid
 * out by secLetterLayout. No letterhead or signature artwork is reproduced; the
 * web edition's last page names the filing the text comes from; on the desktop
 * provenance lives in the detailed view.
 */
export function secLetterPage(context: PageContext, letter: PrintedShareholderLetter, page: ShareholderLetterPage, pageIndex: number) {
  const { p, column } = context;
  let svg = "";
  if (pageIndex === 0) {
    svg += titleBlock(context, "Letter to Shareholders");
    svg += text(`${letter.dateLabel} · ${letter.signatory.name}, ${letter.signatory.title}`, column.left, CONTENT_START, 70, { face: "serifItalic", fill: p.ink2 });
    svg += `<g data-role="historical-note">${paragraph(letter.historicalNote, column.left, CONTENT_START + 110, column.width, TYPE.source, 72, { face: "sans", fill: p.ink3 }).svg}</g>`;
  }
  svg += `<g data-role="sec-letter-text">`;
  for (const block of page.blocks ?? []) {
    if (block.bulletX !== undefined) svg += block.kind === "subbullet"
      ? `<circle cx="${block.bulletX + block.size * .28}" cy="${block.y - block.size * .28}" r="${block.size * .13}" fill="none" stroke="${p.ink2}" stroke-width="3"/>`
      : text("•", block.bulletX, block.y, block.size, { face: "serif", fill: p.ink2 });
    block.lines.forEach((line, index) => {
      svg += text(line, block.x, block.lineYs?.[index] ?? block.y + index * block.leading, block.size, {
        face: block.face, fill: p.ink, attributes: `data-source-paragraph="${block.sourceParagraph}"${block.role ? ` data-role="${block.role}"` : ""}`,
      });
    });
  }
  svg += "</g>";
  if (page.includesAttribution && context.options.destination === "public") {
    const source = letter.source, top = SEC_LETTER_LAYOUT.bottom - 330;
    svg += hairline(column.left, top - 90, column.left + 420, p.rule, 2, .7);
    const note = `Source: Form 8-K, Item 7.01, Exhibit 99.1, furnished to the SEC by ${letter.companyName} on ${longDate(source.publicationDate)} (accession ${source.accession}). ${letter.omitted}`;
    svg += `<g data-role="letter-source">${paragraph(note, column.left, top, column.width, TYPE.source, 74, { face: "sans", fill: p.ink3 }).svg}</g>`;
  }
  return svg;
}
