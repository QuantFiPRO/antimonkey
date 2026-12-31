import type { ReactNode } from "react";
export type AnnotationIconName = "text" | "line" | "shapes" | "rectangle" | "ellipse" | "spotlight" | "curve" | "horizontal" | "undo" | "redo" | "trash" | "copy" | "lock" | "unlock" | "more" | "close" | "edit" | "bold" | "front" | "back" | "check";
const paths: Record<AnnotationIconName, ReactNode> = {
  text: <><path d="M5 5h14M12 5v14M8 19h8M5 5v3M19 5v3" /></>,
  line: <><path d="m5 19 14-14"/><rect x="3" y="17" width="4" height="4"/><rect x="17" y="3" width="4" height="4"/></>,
  shapes: <><rect x="3" y="3" width="11" height="11"/><circle cx="15.5" cy="15.5" r="5.5"/></>,
  rectangle: <rect x="3" y="5" width="18" height="14"/>,
  ellipse: <ellipse cx="12" cy="12" rx="9" ry="7"/>,
  spotlight: <><circle cx="12" cy="12" r="6"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1"/></>,
  curve: <><path d="M3 18Q12-6 21 18"/><rect x="1.5" y="16.5" width="3" height="3"/><rect x="19.5" y="16.5" width="3" height="3"/></>,
  horizontal: <><path d="M3 12h18M7 8v8"/><path d="M17 8v8" opacity=".4"/></>,
  undo: <><path d="M4 10h10a6 6 0 0 1 0 12" transform="translate(0 -3)"/><path d="m8 3-4 4 4 4"/></>,
  redo: <><path d="M20 7H10a6 6 0 0 0 0 12M16 3l4 4-4 4"/></>,
  trash: <><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/></>,
  copy: <><rect x="8" y="8" width="12" height="13"/><path d="M16 8V3H3v13h5"/></>,
  lock: <><rect x="5" y="10" width="14" height="11"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3"/></>,
  unlock: <><rect x="5" y="10" width="14" height="11"/><path d="M8 10V6a4 4 0 0 1 8 0M12 14v3"/></>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  edit: <><path d="m4 16 12-12 4 4L8 20H4v-4ZM13 7l4 4"/></>,
  bold: <><path d="M6 4h7a4 4 0 0 1 0 8H6V4ZM6 12h8a4 4 0 0 1 0 8H6v-8Z"/></>,
  front: <><rect x="8" y="3" width="13" height="13"/><path d="M8 8H3v13h13v-5"/></>,
  back: <><rect x="3" y="8" width="13" height="13"/><path d="M8 8V3h13v13h-5"/></>,
  check: <path d="m4 12 5 5L20 6"/>,
};
export function AnnotationIcon({ name }: { name: AnnotationIconName }) {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
