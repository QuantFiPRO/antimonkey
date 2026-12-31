import type { FieldEvidence } from "../schema/schema.ts";

export const FLOW_TAGS: Record<string, string[]> = {
  rev: ["RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet", "Revenues", "RevenueFromContractWithCustomerIncludingAssessedTax"],
  cogs: ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold"],
  gp: ["GrossProfit"],
  sga: ["GeneralAndAdministrativeExpense", "SellingGeneralAndAdministrativeExpense"],
  rd: ["ResearchAndDevelopmentExpense"],
  oi: ["OperatingIncomeLoss"],
  ni: ["NetIncomeLoss"],
  eps: ["EarningsPerShareDiluted"],
  ocf: ["NetCashProvidedByUsedInOperatingActivities"],
  capex: ["PaymentsToAcquirePropertyPlantAndEquipment"],
  sbc: ["ShareBasedCompensation"],
  operatingExpenses: ["OperatingExpenses"],
};

export const financialForm = (form: string) => /^(10-Q|10-K)(\/A)?$/.test(form);
export const unitFor = (key: string): FieldEvidence["unit"] => key === "eps" ? "USD/shares" : key === "shares_outstanding" ? "shares" : "USD";
export const latestDate = (dates: Array<string | null | undefined>) => {
  const known = dates.filter((date): date is string => Boolean(date)).sort();
  return known[known.length - 1] ?? null;
};
export const quarterEnd = (year: number, quarter: number) => `${year}-${["03-31", "06-30", "09-30", "12-31"][quarter - 1]}`;
