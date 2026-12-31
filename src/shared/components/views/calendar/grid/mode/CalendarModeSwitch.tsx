import { AmButton } from "../../../../ui";
import { CALENDAR_MODES, type CalendarMode } from "./calendarMode";

const MODE_LABELS: Record<CalendarMode, string> = {
  events: "Events",
  USAC_Bull: "@USAC_Bull",
  NYSE_UAMY: "@NYSE_UAMY",
};

export function CalendarModeSwitch({
  mode,
  onChange,
}: {
  mode: CalendarMode;
  onChange: (mode: CalendarMode) => void;
}) {
  return (
    <div className="am-seg cal-mode-switch" role="group" aria-label="Calendar mode">
      {CALENDAR_MODES.map((candidate) => (
        <AmButton
          key={candidate}
          className="am-seg-item cal-mode-option"
          onClick={() => onChange(candidate)}
          aria-pressed={candidate === mode}
          title={`Show ${MODE_LABELS[candidate]} calendar`}
        >
          <span>{MODE_LABELS[candidate]}</span>
        </AmButton>
      ))}
    </div>
  );
}
