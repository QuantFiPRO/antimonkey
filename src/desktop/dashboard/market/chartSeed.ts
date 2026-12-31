import seedUrl from "../../../shared/data/market/uamyChartSeed.json?url";
import { validateChartSnapshot, type ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";

let pending: Promise<ChartSnapshot> | undefined;

/** Load the unchanged offline seed alongside the app module, behind the intro. */
export function loadBundledChartSeed(): Promise<ChartSnapshot> {
  return pending ??= fetch(seedUrl).then(async response => {
    if (!response.ok) throw new Error(`Bundled UAMY chart seed returned ${response.status}`);
    const snapshot = validateChartSnapshot(await response.json());
    if (!snapshot || snapshot.symbol !== "UAMY") throw new Error("Bundled UAMY chart seed is invalid");
    return snapshot;
  }).catch(error => { pending = undefined; throw error; });
}
