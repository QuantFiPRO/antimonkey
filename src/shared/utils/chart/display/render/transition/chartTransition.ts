import { regularCloseMinute } from "../../../../market/sessions/tradingSessions";

export interface MarketPoint {
  x: number;
  y: number;
  marketX: number;
  sessionKey: string;
  sessionFraction: number;
  weekend: boolean;
}

export interface ChartDomain {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface TransitionLayer<T> {
  value: T;
  opacity: number;
}

interface MarketSessionLookup {
  bases: Map<string, number>;
  keys: string[];
  coordinates: Map<number, number>;
}

const MARKET_SESSION_CACHE = new WeakMap<readonly MarketPoint[], MarketSessionLookup>();

const ET_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function marketPosition(timestamp: number): {
  sessionKey: string;
  sessionFraction: number;
  weekend: boolean;
} {
  const parts = ET_PARTS.formatToParts(new Date(timestamp));
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "0";
  const sessionKey = `${value("year")}-${value("month")}-${value("day")}`;
  const minutesSinceOpen = Number(value("hour")) * 60 + Number(value("minute")) - 9 * 60 - 30;
  // Each session spans one unit, ending at its real close: a 1 PM half day
  // must not leave half a day of empty width for the line to bridge.
  const sessionMinutes = regularCloseMinute(sessionKey) - 9 * 60 - 30;
  const sessionFraction = Math.max(0, Math.min(1, minutesSinceOpen / sessionMinutes));
  const weekday = value("weekday");
  return { sessionKey, sessionFraction, weekend: weekday === "Sat" || weekday === "Sun" };
}

export function buildMarketCoordinates<T extends { x: number; y: number }>(
  points: readonly T[],
): Array<T & MarketPoint> {
  const positions = points.map((point) => marketPosition(point.x));
  const activeSessions = new Set<string>();
  for (const position of positions) {
    if (!position.weekend) activeSessions.add(position.sessionKey);
  }
  const sessionKeys = Array.from(activeSessions).sort();
  const sessionIndexes = new Map(sessionKeys.map((key, index) => [key, index]));

  return points.map((point, index) => {
    const position = positions[index];
    const sessionIndex = position.weekend
      ? sessionKeys.findIndex((key) => key > position.sessionKey)
      : sessionIndexes.get(position.sessionKey) ?? 0;
    return {
      ...point,
      marketX: position.weekend
        ? sessionIndex < 0 ? sessionKeys.length : sessionIndex
        : sessionIndex + position.sessionFraction,
      sessionKey: position.sessionKey,
      sessionFraction: position.sessionFraction,
      weekend: position.weekend,
    };
  });
}

export function marketCoordinateAt(
  points: readonly MarketPoint[],
  timestamp: number,
): number {
  let lookup = MARKET_SESSION_CACHE.get(points);
  if (!lookup) {
    const bases = new Map<string, number>();
    const coordinates = new Map<number, number>();
    for (const point of points) {
      coordinates.set(point.x, point.marketX);
      if (!point.weekend && !bases.has(point.sessionKey)) {
        bases.set(point.sessionKey, Math.round(point.marketX - point.sessionFraction));
      }
    }
    lookup = { bases, keys: Array.from(bases.keys()).sort(), coordinates };
    MARKET_SESSION_CACHE.set(points, lookup);
  }

  const cached = lookup.coordinates.get(timestamp);
  if (cached !== undefined) return cached;

  const position = marketPosition(timestamp);
  const representedBase = lookup.bases.get(position.sessionKey);
  if (representedBase !== undefined) {
    const coordinate = representedBase + position.sessionFraction;
    lookup.coordinates.set(timestamp, coordinate);
    return coordinate;
  }

  if (lookup.keys.length === 0) return points[0]?.marketX ?? 0;
  let lo = 0;
  let hi = lookup.keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lookup.keys[mid] <= position.sessionKey) lo = mid + 1;
    else hi = mid;
  }
  const coordinate = lo === 0
    ? lookup.bases.get(lookup.keys[0]) ?? 0
    : (lookup.bases.get(lookup.keys[lo - 1]) ?? 0) + 1;
  lookup.coordinates.set(timestamp, coordinate);
  return coordinate;
}

export function captureTransitionLayers<T>(
  layers: readonly TransitionLayer<T>[],
  target: T,
  progress: number,
): TransitionLayer<T>[] {
  const clamped = Math.max(0, Math.min(1, progress));
  const captured: TransitionLayer<T>[] = [];
  for (const layer of layers) {
    const faded = { ...layer, opacity: layer.opacity * (1 - clamped) };
    if (faded.opacity > 0) captured.push(faded);
  }
  if (clamped > 0) captured.push({ value: target, opacity: clamped });
  return captured;
}

export function domainOf(points: readonly MarketPoint[]): ChartDomain {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  for (const point of points) {
    xMin = Math.min(xMin, point.marketX);
    xMax = Math.max(xMax, point.marketX);
    yMin = Math.min(yMin, point.y);
    yMax = Math.max(yMax, point.y);
  }

  return { xMin, xMax, yMin, yMax };
}

export function fullMarketSessionDomain(points: readonly MarketPoint[]): ChartDomain {
  const domain = domainOf(points);
  if (points.length === 0) return domain;
  const sessionBase = Math.round(points[0].marketX - points[0].sessionFraction);
  return { ...domain, xMin: sessionBase, xMax: sessionBase + 1 };
}

export function interpolateDomain(
  from: ChartDomain,
  to: ChartDomain,
  progress: number,
): ChartDomain {
  const interpolate = (start: number, end: number) => start + (end - start) * progress;
  return {
    xMin: interpolate(from.xMin, to.xMin),
    xMax: interpolate(from.xMax, to.xMax),
    yMin: interpolate(from.yMin, to.yMin),
    yMax: interpolate(from.yMax, to.yMax),
  };
}

export function easeRangeTransition(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Opacity hand-over between the outgoing and incoming range layers. The domain
 * move keeps its ease-out, but an ease-out fade put a quarter of the new colour
 * on screen within the first frames, so a red-to-green switch read as a snap.
 * Smoothstep starts and ends at rest and is symmetric, so the two layers'
 * opacities always sum to one and neither colour arrives or leaves abruptly.
 */
export function easeRangeCrossFade(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return clamped * clamped * (3 - 2 * clamped);
}
