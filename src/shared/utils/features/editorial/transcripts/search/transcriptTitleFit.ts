/** Choose one layout for every row, restoring columns when space returns. */
export function fitTranscriptTitles(list: HTMLElement): void {
  const titles = Array.from(list.querySelectorAll<HTMLElement>(".transcript-card-title-text"));
  delete list.dataset.titleScroll;
  list.style.removeProperty("--transcript-title-width");
  list.dataset.measuringTitles = "";
  try {
    for (const fit of ["full", "compact-length", "no-length", "plain", "price-hidden"]) {
      list.dataset.titleFit = fit;
      if (titles.every(title => title.scrollWidth <= title.clientWidth)) return;
    }
    const width = titles.reduce((longest, title) => Math.max(longest, title.scrollWidth), 0);
    list.style.setProperty("--transcript-title-width", `${Math.ceil(width)}px`);
    list.dataset.titleScroll = "";
  } finally {
    delete list.dataset.measuringTitles;
  }
}
