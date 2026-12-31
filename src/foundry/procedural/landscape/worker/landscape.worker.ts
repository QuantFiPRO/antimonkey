import { buildLandscapeData, landscapeTransfers } from "./landscapePreparation";
import { measureStartupStage } from "../../../startup/diagnostics/startupDiagnostics";

// No WebGL, DOM, or visual model changes: only CPU preparation moves here.
const worker = self as unknown as { postMessage: (value: unknown, transfer: Transferable[]) => void };
void buildLandscapeData(undefined, (stage, build) => measureStartupStage(`landscape-${stage}`, build)).then(
  data => worker.postMessage({ data }, landscapeTransfers(data)),
  error => worker.postMessage({ error: String(error) }, []),
);
