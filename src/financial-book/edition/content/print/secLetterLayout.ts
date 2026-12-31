import { SEC_LETTER_2026_BLOCKS } from "../../../../shared/data/financial-book/company/shareholderLetter2026SecText";
import { SEC_LETTER_BLOCKS, SEC_LETTER_SALUTATION, type SecLetterBlock } from "../../../../shared/data/financial-book/company/shareholderLetterSecText";
import { SHAREHOLDER_LETTER_2026_PAGE_IDS, SHAREHOLDER_LETTER_PAGE_IDS, type ShareholderLetterBlock, type ShareholderLetterPage } from "../../../../shared/data/financial-book/company/shareholderLetter";
import { CONTENT_START, TITLE_BASELINE } from "../../../print/pages/common";
import { textColumn } from "../../../print/svg";
import { MARGIN } from "../../../print/theme";
import { breakLines } from "../../../print/typeset";

/**
 * A letter's SEC text in the book's own typography: the serif body of every other
 * chapter, ragged right, set on the four pages the binder allocates to it. The body
 * size is the largest that fits. The web binder prints both letters this way; the
 * desktop prints the 2025 letter from its supplied PDF instead.
 */
export const SEC_LETTER_LAYOUT = {
  /** First body baseline on page one, below the title, dateline and historical note. */
  firstPageTop: CONTENT_START + 330,
  /** First body baseline on continuation pages, level with other pages' titles. */
  pageTop: TITLE_BASELINE,
  bottom: MARGIN.contentBottom - 20,
  /** Space the source note needs below the closing on the last page. */
  noteReserve: 480,
  bulletIndent: 96,
  subbulletIndent: 196,
  sizes: [64, 62, 61, 60, 58, 56, 54, 52, 50],
} as const;

type LetterPageId = ShareholderLetterPage["id"];
interface Item { block: SecLetterBlock; index: number }

const isListItem = (block: SecLetterBlock) => block.kind === "bullet" || block.kind === "subbullet";

function flow(size: number, pageIds: readonly LetterPageId[], source: readonly SecLetterBlock[]): readonly ShareholderLetterPage[] | null {
  const L = SEC_LETTER_LAYOUT;
  const leading = Math.round(size * 1.5), gap = Math.round(size * .62), bulletGap = Math.round(size * .3);
  const items: Item[] = [{ block: { kind: "paragraph", text: SEC_LETTER_SALUTATION }, index: -1 }, ...source.map((block, index) => ({ block, index }))];
  const pages: ShareholderLetterBlock[][] = pageIds.map(() => []);
  let page = 0, y: number = L.firstPageTop, previous: Item | null = null;
  for (const item of items) {
    const { block } = item;
    const bullet = isListItem(block), face = block.kind === "heading" ? "serifBold" as const : "serif" as const;
    const indent = block.kind === "subbullet" ? L.subbulletIndent : bullet ? L.bulletIndent : 0;
    const width = textColumn(pageIds[0]).width - indent;
    let lines = breakLines(block.text, width, { size, face, balanced: true });
    // A typed name and title are one signature block.
    if (previous) y += block.role === "signature" && previous.block.role === "signature" ? leading : bullet && isListItem(previous.block) ? leading + bulletGap : leading + gap;
    // The signature sits a little apart from the valediction, where the exhibit has it.
    if (block.role === "signature" && previous?.block.role !== "signature") y += leading;
    let continued = false;
    while (lines.length) {
      const room = Math.floor((L.bottom - y) / leading) + 1;
      // Never leave a paragraph's single first line at a page foot.
      // A heading keeps the first lines it introduces.
      if (room <= 0 || (room === 1 && lines.length > 1 && !continued) || (block.kind === "heading" && room < 4)) {
        if (++page >= pages.length) return null;
        y = L.pageTop; continue;
      }
      // Nor its single last line at the next page's head.
      const take = lines.slice(0, lines.length - room === 1 && room > 2 ? room - 1 : room), column = textColumn(pageIds[page]);
      pages[page].push({
        kind: block.kind, ...(block.role ? { role: block.role } : {}), text: take.join(" "), sourceParagraph: item.index, continued,
        lines: take, y, x: column.left + indent, size, leading, face, align: "start",
        lineYs: take.map((_, line) => y + line * leading),
        ...(bullet && !continued ? { bulletX: column.left + indent - 74 } : {}),
      });
      lines = lines.slice(take.length);
      y += (take.length - 1) * leading;
      if (lines.length) {
        if (++page >= pages.length) return null;
        y = L.pageTop; continued = true;
      }
    }
    previous = item;
  }
  if (y > L.bottom - L.noteReserve) return null;
  const last = page;
  return pageIds.map((id, index) => ({
    id, heading: "Letter to Shareholders", paragraphs: pages[index].map((block) => block.text), blocks: pages[index],
    includesSalutation: index === 0, includesAttribution: index === last, treatment: "sec-exhibit-text" as const,
  }));
}

/** Lay a letter's SEC text on its own pages at the largest body size that fits, or fail loudly. */
export function layoutSecLetter(pageIds: readonly LetterPageId[], source: readonly SecLetterBlock[]): readonly ShareholderLetterPage[] {
  for (const size of SEC_LETTER_LAYOUT.sizes) {
    const pages = flow(size, pageIds, source);
    if (pages) return pages;
  }
  throw new Error("The SEC shareholder letter does not fit its binder pages.");
}

let laidOut: readonly ShareholderLetterPage[] | null = null, laidOut2026: readonly ShareholderLetterPage[] | null = null;
/** The 2025 letter as the public binder prints it; laid out on first use, so import order never matters. */
export const secShareholderLetterPages = () => (laidOut ??= layoutSecLetter(SHAREHOLDER_LETTER_PAGE_IDS, SEC_LETTER_BLOCKS));
/** The 2026 letter as both binders print it. */
export const secShareholderLetter2026Pages = () => (laidOut2026 ??= layoutSecLetter(SHAREHOLDER_LETTER_2026_PAGE_IDS, SEC_LETTER_2026_BLOCKS));
