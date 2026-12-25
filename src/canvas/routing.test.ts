import { describe, expect, it } from 'vitest';
import type { Side } from '../model/types';
import { getSelfLoopPoints, SELF_LOOP_GAP, toRoundedPath, type Point } from './routing';

const CARD = { x: 100, y: 100, width: 400, height: 240 };

function anchor(side: Side): Point {
  const midX = CARD.x + CARD.width / 2;
  const midY = CARD.y + CARD.height / 2;
  return {
    top: { x: midX, y: CARD.y },
    right: { x: CARD.x + CARD.width, y: midY },
    bottom: { x: midX, y: CARD.y + CARD.height },
    left: { x: CARD.x, y: midY },
  }[side];
}

/** 线段是否穿进卡片内部（贴边不算）。 */
function crossesCard(a: Point, b: Point): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return minX < CARD.x + CARD.width && maxX > CARD.x && minY < CARD.y + CARD.height && maxY > CARD.y;
}

const ADJACENT: [Side, Side][] = [
  ['top', 'left'], ['top', 'right'], ['right', 'top'], ['right', 'bottom'],
  ['bottom', 'right'], ['bottom', 'left'], ['left', 'bottom'], ['left', 'top'],
];

describe('自环走线', () => {
  it.each(ADJACENT)('%s → %s：正交折线，不穿过本卡，两端离卡边 %#', (fromSide, toSide) => {
    const points = getSelfLoopPoints(anchor(fromSide), fromSide, anchor(toSide), toSide);
    expect(points).toHaveLength(5);
    expect(points[0]).toEqual(anchor(fromSide));
    expect(points[4]).toEqual(anchor(toSide));
    for (let i = 0; i < points.length - 1; i += 1) {
      const [a, b] = [points[i], points[i + 1]];
      expect(a.x === b.x || a.y === b.y, `第 ${i + 1} 段不是水平或垂直`).toBe(true);
      expect(crossesCard(a, b), `第 ${i + 1} 段穿过了卡片`).toBe(false);
    }
    expect(Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)).toBe(SELF_LOOP_GAP);
    expect(Math.hypot(points[4].x - points[3].x, points[4].y - points[3].y)).toBe(SELF_LOOP_GAP);
  });

  it('同边或对边抛出错误', () => {
    expect(() => getSelfLoopPoints(anchor('top'), 'top', anchor('top'), 'top')).toThrow('相邻');
    expect(() => getSelfLoopPoints(anchor('left'), 'left', anchor('right'), 'right')).toThrow('相邻');
  });
});

describe('圆角路径', () => {
  it('起点、终点不变，每个拐角换成二次曲线', () => {
    const d = toRoundedPath([{ x: 0, y: 0 }, { x: 0, y: -36 }, { x: -100, y: -36 }, { x: -100, y: 50 }, { x: -64, y: 50 }]);
    expect(d.startsWith('M0 0')).toBe(true);
    expect(d.endsWith('L-64 50')).toBe(true);
    expect(d.match(/Q/g)).toHaveLength(3);
  });
});
