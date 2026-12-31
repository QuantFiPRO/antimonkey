import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { toBlob } from "html-to-image";
import type { ProjectRecord } from "../../../../../support/model/types";
import { usePageData } from "../../../../../support/pageData/PageDataContext";
import { AmButton } from "../../../../ui";
import { offerImageExport } from "../../../../../utils/ui/export/image/imageExport";
import { ExportButton } from "../../../../charts/export/ExportControls";
import { showAppToast } from "../../../../../utils/ui/toast";
import { ProjectWheel } from "./ProjectWheel";
import { MARKET_UP } from "../../../../../support/theme/market/marketColors";
import { presentationGraphicsForProject } from "../../../../../data/filings/presentation/uamyPresentationMedia";
import { SourcedText } from "../../SourcedText";
import { paintDotField } from "../../../../../utils/ui/motion/render/dotField";
import { PageLoader } from "../../../../shell/loading/orb/LoadingOrb";
import { presentProjects } from "../../../../../utils/features/editorial/projects/projectPresentation";

const EXPORT_WIDTH = 4000;
const EXPORT_FILENAME = "UAMY_projects_4K.png";
/** The page's margin in the PNG on every side. */
const EXPORT_INSET = 24;

async function waitForProjectImages(node: HTMLElement) {
  const images = Array.from(node.querySelectorAll("img"));
  await Promise.all(images.map(async (image) => {
    image.loading = "eager";
    if (!image.complete) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          window.clearTimeout(timeout);
          image.removeEventListener("load", finish);
          image.removeEventListener("error", finish);
          resolve();
        };
        const timeout = window.setTimeout(finish, 5000);
        image.addEventListener("load", finish, { once: true });
        image.addEventListener("error", finish, { once: true });
      });
    }
    try {
      await image.decode();
    } catch {
      // Expected fallback: The export renderer handles images whose decode failed.
    }
  }));
}

/**
 * The page's background behind `target`, extended `extraTop` px above it (the
 * panel's toolbar row, which the background also covers), as a PNG data URL
 * at the export's own width.
 *
 * The live background is a WebGL shader (DotFieldBackground): its buffer
 * cannot be read back reliably once composited, and its frame changes every
 * moment. So the export never reads it. It paints the same dot field on the
 * CPU at the shader's still frame instead — the same view always exports the
 * same pixels, nothing cross-origin ever touches the canvas, and the dots are
 * drawn at 4K rather than stretched up from screen size.
 */
function getExportBackground(target: HTMLElement, extraTop: number, outputWidth: number): string {
  const bounds = target.getBoundingClientRect();
  const width = Math.max(1, bounds.width);
  const height = Math.max(1, bounds.height + extraTop);
  const scale = outputWidth / width;
  const background = document.createElement("canvas");
  background.width = Math.max(1, Math.round(width * scale));
  background.height = Math.max(1, Math.round(height * scale));
  const context = background.getContext("2d");
  if (!context) return "";
  context.fillStyle = "#000";
  context.fillRect(0, 0, background.width, background.height);
  // The live canvas sits at 90% (backgrounds.css); the still frame matches it.
  context.globalAlpha = 0.9;
  paintDotField(context, background.width, background.height, scale);
  context.globalAlpha = 1;
  return background.toDataURL("image/png");
}

function getProjectTag(name: string): "new" | "old" | null {
  const n = name.toLowerCase();
  if (n.includes("bolivia") || n.includes("radersburg") || (n.includes("idaho") && n.includes("hydromet"))) return "new";
  if (n.includes("mexico") && n.includes("mining")) return "old";
  return null;
}

function getPhaseColor(phase: string): string {
  const p = phase.toLowerCase();
  if (p.includes("operational") || p.includes("production")) return MARKET_UP;
  if (p.includes("commissioning") || p.includes("first shipment") || p.includes("imminent")) return "#06b6d4";
  if (p.includes("acquisition") || p.includes("upgrade") || p.includes("construction")) return "#3b82f6";
  if (p.includes("permitting")) return "#f59e0b";
  return "#8b5cf6"; // planning, exploration, announced, default
}

/** Percent complete in the selected project's phase colour. */
function ProgressBar({ percent }: { percent: number }) {
  const value = Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) : 0;
  return (
    <div className="project-progress">
      <div className="project-progress-track" role="progressbar" aria-label="Project completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <div className="project-progress-fill" style={{ width: `${value}%` }} />
      </div>
      <span className="project-progress-value">{value}%</span>
    </div>
  );
}

function ProjectDetails({ project, onOpenContract }: { project: ProjectRecord; onOpenContract?: () => void }) {
  const tag = getProjectTag(project.project_name);
  return (
    <article className="project-detail" style={{ "--phase": getPhaseColor(project.phase) } as CSSProperties}>
      <div className="project-detail-phase">
        <span className="project-phase-badge am-tag">{project.phase || "Phase not reported"}</span>
        {tag && <span className={`project-tag-badge am-tag ${tag}`}>{tag === "new" ? "NEW" : "OLD"}</span>}
      </div>
      <h2 className="project-name">{project.project_name}</h2>
      {project.location && <p className="project-location">{project.location}</p>}
      <div className="project-detail-completion"><span>Completion</span><ProgressBar percent={project.percent_complete} /></div>
      {project.capacity_size && <div className="project-detail-fact"><span>Capacity</span><p>{project.capacity_size}</p></div>}
      {project.status && <div className="project-detail-fact"><span>Status</span><p className="project-status"><SourcedText text={project.status}/></p></div>}
      {project.project_name === "Idaho Hydromet JV" && onOpenContract && <button type="button" className="project-contract-link" onClick={onOpenContract}>Open agreement in Financial Book ↗</button>}
      <div className="project-detail-media">{presentationGraphicsForProject(project.project_name).map(graphic => <figure className="project-source-graphic" key={graphic.file}>
        <a href={graphic.source} target="_blank" rel="noreferrer"><img src={graphic.src} alt={graphic.caption} loading="lazy" /></a>
        <figcaption><a href={graphic.source} target="_blank" rel="noreferrer">{graphic.caption} · Aug 12, 2026</a></figcaption>
      </figure>)}</div>
    </article>
  );
}

export function Projects({ onOpenContract }: { onOpenContract?: () => void } = {}) {
  const data = usePageData();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    void data.projects().then((records) => {
      if (!cancelled) setProjects(presentProjects(records));
    }).catch(() => {
      if (!cancelled) setLoadError(true);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [data, loadAttempt]);

  const exportProjects4K = useCallback(async () => {
    const page = pageRef.current;
    const captureTarget = page?.closest<HTMLElement>(".app-panel-body");
    if (!page || !captureTarget || loading || loadError || !projects.length || isExporting) return;

    setIsExporting(true);
    try {
      await document.fonts.ready;
      await waitForProjectImages(page);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      const captureRect = captureTarget.getBoundingClientRect();
      if (!captureRect.width || !captureRect.height) throw new Error("The Projects page has no exportable area.");

      // Restore the page's top margin if the surrounding panel reduced it.
      const paddingTop = Number.parseFloat(getComputedStyle(captureTarget).paddingTop) || 0;
      const extraTop = Math.max(0, EXPORT_INSET - paddingTop);
      const captureHeight = captureRect.height + extraTop;
      const pageBackground = getExportBackground(captureTarget, extraTop, EXPORT_WIDTH);
      const blob = await toBlob(captureTarget, {
        width: captureRect.width,
        height: captureHeight,
        canvasWidth: EXPORT_WIDTH,
        canvasHeight: Math.round(EXPORT_WIDTH * captureHeight / captureRect.width),
        pixelRatio: 1,
        cacheBust: true,
        backgroundColor: "#000",
        style: {
          paddingTop: `${paddingTop + extraTop}px`,
          overflow: "hidden",
          backgroundColor: "#000",
          backgroundImage: pageBackground ? `url("${pageBackground}")` : "none",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundSize: "100% 100%",
        },
      });
      if (!blob) throw new Error("The Projects export canvas was empty.");

      offerImageExport({ blob, filename: EXPORT_FILENAME });
    } catch (error) {
      console.error("Projects 4K export failed:", error);
      showAppToast("Projects export failed", "error");
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, loading, loadError, projects.length]);

  return (
      <div ref={pageRef} className="projects-page">
        {loading ? <PageLoader label="Loading projects" />
          : loadError ? <div className="projects-message" role="alert"><p>Projects could not be loaded.</p><AmButton onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Try again</AmButton></div>
            : !projects.length ? <div className="projects-message">No projects available.</div>
              : <ProjectWheel projects={projects} pictureUrl={data.projectPictureUrl} renderDetails={(project) => <ProjectDetails key={project.id} project={project} onOpenContract={onOpenContract} />} frozen={isExporting} exportControl={
          <ExportButton
            className="am-icon-btn projects-export-btn"
            title={isExporting ? "Exporting Projects…" : "Export current Projects view as 4K PNG"}
            aria-label="Export current Projects view as 4K PNG"
            aria-busy={isExporting}
            disabled={loading || loadError || !projects.length || isExporting}
            onClick={() => void exportProjects4K()}
          />
        } />}
      </div>
  );
}
