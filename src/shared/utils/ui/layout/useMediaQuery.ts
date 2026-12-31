import { useLayoutEffect, useState } from "react";

/** Keep responsive interactions in sync when the viewport crosses a breakpoint. */
export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(typeof window !== "undefined" && window.matchMedia(query).matches);
  useLayoutEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}
