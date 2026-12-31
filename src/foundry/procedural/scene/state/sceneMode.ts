import type { FoundrySelection } from "../../terrain/layout/layout";

export type FoundrySceneMode = "blender" | "procedural" | "plan";
/** Explicit development rollback; no persistent setting silently hides V12. */
export function initialSceneMode(search: string): "blender" | "procedural" {
  return new URLSearchParams(search).get("foundry") === "procedural" ? "procedural" : "blender";
}
/** Same building closes, another replaces, empty ground clears. */
export function toggleInspection(previous: FoundrySelection, next: FoundrySelection): FoundrySelection {
  const sameObject = previous?.kind === "zone" && next?.kind === "zone" ? previous.objectId === next.objectId : true;
  return previous?.kind === next?.kind && previous?.id === next?.id && sameObject ? null : next;
}
