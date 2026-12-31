import { downloadFileExport } from "../fileExport";
import type { ChartImageOptions } from "../../../chart/export/chartImageExport";
import type { CalendarImageOptions } from "../../../features/calendar/export/calendarExport";

/** A rendered PNG (or other image) ready to preview or save. */
export interface PreparedImageExport {
  blob: Blob;
  filename: string;
}

/**
 * A chart export the preview can re-render as its options change. `render`
 * draws at any pixel width: small for the live preview, `width` on Save.
 */
export interface ChartImageExport {
  /** Policy is also enforced by the renderer; the preview uses it to expose editing. */
  edition?: "desktop" | "public";
  filename: string;
  width: number;
  defaults: ChartImageOptions;
  render: (options: ChartImageOptions, width: number) => HTMLCanvasElement | null;
}

export interface CalendarImagePreview {
  element: HTMLElement;
  update: (options: CalendarImageOptions) => void;
}

/** Keep one live preview; only rasterize the configured snapshot when saving. */
export interface CalendarImageExport {
  filename: string;
  defaults: CalendarImageOptions;
  createPreview: () => CalendarImagePreview;
  render: (options: CalendarImageOptions) => Promise<Blob>;
}

export type ImageExportRequest =
  | { kind: "image"; prepared: PreparedImageExport }
  | { kind: "chart"; chart: ChartImageExport }
  | { kind: "calendar"; calendar: CalendarImageExport };

type PreviewHandler = (request: ImageExportRequest) => void;

let previewHandler: PreviewHandler | null = null;

/** The preview host registers here so every exporter shares one dialog. */
export function setImageExportPreviewHandler(handler: PreviewHandler | null): void {
  previewHandler = handler;
}

/** Perform the existing download/save behaviour and toast the filename. */
export function downloadImageExport(prepared: PreparedImageExport): void {
  downloadFileExport(prepared);
}

/** Render a chart export at full size and save it. */
export function downloadChartImageExport(chart: ChartImageExport, options: ChartImageOptions): void {
  const canvas = chart.render(options, chart.width);
  canvas?.toBlob((blob) => {
    if (blob) downloadImageExport({ blob, filename: chart.filename });
  }, "image/png");
}

/**
 * Offer a generated export for preview. Save in the dialog runs `downloadImageExport`.
 * If no host is mounted, fall back to the previous immediate download.
 */
export function offerImageExport(prepared: PreparedImageExport): void {
  if (previewHandler) previewHandler({ kind: "image", prepared });
  else downloadImageExport(prepared);
}

/** Offer a customisable chart export; without a preview host it saves with its defaults. */
export function offerChartImageExport(chart: ChartImageExport): void {
  if (previewHandler) previewHandler({ kind: "chart", chart });
  else downloadChartImageExport(chart, chart.defaults);
}

export async function offerCalendarImageExport(calendar: CalendarImageExport): Promise<void> {
  if (previewHandler) previewHandler({ kind: "calendar", calendar });
  else downloadImageExport({ blob: await calendar.render(calendar.defaults), filename: calendar.filename });
}
