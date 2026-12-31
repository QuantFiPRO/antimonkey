import { lazy, Suspense, useState } from "react";
import { PageLoader } from "../../../shared/components/shell/loading/orb/LoadingOrb";
import { FinancialBookLoadBoundary } from "../../../financial-book/presentation/surfaces/FinancialBookLoadBoundary";
import "../../../shared/styles/market/financials/financial-book.css";

const FinancialBook = lazy(() => import("../../../financial-book/presentation/surfaces/FinancialBookPublicPresentation"));

/** The shared orb survives the lazy import and remains until the first prepared frame. */
export function FinancialsPage() {
  const [ready, setReady] = useState(false);
  return <div className="financial-book-page financial-book-boot">
    {!ready && <PageLoader label="Loading financial book" className="financial-book-loader" />}
    <FinancialBookLoadBoundary onReady={setReady}>
      <Suspense fallback={null}><FinancialBook onReady={setReady} /></Suspense>
    </FinancialBookLoadBoundary>
  </div>;
}
