/** Two plotted points are required for a usable line after the lookback. */
export function indicatorAvailability(barCount: number) {
  return {
    rsi: barCount >= 16, // RSI(14): first value after 15 bars
    bb: barCount >= 21,  // BB(20): first value after 20 bars
  };
}

/** Range changes affect rendering only; the stored toggle selection is untouched. */
export function activeIndicators(selected: ReadonlySet<string>, barCount: number) {
  const available = indicatorAvailability(barCount);
  return {
    rsi: selected.has("rsi") && available.rsi,
    bb: selected.has("bb") && available.bb,
  };
}
