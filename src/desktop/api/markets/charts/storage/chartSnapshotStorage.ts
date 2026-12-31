import {
type ChartSnapshot,
type ChartBar,
type ChartResolution,
type SelectedChartWindow,
CHART_RESOLUTIONS,
CHART_SNAPSHOT_VERSION,
emptyChartSnapshot,
validateChartSnapshot,
mergeChartTier,
} from "../../../../../shared/utils/chart/series/chartSeries";
import { tradingDateKey } from "../../../../../shared/utils/market/sessions/tradingSessions";

const DB_NAME = "antimonkey-chart";
const DB_VERSION = 1;
const STORE_NAME = "snapshots";

async function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => {
        console.warn("[ChartCache] IndexedDB open error:", request.error);
        resolve(null);
      };

      request.onsuccess = () => resolve(request.result);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "symbol" });
        }
      };
    } catch (error) {
      console.warn("[ChartCache] IndexedDB not available:", error);
      resolve(null);
    }
  });
}

export async function loadChartSnapshot(symbol: string): Promise<ChartSnapshot | null> {
  const db = await openDB();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction([STORE_NAME], "readonly");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(symbol);

      request.onerror = () => {
        console.warn("[ChartCache] Load error:", request.error);
        resolve(null);
      };

      request.onsuccess = () => {
        const result = request.result;
        if (!result) {
          resolve(null);
          return;
        }

        const validated = validateChartSnapshot(result);
        if (!validated || validated.symbol !== symbol) {
          console.warn("[ChartCache] Invalid cached snapshot for", symbol);
          resolve(null);
          return;
        }

        resolve(validated);
      };
    } catch (error) {
      console.warn("[ChartCache] Load exception:", error);
      resolve(null);
    }
  });
}

export async function saveChartSnapshot(snapshot: ChartSnapshot): Promise<void> {
  const db = await openDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction([STORE_NAME], "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(snapshot);

      request.onerror = () => {
        console.warn("[ChartCache] Save error:", request.error);
        resolve();
      };

      request.onsuccess = () => resolve();
    } catch (error) {
      console.warn("[ChartCache] Save exception:", error);
      resolve();
    }
  });
}

const ONE_DAY_SESSION_KEY = (symbol: string) => `antimonkey:chart-1d:${symbol}`;

/**
 * The 1D chart's session, also kept in localStorage: a few hundred bars that
 * the first render can read synchronously, so the dashboard opens on the
 * cached session without waiting for IndexedDB to hand back the full snapshot.
 */
export function saveOneDaySession(symbol: string, window: SelectedChartWindow, observed = false): void {
  if (window.resolution === "1d" || window.bars.length < 2) return;
  try {
    localStorage.setItem(ONE_DAY_SESSION_KEY(symbol), JSON.stringify({
      version: CHART_SNAPSHOT_VERSION,
      symbol,
      resolution: window.resolution,
      bars: window.bars,
      observed,
    }));
  } catch {
    // Expected fallback: IndexedDB retains the snapshot when localStorage is unavailable.
  }
}

/** `base` with the stored 1D session merged into its tier; `base` itself when nothing valid is stored. */
export function withStoredOneDaySession(base: ChartSnapshot, symbol: string): ChartSnapshot {
  try {
    const stored = JSON.parse(localStorage.getItem(ONE_DAY_SESSION_KEY(symbol)) ?? "null") as {
      symbol?: unknown;
      resolution?: unknown;
      bars?: unknown;
      observed?: unknown;
    } | null;
    if (!stored || stored.symbol !== symbol || base.symbol !== symbol) return base;
    const resolution = stored.resolution as ChartResolution;
    if (resolution === "1d" || !CHART_RESOLUTIONS.includes(resolution)) return base;
    const candidate = emptyChartSnapshot(symbol, base.generatedAt);
    candidate.tiers[resolution] = stored.bars as ChartBar[];
    const valid = validateChartSnapshot(candidate);
    if (!valid || valid.tiers[resolution].length < 2) return base;
    const observedKeys = stored.observed === true && resolution === "1m" ? [...new Set(valid.tiers[resolution].map(bar => tradingDateKey(bar.time)))] : [];
    return {
      ...base,
      observedOneMinuteSessions: [...new Set([...(base.observedOneMinuteSessions ?? []), ...observedKeys])],
      tiers: { ...base.tiers, [resolution]: mergeChartTier(base.tiers[resolution].filter(bar => !observedKeys.includes(tradingDateKey(bar.time))), valid.tiers[resolution]) },
    };
  } catch {
    return base;
  }
}
