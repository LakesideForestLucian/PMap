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
