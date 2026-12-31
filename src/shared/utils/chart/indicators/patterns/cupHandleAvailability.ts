import type { TimeRange } from "@/shared/support/model/types";

/** A multi-session formation is offered only on month-or-longer ranges with enough real bars. */
export function cupHandleAvailable(range: TimeRange, count: number): boolean {
  return range !== "1D" && range !== "1W" && count >= 48;
}
