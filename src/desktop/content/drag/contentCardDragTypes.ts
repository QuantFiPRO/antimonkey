import type { ContentIdea } from "../../../shared/support/model/types";
import type { DragState } from "../board/contentBoardTypes";

export interface UseContentCardDragOptions {
  pendingMutationCount: React.RefObject<number>;
  canReorderRef: React.RefObject<boolean>;
  suppressClick: React.RefObject<boolean>;
  selectedRef: React.RefObject<ReadonlySet<string>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  handleGroupPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  dragRef: React.RefObject<DragState | null>;
  settleTimer: React.RefObject<number>;
  explodeAtTrash: () => void;
  setDrag: React.Dispatch<React.SetStateAction<DragState | null>>;
  cancelBoardDrag: React.RefObject<(() => void) | null>;
  ideasRef: React.RefObject<ContentIdea[]>;
  gridRef: React.RefObject<HTMLDivElement | null>;
  trashRef: React.RefObject<HTMLDivElement | null>;
  lastTrashRect: React.RefObject<DOMRect | null>;
  trackStep: () => number;
  applyIdeas: (next: ContentIdea[]) => void;
  pageRef: React.RefObject<HTMLDivElement | null>;
  cleanupBoardDrag: React.RefObject<(() => void) | null>;
  handleDelete: (id: string) => void;
  setDroppedId: React.Dispatch<React.SetStateAction<string | null>>;
  offerLayoutUndo: (snapshot: ContentIdea[]) => void;
  persistOrder: () => void;
  cardRefs: React.RefObject<Map<string, HTMLDivElement>>;
  landImpact: (id: string) => void;
}
