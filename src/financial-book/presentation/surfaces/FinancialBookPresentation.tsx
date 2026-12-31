import { useCallback, type ReactNode } from "react";
import { financialBookSnapshot } from "../../../shared/data/financial-book";
import { BOOK_EDITION } from "../../../shared/data/financial-book/schema/edition";
import { shareholderLetter, shareholderLetter2026, type ShareholderLetterPage } from "../../../shared/data/financial-book/company/shareholderLetter";
import type { FinancialBookPageId } from "../../edition/state/config";
import { FinancialBookDetailedData } from "../data/FinancialBookDetailedData";
import { FinancialBookPrototype, type PageView } from "./FinancialBookPrototype";
import { renderCoverSvg } from "../../print/pages/front/cover";
import { renderPageSvg, type PagePhotograph } from "../svg/renderPageSvg";

/** Inputs are selected by the entry adapter; no private artwork module is reachable here. */
export interface FinancialBookPresentationAssets {
  modelUrl: string;
  /** The official USAC lockup on black. */
  logoDataUri?: string;
  /** Private full-letter letterhead and signature; the public edition prints no letter facsimile. */
  letterheadDataUri?: string;
  signatureDataUri?: string;
  destination: "local-preview" | "public";
  photographForPage?: (pageId: FinancialBookPageId) => Promise<PagePhotograph | undefined>;
  /** Authorized photograph tipped onto the front cover. */
  coverPhotograph?: () => Promise<PagePhotograph | undefined>;
  letterPages?: readonly ShareholderLetterPage[];
  /** Private first-page renders of supplied analyst reports. */
  analystCovers?: Readonly<Record<string, string>>;
  /** Desktop resolves emitted artwork only when its page enters residency. */
  artworkForPage?: (pageId: FinancialBookPageId, view: PageView) => Promise<Partial<Pick<FinancialBookPresentationAssets, "logoDataUri" | "letterheadDataUri" | "signatureDataUri" | "analystCovers">>>;
  artworkForCover?: () => Promise<{ logoDataUri?: string }>;
}

export interface FinancialBookPresentationProps {
  assets: FinancialBookPresentationAssets;
  initialPageId?: FinancialBookPageId;
  onReady?: (ready: boolean) => void;
  manageLoading?: boolean;
  alternativeData?: ReactNode;
}

/** One offline publication, physical scene and semantic equivalent for both entry graphs. */
export function FinancialBookPresentation({ assets, onReady, manageLoading, alternativeData, initialPageId }: FinancialBookPresentationProps) {
  const renderPage = useCallback(async (pageId: FinancialBookPageId, view: PageView) => renderPageSvg({
    pageId,
    snapshot: financialBookSnapshot,
    photo: await assets.photographForPage?.(pageId),
    logoDataUri: assets.logoDataUri,
    letterheadDataUri: assets.letterheadDataUri,
    signatureDataUri: assets.signatureDataUri,
    destination: assets.destination,
    letterPages: assets.letterPages,
    analystCovers: assets.analystCovers,
    ...await assets.artworkForPage?.(pageId, view),
  }), [assets]);
  const renderCover = useCallback(async () => renderCoverSvg({
    logoDataUri: assets.logoDataUri,
    photo: await assets.coverPhotograph?.(),
    destination: assets.destination,
    year: String(BOOK_EDITION.year),
    ...await assets.artworkForCover?.(),
  }), [assets]);

  return <FinancialBookPrototype
    assetUrl={assets.modelUrl}
    initialPageId={initialPageId}
    renderPage={renderPage}
    renderCover={renderCover}
    textureQuality="desktop"
    originalLetters={[shareholderLetter2026, shareholderLetter].map((letter) => ({ url: letter.source.url, label: `${letter.dateLabel} · Original SEC letter` }))}
    detailedData={<FinancialBookDetailedData snapshot={financialBookSnapshot} letterPages={assets.letterPages} />}
    alternativeData={alternativeData}
    year={BOOK_EDITION.year}
    onReady={onReady}
    manageLoading={manageLoading}
  />;
}
