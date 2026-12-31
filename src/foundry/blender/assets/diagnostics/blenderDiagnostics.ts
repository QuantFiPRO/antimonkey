/** Local, bounded startup evidence. No telemetry, credentials or private adapter. */
export type BlenderStage = "scene-module" | "asset-url" | "worker-start" | "asset-fetch" | "glb-preflight" | "gltf-parse" | "scene-index" | "canvas-create" | "scene-mount" | "environment" | "shader-compile" | "first-frame" | "ready";
export type BlenderDetails = Record<string, string | number | boolean | null>;
export interface BlenderFailure { stage: BlenderStage; message: string; stack?: string; details?: BlenderDetails }
export interface BlenderReport {
  version: 1; startedAt: string; status: "loading" | "ready" | "failed";
  runtime: { origin: string; userAgent: string }; assetUrl?: string;
  stages: { stage: BlenderStage; elapsedMs: number; details?: BlenderDetails }[];
  failure?: BlenderFailure;
}
const STORAGE_KEY = "antimonkey.foundry.blender-report.v1";
let report: BlenderReport | null = null, started = 0;
const now = () => globalThis.performance?.now() ?? Date.now();
function message(error: unknown) { return (error instanceof Error ? error.message : String(error ?? "Unknown Blender startup error")).slice(0, 2000); }
function details(values?: BlenderDetails): BlenderDetails | undefined {
  return values && Object.fromEntries(Object.entries(values).slice(0, 20).map(([key, value]) => [key, typeof value === "string" ? value.slice(0, 3000) : value]));
}
export class BlenderStartupError extends Error {
  readonly stage: BlenderStage;
  readonly cause: unknown;
  readonly details?: BlenderDetails;
  constructor(stage: BlenderStage, cause: unknown, values?: BlenderDetails) {
    super(message(cause)); this.name = "BlenderStartupError"; this.cause = cause; this.stage = stage; this.details = details(values);
  }
}
export function beginBlenderReport(assetUrl?: string, preserveModuleLoad = false) {
  if (!(preserveModuleLoad && report?.status === "loading" && report.stages[report.stages.length - 1]?.stage === "scene-module")) {
    started = now();
    report = { version: 1, startedAt: new Date().toISOString(), status: "loading", stages: [], runtime: {
      origin: typeof location === "undefined" ? "unavailable" : new URL(location.href).origin,
      userAgent: typeof navigator === "undefined" ? "unavailable" : navigator.userAgent,
    } };
  }
  if (assetUrl) {
    // Asset paths help diagnose packaged-file failures; query/credentials never belong in a report.
    const url = new URL(assetUrl, typeof location === "undefined" ? "https://localhost/" : location.href);
    url.username = ""; url.password = ""; url.search = ""; url.hash = "";
    report.assetUrl = url.href;
  }
}
export function noteBlenderStage(stage: BlenderStage, values?: BlenderDetails) {
  if (!report) beginBlenderReport();
  if (report!.status !== "loading") return;
  report!.stages.push({ stage, elapsedMs: Math.round((now() - started) * 100) / 100, details: details(values) });
  if (report!.stages.length > 32) report!.stages.shift();
}
export function readBlenderReport(): BlenderReport | null {
  if (report) return structuredClone(report);
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as BlenderReport | null;
    return value?.version === 1 && Array.isArray(value.stages) ? value : null;
  } catch { return null; }
}
function persist() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(report)); } catch { /* Expected fallback: The in-memory diagnostics report stays available when localStorage is disabled. */ } }
export function failBlenderReport(error: unknown, fallbackStage?: BlenderStage): BlenderFailure {
  if (!report) beginBlenderReport();
  if (report!.failure) return report!.failure;
  const source = error instanceof BlenderStartupError && error.cause instanceof Error ? error.cause : error;
  const failure: BlenderFailure = {
    stage: error instanceof BlenderStartupError ? error.stage : fallbackStage ?? report!.stages[report!.stages.length - 1]?.stage ?? "scene-mount",
    message: message(error),
    stack: source instanceof Error ? source.stack?.slice(0, 3000) : undefined,
    details: error instanceof BlenderStartupError ? error.details : undefined,
  };
  report!.status = "failed"; report!.failure = failure; persist();
  console.error("[Foundry] Blender renderer failed; procedural fallback selected.", readBlenderReport());
  return failure;
}
export function completeBlenderReport() {
  noteBlenderStage("ready");
  if (report?.status === "loading") { report.status = "ready"; persist(); }
}
export async function blenderStage<T>(stage: BlenderStage, run: () => Promise<T>, values?: BlenderDetails): Promise<T> {
  noteBlenderStage(stage, values);
  try { return await run(); }
  catch (error) {
    if (error instanceof BlenderStartupError || (error instanceof Error && error.name === "AbortError")) throw error;
    throw new BlenderStartupError(stage, error, values);
  }
}
