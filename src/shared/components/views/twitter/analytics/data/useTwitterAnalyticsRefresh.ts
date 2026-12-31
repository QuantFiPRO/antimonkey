import { useRef,useState } from "react";

interface UseTwitterAnalyticsRefreshOptions {

}

export function useTwitterAnalyticsRefresh({

}: UseTwitterAnalyticsRefreshOptions) {
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  return {
    importing, setImporting, toast, setToast, toastTimerRef,
  };
}
