import { useState, useEffect, useMemo, useCallback } from "react";
import { Checkbox } from "antd";
import { CHECKLIST_TIERS } from "../../../../../../desktop/shell/navigation/constants";
import type { ChecklistDoneState, ChecklistItemDef } from "../../../../../support/model/types";
import {
  CADENCE_BADGE,
  getActiveTierId,
  isDueOn,
  isItemDone,
  isTierPast,
  loadDefs,
  loadDoneState,
  resolveTierId,
  saveDefs,
  saveDoneState,
  toggleItemDone,
} from "../../../../../utils/features/editorial/checklist/checklist";
import { ChecklistSettingsModal, describeRecurrence } from "./ChecklistSettingsModal";
import { AmButton, AmTooltip } from "../../../../ui";

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatHeaderDate(d: Date): string {
  return `${WEEKDAY_NAMES[d.getDay()]} ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
}

function GearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

interface ChecklistProps {
  /** Rendered inside the header row, before the title (e.g. the sidebar collapse toggle). */
  leadingControl?: React.ReactNode;
}

export function Checklist({ leadingControl }: ChecklistProps) {
  const [defs, setDefs] = useState<ChecklistItemDef[]>(() => loadDefs());
  const [done, setDone] = useState<ChecklistDoneState>(() => loadDoneState());
  const [now, setNow] = useState<Date>(() => new Date());
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const toggleItem = useCallback((def: ChecklistItemDef) => {
    setDone((prev) => {
      const next = toggleItemDone(prev, def, new Date());
      saveDoneState(next);
      return next;
    });
  }, []);

  const applyDefs = useCallback((next: ChecklistItemDef[]) => {
    setDefs(next);
    saveDefs(next);
  }, []);

  const activeTierId = useMemo(() => getActiveTierId(now, CHECKLIST_TIERS), [now]);

  /** Items due today, split into the time-of-day tiers and the recurring pile. */
  const dueToday = useMemo(() => defs.filter((d) => isDueOn(d, now)), [defs, now]);

  const recurring = useMemo(() => {
    const items = dueToday.filter((d) => d.recurrence.cadence !== "daily");
    // Completed floating items sink rather than vanish, so they stay undoable.
    return [...items].sort((a, b) => {
      const aDone = isItemDone(done, a, now);
      const bDone = isItemDone(done, b, now);
      if (aDone !== bDone) return aDone ? 1 : -1;
      return 0;
    });
  }, [dueToday, done, now]);

  const recurringDone = recurring.filter((d) => isItemDone(done, d, now)).length;

  const tierLabelById = useMemo(
    () => new Map(CHECKLIST_TIERS.map((t) => [t.id, t.label])),
    [],
  );

  function renderRow(def: ChecklistItemDef, extras?: React.ReactNode) {
    const checked = isItemDone(done, def, now);
    return (
      <li key={def.id} className={`checklist-item${checked ? " checked" : ""}`}>
        <Checkbox
          className="checklist-item-label"
          checked={checked}
          onChange={() => toggleItem(def)}
        >
          <span className="checklist-item-text">{def.label}</span>
          {extras}
        </Checkbox>
      </li>
    );
  }

  return (
    <div className="checklist-page">
      <div className="container checklist-container">
        <div className="container-header checklist-header">
          {leadingControl}
          <span className="container-title">Checklist</span>
          <div className="checklist-header-meta">
            <span className="checklist-date">{formatHeaderDate(now)}</span>
            <AmButton
              className="checklist-settings-btn"
              aria-label="Checklist settings"
              title="Checklist settings"
              onClick={() => setSettingsOpen(true)}
            >
              <GearIcon />
            </AmButton>
          </div>
        </div>

        <div className="checklist-tiers">
          {CHECKLIST_TIERS.map((tier) => {
            const isActive = tier.id === activeTierId;
            const isPast = !isActive && isTierPast(now, tier);
            const visibleItems = dueToday.filter(
              (d) => d.recurrence.cadence === "daily" && resolveTierId(d) === tier.id,
            );
            if (visibleItems.length === 0) return null;
            const tierDone = visibleItems.filter((it) => isItemDone(done, it, now)).length;

            return (
              <section
                key={tier.id}
                className={`tier-card${isActive ? " tier-active" : ""}${isPast ? " tier-past" : ""}`}
              >
                <header className="tier-card-header">
                  <div className="tier-card-title">
                    <span className="tier-label">{tier.label}</span>
                    {tier.timeLabel && <span className="tier-time">{tier.timeLabel}</span>}
                    {isActive && <span className="tier-active-dot" title="Active window" />}
                  </div>
                  <span className="tier-count">{tierDone}/{visibleItems.length}</span>
                </header>

                <ul className="checklist-items">{visibleItems.map((def) => renderRow(def))}</ul>
              </section>
            );
          })}

          {recurring.length > 0 && (
            <section className="tier-card tier-recurring">
              <header className="tier-card-header">
                <div className="tier-card-title">
                  <span className="tier-label">Recurring</span>
                </div>
                <span className="tier-count">{recurringDone}/{recurring.length}</span>
              </header>

              <ul className="checklist-items">
                {recurring.map((def) =>
                  renderRow(
                    def,
                    <span className="checklist-item-tags">
                      {def.tierId && tierLabelById.has(def.tierId) && (
                        <span className="checklist-tier-chip">{tierLabelById.get(def.tierId)}</span>
                      )}
                      <AmTooltip title={describeRecurrence(def.recurrence)}>
                        <span className="checklist-cadence-badge">
                          {CADENCE_BADGE[def.recurrence.cadence]}
                        </span>
                      </AmTooltip>
                    </span>,
                  ),
                )}
              </ul>
            </section>
          )}
        </div>
      </div>

      {settingsOpen && (
        <ChecklistSettingsModal
          defs={defs}
          onChange={applyDefs}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
