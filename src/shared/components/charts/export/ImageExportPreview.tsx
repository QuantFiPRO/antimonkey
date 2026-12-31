import { BackgroundColorControl } from "./BackgroundColorControl";
import { useCallback,useEffect,useRef,useState } from "react";
import { ExportDialog,ExportSwitches,ExportTitleField } from "./ExportControls";
import {
downloadChartImageExport,
downloadImageExport,
setImageExportPreviewHandler,
type ChartImageExport,
type ImageExportRequest,
type PreparedImageExport,
} from "../../../utils/ui/export/image/imageExport";
import { CHART_IMAGE_SIZE,saveChartImagePrefs,type ChartImageOptions } from "../../../utils/chart/export/chartImageExport";
import { CalendarExportPreview } from "../../views/calendar/export/CalendarExportPreview";

/** Live preview width in device pixels: crisp in the dialog, quick to repaint per keystroke. */
const PREVIEW_WIDTH = 2000;

/**
 * Shared image-export preview. Every 4K PNG exporter offers its export here
 * instead of downloading immediately; Cancel discards it, Save runs the
 * existing download path. A chart export can also be adjusted first.
 */
export function ImageExportPreviewHost() {
  const [request, setRequest] = useState<ImageExportRequest | null>(null);

  useEffect(() => {
    setImageExportPreviewHandler(setRequest);
    return () => setImageExportPreviewHandler(null);
  }, []);

  const close = useCallback(() => setRequest(null), []);

  if (!request) return null;
  if (request.kind === "calendar") return <CalendarExportPreview calendar={request.calendar} onClose={close} />;
  return request.kind === "chart"
    ? <ChartExportPreview chart={request.chart} onClose={close} />
    : <BlobExportPreview prepared={request.prepared} onClose={close} />;
}

function BlobExportPreview({ prepared, onClose }: { prepared: PreparedImageExport; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const next = URL.createObjectURL(prepared.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [prepared]);

  if (!url) return null;

  return (
    <ExportDialog filename={prepared.filename} onClose={onClose} onSave={() => {
      downloadImageExport(prepared);
      onClose();
    }}>
      <img src={url} alt={prepared.filename} className="image-export-preview-img" />
    </ExportDialog>
  );
}

type ChartToggle = Exclude<keyof ChartImageOptions, "title" | "background">;
/** The quote row first, then the chart itself. */
const TOGGLE_GROUPS: { key: ChartToggle; label: string }[][] = [
  [
    { key: "logo", label: "Logo" },
    { key: "ticker", label: "Ticker" },
    { key: "spot", label: "Price" },
    { key: "change", label: "Change" },
    { key: "date", label: "Date" },
  ],
  [
    { key: "grid", label: "Grid" },
    { key: "watermark", label: "Watermark" },
    { key: "dateAxis", label: "Date axis" },
    { key: "priceAxis", label: "Price axis" },
  ],
];

/** The chart as it will be saved, re-rendered as each option changes. */
function ChartExportPreview({ chart, onClose }: { chart: ChartImageExport; onClose: () => void }) {
  const [options, setOptions] = useState<ChartImageOptions>(chart.defaults);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    // One repaint per frame however fast the title is typed.
    const frame = requestAnimationFrame(() => {
      const rendered = chart.render(options, PREVIEW_WIDTH);
      const target = canvasRef.current;
      const ctx = target?.getContext("2d");
      if (!rendered || !target || !ctx) return;
      target.width = rendered.width;
      target.height = rendered.height;
      ctx.drawImage(rendered, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [chart, options]);

  const update = useCallback(<K extends keyof ChartImageOptions>(key: K, value: ChartImageOptions[K]) => {
    setOptions((current) => (current[key] === value ? current : { ...current, [key]: value }));
  }, []);
  const setBackground = useCallback((value: string) => update("background", value), [update]);

  const save = () => {
    saveChartImagePrefs(options);
    downloadChartImageExport(chart, options);
    onClose();
  };

  return (
    <ExportDialog filename={chart.filename} meta={`${CHART_IMAGE_SIZE.width} × ${CHART_IMAGE_SIZE.height}`} wide
      bodyClassName="chart-export-preview-body" onSave={save} onClose={onClose} options={
        <div className="chart-export-options">
          {chart.edition !== "public" && <ExportTitleField value={options.title} placeholder="Shown top right" onChange={value => update("title", value)} />}
          <div className="export-group">
            <div className="export-row">
              <span className="export-row-label">Background</span>
              <BackgroundColorControl value={options.background} onChange={setBackground} />
            </div>
          </div>
          <ExportSwitches groups={TOGGLE_GROUPS} values={options} onToggle={key => update(key, !options[key])} />
        </div>
      }>
      <canvas ref={canvasRef} className="image-export-preview-img chart-export-preview-canvas" role="img" aria-label={chart.filename} />
    </ExportDialog>
  );
}

export { CalendarExportPreview } from "../../views/calendar/export/CalendarExportPreview";
