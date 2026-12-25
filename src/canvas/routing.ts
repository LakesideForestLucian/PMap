// 连线走线的几何计算，不依赖 React，方便单独测试。
import { getSmoothStepPath, Position } from '@xyflow/react';
import { OPPOSITE_SIDE } from '../model/derive';
import type { Side } from '../model/types';

export interface Point {
  x: number;
  y: number;
}

/** 自环离开卡边的距离。 */
export const SELF_LOOP_GAP = 36;
const CORNER_RADIUS = 12;

const OUTWARD: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

export const SIDE_POSITION: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};

function isVertical(side: Side): boolean {
  return side === 'top' || side === 'bottom';
}

/**
 * 自环的折线顶点：起点 → 沿起点边向外 → 绕过卡角 → 终点边外侧 → 终点。
 * 只支持相邻两边（PRD F5.2）；同边、对边的自环在校验时已经拒绝。
 */
export function getSelfLoopPoints(source: Point, fromSide: Side, target: Point, toSide: Side, gap = SELF_LOOP_GAP): Point[] {
  if (fromSide === toSide || OPPOSITE_SIDE[fromSide] === toSide) {
    throw new Error(`自环只能连接相邻的两条边，收到 ${fromSide} → ${toSide}`);
  }
  const out = { x: source.x + OUTWARD[fromSide].x * gap, y: source.y + OUTWARD[fromSide].y * gap };
  const into = { x: target.x + OUTWARD[toSide].x * gap, y: target.y + OUTWARD[toSide].y * gap };
  const corner = isVertical(fromSide) ? { x: into.x, y: out.y } : { x: out.x, y: into.y };
  return [source, out, corner, into, target];
}

/** 把正交折线转成 SVG 路径，拐角处用圆角。 */
export function toRoundedPath(points: Point[], radius = CORNER_RADIUS): string {
  const [first, ...rest] = points;
  let d = `M${first.x} ${first.y}`;
  rest.forEach((point, index) => {
    const next = rest[index + 1];
    if (!next) {
      d += ` L${point.x} ${point.y}`;
      return;
    }
    const previous = points[index];
    const r = Math.min(radius, distance(previous, point) / 2, distance(point, next) / 2);
    const before = moveToward(point, previous, r);
    const after = moveToward(point, next, r);
    d += ` L${before.x} ${before.y} Q${point.x} ${point.y} ${after.x} ${after.y}`;
  });
  return d;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function moveToward(from: Point, to: Point, length: number): Point {
  const total = distance(from, to);
  if (total === 0) return from;
  return { x: from.x + ((to.x - from.x) / total) * length, y: from.y + ((to.y - from.y) / total) * length };
}

export interface EdgeGeometry {
  path: string;
  labelX: number;
  labelY: number;
}

interface RouteInput {
  source: Point;
  target: Point;
  fromSide: Side;
  toSide: Side;
  isSelfLoop: boolean;
  via?: Point;
}

export function getEdgeGeometry({ source, target, fromSide, toSide, isSelfLoop, via }: RouteInput): EdgeGeometry {
  if (isSelfLoop) {
    const points = getSelfLoopPoints(source, fromSide, target, toSide);
    return { path: toRoundedPath(points), labelX: points[2].x, labelY: points[2].y };
  }
  const options = {
    sourceX: source.x,
    sourceY: source.y,
    targetX: target.x,
    targetY: target.y,
    sourcePosition: SIDE_POSITION[fromSide],
    targetPosition: SIDE_POSITION[toSide],
    borderRadius: 25,
    offset: 14,
  };
  if (!via) {
    const [path, labelX, labelY] = getSmoothStepPath(options);
    return { path, labelX, labelY };
  }
  // 有途经点时分两段走线：起点 → 途经点 → 终点，途经点处沿主方向穿过。
  const isHorizontal = Math.abs(target.x - source.x) >= Math.abs(target.y - source.y);
  const forward: Side = isHorizontal ? (target.x >= source.x ? 'right' : 'left') : target.y >= source.y ? 'bottom' : 'top';
  const [first] = getSmoothStepPath({ ...options, targetX: via.x, targetY: via.y, targetPosition: SIDE_POSITION[OPPOSITE_SIDE[forward]] });
  const [second] = getSmoothStepPath({ ...options, sourceX: via.x, sourceY: via.y, sourcePosition: SIDE_POSITION[forward] });
  return { path: first + second.slice(second.indexOf('L')), labelX: via.x, labelY: via.y };
}
