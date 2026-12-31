import { dashboardStudyControls } from "../../shared/components/charts/controls/dashboardStudyControls";
import { swatch, type DashboardChartSettings } from "../../shared/components/charts/controls/dashboardChartSettings";
import { ChartControls } from "../../shared/components/charts/controls/ChartControls";
import { AmButton,AmTooltip } from "../../shared/components/ui";
import { AnnotationToolButtons } from "../../shared/support/editing/annotations/editor/controls/Toolbar";
import { MovingAverageMenu } from "../../shared/components/charts/controls/settings/MovingAverageMenu";
import { ExportButton } from "../../shared/components/charts/export/ExportControls";
import { SERIES_COLORS } from "./market/overlays/dashboardOverlayStyle";
import type { AnnotationController } from "../../shared/support/editing/annotations/tools/controller";

interface RenderDashboardChartControlsOptions extends DashboardChartSettings {
  cupHandleAvailable: boolean;
  shortVolAvailable: boolean;
  engAvailable: boolean;
  maAvailable: boolean;
  opexAvailable: boolean;
  irCadenceAvailable: boolean;
  showIrCadence: boolean;
  setShowIrCadence: React.Dispatch<React.SetStateAction<boolean>>;
  annotations: AnnotationController;
  chartExportRef: React.RefObject<(() => void) | null>;
}

export function renderDashboardChartControls(options: RenderDashboardChartControlsOptions) {
  const {
    chartOverlayTypes, toggleOverlay, shortVolAvailable, engAvailable, maAvailable, opexAvailable,
    irCadenceAvailable, showIrCadence, setShowIrCadence, annotations, chartExportRef,
  } = options;
  return (<ChartControls
                {...dashboardStudyControls(options, SERIES_COLORS, options.cupHandleAvailable)}
                extras={<div className="chart-toolbar-left"><div className="chart-overlay-btns">{shortVolAvailable && (
                      <AmTooltip title="Overlay FINRA off-exchange short volume as a share of the day's total">
                        <AmButton
                          className={`am-toggle chart-overlay-btn ${chartOverlayTypes.has("shortvol") ? "active" : ""}`}
                          style={swatch(SERIES_COLORS.shortvol)}
                          aria-pressed={chartOverlayTypes.has("shortvol")}
                          onClick={() => toggleOverlay("shortvol")}
                        >
                          SHORT %
                        </AmButton>
                      </AmTooltip>
                    )}
                    {engAvailable && (
                      <AmTooltip title="Overlay daily @NYSE_UAMY engagements from the local post store">
                        <AmButton
                          className={`am-toggle chart-overlay-btn ${chartOverlayTypes.has("eng") ? "active" : ""}`}
                          style={swatch(SERIES_COLORS.eng)}
                          aria-pressed={chartOverlayTypes.has("eng")}
                          onClick={() => toggleOverlay("eng")}
                        >
                          ENG
                        </AmButton>
                      </AmTooltip>
                    )}
                    {maAvailable && (
                      <MovingAverageMenu
                        kinds={["dma", "sma", "ema"]}
                        label="MA"
                        active={chartOverlayTypes}
                        onToggle={toggleOverlay}
                      />
                    )}
                    {opexAvailable && (
                      <AmTooltip title="Mark monthly options expirations (3rd Fridays)">
                        <AmButton
                          className={`am-toggle chart-overlay-btn ${chartOverlayTypes.has("opex") ? "active" : ""}`}
                          style={swatch(SERIES_COLORS.opex)}
                          aria-pressed={chartOverlayTypes.has("opex")}
                          onClick={() => toggleOverlay("opex")}
                        >
                          OPEX
                        </AmButton>
                      </AmTooltip>
                    )}
                  </div>
                  {irCadenceAvailable && (
                    <>
                      <span className="am-vr" aria-hidden="true" />
                      <div className="chart-overlay-btns">
                        {irCadenceAvailable && (
                          <AmTooltip title="Show the local @NYSE_UAMY seven-day IR posting cadence under the price chart">
                            <AmButton
                              className={`am-toggle chart-overlay-btn ${showIrCadence ? "active" : ""}`}
                              style={swatch(SERIES_COLORS.irCadence)}
                              aria-pressed={showIrCadence}
                              onClick={() => setShowIrCadence((value) => !value)}
                            >
                              IR Cadence
                            </AmButton>
                          </AmTooltip>
                        )}

                      </div>
                    </>
                  )}
                </div>}
                drawings={<AnnotationToolButtons controller={annotations}/>}
                active={[...chartOverlayTypes].some(id => id !== "cup-handle" || options.cupHandleAvailable)}
                download={<AmTooltip title="Export 4K PNG">
                  <ExportButton
                    className="am-icon-btn chart-export-btn"
                    aria-label="Export 4K PNG"
                    onClick={() => chartExportRef.current?.()}
                  />
                </AmTooltip>}
              />);
}
