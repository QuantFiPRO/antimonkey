import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SlotContext = createContext<{ target: HTMLDivElement | null; setTarget: (target: HTMLDivElement | null) => void } | null>(null);

export function SidebarDropProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return <SlotContext.Provider value={{ target, setTarget }}>{children}</SlotContext.Provider>;
}

export function SidebarDropSlot() {
  return <div className="sidebar-drop-slot" ref={useContext(SlotContext)?.setTarget} />;
}

export function SidebarDropPortal({ children }: { children: ReactNode }) {
  const target = useContext(SlotContext)?.target;
  return target ? createPortal(children, target) : null;
}
