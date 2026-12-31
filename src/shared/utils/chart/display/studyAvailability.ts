import type { TimeRange } from "../../../support/model/types";

/** Monthly expiries are a few per window from 3M up; on 1D–1M they mark one lone line. */
export function opexRangeAvailable(range: TimeRange): boolean {
  return range !== "1D" && range !== "1W" && range !== "1M";
}
