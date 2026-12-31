// shockwave: shove neighbors radially away from the landing card, damped oscillation,
// amplitude and start delay falling off with distance from the impact
function quakeNeighbors(cards: ReadonlyMap<string, HTMLDivElement>, id: string) {
  const origin = cards.get(id);
  if (!origin) return;
  const ox = origin.offsetLeft + origin.offsetWidth / 2;
  const oy = origin.offsetTop + origin.offsetHeight / 2;
  const maxDist = origin.offsetWidth * 2.3;
  let i = 0;
  for (const [cid, el] of cards) {
    if (cid === id) continue;
    // a mid-FLIP card is already moving; a quake would composite-replace its slide
    if (el.getAnimations().some((a) => a.id === "flip")) continue;
    const dx = el.offsetLeft + el.offsetWidth / 2 - ox;
    const dy = el.offsetTop + el.offsetHeight / 2 - oy;
    const dist = Math.hypot(dx, dy);
    const falloff = Math.max(0, 1 - dist / maxDist);
    if (falloff <= 0 || dist === 0) continue;
    const amp = 12 * falloff ** 1.5;
    const ux = dx / dist;
    const uy = dy / dist;
    const rot = 1.4 * falloff * (i++ % 2 ? 1 : -1);
    el.animate(
      [
        { transform: "translate(0, 0) rotate(0deg)" },
        { transform: `translate(${ux * amp}px, ${uy * amp}px) rotate(${rot}deg)`, offset: 0.22 },
        { transform: `translate(${-ux * amp * 0.5}px, ${-uy * amp * 0.5}px) rotate(${-rot * 0.6}deg)`, offset: 0.52 },
        { transform: `translate(${ux * amp * 0.2}px, ${uy * amp * 0.2}px) rotate(${rot * 0.25}deg)`, offset: 0.78 },
        { transform: "translate(0, 0) rotate(0deg)" },
      ],
      // the land ease (0.34,1.2,0.64,1) is front-loaded: its offset-0.3 squash peak renders
      // at ~36ms; the wave propagates outward from there. Additive compositing keeps the
      // wobble riding on top of any hover lift instead of snapping it to baseline.
      { duration: 420, delay: 36 + (dist / maxDist) * 130, easing: "ease-out", id: "quake", composite: "add" },
    );
  }
}

// squash-and-stretch thump on the card the moment the settling clone lands on it
export function animateContentCardLanding(
  cards: ReadonlyMap<string, HTMLDivElement>,
  id: string,
  releaseHover: () => void,
) {
  const el = cards.get(id);
  if (!el) return;
  const anim = el.animate(
    [
      // Keyframe 0 continues the clone's settle-end shadow in content-board.css.
      { transform: "scale(1, 1)", boxShadow: "0 6px 18px rgba(0, 0, 0, 0.4)", transformOrigin: "50% 100%" },
      { transform: "scale(1.07, 0.9)", boxShadow: "0 3px 10px rgba(0, 0, 0, 0.55)", transformOrigin: "50% 100%", offset: 0.3 },
      { transform: "scale(0.98, 1.04)", boxShadow: "0 6px 14px rgba(0, 0, 0, 0.35)", transformOrigin: "50% 100%", offset: 0.62 },
      { transform: "scale(1, 1)", boxShadow: "0 0 0 rgba(0, 0, 0, 0)", transformOrigin: "50% 100%" },
    ],
    { duration: 380, easing: "cubic-bezier(0.34, 1.2, 0.64, 1)", id: "land" },
  );
  quakeNeighbors(cards, id);
  // if the pointer left mid-thump, release the hover hold once the card is back at rest
  void anim.finished
    .then(() => {
      if (!el.matches(":hover")) releaseHover();
    })
    .catch(() => {});
}
