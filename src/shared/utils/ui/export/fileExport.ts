import { showAppToast } from "../toast";

export interface PreparedFileExport { blob: Blob; filename: string }

/** Shared PNG/CSV delivery: clean up after failures and confirm successful dispatch. */
export function downloadFileExport(prepared: PreparedFileExport, message = `Exported ${prepared.filename}`): void {
  const url = URL.createObjectURL(prepared.blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = prepared.filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    if (link.parentNode) link.parentNode.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  showAppToast(message);
}
