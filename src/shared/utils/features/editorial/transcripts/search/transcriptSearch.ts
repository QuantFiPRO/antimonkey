/** Select a body match and scroll only the reader, leaving search focus intact. */
export function activateTranscriptMatch(scroller: HTMLElement, matches: HTMLElement[], index: number): number {
  if (!matches.length) return -1;
  const active = ((index % matches.length) + matches.length) % matches.length;
  matches.forEach((match, position) => {
    if (position === active) match.setAttribute("data-active", "true");
    else match.removeAttribute("data-active");
  });
  const target = matches[active].getBoundingClientRect();
  const container = scroller.getBoundingClientRect();
  scroller.scrollTo({
    top: Math.max(0, scroller.scrollTop + target.top - container.top - scroller.clientTop - (scroller.clientHeight - target.height) / 2),
    behavior: "instant",
  });
  return active;
}
