import { USAC_LOCKUP } from "../../../support/model/brand";
import mascot from "../../../../assets/antimonkey-mascot.png";

/** What the export preview lets the user change before saving. */
export interface ChartImageOptions {
  /** Shown top right — whose chart this is. */
  title: string;
  /** Any CSS colour; an alpha below 1 leaves the PNG translucent. */
  background: string;
  logo: boolean;
  date: boolean;
  watermark: boolean;
  grid: boolean;
  dateAxis: boolean;
  priceAxis: boolean;
  ticker: boolean;
  spot: boolean;
  change: boolean;
}

/** The chart pane's own black: `--surface-pane` over the starfield. */
export const DEFAULT_CHART_IMAGE_BACKGROUND = "#080808";
export const DEFAULT_CHART_IMAGE_TITLE = "ANTIMONKEY";
export type ChartExportEdition = "desktop" | "public";
export function chartImagePolicy(options: ChartImageOptions, edition: ChartExportEdition): ChartImageOptions {
  return edition === "public" || import.meta.env.MODE === "public" || options.title.trim() === "Montana Magnet"
    ? { ...options, title: DEFAULT_CHART_IMAGE_TITLE } : options;
}

/** Remembered between exports. Watermark and grid always start from the dashboard's own state. */
type ChartImagePrefs = Omit<ChartImageOptions, "watermark" | "grid">;

const PREFS_KEY = "antimonkey:chart-export:prefs";
const DEFAULT_PREFS: ChartImagePrefs = {
  title: DEFAULT_CHART_IMAGE_TITLE,
  background: DEFAULT_CHART_IMAGE_BACKGROUND,
  logo: true,
  date: true,
  dateAxis: true,
  priceAxis: true,
  ticker: true,
  spot: true,
  change: true,
};

export function loadChartImagePrefs(edition: ChartExportEdition = "desktop"): ChartImagePrefs {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<ChartImagePrefs> | null;
    if (!stored || typeof stored !== "object") return DEFAULT_PREFS;
    return {
      title: edition === "public" || stored.title === "Montana Magnet" ? DEFAULT_PREFS.title : typeof stored.title === "string" ? stored.title : DEFAULT_PREFS.title,
      background: typeof stored.background === "string" && stored.background ? stored.background : DEFAULT_PREFS.background,
      logo: typeof stored.logo === "boolean" ? stored.logo : DEFAULT_PREFS.logo,
      date: typeof stored.date === "boolean" ? stored.date : DEFAULT_PREFS.date,
      dateAxis: typeof stored.dateAxis === "boolean" ? stored.dateAxis : DEFAULT_PREFS.dateAxis,
      priceAxis: typeof stored.priceAxis === "boolean" ? stored.priceAxis : DEFAULT_PREFS.priceAxis,
      ticker: typeof stored.ticker === "boolean" ? stored.ticker : DEFAULT_PREFS.ticker,
      spot: typeof stored.spot === "boolean" ? stored.spot : DEFAULT_PREFS.spot,
      change: typeof stored.change === "boolean" ? stored.change : DEFAULT_PREFS.change,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveChartImagePrefs(options: ChartImageOptions): void {
  const { title, background, logo, date, dateAxis, priceAxis, ticker, spot, change } = options;
  const prefs: ChartImagePrefs = { title, background, logo, date, dateAxis, priceAxis, ticker, spot, change };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Expected fallback: Keep the current export usable when its preferences cannot be saved.
  }
}

/** The lockup's red peaks, measured from the file: everything left of the "U". */
const PEAKS = { x: 107, y: 316, width: 753, height: 252 };
const PEAKS_RED = [214, 24, 24] as const;

let logoPromise: Promise<HTMLCanvasElement | null> | null = null;
let brandPromise: Promise<HTMLImageElement> | null = null;
/** A failed brand/font load blocks export instead of silently substituting artwork. */
export function loadAntimonkeyBrand(): Promise<HTMLImageElement> {
  brandPromise ??= Promise.all([
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image(); image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Antimonkey artwork unavailable")); image.src = mascot;
    }),
    document.fonts.load("400 16px 'Black Ops One'").then(faces => { if (!faces.length) throw new Error("Antimonkey font unavailable"); }),
  ]).then(([image]) => image).catch(error => { brandPromise = null; throw error; });
  return brandPromise;
}

/**
 * The USAC peaks as a transparent mark. The source is a JPEG on black, so the
 * red is keyed out of it — the white "USAC" beside the peaks and the black
 * field both drop away — and the mark sits on any export background.
 */
export function loadChartImageLogo(): Promise<HTMLCanvasElement | null> {
  logoPromise ??= new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = PEAKS.width;
        canvas.height = PEAKS.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(image, PEAKS.x, PEAKS.y, PEAKS.width, PEAKS.height, 0, 0, PEAKS.width, PEAKS.height);
        const pixels = ctx.getImageData(0, 0, PEAKS.width, PEAKS.height);
        const data = pixels.data;
        for (let index = 0; index < data.length; index += 4) {
          const redness = data[index] - Math.max(data[index + 1], data[index + 2]);
          data[index] = PEAKS_RED[0];
          data[index + 1] = PEAKS_RED[1];
          data[index + 2] = PEAKS_RED[2];
          data[index + 3] = Math.max(0, Math.min(255, Math.round(((redness - 30) * 255) / 150)));
        }
        ctx.putImageData(pixels, 0, 0);
        resolve(canvas);
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = USAC_LOCKUP.src;
  });
  return logoPromise;
}
