import { useCallback,useEffect,useMemo,useRef,useState,type KeyboardEvent } from "react";
import type { LeadershipDraft,LeadershipRecord } from "../../../../../support/model/types";
import { createLeadership,deleteLeadership,fetchLeadershipCompensation,updateLeadership } from "../../../../../../desktop/api/pocketbase/pocketbase";
import { groupLeadership,leadershipGroupOf,type LeadershipGroup } from "../../../../../utils/market/people/leadership/leadershipDirectory";
import { usePageData } from "../../../../../support/pageData/PageDataContext";
import { useTranscriptDay } from "../../research/transcripts/index/useTranscriptDay";
import { recordPriceHistory,type RecordPriceBar } from "../../../../../utils/market/sessions/prices/history/recordPrices";
import type { ExecutiveCompensationRecord } from "../../../../../utils/market/people/leadership/leadershipMetrics";

const GROUP_OVERRIDES_KEY = "antimonkey:leadership:groups:v1";
export const NEW_ID = "__new__";
const EMPTY_DRAFT: LeadershipDraft = {
  name: "", position: "", joined: "", background: "", notes: "",
};

function loadGroupOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(GROUP_OVERRIDES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, string> : {};
  } catch {
    // Expected fallback: Use the directory group defaults when local overrides cannot be read.
    return {};
  }
}

interface UseLeadershipDirectoryOptions {
  data: LeadershipRecord[];
  onChange: (records: LeadershipRecord[]) => void;
}

export function useLeadershipDirectory({
  data, onChange,
}: UseLeadershipDirectoryOptions) {
  const pageData = usePageData();
  const currentDay = useTranscriptDay();
  const [priceBars, setPriceBars] = useState<RecordPriceBar[] | null>(null);
  const [compensation, setCompensation] = useState<ExecutiveCompensationRecord[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<LeadershipGroup>>(() => new Set());
  const [groupOverrides, setGroupOverrides] = useState<Record<string, string>>(loadGroupOverrides);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<LeadershipDraft>(EMPTY_DRAFT);
  const [draftGroup, setDraftGroup] = useState<LeadershipGroup>("Other");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const personButtons = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    let cancelled = false;
    Promise.all([pageData.dailyHistory("UAMY"), pageData.recentDailyBars("UAMY"), pageData.splitEvents("UAMY")])
      .then(([stored, recent, splits]) => { if (!cancelled) setPriceBars(recordPriceHistory(stored, recent, splits)); })
      .catch(error => {
        console.error("[Leadership] price history load error:", error);
        if (!cancelled) setPriceBars([]);
      });
    return () => { cancelled = true; };
  }, [pageData, currentDay]);

  useEffect(() => {
    let cancelled = false;
    void fetchLeadershipCompensation()
      .then(records => { if (!cancelled) setCompensation(records); })
      .catch(error => {
        console.error("[Leadership] compensation unavailable:", error);
        if (!cancelled) setCompensation([]);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(GROUP_OVERRIDES_KEY, JSON.stringify(groupOverrides));
    } catch {
      // Expected fallback: Keep the in-memory directory overrides when localStorage is unavailable.
    }
  }, [groupOverrides]);

  const grouped = useMemo(() => groupLeadership(data, groupOverrides), [data, groupOverrides]);
  const directoryPeople = useMemo(() => grouped.flatMap((group) => group.members), [grouped]);
  const selectedPerson = data.find((person) => person.id === selectedId) ?? directoryPeople[0] ?? null;

  const selectedGroup = selectedPerson ? leadershipGroupOf(selectedPerson, groupOverrides) : null;

  const assignGroup = useCallback((id: string, group: LeadershipGroup) => {
    setGroupOverrides((previous) => ({ ...previous, [id]: group }));
  }, []);

  const forgetGroup = useCallback((id: string) => {
    setGroupOverrides((previous) => {
      if (!(id in previous)) return previous;
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }, []);

  function toggleGroup(group: LeadershipGroup) {
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  function beginEdit(person: LeadershipRecord) {
    setSelectedId(person.id);
    setEditingId(person.id);
    setDraft({
      name: person.name, position: person.position, joined: person.joined,
      background: person.background, notes: person.notes,
    });
    setDraftGroup(leadershipGroupOf(person, groupOverrides));
    setConfirmDeleteId(null);
    setError(null);
  }

  function beginAdd(group: LeadershipGroup = "Other") {
    setEditingId(NEW_ID);
    setDraft(EMPTY_DRAFT);
    setDraftGroup(group);
    setConfirmDeleteId(null);
    setError(null);
  }

  function closeEditor() {
    if (busy) return;
    setEditingId(null);
    setConfirmDeleteId(null);
    setError(null);
  }

  async function saveDraft() {
    if (busy) return;
    const name = draft.name.trim();
    if (!name) {
      setError("Name is required.");
      return;
    }
    const payload: LeadershipDraft = {
      name,
      position: draft.position.trim(),
      joined: draft.joined.trim(),
      // Preserve the exact research text when another field is edited.
      background: draft.background,
      notes: draft.notes,
    };
    setBusy(true);
    setError(null);
    try {
      if (editingId === NEW_ID) {
        const created = await createLeadership(payload);
        if (!created) {
          setError("Could not create the record. PocketBase rejected the request.");
          return;
        }
        assignGroup(created.id, draftGroup);
        onChange([...data, created]);
        setSelectedId(created.id);
      } else if (editingId) {
        const updated = await updateLeadership(editingId, payload);
        if (!updated) {
          setError("Could not save changes. PocketBase rejected the request.");
          return;
        }
        assignGroup(updated.id, draftGroup);
        onChange(data.map((person) => person.id === updated.id ? updated : person));
        setSelectedId(updated.id);
      }
      setCollapsedGroups(new Set());
      setEditingId(null);
      setConfirmDeleteId(null);
    } finally {
      setBusy(false);
    }
  }

  async function removePerson(id: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await deleteLeadership(id);
      if (!ok) {
        setError("Could not delete the record. PocketBase rejected the request.");
        return;
      }
      forgetGroup(id);
      onChange(data.filter((person) => person.id !== id));
      if (selectedId === id) setSelectedId(null);
      setEditingId(null);
      setConfirmDeleteId(null);
    } finally {
      setBusy(false);
    }
  }

  function navigatePeople(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!(event.target as HTMLElement).closest(".lead-directory")) return;
    if ((event.target as HTMLElement).closest("input, textarea, [role=combobox]")) return;
    const visibleIds = [
      ...grouped.flatMap((group) => collapsedGroups.has(group.title) ? [] : group.members.map((person) => person.id)),
    ];
    if (!visibleIds.length) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-lead-person]");
    const currentId = target?.dataset.leadPerson ?? selectedPerson?.id;
    const index = visibleIds.indexOf(currentId ?? "");
    const nextIndex = event.key === "ArrowDown"
      ? Math.min(index + 1, visibleIds.length - 1)
      : Math.max(index < 0 ? 0 : index - 1, 0);
    event.preventDefault();
    const next = personButtons.current.get(visibleIds[nextIndex]);
    next?.focus();
    next?.scrollIntoView({ block: "nearest" });
  }

  return {
    currentDay, priceBars, compensation, setSelectedId, collapsedGroups, editingId, draft, setDraft,
    draftGroup, setDraftGroup, confirmDeleteId, setConfirmDeleteId, busy, error, personButtons, grouped,
    directoryPeople, selectedPerson, selectedGroup, toggleGroup, beginEdit, beginAdd, closeEditor,
    saveDraft, removePerson, navigatePeople,
  };
}
