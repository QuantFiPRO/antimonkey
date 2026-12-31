import { useEffect, useState } from "react";
import { currentTranscriptDay } from "../../../../../../utils/features/editorial/transcripts/dates/transcriptDays";

/** Align checks to minute boundaries (ET midnight is one), and refresh after
 * sleeping/backgrounding without refetching transcripts or price history. */
export function useTranscriptDay() {
  const [day, setDay] = useState(currentTranscriptDay);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => setDay(currentTranscriptDay());
    const tick = () => {
      refresh();
      timer = setTimeout(tick, 60_000 - Date.now() % 60_000 + 25);
    };
    tick();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return day;
}
