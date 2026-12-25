import { describe, expect, it } from 'vitest';
import { getViewBounds } from './viewFit';

const VIEW = { x: 0, y: 0, width: 1000, height: 600 };

describe('视角定位范围', () => {
  it('卡片都在矩形内时就是保存的矩形', () => {
    expect(getViewBounds(VIEW, [{ x: 100, y: 100, width: 400, height: 200 }])).toEqual(VIEW);
  });

  it('左上角在矩形内、但卡片变高超出下边时，扩大到卡片底部', () => {
    expect(getViewBounds(VIEW, [{ x: 600, y: 500, width: 400, height: 300 }])).toEqual({ x: 0, y: 0, width: 1000, height: 800 });
  });

  it('左上角不在矩形内的卡片不参与', () => {
    expect(getViewBounds(VIEW, [{ x: 1200, y: 100, width: 400, height: 200 }])).toEqual(VIEW);
  });
});
