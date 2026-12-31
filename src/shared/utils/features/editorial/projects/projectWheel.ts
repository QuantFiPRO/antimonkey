/** Rotation is continuous in either direction; project indices wrap. */
export function projectWheelIndex(rotation: number, count: number): number {
  if (!count || !Number.isFinite(rotation)) return 0;
  return ((Math.round(rotation) % count) + count) % count;
}

export function projectWheelDistance(index: number, rotation: number, count: number): number {
  if (!count || !Number.isFinite(rotation)) return 0;
  return (((index - rotation + count / 2) % count) + count) % count - count / 2;
}

/** Follow input with the same damping at 60 Hz and 120 Hz, and stop at rest. */
export function projectWheelEase(current: number, target: number, elapsedMs: number, durationMs = 110): number {
  if (Math.abs(target - current) < 0.0005) return target;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, elapsedMs) / durationMs));
}

/** A short mouse-wheel gesture still advances, while trackpad motion settles
 * on the nearest stop, including the overview. */
export function projectWheelSnap(rotation: number, startedAt: number): number {
  const nearest = Math.round(rotation) || 0;
  const travelled = rotation - startedAt;
  return nearest === Math.round(startedAt) && Math.abs(travelled) > 0.015
    ? nearest + Math.sign(travelled)
    : nearest;
}

/** Overview is stop zero, between the last and first project in either direction. */
export function projectWheelStop(position: number, count: number): { open: number; rotation: number } {
  if (!count || !Number.isFinite(position)) return { open: 0, rotation: 0 };
  const stop = ((position % (count + 1)) + count + 1) % (count + 1);
  if (stop < 1) return { open: stop, rotation: 0 };
  if (stop > count) return { open: count + 1 - stop, rotation: count - 1 };
  return { open: 1, rotation: stop - 1 };
}

/**
 * The footer's position readout ("03 / 12"). The overview is not a position,
 * so it has none — the arrows stay, the count appears once a project is open.
 */
export function projectWheelCounter(expanded: boolean, active: number, count: number): string | null {
  if (!expanded || count < 1) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.min(Math.max(active, 0), count - 1) + 1)} / ${pad(count)}`;
}

export function projectWheelStopOf(motion: { open: number; rotation: number }, count: number): number {
  return motion.open < 0.5 ? 0 : projectWheelIndex(motion.rotation, count) + 1;
}

export function projectWheelLayout(width: number, height: number, count: number) {
  const cardWidth = Math.max(0, Math.min(width * 0.68, height * 0.47 * 1.5));
  const cardHeight = cardWidth / 1.5;
  const ringRadius = Math.max(0, Math.min(width, height) * 0.41);
  const overviewScale = Math.min(0.65, (2 * Math.PI * ringRadius * 0.84) / (Math.max(count, 1) * (cardWidth || 1)));
  // Keep the larger overview photos inside the stage, including rotated corners.
  const limit = Math.max(0, Math.min(width, height) * 0.49);
  const a = (cardWidth ** 2 + cardHeight ** 2) / 4;
  const b = ringRadius * cardHeight;
  const c = ringRadius ** 2 - limit ** 2;
  const fittingScale = a > 0 ? (-b + Math.sqrt(Math.max(0, b ** 2 - 4 * a * c))) / (2 * a) : 0;
  const ringScale = Math.min(overviewScale, fittingScale);
  return { cardWidth, cardHeight, ringRadius, ringScale, drumRadius: cardHeight * 1.85, perspective: Math.max(1, cardHeight * 3.4) };
}

export function projectWheelPose(index: number, rotation: number, opening: number, count: number, layout: ReturnType<typeof projectWheelLayout>) {
  const open = Math.max(0, Math.min(1, opening));
  const distance = projectWheelDistance(index, rotation, count);
  const angle = distance * 42;
  const bow = -layout.cardHeight * 1.4 * (1 - Math.cos(angle * Math.PI / 180));
  const opacity = 1 - open + open * Math.max(0, Math.min(1, 1.8 - Math.abs(distance)));
  return {
    transform: `translateX(${bow * open}px) rotateZ(${distance * 360 / Math.max(count, 1) * (1 - open)}deg) translateY(${-layout.ringRadius * (1 - open)}px) rotateX(${angle * open}deg) translateZ(${layout.drumRadius * open}px)`,
    scale: layout.ringScale + (1 - layout.ringScale) * open,
    opacity,
    visible: opacity > 0.01,
    zIndex: Math.round(100 - Math.abs(distance) * 10),
  };
}

/** Wheel devices report pixels, lines, or pages; treat them consistently. */
export function projectWheelDelta(delta: number, mode: number, height: number): number {
  return delta * (mode === 1 ? 16 : mode === 2 ? height : 1);
}
