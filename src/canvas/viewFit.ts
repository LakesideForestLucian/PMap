export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * F5.5：视角定位的范围 = 保存的矩形 ∪ 左上角落在矩形内的卡片的实际完整范围。
 * 字体回退让卡片变高时，卡片不会被截断。
 */
export function getViewBounds(view: Rect, cards: Rect[]): Rect {
  let minX = view.x;
  let minY = view.y;
  let maxX = view.x + view.width;
  let maxY = view.y + view.height;
  for (const card of cards) {
    const isInside = card.x >= view.x && card.x <= view.x + view.width && card.y >= view.y && card.y <= view.y + view.height;
    if (!isInside) continue;
    minX = Math.min(minX, card.x);
    minY = Math.min(minY, card.y);
    maxX = Math.max(maxX, card.x + card.width);
    maxY = Math.max(maxY, card.y + card.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
