import { describeRecurrence } from "./checklistRecurrenceLabel";
import { renderChecklistItemForm } from "./ChecklistItemForm";
import { useMemo,useState } from "react";
import { CHECKLIST_TIERS } from "../../../../../../desktop/shell/navigation/constants";
import type {
ChecklistCadence,
ChecklistItemDef,
ChecklistRecurrence
} from "../../../../../support/model/types";
import {
CADENCE_BADGE,newItemId,
resolveTierId,
seedDefsFromTiers
} from "../../../../../utils/features/editorial/checklist/checklist";
import { AmButton,AmModal } from "../../../../ui";

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

/** A blank item for a group's `+ Add`. */
function blankDef(tierId: string | null, cadence: ChecklistCadence): ChecklistItemDef {
  return {
    id: newItemId(),
    label: "",
    tierId,
    recurrence:
      cadence === "daily"
        ? { cadence: "daily", mode: "anchored" }
        : { cadence, mode: "floating" },
  };
}

/**
 * Strips anchor fields that no longer belong to the chosen cadence, so a
 * monthly item that used to be weekly does not carry a stale `weekdays`.
 */
function normalizeRecurrence(r: ChecklistRecurrence): ChecklistRecurrence {
  const { cadence, mode } = r;
  if (cadence === "daily") return { cadence, mode: "anchored" };
  if (mode === "floating") return { cadence, mode };
  switch (cadence) {
    case "weekly":
      return { cadence, mode, weekdays: r.weekdays?.length ? r.weekdays : [1] };
    case "biweekly":
      return { cadence, mode, weekday: r.weekday ?? 1, anchorDate: r.anchorDate };
    case "monthly":
      return { cadence, mode, dayOfMonth: r.dayOfMonth ?? 1 };
    case "quarterly":
      return { cadence, mode, monthOfQuarter: r.monthOfQuarter ?? 1, dayOfMonth: r.dayOfMonth ?? 1 };
    case "yearly":
      return { cadence, mode, month: r.month ?? 1, dayOfMonth: r.dayOfMonth ?? 1 };
    default:
      return r;
  }
}

/** One-line plain-English summary of a recurrence, for the list rows. */


interface ChecklistSettingsModalProps {
  defs: ChecklistItemDef[];
  onClose: () => void;
  onChange: (defs: ChecklistItemDef[]) => void;
}

export function ChecklistSettingsModal({ defs, onClose, onChange }: ChecklistSettingsModalProps) {
  const [draft, setDraft] = useState<ChecklistItemDef | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const groups = useMemo(() => {
    const byTier = CHECKLIST_TIERS.map((tier) => ({
      key: tier.id,
      label: tier.label,
      timeLabel: tier.timeLabel,
      tierId: tier.id as string | null,
      cadence: "daily" as ChecklistCadence,
      items: defs.filter((d) => d.recurrence.cadence === "daily" && resolveTierId(d) === tier.id),
    }));
    const recurring = defs.filter((d) => d.recurrence.cadence !== "daily");
    return [
      ...byTier,
      {
        key: "recurring",
        label: "Recurring",
        timeLabel: "",
        tierId: null,
        cadence: "monthly" as ChecklistCadence,
        items: recurring,
      },
    ];
  }, [defs]);

  function startAdd(tierId: string | null, cadence: ChecklistCadence) {
    setDraft(blankDef(tierId, cadence));
    setIsNew(true);
  }

  function startEdit(def: ChecklistItemDef) {
    setDraft({ ...def, recurrence: { ...def.recurrence } });
    setIsNew(false);
  }

  function removeItem(id: string) {
    onChange(defs.filter((d) => d.id !== id));
  }

  function saveDraft() {
    if (!draft) return;
    const label = draft.label.trim();
    if (!label) return;
    const next: ChecklistItemDef = {
      ...draft,
      label,
      recurrence: normalizeRecurrence(draft.recurrence),
    };
    onChange(isNew ? [...defs, next] : defs.map((d) => (d.id === next.id ? next : d)));
    setDraft(null);
  }

  function patchRecurrence(patch: Partial<ChecklistRecurrence>) {
    setDraft((prev) => (prev ? { ...prev, recurrence: { ...prev.recurrence, ...patch } } : prev));
  }

  const r = draft?.recurrence;
  const showAnchors = !!r && r.cadence !== "daily" && r.mode === "anchored";

  return (
    <AmModal
      onCancel={onClose}
      classNames={{ mask: "am-modal-mask checklist-modal-backdrop" }}
      aria-label="Checklist settings"
    >
      <div className="am-modal checklist-modal">
        <div className="am-modal-head checklist-modal-header">
          <h3 className="am-modal-title checklist-modal-title">
            {draft ? (isNew ? "New item" : "Edit item") : "Checklist settings"}
          </h3>
          <AmButton className="am-icon-btn checklist-modal-close" onClick={onClose} aria-label="Close">
            ×
          </AmButton>
        </div>

        {draft ? (
          renderChecklistItemForm({
            draft, setDraft, saveDraft, patchRecurrence, showAnchors, isNew, removeItem,
          })
        ) : (
          <div className="am-modal-body checklist-modal-body">
            <div className="checklist-settings-groups">
              {groups.map((group) => (
                <section key={group.key} className="checklist-settings-group">
                  <header className="checklist-settings-group-header">
                    <span className="checklist-settings-group-title">{group.label}</span>
                    {group.timeLabel && (
                      <span className="checklist-settings-group-time">{group.timeLabel}</span>
                    )}
                    <AmButton
                      className="am-btn am-btn-quiet checklist-settings-add"
                      onClick={() => startAdd(group.tierId, group.cadence)}
                    >
                      + Add
                    </AmButton>
                  </header>

                  {group.items.length === 0 ? (
                    <p className="checklist-settings-empty">Nothing here yet.</p>
                  ) : (
                    <ul className="checklist-settings-list">
                      {group.items.map((item) => (
                        <li key={item.id} className="checklist-settings-row">
                          <span className="checklist-settings-row-label">{item.label}</span>
                          {group.key === "recurring" && (
                            <span className="checklist-cadence-badge">
                              {CADENCE_BADGE[item.recurrence.cadence]}
                            </span>
                          )}
                          <span className="checklist-settings-row-rule">
                            {describeRecurrence(item.recurrence)}
                          </span>
                          <AmButton
                            className="am-icon-btn checklist-settings-icon"
                            aria-label={`Edit ${item.label}`}
                            title="Edit"
                            onClick={() => startEdit(item)}
                          >
                            <PencilIcon />
                          </AmButton>
                          <AmButton
                            className="am-icon-btn checklist-settings-icon checklist-settings-icon-danger"
                            aria-label={`Delete ${item.label}`}
                            title="Delete"
                            onClick={() => removeItem(item.id)}
                          >
                            <TrashIcon />
                          </AmButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>

            <div className="checklist-modal-actions">
              <AmButton
                className={`am-btn am-btn-lg am-btn-quiet checklist-modal-reset${confirmReset ? " is-armed" : ""}`}
                onMouseLeave={() => setConfirmReset(false)}
                onClick={() => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    return;
                  }
                  onChange(seedDefsFromTiers());
                  setConfirmReset(false);
                }}
              >
                {confirmReset ? "Reset · are you sure?" : "Reset to defaults"}
              </AmButton>
              <AmButton className="am-btn am-btn-lg am-btn-primary checklist-modal-save" onClick={onClose}>
                Done
              </AmButton>
            </div>
          </div>
        )}
      </div>
    </AmModal>
  );
}

export { describeRecurrence } from "./checklistRecurrenceLabel";
