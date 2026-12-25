// 运行时派生计算，对应 PRD 6.3。全部是纯函数，不修改输入。
import type { Branch, CardNode, CardType, Diagram, EdgeType, FieldDef, Link, Path, Project, Side } from './types';

export const OPPOSITE_SIDE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

export function isSelfLoop(link: Pick<Link, 'source' | 'target'>): boolean {
  return link.source === link.target;
}

/** F5.2：自环只能连接相邻的两条边；同边进出、对边进出都不允许。 */
export function isSelfLoopSidesValid(link: Pick<Link, 'fromSide' | 'toSide'>): boolean {
  return link.fromSide !== link.toSide && OPPOSITE_SIDE[link.fromSide] !== link.toSide;
}

export function findBranchesField(cardType: CardType | undefined): FieldDef | undefined {
  return cardType?.fields.find((field) => field.type === 'branches');
}

export function getBranches(node: CardNode, cardType: CardType | undefined): Branch[] {
  const field = findBranchesField(cardType);
  const value = field ? node.values[field.id] : undefined;
  return Array.isArray(value) ? (value as Branch[]) : [];
}

/** 判重键：起点卡 + 起点分支（没绑定时为空）+ 终点卡。 */
export function getLinkDedupeKey(link: Pick<Link, 'source' | 'sourceBranchId' | 'target'>): string {
  return JSON.stringify([link.source, link.sourceBranchId ?? '', link.target]);
}

/** 绑定了分支就取分支的连线类型，否则取连线自己的 typeId。 */
export function resolveEdgeTypeId(project: Project, diagram: Diagram, link: Link): string | undefined {
  if (link.sourceBranchId === undefined) return link.typeId;
  const source = diagram.nodes.find((node) => node.id === link.source);
  if (!source) return undefined;
  const cardType = project.cardTypes.find((type) => type.id === source.typeId);
  return getBranches(source, cardType).find((branch) => branch.id === link.sourceBranchId)?.edgeTypeId;
}

export function resolveEdgeType(project: Project, diagram: Diagram, link: Link): EdgeType | undefined {
  const typeId = resolveEdgeTypeId(project, diagram, link);
  return project.edgeTypes.find((type) => type.id === typeId);
}

/**
 * F7.4：一条连线能不能在某一步高亮。
 * - 非自环：终点在这一步，起点在上一步或这一步（同一步内部的连线）。
 * - 自环：这张卡必须同时出现在上一步和这一步，即「第二次来到这张卡」。
 */
export function isEdgeAllowedInStep(
  link: Pick<Link, 'source' | 'target'>,
  previousNodeIds: ReadonlySet<string>,
  currentNodeIds: ReadonlySet<string>,
): boolean {
  if (isSelfLoop(link)) {
    return previousNodeIds.has(link.source) && currentNodeIds.has(link.source);
  }
  return currentNodeIds.has(link.target) && (previousNodeIds.has(link.source) || currentNodeIds.has(link.source));
}

/** 第 stepIndex 步（从 0 开始）可以高亮的连线 id，按图中连线顺序。 */
export function getStepCandidateEdgeIds(diagram: Diagram, path: Path, stepIndex: number): string[] {
  const step = path.steps[stepIndex];
  if (!step) return [];
  const previousNodeIds = new Set(path.steps[stepIndex - 1]?.nodeIds ?? []);
  const currentNodeIds = new Set(step.nodeIds);
  return diagram.edges
    .filter((link) => isEdgeAllowedInStep(link, previousNodeIds, currentNodeIds))
    .map((link) => link.id);
}

export interface PathHighlight {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
}

/** 整条路径高亮：所有步骤的卡片并集和连线并集。 */
export function getPathHighlight(path: Path): PathHighlight {
  return {
    nodeIds: new Set(path.steps.flatMap((step) => step.nodeIds)),
    edgeIds: new Set(path.steps.flatMap((step) => step.edgeIds)),
  };
}

/**
 * 播放时每张卡、每条线的突出程度：
 * - current：当前这一步，最突出；
 * - walked：已经走过的步骤，次之；
 * - path：只选了路径、没在逐步播放时，整条路径都是这一档；
 * - dim：其余部分，变暗但仍能辨认。
 * 没选路径时返回空表，所有元素正常显示。
 */
export type Emphasis = 'current' | 'walked' | 'path' | 'dim';

export interface PlaybackEmphasis {
  nodes: Map<string, Emphasis>;
  edges: Map<string, Emphasis>;
}

export function getPlaybackEmphasis(diagram: Diagram, path: Path | undefined, stepIndex: number | null): PlaybackEmphasis {
  const nodes = new Map<string, Emphasis>();
  const edges = new Map<string, Emphasis>();
  if (!path) return { nodes, edges };
  for (const node of diagram.nodes) nodes.set(node.id, 'dim');
  for (const link of diagram.edges) edges.set(link.id, 'dim');

  const mark = (steps: Path['steps'], level: Emphasis) => {
    for (const step of steps) {
      step.nodeIds.forEach((id) => nodes.has(id) && nodes.set(id, level));
      step.edgeIds.forEach((id) => edges.has(id) && edges.set(id, level));
    }
  };
  if (stepIndex === null) {
    mark(path.steps, 'path');
  } else {
    // 先标已走过的，再标当前步：同一张卡两步都出现时，以当前步为准。
    mark(path.steps.slice(0, stepIndex), 'walked');
    mark(path.steps.slice(stepIndex, stepIndex + 1), 'current');
  }
  return { nodes, edges };
}

/** 只含某一步的路径，用来计算「当前这一步涉及」的条目。 */
export function getStepAsPath(path: Path, stepIndex: number): Path {
  return { ...path, steps: path.steps.slice(stepIndex, stepIndex + 1) };
}

/** 路径里直接引用某个条目的卡片 id（按图中卡片顺序），用于「定位引用它的卡片」。 */
export function getItemReferrers(project: Project, diagram: Diagram, path: Path, tableId: string, itemId: string): string[] {
  const pathNodeIds = getPathHighlight(path).nodeIds;
  return diagram.nodes
    .filter((node) => pathNodeIds.has(node.id) && getNodeRefItemIds(project, diagram, node.id, tableId).includes(itemId))
    .map((node) => node.id);
}

export interface TableHighlight {
  /** 被路径上的卡片直接引用的条目。 */
  litItemIds: Set<string>;
  /** 只因下面有子项被点亮而提示「下含相关项」的上级条目，不计数。 */
  ancestorItemIds: Set<string>;
  /** F8.3：当前表里被整条路径直接引用的不同条目数。 */
  count: number;
}

/** F8.2–F8.4：路径点亮某张表的哪些条目。卡面隐藏的引用字段也参与；失效引用不计。 */
export function getTableHighlight(project: Project, diagram: Diagram, path: Path, tableId: string): TableHighlight {
  const table = project.tables.find((t) => t.id === tableId);
  const itemsById = new Map((table?.items ?? []).map((item) => [item.id, item]));
  const litItemIds = new Set<string>();
  for (const nodeId of getPathHighlight(path).nodeIds) {
    for (const itemId of getNodeRefItemIds(project, diagram, nodeId, tableId)) {
      if (itemsById.has(itemId)) litItemIds.add(itemId);
    }
  }

  const ancestorItemIds = new Set<string>();
  for (const itemId of litItemIds) {
    const visited = new Set<string>([itemId]);
    let parentId = itemsById.get(itemId)?.parentId;
    // visited 防止上级关系成环时死循环；成环本身由 validate 报硬错误。
    while (parentId && itemsById.has(parentId) && !visited.has(parentId)) {
      visited.add(parentId);
      if (!litItemIds.has(parentId)) ancestorItemIds.add(parentId);
      parentId = itemsById.get(parentId)?.parentId;
    }
  }
  return { litItemIds, ancestorItemIds, count: litItemIds.size };
}

/** 一张卡所有指向 tableId 的引用字段里的条目 id（含卡面不显示的字段）。 */
export function getNodeRefItemIds(project: Project, diagram: Diagram, nodeId: string, tableId: string): string[] {
  const node = diagram.nodes.find((n) => n.id === nodeId);
  const cardType = project.cardTypes.find((type) => type.id === node?.typeId);
  if (!node || !cardType) return [];
  return cardType.fields.flatMap((field) => {
    if (field.type !== 'ref' || field.tableId !== tableId) return [];
    const value = node.values[field.id];
    return Array.isArray(value) ? (value as string[]) : [];
  });
}
