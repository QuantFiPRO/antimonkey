/** Shared layout pass for live cells and the detached export clone. */
export function positionCalendarOpex(root: HTMLElement): void {
  const pill = root.querySelector<HTMLElement>(".cal-zoom-opex");
  const day = root.querySelector<HTMLElement>(".cal-zoom-day-num");
  if (!pill || !day) {
    // React reuses a cell's element across months (Dec 18 is OPEX, Nov 18 is
    // not), so clear a placement this element kept from an OPEX day.
    delete root.dataset.opexPlacement;
    root.toggleAttribute("data-opex-stacked", false);
    return;
  }
  // Image-free days use the cell's bottom-right corner in the shared CSS.
  // Clear header stacking when an attachment is removed from the editor.
  if (!root.querySelector(".cal-zoom-image-wrap")) {
    root.dataset.opexPlacement = "corner";
    root.toggleAttribute("data-opex-stacked", false);
    return;
  }
  const bounds = root.getBoundingClientRect();
  const badge = pill.getBoundingClientRect();
  const dayBounds = day.getBoundingClientRect();
  let left = dayBounds.right - bounds.left + 6;
  let top = dayBounds.top - bounds.top + (dayBounds.height - badge.height) / 2;
  let inline = false;
  const note = root.querySelector<HTMLElement>(".cal-zoom-note");
  const content = root.querySelector<HTMLElement>(".cal-zoom-events");
  if (note && content) {
    const range = document.createRange();
    range.selectNodeContents(note);
    const text = range.getBoundingClientRect();
    const lineHeight = parseFloat(getComputedStyle(note).lineHeight);
    const area = content.getBoundingClientRect();
    inline = text.height > 0 && text.height <= lineHeight * 1.2
      && text.right + 6 + badge.width <= area.right
      && text.top >= area.top && text.bottom <= area.bottom;
    if (inline) {
      left = text.right - bounds.left + 6;
      top = text.top - bounds.top + (text.height - badge.height) / 2;
    }
  }
  root.dataset.opexPlacement = inline ? "note" : "header";
  root.style.setProperty("--cal-opex-x", `${left}px`);
  root.style.setProperty("--cal-opex-y", `${Math.max(4, top)}px`);
  const price = root.querySelector(".cal-zoom-cell-center")?.getBoundingClientRect();
  const percent = root.querySelector(".cal-zoom-pct-chip")?.getBoundingClientRect();
  const priceLeft = price ? bounds.left + bounds.width / 2 - price.width / 2 : percent?.left;
  root.toggleAttribute("data-opex-stacked", !inline && priceLeft !== undefined && dayBounds.right + 6 + badge.width + 4 > priceLeft);
}
