import type { RefObject } from "react";
import type { ChartPriceStyle, PricePoint } from "../../../../utils/chart/axis/price/chartPriceStyle";
import type { ChartYAxisSide } from "../../../../utils/chart/display/render/appearance/chartAppearance";
import type { ChartDomain, MarketPoint } from "../../../../utils/chart/display/render/transition/chartTransition";
import type { CoordinateBridge, TimeMapping } from "../../../../support/editing/annotations/geometry/coordinates";
import type { CoordinateFrame } from "../../../../support/editing/annotations/geometry/types";
import type { observationRuns, SessionModel } from "../../../../utils/market/sessions/tradingSessions";
import type { RegularClose } from "../../../../utils/market/sessions/quotes/sessionQuote";
import type { IRCadenceView } from "../../../views/market/historical/IRCadenceChart";
import type { SetupStudy } from "../../../../utils/chart/indicators/setups/studyTypes";

export interface HoverInfo {
  mouseX: number;
  mouseY: number;
  dataIndex: number;
  cadenceIndex?: number;
}

export interface SettledMarketFrame {
  key: string;
  data: PricePoint[];
  domain: ChartDomain;
  color: string;
  session?: SessionModel | null;
  regularClose?: RegularClose | null;
}

export interface MarketPathLayer {
  data: PricePoint[];
  points: (PricePoint & MarketPoint)[];
  color: string;
  opacity: number;
  session?: SessionModel | null;
  regularClose?: RegularClose | null;
  runs?: ReturnType<typeof observationRuns>;
}

export interface ActiveMarketTransition {
  annotationTime?: TimeMapping;
  key: string;
  layers: MarketPathLayer[];
  targetData: PricePoint[];
  target: (PricePoint & MarketPoint)[];
  targetColor: string;
  from: ChartDomain;
  to: ChartDomain;
  startedAt: number;
  duration: number;
  progress: number;
  currentDomain: ChartDomain;
  session?: SessionModel | null;
  regularClose?: RegularClose | null;
}

export interface ChartOverlay {
  study?: SetupStudy;
  /** hl = spike tier 0-3: 2.5×/4×/6× above ALL of the 30/60/90d trailing averages (bars style only) */
  data: PricePoint[];
  color: string;
  label: string;
  formatValue: (v: number) => string;
  /** Optional compact formatter used only for Y-axis ticks. */
  formatAxisValue?: (v: number) => string;
  sameScale?: boolean;
  /** Independent overlays with the same group share one scale and one right-axis lane. */
  axisGroup?: string;
  /** Optional title for the shared right-axis lane. Defaults to the first group member's label. */
  axisLabel?: string;
  /** Optional minimum interval between ticks on this overlay's independent axis. */
  axisTickUnit?: number;
  /** Separate-scale line overlays render an area fill by default. */
  showFill?: boolean;
  /** Price-aligned ribbon; upper values share data's timestamps. */
  band?: { upper: number[]; color: string };
  /** Decorative pattern geometry must not masquerade as observed prices. */
  hideTooltip?: boolean;
  /**
   * "bars" on an independent scale get a lane of their own: a strip stacked
   * under the price, in array order from the x-axis upward, so no bar series
   * ever paints over the price line or over another bar series.
   */
  style?: "line" | "bars";
  /**
   * Independent overlay drawn in a compact strip under the price (RSI and
   * other oscillators). Bar series already get a lane; this opts a line in.
   */
  lane?: boolean;
  /**
   * Independent bar overlay drawn inside the price plot, rising from the
   * bottom edge behind the price line, on its own right-axis scale.
   */
  behindPrice?: boolean;
  /** Keep an independent scale while using only the hover legend, without another gutter. */
  compactScale?: boolean;
  /** Height occupied by an independent histogram, as a fraction of the price plot. */
  heightShare?: number;
  /** Behind-price bars stop growing above this value (hover keeps the real one). */
  barCap?: number;
  /** Behind-price bar opacity suffixes by spike tier 0–3. */
  barAlphas?: readonly string[];
  /**
   * One value per ET session (FINRA short %, a day's post engagement). Its
   * bars are one trading day wide whatever the price bars' interval, and the
   * hover tooltip matches it by session date rather than nearest timestamp.
   */
  daily?: boolean;
  /** Roll up tooltip values by ET day while preserving the histogram's bar geometry. */
  aggregateTooltipByDay?: boolean;
  /** Fixed independent-scale domain, e.g. [0, 100] for a percentage. Defaults to zero → observed peak. */
  domain?: [number, number];
  /** A dashed reference level inside a lane, e.g. 50 for a majority. */
  refLine?: number;
  /** Extra dashed reference levels inside a lane (RSI 30 / 70). */
  refLines?: number[];
  /** Bars only: lane height relative to the others. Defaults to 1. */
  laneWeight?: number;
  /** Tag the latest observation's value on this overlay's right-axis lane. */
  lastValueTag?: boolean;
  /** Skip the rotated right-axis title (the scale ticks still draw). */
  hideAxisTitle?: boolean;
  /** Stroke width for line overlays. */
  lineWidth?: number;
  /** Force a dashed or solid stroke; same-scale lines dash when unset. */
  dashed?: boolean;
}

/** Horizontal reference on the price scale (previous close, etc.). */
export interface PriceGuide {
  y: number;
  label: string;
  color?: string;
}

export interface ExportView {
  grid: boolean;
  watermark: boolean;
  dateAxis?: boolean;
  priceAxis?: boolean;
}

/** The plot and its mapping as painted for an export, in CSS pixels. */
export interface ExportFrame {
  plot: { x: number; y: number; width: number; height: number };
  domain: ChartDomain;
  time: TimeMapping;
  useLog: boolean;
}

export interface ExportPainter {
  size: () => { width: number; height: number };
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number, view: ExportView) => ExportFrame | null;
}

export interface LineChartProps {
  data: PricePoint[];
  color: string;
  label: string;
  formatValue: (v: number) => string;
  /** Price-axis labels; `step` is the gap between ticks, so every label can share its decimals. */
  formatAxisValue?: (v: number, step?: number) => string;
  style?: "line" | "bars";
  /** Candle presentation requires complete OHLC values on each point. */
  priceStyle?: ChartPriceStyle;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  hideValue?: boolean;
  hideLabel?: boolean;
  showDateAxis?: boolean;
  /** Index spacing evens bars, time preserves wall-clock gaps, market preserves session time only. */
  xScaleMode?: "index" | "time" | "market";
  /** A changed key animates between market-time domains. */
  transitionKey?: string;
  interactive?: boolean;
  overlay?: ChartOverlay | null;
  overlays?: ChartOverlay[];
  showGridLines?: boolean;
  priceGuides?: PriceGuide[];
  exportRef?: RefObject<(() => void) | null>;
  rangeLabel?: string;
  watermarkLabel?: string;
  watermarkColor?: string;
  /** Official logo watermark for the dashboard, including canvas exports. */
  watermarkImage?: string;
  /** Market session state; the marker animates independently of the chart canvas. */
  live?: boolean;
  yDomain?: [number, number];
  /** Minimum whole unit between price-axis ticks, used to keep compact labels truthful and unique. */
  yAxisTickUnit?: number;
  /** Optional target for how many price-axis ticks to show. */
  yAxisStepCount?: number;
  yAxisSide?: ChartYAxisSide;
  /** Let dashboard grids meet the pane edges while retaining axis gutters. */
  edgeToEdge?: boolean;
  /** Gradient strength from 0 to 100, shared with transitions and exports. */
  fillIntensity?: number;
  noYAxis?: boolean;
  /** Logarithmic Y axis — only takes effect when all values are positive */
  logScale?: boolean;
  /** Vertical cycle markers (e.g. OPEX 3rd Fridays) drawn behind the price line */
  markers?: { x: number; label: string }[];
  /**
   * Reports the plot's left/right insets whenever they change, so a pane drawn
   * under the chart can put its bars on the same x positions as the price.
   */
  onPlotInsets?: (insets: { left: number; right: number }) => void;
  /** Optional drawing surface: reports the actual price transform, including transitions. */
  annotationBridge?: CoordinateBridge;
  onExportOverlay?: (context: CanvasRenderingContext2D, frame: CoordinateFrame, scale: number) => void;
  /** The quote the dashboard header shows, so the export's header matches it. Defaults to the visible range's change. */
  exportQuote?: { price: number | null; changePercent: number | null };
  /** Preserve the real canvas frame before observations arrive; no price series is invented. */
  loading?: boolean;
  cadence?: IRCadenceView;
  /** Provider snapshot clock on web; live ET clock on desktop. */
  sessionNow?: number;
  /** Sourced completed regular close; used only for 1D after-hours color. */
  regularClose?: RegularClose | null;
  observationIntervalMs?: number;
  exportEdition?: "desktop" | "public";
}
