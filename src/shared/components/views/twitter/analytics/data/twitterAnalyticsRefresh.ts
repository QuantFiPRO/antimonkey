import { useEffect } from "react";
import { fetchTwitterStatus,importTwitterDeltas,type TwitterStatus } from "../../../../../../desktop/api/twitter/twitter";

interface UseTwitterAnalyticsActionsOptions {
  toastTimerRef: React.RefObject<number | null>;
  setToast: React.Dispatch<React.SetStateAction<{ message: string; error: boolean; } | null>>;
  setImporting: React.Dispatch<React.SetStateAction<boolean>>;
  account: "USAC_Bull" | "NYSE_UAMY";
  onStatus: (s: TwitterStatus) => void;
  onReload: () => Promise<void>;
}

export function useTwitterAnalyticsActions({
  toastTimerRef, setToast, setImporting, account, onStatus, onReload,
}: UseTwitterAnalyticsActionsOptions) {
  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const showToast = (message: string, error = false) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, error });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  };

  const pullDeltas = async () => {
    setImporting(true);
    try {
      const s = await importTwitterDeltas(account);
      showToast(
        s.errors.length > 0
          ? "Refresh failed. Existing posts are unchanged."
          : `Imported ${s.files_imported} new delta${s.files_imported === 1 ? "" : "s"}, ${s.posts_new} new post${s.posts_new === 1 ? "" : "s"}.`,
        s.errors.length > 0,
      );
      onStatus(await fetchTwitterStatus(account));
      await onReload();
    } catch (e) {
      showToast(String(e), true);
    } finally {
      setImporting(false);
    }
  };

  return {
    showToast, pullDeltas,
  };
}
