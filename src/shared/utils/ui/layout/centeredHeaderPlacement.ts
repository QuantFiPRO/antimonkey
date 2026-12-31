/**
 * Shared measured anchor for the Calendar month/year and the Antimony title:
 * the title's center over the content's center, in the toolbar's coordinates,
 * kept 12px clear of the toolbar's left group and, when given, its right group.
 */
export function centeredHeaderPlacement(
  content: { left: number; width: number },
  toolbar: { left: number; width: number },
  titleWidth: number,
  leftWidth: number,
  rightWidth = 0,
): { navCenter: number; navRight: number } {
  const anchor = content.left + content.width / 2 - toolbar.left;
  const rightLimit = toolbar.width - titleWidth / 2 - (rightWidth > 0 ? rightWidth + 12 : 0);
  const center = Math.min(Math.max(anchor, leftWidth + 12 + titleWidth / 2), rightLimit);
  return { navCenter: Math.round(center), navRight: Math.round(center + titleWidth / 2) };
}
