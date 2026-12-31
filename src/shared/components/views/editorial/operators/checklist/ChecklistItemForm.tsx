import { Input,InputNumber,Segmented,Select } from "antd";
import { CHECKLIST_TIERS } from "../../../../../../desktop/shell/navigation/constants";
import type { ChecklistCadence,ChecklistItemDef,ChecklistRecurrence,ChecklistRecurrenceMode } from "../../../../../support/model/types";
import { CADENCES,CADENCE_LABEL } from "../../../../../utils/features/editorial/checklist/checklist";
import { AmButton,AmTooltip } from "../../../../ui";
import { WEEKDAY_INITIALS,WEEKDAY_NAMES,MONTH_NAMES } from "./checklistCalendarLabels";

interface RenderChecklistItemFormOptions {
  draft: ChecklistItemDef;
  setDraft: React.Dispatch<React.SetStateAction<ChecklistItemDef | null>>;
  saveDraft: () => void;
  patchRecurrence: (patch: Partial<ChecklistRecurrence>) => void;
  showAnchors: boolean;
  isNew: boolean;
  removeItem: (id: string) => void;
}

export function renderChecklistItemForm({
  draft, setDraft, saveDraft, patchRecurrence, showAnchors, isNew, removeItem,
}: RenderChecklistItemFormOptions) {
  const r = draft.recurrence;
  return (
          <div className="am-modal-body checklist-modal-body">
            <div className="checklist-form-row">
              <label className="checklist-form-label" htmlFor="cl-label">Item</label>
              <Input
                id="cl-label"
                className="checklist-form-input"
                value={draft.label}
                autoFocus
                placeholder="What do you need to check?"
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                onPressEnter={saveDraft}
              />
            </div>

            <div className="checklist-form-grid">
              <div className="checklist-form-row">
                <span className="checklist-form-label">Time of day</span>
                <Select
                  className="checklist-form-select"
                  aria-label="Time of day"
                  value={draft.tierId ?? ""}
                  onChange={(value: string) => setDraft({ ...draft, tierId: value || null })}
                  options={[
                    { value: "", label: "No time" },
                    ...CHECKLIST_TIERS.map((t) => ({
                      value: t.id,
                      label: t.timeLabel ? `${t.label} · ${t.timeLabel}` : t.label,
                    })),
                  ]}
                />
              </div>

              <div className="checklist-form-row">
                <span className="checklist-form-label">Repeats</span>
                <Select
                  className="checklist-form-select"
                  aria-label="Repeats"
                  value={draft.recurrence.cadence}
                  onChange={(cadence: ChecklistCadence) =>
                    patchRecurrence({
                      cadence,
                      mode: cadence === "daily" ? "anchored" : draft.recurrence.mode,
                    })
                  }
                  options={CADENCES.map((c) => ({ value: c, label: CADENCE_LABEL[c] }))}
                />
              </div>
            </div>

            {draft.recurrence.cadence !== "daily" && (
              <div className="checklist-form-row">
                <span className="checklist-form-label">When</span>
                <Segmented
                  className="checklist-form-segmented"
                  aria-label="When"
                  value={draft.recurrence.mode}
                  onChange={(mode) => patchRecurrence({ mode: mode as ChecklistRecurrenceMode })}
                  options={[
                    { value: "floating", label: "Any day in the period" },
                    { value: "anchored", label: "On set days" },
                  ]}
                />
              </div>
            )}

            {showAnchors && r.cadence === "weekly" && (
              <div className="checklist-form-row">
                <span className="checklist-form-label">Days</span>
                <div className="checklist-weekday-row" role="group" aria-label="Days">
                  {WEEKDAY_INITIALS.map((initial, idx) => {
                    const on = (r.weekdays ?? []).includes(idx);
                    return (
                      <AmTooltip key={idx} title={WEEKDAY_NAMES[idx]}>
                        <AmButton
                          className={`checklist-weekday${on ? " is-on" : ""}`}
                          aria-label={WEEKDAY_NAMES[idx]}
                          aria-pressed={on}
                          onClick={() => {
                            const set = new Set(r.weekdays ?? []);
                            if (set.has(idx)) set.delete(idx);
                            else set.add(idx);
                            patchRecurrence({ weekdays: [...set].sort((a, b) => a - b) });
                          }}
                        >
                          {initial}
                        </AmButton>
                      </AmTooltip>
                    );
                  })}
                </div>
              </div>
            )}

            {showAnchors && r.cadence === "biweekly" && (
              <div className="checklist-form-grid">
                <div className="checklist-form-row">
                  <span className="checklist-form-label">Weekday</span>
                  <Select
                    className="checklist-form-select"
                    aria-label="Weekday"
                    value={r.weekday ?? 1}
                    onChange={(weekday: number) => patchRecurrence({ weekday })}
                    options={WEEKDAY_NAMES.map((name, idx) => ({ value: idx, label: name }))}
                  />
                </div>
                <div className="checklist-form-row">
                  <span className="checklist-form-label">
                    Next one falls on
                    <span className="checklist-form-hint">sets which fortnight</span>
                  </span>
                  <Input
                    type="date"
                    className="checklist-form-input"
                    aria-label="Next one falls on"
                    value={r.anchorDate ?? ""}
                    onChange={(e) => patchRecurrence({ anchorDate: e.target.value })}
                  />
                </div>
              </div>
            )}

            {showAnchors && r.cadence === "monthly" && (
              <div className="checklist-form-row">
                <span className="checklist-form-label">
                  Day of month
                  <span className="checklist-form-hint">clamped in short months</span>
                </span>
                <InputNumber
                  className="checklist-form-number"
                  aria-label="Day of month"
                  min={1}
                  max={31}
                  value={r.dayOfMonth ?? 1}
                  onChange={(value) => patchRecurrence({ dayOfMonth: value ?? 1 })}
                />
              </div>
            )}

            {showAnchors && r.cadence === "quarterly" && (
              <div className="checklist-form-grid">
                <div className="checklist-form-row">
                  <span className="checklist-form-label">Month of quarter</span>
                  <Select
                    className="checklist-form-select"
                    aria-label="Month of quarter"
                    value={r.monthOfQuarter ?? 1}
                    onChange={(monthOfQuarter: 1 | 2 | 3) => patchRecurrence({ monthOfQuarter })}
                    options={[
                      { value: 1, label: "First" },
                      { value: 2, label: "Second" },
                      { value: 3, label: "Third" },
                    ]}
                  />
                </div>
                <div className="checklist-form-row">
                  <span className="checklist-form-label">Day of month</span>
                  <InputNumber
                    className="checklist-form-number"
                    aria-label="Day of month"
                    min={1}
                    max={31}
                    value={r.dayOfMonth ?? 1}
                    onChange={(value) => patchRecurrence({ dayOfMonth: value ?? 1 })}
                  />
                </div>
              </div>
            )}

            {showAnchors && r.cadence === "yearly" && (
              <div className="checklist-form-grid">
                <div className="checklist-form-row">
                  <span className="checklist-form-label">Month</span>
                  <Select
                    className="checklist-form-select"
                    aria-label="Month"
                    value={r.month ?? 1}
                    onChange={(month: number) => patchRecurrence({ month })}
                    options={MONTH_NAMES.map((name, idx) => ({ value: idx + 1, label: name }))}
                  />
                </div>
                <div className="checklist-form-row">
                  <span className="checklist-form-label">Day</span>
                  <InputNumber
                    className="checklist-form-number"
                    aria-label="Day"
                    min={1}
                    max={31}
                    value={r.dayOfMonth ?? 1}
                    onChange={(value) => patchRecurrence({ dayOfMonth: value ?? 1 })}
                  />
                </div>
              </div>
            )}

            <div className="checklist-modal-actions">
              {!isNew && (
                <AmButton
                  className="am-btn am-btn-lg am-btn-danger checklist-modal-delete"
                  onClick={() => {
                    removeItem(draft.id);
                    setDraft(null);
                  }}
                >
                  Delete
                </AmButton>
              )}
              <AmButton className="am-btn am-btn-lg checklist-modal-cancel" onClick={() => setDraft(null)}>
                Cancel
              </AmButton>
              <AmButton
                className="am-btn am-btn-lg am-btn-primary checklist-modal-save"
                disabled={!draft.label.trim()}
                onClick={saveDraft}
              >
                Save
              </AmButton>
            </div>
          </div>
  );
}
