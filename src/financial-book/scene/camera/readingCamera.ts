import { FINANCIAL_BOOK_GEOMETRY, type FinancialBookPageSide } from "../../edition/state/config";
import { bookCameraHalfHeight } from "../../edition/state/navigation/navigation";

export interface BookViewport { width: number; height: number }
export interface ReadingFrame { x: number; halfHeight: number }

/** Authored V7 paper bounds, separate from the protruding covers and chapter tabs. */
export const READING_PAGE_CENTER = 1.341;

/** Use the actual panel and the resulting paper size, including short landscape panels. */
export function singlePageReading({ width, height }: BookViewport): boolean {
  const pageWidth = FINANCIAL_BOOK_GEOMETRY.pageWidth * height / (2 * bookCameraHalfHeight(width / Math.max(1, height)));
  return width < 1180 && pageWidth < 480;
}

export function readingFrame(viewport: BookViewport, side: FinancialBookPageSide | null): ReadingFrame {
  const aspect = Math.max(.1, viewport.width / Math.max(1, viewport.height));
  if (!side) return { x: 0, halfHeight: bookCameraHalfHeight(aspect) };
  // The camera's original near-overhead angle is retained. Fit the whole paper,
  // with 3.5% horizontal breathing room on phones and 7% on larger panels.
  const margin = viewport.width < 600 ? .035 : .07;
  return {
    x: side === "left" ? -READING_PAGE_CENTER : READING_PAGE_CENTER,
    halfHeight: Math.max(FINANCIAL_BOOK_GEOMETRY.pageHeight / 2 + .10, FINANCIAL_BOOK_GEOMETRY.pageWidth * (1 + margin) / (2 * aspect)),
  };
}

/** One camera owner; no scene remounts, texture work, or changes to the physical state. */
export class BookReadingCamera {
  frame: ReadingFrame;
  private openSeconds = 0;
  animating = false;

  constructor(viewport: BookViewport) { this.frame = readingFrame(viewport, null); }

  advance(seconds: number, viewport: BookViewport, side: FinancialBookPageSide, opening: boolean, turning: boolean): ReadingFrame {
    const delta = Math.min(.05, Math.max(0, seconds));
    this.openSeconds = opening ? 0 : this.openSeconds + delta;
    const single = singlePageReading(viewport);
    // Show both facing pages after the cover lands, before approaching the paper.
    const waiting = single && !opening && this.openSeconds < .24;
    const destination = readingFrame(viewport, single && !opening && !waiting && !turning ? side : null);
    const blend = 1 - Math.exp(-delta * 7);
    this.frame = {
      x: this.frame.x + (destination.x - this.frame.x) * blend,
      halfHeight: this.frame.halfHeight + (destination.halfHeight - this.frame.halfHeight) * blend,
    };
    const moving = Math.abs(this.frame.x - destination.x) + Math.abs(this.frame.halfHeight - destination.halfHeight) > .0001;
    if (!moving) this.frame = destination;
    this.animating = moving || waiting;
    return this.frame;
  }
}
