export const EVENT_CARD_MAX_WIDTH = 252;

export interface EventCardWidthLimits {
  min: number;
  max: number;
  edgeInset: number;
}

export function eventCardWidthLimits(
  boardWidth: number,
  spacing: number,
  perRow: number,
  pad: number,
): EventCardWidthLimits {
  const edgeInset = Math.min(4, Math.max(0, boardWidth / 2));
  const boardCap = Math.max(0, boardWidth - 2 * edgeInset);
  const edgeAnchorCap = perRow > 1 ? Math.max(0, 2 * (pad - edgeInset)) : Number.POSITIVE_INFINITY;
  const sameLevelCap = perRow > 3 ? Math.max(0, 3 * spacing - 8) : Number.POSITIVE_INFINITY;
  const adjacentStemCap = perRow > 1 ? Math.max(0, 2 * spacing - 10) : Number.POSITIVE_INFINITY;
  const max = Math.min(EVENT_CARD_MAX_WIDTH, boardCap, edgeAnchorCap, sameLevelCap, adjacentStemCap);
  return { min: Math.min(92, max), max, edgeInset };
}

export function estimateEventCardWidth(title: string, maxWidth = EVENT_CARD_MAX_WIDTH): number {
  const max = Math.max(0, Math.min(EVENT_CARD_MAX_WIDTH, maxWidth));
  const min = Math.min(92, max);
  return Math.max(min, Math.min(max, Math.ceil(title.length * 5.85 + 20)));
}

export interface EventCardPlacement {
  row: number;
  level: number;
  anchorX: number;
  width: number;
}

export function placeEventCardOffsets(
  cards: readonly EventCardPlacement[],
  boardWidth: number,
  edgeInset: number,
  gap = 8,
): number[] {
  const offsets = Array<number>(cards.length).fill(0);
  const groups = new Map<string, Array<{ card: EventCardPlacement; index: number }>>();

  cards.forEach((card, index) => {
    const key = `${card.row}:${card.level}`;
    const group = groups.get(key) ?? [];
    group.push({ card, index });
    groups.set(key, group);
  });

  for (const group of groups.values()) {
    group.sort((a, b) => a.card.anchorX - b.card.anchorX);
    const lower = group.map(({ card }) => edgeInset + card.width / 2);
    const upper = group.map(({ card }) => boardWidth - edgeInset - card.width / 2);
    const centers = group.map(({ card }, index) => Math.max(lower[index], Math.min(upper[index], card.anchorX)));

    for (let index = 1; index < group.length; index++) {
      const separation = group[index - 1].card.width / 2 + gap + group[index].card.width / 2;
      centers[index] = Math.max(centers[index], centers[index - 1] + separation);
    }

    for (let index = group.length - 1; index >= 0; index--) {
      centers[index] = Math.min(centers[index], upper[index]);
      if (index < group.length - 1) {
        const separation = group[index].card.width / 2 + gap + group[index + 1].card.width / 2;
        centers[index] = Math.min(centers[index], centers[index + 1] - separation);
      }
    }

    for (let index = 0; index < group.length; index++) {
      centers[index] = Math.max(centers[index], lower[index]);
      if (index > 0) {
        const separation = group[index - 1].card.width / 2 + gap + group[index].card.width / 2;
        centers[index] = Math.max(centers[index], centers[index - 1] + separation);
      }
      offsets[group[index].index] = centers[index] - group[index].card.anchorX;
    }
  }

  return offsets;
}
