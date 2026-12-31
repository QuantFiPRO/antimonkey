import { createContext, useContext } from "react";

/** The sun shadow is static: anything that changes what casts it calls this refresh. */
export const ShadowContext = createContext<() => void>(() => undefined);
export function useShadowRefresh() { return useContext(ShadowContext); }
