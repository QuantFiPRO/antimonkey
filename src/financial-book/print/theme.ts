/**
 * V6 print system. Sizes are print units on the 2560 × 3584 page. At a
 * 1920 × 1080 desktop the Financials panel shows a page about 640 CSS px wide
 * (one pixel ≈ 4 units: 60 units ≈ 15 px); at 1280 × 800 about 450 px.
 * Chrome is deliberately small: running heads and page-turn corners give the
 * page body the room, as in a printed annual report.
 */
export const SERIF = "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif";
export const SANS = "'Segoe UI', 'Segoe UI Variable Text', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
/** The January letter's own faces: Arial body, Calibri closing and disclosures. */
export const LETTER_SANS = "Arial, 'Liberation Sans', Helvetica, sans-serif";
export const LETTER_ALT = "Calibri, Carlito, 'Segoe UI', Arial, sans-serif";

export const PAGE_WIDTH = 2560, PAGE_HEIGHT = 3584;
/** Outer margins carry the page-turn corners; inner margins clear the binder holes. */
export const MARGIN = { outer: 200, inner: 270, top: 172, contentTop: 380, contentBottom: 3380 } as const;

/** Page-turn controls print below this line; page content never enters it. */
export const FOOTER_TOP = 3410;

export interface Palette {
  paper: string; ink: string; ink2: string; ink3: string; rule: string; tint: string;
  accent: string; brand: string; bar: string; barStrong: string; loss: string; lossStrong: string; gain: string; hole: string;
}

/**
 * Warm uncoated stock with a printed black: real ink on paper never reaches
 * screen black, so body ink is a soft, slightly warm near-black. Secondary ink
 * stays above 12:1 contrast.
 */
export const LIGHT: Palette = {
  paper: "#f6f4ee", ink: "#1c1b19", ink2: "#2c2b28", ink3: "#53524e", rule: "#262522", tint: "#eae8e1",
  accent: "#9b1b21", brand: "#b3191f", bar: "#5d6b77", barStrong: "#29343e", loss: "#b4473d", lossStrong: "#9a2a20", gain: "#1d7655", hole: "#1d1d1d",
};

/**
 * Black stock printed, not lit: a lifted, slightly warm black with an off-white
 * ink, so the dark pages read as paper rather than a display. The brand red is
 * the only colour.
 */
export const DARK: Palette = {
  paper: "#121211", ink: "#ecebe6", ink2: "#cfcec8", ink3: "#9d9c96", rule: "#8a8984", tint: "#1e1e1c",
  accent: "#c4c3bd", brand: "#d22a2f", bar: "#97a2ab", barStrong: "#dfdeda", loss: "#cf6a60", lossStrong: "#e08a80", gain: "#62c79c", hole: "#060606",
};

export const TYPE = {
  runningHead: 36,
  folio: 56,
  pageTitle: 150,
  pageSubtitle: 64,
  sectionTitle: 92,
  body: 70,
  rowLabel: 72,
  figure: 78,
  keyFigure: 138,
  keyLabel: 54,
  columnHead: 58,
  note: 56,
  source: 52,
  axis: 60,
  dataLabel: 62,
  navigation: 36,
} as const;

/** Baseline of the folio and running head; the close mark centres on the folio's figures. */
export const FOLIO_BASELINE = MARGIN.top + 6;
