import { useCallback,useEffect } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { fetchDailyPrices,type DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import {
autoSyncTwitter,
fetchTwitterPosts,
fetchTwitterSnapshots,
fetchTwitterStatus,
onTwitterDone,
onTwitterProgress,
type TwitterPost,
type TwitterSnapshot,
type TwitterStatus,
} from "../../../../../desktop/api/twitter/twitter";
import type { HoverTarget } from "../posts/TwitterHoverCard";

interface UseTwitterCalendarDataOptions {
  account: "USAC_Bull" | "NYSE_UAMY";
  accountRef: React.RefObject<"USAC_Bull" | "NYSE_UAMY">;
  setPosts: React.Dispatch<React.SetStateAction<TwitterPost[]>>;
  setStatus: React.Dispatch<React.SetStateAction<TwitterStatus | null>>;
  setSnapshots: React.Dispatch<React.SetStateAction<TwitterSnapshot[]>>;
  setLoadError: React.Dispatch<React.SetStateAction<string>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setHover: React.Dispatch<React.SetStateAction<HoverTarget | null>>;
  setModalDay: React.Dispatch<React.SetStateAction<number | null>>;
  setPrices: React.Dispatch<React.SetStateAction<Map<string, DailyPrice>>>;
  refreshVersionRef: React.RefObject<number>;
  refreshVersion: number;
}

export function useTwitterCalendarData({
  account, accountRef, setPosts, setStatus, setSnapshots, setLoadError, setLoading, setHover,
  setModalDay, setPrices, refreshVersionRef, refreshVersion,
}: UseTwitterCalendarDataOptions) {
  const reload = useCallback(async () => {
    const requestedAccount = account;
    try {
      const [p, s, snaps] = await Promise.all([
        fetchTwitterPosts(requestedAccount),
        fetchTwitterStatus(requestedAccount),
        fetchTwitterSnapshots(requestedAccount).catch((e) => {
          console.error("[twitter] snapshots FAILED:", e);
          return [] as TwitterSnapshot[];
        }),
      ]);
      if (accountRef.current !== requestedAccount) return;
      setPosts(p);
      setStatus(s);
      setSnapshots(snaps);
      setLoadError("");
    } catch (e) {
      if (accountRef.current !== requestedAccount) return;
      console.error("[twitter] load FAILED:", e);
      setLoadError(String(e));
    } finally {
      if (accountRef.current === requestedAccount) setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    setLoading(true);
    setLoadError("");
    setPosts([]);
    setSnapshots([]);
    setStatus(null);
    setHover(null);
    setModalDay(null);
    void reload();
    // Stale-data auto sync: the Rust gate decides (never after an auth/billing
    // failure, never while another run holds the lease), so this costs nothing
    // when the store is fresh.
    autoSyncTwitter(account).then((s) => s && accountRef.current === account && setStatus(s), (e) => console.error("[twitter] auto sync check failed:", e));
    fetchDailyPrices("UAMY").then((rows) => {
      const map = new Map<string, DailyPrice>();
      for (const r of rows) map.set(r.date, r);
      setPrices(map);
    });
  }, [account, reload]);

  // The toolbar refresh also returns its completion summary directly. This
  // fallback reload makes the rendered rows independent of event-listener
  // timing, while the normal twitter:done listener still covers background runs.
  useEffect(() => {
    if (refreshVersionRef.current === refreshVersion) return;
    refreshVersionRef.current = refreshVersion;
    void reload();
  }, [refreshVersion, reload]);

  // Live sync feedback: progress patches the status in place, done reloads rows.
  useEffect(() => {
    let active = true;
    const unlisteners: UnlistenFn[] = [];
    const keep = (u: UnlistenFn) => {
      if (active) unlisteners.push(u);
      else u();
    };
    onTwitterProgress((progress) => {
      if (progress.account.toLowerCase() === account.toLowerCase()) setStatus((s) => (s ? { ...s, progress } : s));
    }).then(keep, console.error);
    onTwitterDone((summary) => {
      if (summary.account.toLowerCase() === account.toLowerCase()) void reload();
    }).then(keep, console.error);
    return () => {
      active = false;
      unlisteners.forEach((u) => u());
    };
  }, [account, reload]);

  return {
    reload,
  };
}
