import snapshot from "./uamy.v1.json";
import type { FinancialBookSnapshot } from "./schema/schema";

/** Local desktop prototype data: importing this module makes zero API requests. */
export const financialBookSnapshot = snapshot as FinancialBookSnapshot;

export type { FinancialBookSnapshot } from "./schema/schema";
