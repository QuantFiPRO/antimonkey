import type { ContentIdea } from "../../../shared/support/model/types";

// floating copy of the card that follows the pointer while dragging
export interface DragState {
  id: string;
  idea: ContentIdea; // snapshot for the clone — outlives the grid card when trashed
  w: number;
  h: number;
  x: number;
  y: number;
  settling: boolean;
  overTrash?: boolean;
  trashing?: boolean;
  tilt?: number; // velocity lean, degrees; zeroed on settle so the transition rights the card
}
