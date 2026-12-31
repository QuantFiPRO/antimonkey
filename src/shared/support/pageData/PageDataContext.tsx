import { createContext, useContext, type ReactNode } from "react";
import type { PageData } from "./contract";

const PageDataContext = createContext<PageData | null>(null);

/** Each entry point mounts exactly one: desktop or web. */
export function PageDataProvider({ value, children }: { value: PageData; children: ReactNode }) {
  return <PageDataContext.Provider value={value}>{children}</PageDataContext.Provider>;
}

export function usePageData(): PageData {
  const value = useContext(PageDataContext);
  if (!value) throw new Error("usePageData() needs a <PageDataProvider> above it.");
  return value;
}
