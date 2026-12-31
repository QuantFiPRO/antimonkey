import { flux,OPTIONS_BUCKET,num } from "./optionsTapeQuery";

/**
 * Sessions that actually hold data, newest first.
 *
 * `group()` must come BEFORE `aggregateWindow`: grouping afterwards collapses
 * every day into one total row (observed — it returned a single 7,537 instead
 * of one row per session). Flattening to a single table first makes the daily
 * window produce exactly one row per session.
 */
export async function fetchAvailableSessions(days = 60): Promise<string[]> {
  const rows = await flux(`from(bucket: "${OPTIONS_BUCKET}")
  |> range(start: -${days}d)
  |> filter(fn: (r) => r._measurement == "option_trade" and r._field == "premium")
  |> group()
  |> aggregateWindow(every: 1d, fn: count, createEmpty: false)
  |> sort(columns: ["_time"], desc: true)`);
  const seen = new Set<string>();
  for (const r of rows) {
    if (r._time && (num(r._value) ?? 0) > 0) {
      // aggregateWindow stamps a window at its END, so a session's bucket is
      // labelled the following midnight; step back into the session itself.
      const end = new Date(r._time);
      end.setUTCMilliseconds(end.getUTCMilliseconds() - 1);
      seen.add(end.toISOString().slice(0, 10));
    }
  }
  return [...seen].sort().reverse();
}
