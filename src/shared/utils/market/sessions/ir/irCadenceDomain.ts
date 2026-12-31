import { irCadenceTimestamp } from "./irCadence";

export function cadenceFraction(dateKey: string, startKey: string, endKey: string): number {
  const start = irCadenceTimestamp(startKey);
  const end = irCadenceTimestamp(endKey);
  if (end <= start) return 0;
  return Math.max(0, Math.min(1, (irCadenceTimestamp(dateKey) - start) / (end - start)));
}

export function cadenceAxisKeys(startKey: string, endKey: string): string[] {
  const start = irCadenceTimestamp(startKey);
  const end = irCadenceTimestamp(endKey);
  if (end <= start) return [startKey];
  const midpoint = new Date((start + end) / 2).toISOString().slice(0, 10);
  return [startKey, midpoint, endKey];
}
