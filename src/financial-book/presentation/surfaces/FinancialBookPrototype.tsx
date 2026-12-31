import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { IDAHO_AGREEMENT } from "../../../shared/data/financial-book/company/idahoAgreement";
import { readBookState, spreadForPage } from "../../edition/state/bookState";
import {
  chapterNavigation,
  FINANCIAL_BOOK_PAGES,
  FINANCIAL_BOOK_SPREADS,
  pagePosition,
  pageTurnLabel,
  type FinancialBookPageId,
} from "../../edition/state/config";
import { FinancialBookSceneController } from "../../scene/geometry/turn/turnScene";
import type { PageTextureQuality } from "../../scene/lifecycle/resources/textureResidency";
import { keyboardSpread, readingPage } from "../../edition/state/navigation/navigation";
import { PageLoader } from "../../../shared/components/shell/loading/orb/LoadingOrb";
import { mountFinancialBookScene } from "../../scene/lifecycle/mountFinancialBookScene";
import "../../../shared/styles/market/financials/financial-book.css";

/** Reader choices a printed page depends on. */
/** Per-mount page context handed to the renderer; no page depends on reader selection. */
export type PageView = Readonly<Record<string, never>>;

export interface FinancialBookPrototypeProps {
  /** Bundled, content-free desktop GLB. */
  assetUrl: string;
  initialPageId?: FinancialBookPageId;
  /** Pure SVG page renderer over the bundled snapshot; omit unlicensed photographs. */
  renderPage: (pageId: FinancialBookPageId, view: PageView) => string | Promise<string>;
  /** The front cover's art, shown when the binder is shut. */
  renderCover?: () => string | Promise<string>;
  /** Semantic financial tables/text, including citations and nulls; always available. */
  detailedData: ReactNode;
  /** Ceiling for the display-matched page raster: compact 1024, desktop 2048, print 2560 wide. */
  textureQuality?: PageTextureQuality;
  originalLetters?: readonly { url: string; label: string }[];
  /** Outer lazy route can retain the same shared orb through the first complete frame. */
  onReady?: (ready: boolean) => void;
  manageLoading?: boolean;
  /** Desktop live data mounts only after the reader explicitly requests it. */
  alternativeData?: ReactNode;
  /** The edition's year, as the closed binder's tooltip names it. */
  year?: number;
}

const spreadAnnouncement = (spread: number) => {
  const entry = FINANCIAL_BOOK_SPREADS[spread], left = pagePosition(entry.leftPageId), right = pagePosition(entry.rightPageId);
  return `Pages ${left.folio} and ${right.folio} of ${left.totalPages}. ${left.chapter.label}, page ${left.pageInChapter}${right.chapter.id === left.chapter.id ? ` and ${right.pageInChapter}` : ""} of ${left.chapterPageCount}.`;
};
/** Desktop book with a semantic, offline equivalent outside the WebGL canvas. */
export function FinancialBookPrototype({ assetUrl, renderPage, renderCover, detailedData, textureQuality = "desktop", originalLetters, onReady, manageLoading = true, alternativeData, year, initialPageId }: FinancialBookPrototypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<FinancialBookSceneController | null>(null);
  const wake = useRef<(() => void) | null>(null);
  const rememberedRef = useRef<ReturnType<typeof readBookState> | null>(null);
  if (rememberedRef.current === null) rememberedRef.current = readBookState();
  const remembered = rememberedRef.current;
  const initialSpread = spreadForPage(initialPageId ?? remembered.pageId);
  const [spread, setSpread] = useState(initialSpread), [target, setTarget] = useState(initialSpread);
  const startingPage = initialPageId ?? remembered.pageId;
  const initialReadingPage = initialSpread * 2 + (FINANCIAL_BOOK_SPREADS[initialSpread].rightPageId === startingPage ? 1 : 0);
  const activePage = useRef(initialReadingPage);
  const [focusedPage, setFocusedPage] = useState(initialReadingPage);
  const [singlePage, setSinglePage] = useState(false);
  const singlePageRef = useRef(false);
  const pageControls = useRef<HTMLElement>(null);
  const requestPage = useRef<((page: number) => void) | null>(null);
  const [closed, setClosedState] = useState(!initialPageId);
  const view = useRef<PageView>({});
  const toggleClosed = useRef<((closed: boolean) => void) | null>(null);
  const [error, setError] = useState<string | null>(null), [ready, setReady] = useState(false);
  const [dataOpen, setDataOpen] = useState(false), [alternativeOpen, setAlternativeOpen] = useState(false);
  const [tooltip, setTooltip] = useState<{ x: number; y: number } | null>(null);
  const openLabel = year ? `Open ${year} Book` : "Open book";
  const dataId = useId();
  const closeData = useRef<HTMLButtonElement>(null);
  const semanticData = useRef<HTMLDivElement>(null);
  const dataWasOpen = useRef(false);
  const readiness = useRef(onReady); readiness.current = onReady;
  const showData = () => setDataOpen(true);
  const hideData = () => setDataOpen(false);

  useEffect(() => {
    if (error) semanticData.current?.focus({ preventScroll: true });
    else if (dataOpen) closeData.current?.focus({ preventScroll: true });
    // Restore after React removes inert/hidden, so the browser accepts focus.
    else if (dataWasOpen.current) host.current?.focus({ preventScroll: true });
    dataWasOpen.current = dataOpen;
  }, [dataOpen, error]);

  useEffect(() => {
    return mountFinancialBookScene({
      host, initialSpread, setReady, setError, readiness, view, renderPage, assetUrl, textureQuality,
      activePage, pageControls, singlePageRef, initialPageId, controller, requestPage, setFocusedPage,
      setTarget, wake, renderCover, setClosedState, setSpread, toggleClosed, setSinglePage,
      setTooltip,
    });
    // The remembered place seeds the scene once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetUrl, renderPage, renderCover, textureQuality]);

  const navigate = (destination: number) => {
    const runtime = controller.current;
    if (!runtime) return;
    if (runtime.closed) { toggleClosed.current?.(false); return; }
    requestPage.current?.(destination * 2);
  };
  const currentChapter = FINANCIAL_BOOK_SPREADS[spread].chapterId;
  return <section className={`financial-book${error ? " has-error" : ""}${!ready ? " is-loading" : ""}${dataOpen ? " is-data-open" : ""}${closed ? " is-closed" : ""}`} aria-label="Financial research binder">
    <div ref={host} className="financial-book-desk" inert={dataOpen || !!error} tabIndex={ready && !dataOpen ? 0 : -1} role="region" aria-label={`Physical research binder. Left and right arrows read ${singlePage ? "one physical page" : "one page spread"}, Home opens the contents, End the last page. C, or the mark on the left hardcover, closes the binder; Enter or a click on the closed binder opens it at your saved place. Press D for financial text, tables and sources, or Tab for chapter controls.`}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return;
        const key = event.key.toLowerCase();
        if (key === "d") { event.preventDefault(); showData(); return; }
        if (key === "c") { event.preventDefault(); toggleClosed.current?.(!controller.current?.closed); return; }
        if (controller.current?.closed && (event.key === "Enter" || event.key === " " || event.key === "ArrowRight")) { event.preventDefault(); toggleClosed.current?.(false); return; }
        const destination = singlePageRef.current ? readingPage(event.key, activePage.current) : keyboardSpread(event.key, controller.current?.state.frame().targetSpread ?? target);
        if (destination !== null) { event.preventDefault(); if (singlePageRef.current) requestPage.current?.(destination); else navigate(destination); }
      }} />
    <nav ref={pageControls} className={`financial-book-page-controls is-${FINANCIAL_BOOK_PAGES[focusedPage].tone}`} aria-label="Page navigation" hidden={!singlePage || !ready || closed || dataOpen || !!error}>
      <button aria-label="Previous page" disabled={focusedPage === 0} onClick={() => requestPage.current?.(activePage.current - 1)}>← Previous</button>
      <button aria-label="Next page" disabled={focusedPage === FINANCIAL_BOOK_PAGES.length - 1} onClick={() => requestPage.current?.(activePage.current + 1)}>Next →</button>
    </nav>
    {/* Phones read one page at a time: one tap back to the contents from anywhere. */}
    <button type="button" className="financial-book-contents-jump" hidden={!singlePage || !ready || closed || dataOpen || !!error || focusedPage === 0}
      onClick={() => requestPage.current?.(0)}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M2 8h12M2 12h8" /></svg>Contents
    </button>
    {ready && !error && closed && tooltip && <span className="financial-book-tooltip" role="presentation" style={{ left: tooltip.x, top: tooltip.y }}>{openLabel}</span>}
    {!ready && !error && manageLoading && <PageLoader label="Loading financial book" className="financial-book-loader" />}
    <nav aria-label="Accessible binder controls" className="financial-book-assistive" hidden={!ready || dataOpen}>
      <button aria-controls={dataId} aria-expanded={dataOpen} onClick={showData}>Read financial text, tables and sources</button>
      <button aria-pressed={closed} onClick={() => { setTooltip(null); toggleClosed.current?.(!closed); }}>{closed ? openLabel : "Close book"}</button>
      <button disabled={closed || (singlePage ? focusedPage === 0 : target === 0)} onClick={() => singlePage ? requestPage.current?.(activePage.current - 1) : navigate(target - 1)}>{singlePage ? "Previous page" : pageTurnLabel(FINANCIAL_BOOK_SPREADS[target].leftPageId, "previous") || "Start of book"}</button>
      <button disabled={closed || (singlePage ? focusedPage === FINANCIAL_BOOK_PAGES.length - 1 : target === FINANCIAL_BOOK_SPREADS.length - 1)} onClick={() => singlePage ? requestPage.current?.(activePage.current + 1) : navigate(target + 1)}>{singlePage ? "Next page" : pageTurnLabel(FINANCIAL_BOOK_SPREADS[target].rightPageId, "next") || "End of book"}</button>
      {chapterNavigation().map(chapter => <button key={chapter.id} aria-current={currentChapter === chapter.id ? "page" : undefined} onClick={() => navigate(chapter.startSpread!)}>{chapter.roman ? `${chapter.roman}. ` : ""}{chapter.label}</button>)}
      {originalLetters?.map(letter => <a key={letter.url} href={letter.url} target="_blank" rel="noreferrer">{letter.label}</a>)}
    </nav>
    {ready && !dataOpen && FINANCIAL_BOOK_SPREADS[spread].leftPageId === "idaho-jv-agreement" && <a className="financial-book-agreement-link" href={IDAHO_AGREEMENT.url} target="_blank" rel="noreferrer">Read complete SEC agreement ↗</a>}
    <span className="financial-book-screen-reader" aria-live="polite">{ready ? closed ? "The binder is closed." : `${singlePage ? `Page ${focusedPage + 1} of ${FINANCIAL_BOOK_PAGES.length}. ${FINANCIAL_BOOK_PAGES[focusedPage].title}.` : spreadAnnouncement(spread)}` : ""}</span>
    <div ref={semanticData} tabIndex={-1} id={dataId} className="financial-book-semantic" role="region" aria-label="Financial text, tables and sources" hidden={!dataOpen && !error}
      onKeyDown={event => { if (event.key === "Escape" && !error) { event.preventDefault(); hideData(); } }}>
      <div className="financial-book-data-heading">
        <h2>Financial text, tables and sources</h2>
        {!error && <button ref={closeData} onClick={hideData}>Return to binder</button>}
      </div>
      {error && <p className="financial-book-error" role="alert">{error}</p>}
      <nav aria-label="Financial binder chapters" className="financial-book-chapters" hidden={!!error}>
        {chapterNavigation().map(chapter => <button key={chapter.id} disabled={!ready} aria-current={currentChapter === chapter.id ? "page" : undefined} onClick={() => navigate(chapter.startSpread!)}>{chapter.roman ? `${chapter.roman}. ` : ""}{chapter.label}</button>)}
      </nav>
      {originalLetters?.map(letter => <a key={letter.url} href={letter.url} target="_blank" rel="noreferrer">{letter.label}</a>)}
      {detailedData}
      {alternativeData && <details onToggle={event => setAlternativeOpen(event.currentTarget.open)}>
        <summary>Conventional financial data</summary>
        {alternativeOpen && alternativeData}
      </details>}
    </div>
  </section>;
}
