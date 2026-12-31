import type { ChecklistRecurrence } from "../../../../../support/model/types";
import { CADENCE_LABEL } from "../../../../../utils/features/editorial/checklist/checklist";
import { WEEKDAY_NAMES,MONTH_NAMES } from "./checklistCalendarLabels";

export function describeRecurrence(r: ChecklistRecurrence): string {
  if (r.cadence === "daily") return "Every day";
  if (r.mode === "floating") return `Any day, once ${
    { weekly: "a week", biweekly: "a fortnight", monthly: "a month", quarterly: "a quarter", yearly: "a year" }[
      r.cadence
    ]
  }`;
  switch (r.cadence) {
    case "weekly": {
      const days = (r.weekdays ?? []).map((d) => WEEKDAY_NAMES[d]?.slice(0, 3)).join(", ");
      return days ? `Weekly · ${days}` : "Weekly";
    }
    case "biweekly":
      return `Every other ${WEEKDAY_NAMES[r.weekday ?? 1]}`;
    case "monthly":
      return `Monthly · day ${r.dayOfMonth ?? 1}`;
    case "quarterly":
      return `Quarterly · month ${r.monthOfQuarter ?? 1}, day ${r.dayOfMonth ?? 1}`;
    case "yearly":
      return `Yearly · ${MONTH_NAMES[(r.month ?? 1) - 1]} ${r.dayOfMonth ?? 1}`;
    default:
      return CADENCE_LABEL[r.cadence];
  }
}
