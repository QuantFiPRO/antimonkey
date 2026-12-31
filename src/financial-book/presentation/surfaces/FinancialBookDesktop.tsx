import type { ReactNode } from "react";
import assets from "virtual:financial-book-assets";
import { FinancialBookPresentation, type FinancialBookPresentationAssets } from "./FinancialBookPresentation";
import { prepareBookPhotograph } from "../../edition/media/photographs";
import { loadBookArtwork } from "../../private/loadArtwork";
import { SHAREHOLDER_LETTER_PAGE_IDS } from "../../../shared/data/financial-book/company/shareholderLetter";
import { reportIdForPage } from "../../edition/state/config";

const desktopAssets: FinancialBookPresentationAssets = {
  modelUrl: assets.modelUrl,
  artworkForPage: async (pageId) => {
    // Only a report page's own cover is loaded. Keep bytes inside the SVG for the
    // browser's SVG-image security model; a URL href would silently disappear.
    const id = reportIdForPage(pageId);
    if (id) {
      const cover = await loadBookArtwork(assets.analystCovers[id]);
      return { analystCovers: cover ? { [id]: cover } : {} };
    }
    if (SHAREHOLDER_LETTER_PAGE_IDS.some((id) => id === pageId)) {
      const [letterheadDataUri, signatureDataUri] = await Promise.all([
        loadBookArtwork(assets.letterheadDataUri), loadBookArtwork(assets.signatureDataUri),
      ]);
      return { letterheadDataUri, signatureDataUri };
    }
    return { logoDataUri: await loadBookArtwork(assets.logoDataUri) };
  },
  artworkForCover: async () => ({ logoDataUri: await loadBookArtwork(assets.logoDataUri) }),
  destination: "local-preview",
  photographForPage: pageId => prepareBookPhotograph(assets.photographs[pageId]),
  coverPhotograph: () => prepareBookPhotograph(assets.coverPhotograph ?? undefined),
  letterPages: assets.letterPages,
};

/** Only the desktop entry imports its private local artwork, full supplied letter and analyst covers. */
export default function FinancialBookDesktop({ conventionalData, onReady, manageLoading, initialPageId }: {
  conventionalData?: ReactNode;
  initialPageId?: "idaho-jv-agreement";
  onReady?: (ready: boolean) => void;
  manageLoading?: boolean;
}) {
  return <FinancialBookPresentation assets={desktopAssets} initialPageId={initialPageId} alternativeData={conventionalData}
    onReady={onReady} manageLoading={manageLoading} />;
}
