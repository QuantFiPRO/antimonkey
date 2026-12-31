import { useRef, useState } from "react";
import { ExportButton } from "../../../shared/components/charts/export/ExportControls";
import { downloadFileExport } from "../../../shared/utils/ui/export/fileExport";
import { usePageData } from "../../../shared/support/pageData/PageDataContext";
import type { ProjectRecord } from "../../../shared/support/model/types";
import { showAppToast } from "../../../shared/utils/ui/toast";
import { buildAtlasCsv } from "./atlasCsv";

export function AtlasCsvButton() {
  const data = usePageData();
  const pending = useRef(false);
  const [exporting, setExporting] = useState(false);

  const download = async () => {
    if (pending.current) return;
    pending.current = true;
    setExporting(true);
    try {
      let projects: readonly ProjectRecord[] = [];
      let projectImagesChecked = false;
      try {
        projects = await data.projects();
        // The desktop Projects adapter returns [] on request failure as well.
        projectImagesChecked = projects.length > 0;
      } catch (error) {
        console.error("[Atlas] project image availability could not be checked:", error);
      }
      const exportedAt = new Date();
      const filename = `antimonkey-atlas-${exportedAt.toISOString().replace(/[:.]/g, "-")}.csv`;
      const csv = buildAtlasCsv({ exportedAt, projects, projectPictureUrl: data.projectPictureUrl, projectImagesChecked });
      downloadFileExport({ blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), filename },
        projectImagesChecked ? `Exported ${filename}` : "Exported Atlas CSV; project image availability could not be checked.");
    } catch (error) {
      console.error("[Atlas] CSV export failed:", error);
      showAppToast("Atlas CSV export failed", "error");
    } finally {
      pending.current = false;
      setExporting(false);
    }
  };

  return <ExportButton
    className="am-btn"
    title="Download the entire Atlas as CSV, including all sites, research and sources; images omitted"
    aria-label="Download entire Atlas CSV"
    aria-busy={exporting}
    disabled={exporting}
    onClick={() => void download()}
  >CSV</ExportButton>;
}
