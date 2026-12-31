import { Component, type ReactNode } from "react";
import { financialBookSnapshot } from "../../../shared/data/financial-book";
import { FinancialBookDetailedData } from "../data/FinancialBookDetailedData";

/** Bundle-safe, usable HTML even when the lazy scene chunk fails to download. */
export function FinancialBookLoadFallback({ message }: { message: string }) {
  return <section className="financial-book has-error" aria-label="Financial research book">
    <div className="financial-book-semantic" tabIndex={-1} ref={node => node?.focus({ preventScroll: true })} role="region" aria-label="Financial text, tables and sources">
      <p className="financial-book-error" role="alert">The physical book could not load. {message}</p>
      <FinancialBookDetailedData snapshot={financialBookSnapshot} />
    </div>
  </section>;
}

/** Scene initialization also handles its own WebGL errors; this covers lazy/render failures. */
export class FinancialBookLoadBoundary extends Component<{
  children: ReactNode;
  onReady?: (ready: boolean) => void;
}, { error: string | null }> {
  state: { error: string | null } = { error: null };

  static getDerivedStateFromError(reason: unknown) {
    return { error: reason instanceof Error ? reason.message : "The publication module is unavailable." };
  }

  componentDidCatch() {
    // Usable financial HTML is committed before the outer shared orb disappears.
    this.props.onReady?.(true);
  }

  render() {
    return this.state.error === null ? this.props.children : <FinancialBookLoadFallback message={this.state.error} />;
  }
}
