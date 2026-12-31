import { useEffect, useRef, useState } from "react";
import type { PageData } from "../../../../../../support/pageData/contract";
import type { TranscriptRecord } from "../../../../../../support/model/types";

export function useTranscriptLoad(data: PageData, search: string) {
  const [transcripts, setTranscripts] = useState<TranscriptRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [searchReady, setSearchReady] = useState(!data.transcriptIndex);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [readerFailed, setReaderFailed] = useState<string | null>(null);
  const readerRequest = useRef<AbortController | null>(null);
  const searching = search.length >= 3;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    setReaderFailed(null);
    setSearchReady(!data.transcriptIndex);
    (data.transcriptIndex ?? data.transcripts)(controller.signal).then(records => {
      if (active) setTranscripts(records);
    }).catch(error => {
      if (active) { console.error("[Transcripts] load failed:", error); setLoadFailed(true); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [data, attempt]);

  useEffect(() => {
    if (!searching || selectedId) { setSearchLoading(false); setSearchFailed(false); return; }
    if (searchReady || loading || loadFailed) { setSearchLoading(false); return; }
    const controller = new AbortController();
    let active = true;
    setSearchLoading(true);
    setSearchFailed(false);
    data.transcripts(controller.signal).then(records => {
      if (active) { setTranscripts(records); setSearchReady(true); }
    }).catch(error => {
      if (active) { console.error("[Transcripts] search load failed:", error); setSearchFailed(true); }
    }).finally(() => { if (active) setSearchLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [data, searching, selectedId, searchReady, loading, loadFailed, searchAttempt]);

  useEffect(() => () => { readerRequest.current?.abort(); }, [data]);

  const openReader = (id: string) => {
    if (!data.transcriptById || searchReady) { setSelectedId(id); return; }
    readerRequest.current?.abort();
    const controller = new AbortController();
    readerRequest.current = controller;
    setLoading(true);
    setReaderFailed(null);
    void data.transcriptById(id, controller.signal).then(record => {
      if (controller.signal.aborted) return;
      setTranscripts(current => current.map(item => item.id === id ? record : item));
      setSelectedId(id);
    }).catch(error => {
      if (!controller.signal.aborted) { console.error("[Transcripts] reader load failed:", error); setReaderFailed(id); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
  };

  const retry = () => {
    if (readerFailed) openReader(readerFailed);
    else if (searchFailed) setSearchAttempt(value => value + 1);
    else setAttempt(value => value + 1);
  };
  return { transcripts, selectedId, setSelectedId, loading, loadFailed: loadFailed || !!readerFailed,
    searchLoading, searchFailed, retry, openReader };
}
