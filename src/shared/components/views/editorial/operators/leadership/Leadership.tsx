import { Portrait,PersonInspector } from "./LeadershipProfile";
import { NEW_ID, useLeadershipDirectory } from "./useLeadershipDirectory";
import { Input,Select } from "antd";
import type { LeadershipRecord,QuoteData } from "../../../../../support/model/types";
import {
LEADERSHIP_GROUPS
} from "../../../../../utils/market/people/leadership/leadershipDirectory";
import { AmButton,AmModal } from "../../../../ui";
import { PageLoader } from "../../../../shell/loading/orb/LoadingOrb";

interface LeadershipProps {
  data: LeadershipRecord[];
  loading: boolean;
  onChange: (records: LeadershipRecord[]) => void;
  quote?: QuoteData | null;
  /** False when there is no PocketBase to save to: the directory is read-only. */
  canEdit?: boolean;
}

// These bundled images are deliberately mapped by person. Unknown names use initials.


function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}





export function Leadership({ data, loading, onChange, quote, canEdit = true }: LeadershipProps) {
  const {
    currentDay, priceBars, compensation, setSelectedId, collapsedGroups, editingId, draft, setDraft,
    draftGroup, setDraftGroup, confirmDeleteId, setConfirmDeleteId, busy, error, personButtons, grouped,
    directoryPeople, selectedPerson, selectedGroup, toggleGroup, beginEdit, beginAdd, closeEditor,
    saveDraft, removePerson, navigatePeople,
  } = useLeadershipDirectory({
    data, onChange,
  });

  return (
    <>
      <div className="lead-page" onKeyDown={navigatePeople}>
        {loading && data.length === 0 ? <PageLoader label="Loading leadership" /> : (
          <>
            <div className="lead-panes">
              <aside className="lead-directory" aria-label="People directory">
                <div className="lead-pane-heading">
                  <strong>People</strong>
                  {canEdit && <AmButton className="am-btn lead-add-btn" onClick={() => beginAdd()}>+ Add Person</AmButton>}
                </div>
                <div className="lead-directory-scroll">
                  {grouped.map((group) => {
                    if (group.members.length === 0) return null;
                    const open = !collapsedGroups.has(group.title);
                    return (
                      <section className="lead-directory-group" key={group.title}>
                        <div className="lead-group-heading">
                          <button type="button" className="lead-group-toggle" aria-expanded={open}
                            onClick={() => toggleGroup(group.title)}>
                            <span className={"lead-chevron" + (open ? " is-open" : "")} aria-hidden="true" />
                            <span>{group.title}</span>
                          </button>
                          {canEdit && <AmButton className="am-icon-btn lead-group-add-btn"
                            aria-label={`Add person to ${group.title}`} title={`Add person to ${group.title}`}
                            onClick={() => beginAdd(group.title)}>
                            <PlusIcon />
                          </AmButton>}
                        </div>
                        {open && group.members.map((person) => (
                          <button type="button" key={person.id}
                            className={"lead-person-row" + (selectedPerson?.id === person.id ? " is-selected" : "")}
                            data-lead-person={person.id}
                            ref={(node) => { if (node) personButtons.current.set(person.id, node); else personButtons.current.delete(person.id); }}
                            aria-current={selectedPerson?.id === person.id ? "true" : undefined}
                            onClick={() => setSelectedId(person.id)}>
                            <Portrait person={person} size="row" />
                            <span className="lead-person-copy">
                              <strong>{person.name}</strong>
                              <span>{person.position || "Position not recorded"}</span>
                            </span>
                          </button>
                        ))}
                      </section>
                    );
                  })}
                  {!directoryPeople.length && <div className="lead-directory-empty">
                    <p>No leadership records yet.</p>
                    {canEdit && <AmButton className="am-icon-btn lead-group-add-btn" aria-label="Add person" title="Add person"
                      onClick={() => beginAdd()}><PlusIcon /></AmButton>}
                  </div>}
                </div>
              </aside>
              <article className="lead-inspector" aria-label="Person details">
                {selectedPerson && selectedGroup ? (
                  <PersonInspector person={selectedPerson} group={selectedGroup}
                    priceBars={priceBars} compensation={compensation} currentDay={currentDay} quote={quote}
                    onEdit={canEdit ? () => beginEdit(selectedPerson) : undefined} />
                ) : (
                  <div className="lead-inspector-empty">
                    Select a person to inspect their record.
                  </div>
                )}
              </article>
            </div>
          </>
        )}
      </div>
      {canEdit && editingId && (
        <AmModal onCancel={closeEditor} closable={false} maskClosable={!busy} keyboard={!busy}
          classNames={{ mask: "am-modal-mask" }} aria-label={editingId === NEW_ID ? "Add person" : "Edit person"}>
          <div className="am-modal lead-editor-modal">
            <div className="am-modal-head">
              <h3 className="am-modal-title">{editingId === NEW_ID ? "Add person" : "Edit person"}</h3>
              <AmButton className="am-icon-btn" aria-label="Close editor" onClick={closeEditor} disabled={busy}>×</AmButton>
            </div>
            <div className="am-modal-body lead-editor-body">
              <div className="lead-editor-grid">
                <label className="am-field">
                  <span className="am-field-label">Name</span>
                  <Input className="lead-input" autoFocus value={draft.name}
                    onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
                </label>
                <label className="am-field">
                  <span className="am-field-label">Position</span>
                  <Input className="lead-input" value={draft.position}
                    onChange={(event) => setDraft((current) => ({ ...current, position: event.target.value }))} />
                </label>
                <label className="am-field">
                  <span className="am-field-label">Appointment / joined</span>
                  <Input className="lead-input" placeholder="Q3 2025 or 2025-11-24"
                    title="An exact date (2025-11-24) or a quarter (Q3 2025)"
                    value={draft.joined}
                    onChange={(event) => setDraft((current) => ({ ...current, joined: event.target.value }))} />
                </label>
                <label className="am-field">
                  <span className="am-field-label">Group</span>
                  <Select className="lead-input lead-select am-select-bare" value={draftGroup}
                    onChange={setDraftGroup}
                    options={LEADERSHIP_GROUPS.map((title) => ({ value: title, label: title }))} />
                </label>
              </div>
              <label className="am-field">
                <span className="am-field-label">Background</span>
                <Input.TextArea className="lead-input lead-textarea" rows={5} value={draft.background}
                  onChange={(event) => setDraft((current) => ({ ...current, background: event.target.value }))} />
              </label>
              <label className="am-field">
                <span className="am-field-label">Research notes</span>
                <Input.TextArea className="lead-input lead-textarea" rows={7} value={draft.notes}
                  onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} />
              </label>
              {error && <p className="lead-error" role="alert">{error}</p>}
            </div>
            <div className="am-modal-foot lead-editor-foot">
              {editingId !== NEW_ID && (
                confirmDeleteId === editingId ? (
                  <div className="lead-confirm">
                    <span>Delete this person permanently?</span>
                    <AmButton className="am-btn am-btn-danger" disabled={busy}
                      onClick={() => void removePerson(editingId)}>Yes, delete</AmButton>
                    <AmButton className="am-btn" disabled={busy} onClick={() => setConfirmDeleteId(null)}>Keep</AmButton>
                  </div>
                ) : (
                  <AmButton className="am-btn am-btn-danger lead-delete" disabled={busy}
                    onClick={() => setConfirmDeleteId(editingId)}>Delete</AmButton>
                )
              )}
              <AmButton className="am-btn" onClick={closeEditor} disabled={busy}>Cancel</AmButton>
              <AmButton className="am-btn am-btn-primary" onClick={() => void saveDraft()} disabled={busy}>
                {busy ? "Saving..." : editingId === NEW_ID ? "Create person" : "Save changes"}
              </AmButton>
            </div>
          </div>
        </AmModal>
      )}
    </>
  );
}

export { PersonInspector } from "./LeadershipProfile";
