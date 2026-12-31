import { SHAREHOLDER_LETTER_PAGE_IDS, type ShareholderLetterBlock, type ShareholderLetterPage } from "../../../../shared/data/financial-book/company/shareholderLetter";
import type { PrintFace } from "../../../print/fontMetrics";
import { measureText } from "../../../print/typeset";

export interface LetterBlock {
  kind: "paragraph" | "bullet" | "disclosure";
  text: string;
  sourceParagraph: number;
  role?: "blessing" | "valediction" | "signature" | "cc";
  /** Source lines that must stay separate (the printed name and title). */
  sourceLines?: readonly string[];
  emphasis?: readonly { word: string; occurrence: number; style: "underline"; sourcePage: number }[];
}

/** One printed line of the supplied PDF, in PDF points with a top-left origin. */
export interface LetterSourceLine {
  page: number; x0: number; x1: number; top: number; bottom: number; size: number;
  face: "letter" | "letterAlt" | "letterAltItalic";
  sourceParagraph: number; wordStart: number; wordCount: number; bulletX?: number;
}
export interface LetterSourceLayout {
  pageSize: readonly number[];
  pages: number;
  artwork: Record<"letterhead" | "signature", { page: number; x0: number; top: number; width: number; height: number }>;
  meta: readonly { page: number; x0: number; x1: number; top: number; bottom: number; size: number; face: string; role: string }[];
  lines: readonly LetterSourceLine[];
}

/**
 * The January letter is printed as the supplied PDF sets it: four pages, the
 * PDF's own line and page breaks, its faces (Arial 12 pt body, Calibri closing,
 * 9 pt Calibri italic disclosures), its spacing and justification. The PDF's
 * 468 pt measure is scaled to fill the binder page between the punched-hole
 * margin and the fore-edge; one PDF point is 4.6 print units, so the 12 pt body
 * is 55 units — about 14 px on a 640 px page.
 */
export const LETTER_PRINT_LAYOUT = {
  scale: 4.6,
  /** Print units of PDF x = 72 (the source's left text edge) on left- and right-hand pages. */
  innerMargin: 232, outerMargin: 175,
  /** Print y of the source's top margin (PDF y = 72). */
  top: 196,
  sourceLeft: 72, sourceTop: 72, sourceMeasure: 468,
  bodySize: Math.round(12 * 4.6 * 10) / 10,
  disclosureSize: Math.round(8.96 * 4.6 * 10) / 10,
  /** Last printed baseline on any letter page. */
  lastBaseline: 3290,
} as const;

/** Font descent used by the PDF's line boxes, to recover each baseline. */
const DESCENT: Record<LetterSourceLine["face"], number> = { letter: .212, letterAlt: .25, letterAltItalic: .25 };

/** Left text edge for a letter page index; letter pages begin on a left-hand page. */
export function letterTextLeft(pageIndex: number): number {
  return pageIndex % 2 === 0 ? LETTER_PRINT_LAYOUT.outerMargin : LETTER_PRINT_LAYOUT.innerMargin;
}

/** Map a PDF point position on a source page to print units on the binder page. */
export function letterPoint(pageIndex: number, x: number, y: number) {
  const L = LETTER_PRINT_LAYOUT;
  return { x: letterTextLeft(pageIndex) + (x - L.sourceLeft) * L.scale, y: L.top + (y - L.sourceTop) * L.scale };
}

const ROLE_FACE: Record<LetterSourceLine["face"], PrintFace> = { letter: "letter", letterAlt: "letterAlt", letterAltItalic: "letterAltItalic" };

/**
 * Lays the complete reviewed text on the source's own lines. Every word comes
 * from `blocks`; the PDF supplies only where each line starts and ends, so a
 * missing, extra or reordered word fails loudly instead of printing.
 */
export function layoutLetterFromSource(blocks: readonly LetterBlock[], source: LetterSourceLayout): readonly ShareholderLetterPage[] {
  const L = LETTER_PRINT_LAYOUT;
  if (source.pages !== SHAREHOLDER_LETTER_PAGE_IDS.length) throw new Error(`The source letter has ${source.pages} pages; the binder allocates ${SHAREHOLDER_LETTER_PAGE_IDS.length}.`);
  const byParagraph = new Map(blocks.map((block) => [block.sourceParagraph, block]));
  const fragments: ShareholderLetterBlock[][] = SHAREHOLDER_LETTER_PAGE_IDS.map(() => []);
  const consumed = new Map<number, number>();
  // Group consecutive lines of one paragraph on one page into a printed fragment.
  let group: LetterSourceLine[] = [];
  const flush = () => {
    if (!group.length) return;
    const first = group[0], block = byParagraph.get(first.sourceParagraph);
    if (!block) throw new Error(`Source line refers to unknown paragraph ${first.sourceParagraph}.`);
    const words = block.text.split(/\s+/);
    const pageIndex = first.page - 1, face = ROLE_FACE[first.face], size = Math.round(first.size * L.scale * 10) / 10;
    const lines = group.map((line) => {
      if (line.wordStart !== (consumed.get(line.sourceParagraph) ?? 0)) throw new Error(`Paragraph ${line.sourceParagraph} lines are out of order.`);
      consumed.set(line.sourceParagraph, line.wordStart + line.wordCount);
      return words.slice(line.wordStart, line.wordStart + line.wordCount).join(" ");
    });
    const baselines = group.map((line) => Math.round(letterPoint(pageIndex, 0, line.bottom - DESCENT[line.face] * line.size).y * 10) / 10);
    const blockEnd = (consumed.get(first.sourceParagraph) ?? 0) === words.length;
    const left = letterPoint(pageIndex, first.x0, 0).x;
    const measure = letterPoint(pageIndex, L.sourceLeft + L.sourceMeasure, 0).x - left;
    const centered = block.role === "blessing";
    // A line the source sets to the full measure is justified: Word widens only
    // the spaces, which this reproduces from the same advance widths.
    const wordSpacing = group.map((line, index) => {
      const lastOfBlock = blockEnd && index === group.length - 1;
      const gaps = lines[index].split(" ").length - 1;
      if (centered || lastOfBlock || gaps === 0 || line.x1 < L.sourceLeft + L.sourceMeasure - 3) return 0;
      return Math.round((measure - measureText(lines[index], size, face)) / gaps * 100) / 100;
    });
    const continued = group[0].wordStart > 0;
    const text = lines.join(" ");
    const priorWords = group[0].wordStart;
    const underlines = (block.emphasis ?? []).flatMap((emphasis) => {
      let seen = 0;
      const target = words.findIndex((word) => word === emphasis.word && ++seen === emphasis.occurrence);
      if (target < 0) throw new Error(`Letter emphasis "${emphasis.word}" is not in source paragraph ${block.sourceParagraph}.`);
      let start = priorWords;
      for (let line = 0; line < lines.length; line++) {
        const lineWords = lines[line].split(" ");
        if (target >= start && target < start + lineWords.length) {
          const before = lineWords.slice(0, target - start);
          const x = before.length ? measureText(`${before.join(" ")} `, size, face) + before.length * wordSpacing[line] : 0;
          return [{ line, x, width: measureText(emphasis.word, size, face) }];
        }
        start += lineWords.length;
      }
      return [];
    });
    fragments[pageIndex].push({
      kind: block.kind, ...(block.role ? { role: block.role } : {}), text, sourceParagraph: block.sourceParagraph, continued,
      lines, y: baselines[0], x: centered ? letterPoint(pageIndex, L.sourceLeft + L.sourceMeasure / 2, 0).x : left,
      size, leading: baselines.length > 1 ? Math.round((baselines[baselines.length - 1] - baselines[0]) / (baselines.length - 1) * 10) / 10 : 0,
      face: face as ShareholderLetterBlock["face"], align: centered ? "middle" : "start",
      lineYs: baselines, wordSpacing,
      ...(first.bulletX !== undefined && !continued ? { bulletX: Math.round(letterPoint(pageIndex, first.bulletX, 0).x * 10) / 10 } : {}),
      ...(underlines.length ? { underlines } : {}),
    });
    group = [];
  };
  for (const line of source.lines) {
    const previous = group[group.length - 1];
    if (previous && (previous.sourceParagraph !== line.sourceParagraph || previous.page !== line.page)) flush();
    group.push(line);
  }
  flush();
  for (const block of blocks) {
    if ((consumed.get(block.sourceParagraph) ?? 0) !== block.text.split(/\s+/).length) throw new Error(`Paragraph ${block.sourceParagraph} is not completely printed.`);
  }
  return SHAREHOLDER_LETTER_PAGE_IDS.map((id, index) => {
    const pageBlocks = fragments[index];
    if (pageBlocks.some((block) => (block.lineYs ?? [block.y]).some((y) => y > L.lastBaseline))) throw new Error(`Letter page ${index + 1} runs into the page foot.`);
    return {
      id, heading: "Letter to Shareholders", paragraphs: pageBlocks.map((block) => block.text), blocks: pageBlocks,
      includesSalutation: index === 0, includesAttribution: pageBlocks.some((block) => block.role === "signature"), treatment: "private-full-text" as const,
    };
  });
}
