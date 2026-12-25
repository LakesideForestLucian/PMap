// 编辑操作和联动，对应 PRD 6.5。
// 每个操作都不修改传入的项目：先深拷贝，在副本上改。被拦下或有未解决的冲突时，返回的就是原对象本身。
import { findBranchesField, getBranches, getLinkDedupeKey } from './derive';
import type { CardNode, Diagram, FieldDef, Link, Path, Project } from './types';

export interface StepRef {
  diagramId: string;
  pathId: string;
  pathName: string;
  stepId: string;
  /** 从 1 开始，给作者看的步号。 */
  stepNumber: number;
}

/** 解绑后「同起点、无分支、同终点」的重复连线，需要作者选保留哪一条。 */
export interface LinkConflict {
  key: string;
  diagramId: string;
  linkIds: string[];
  references: { linkId: string; steps: StepRef[] }[];
}

export interface Impact {
  removedNodeIds: string[];
  removedEdgeIds: string[];
  unboundEdgeIds: string[];
  /** 内容被改动、仍然保留的步骤（操作前的步号）。 */
  changedSteps: StepRef[];
  /** 因为没有卡片而被删除的步骤（操作前的步号）。 */
  removedSteps: StepRef[];
  /** 需要作者重新确认连线的步骤（操作后的步号，F7.8）。 */
  reviewSteps: StepRef[];
  clearedValues: { diagramId: string; nodeId: string; fieldId: string }[];
  /** 引用了被删条目的卡片等，供确认框显示「影响 N 张卡片」。 */
  affectedNodeIds: string[];
  conflicts: LinkConflict[];
  /** 不能执行的原因，比如连线类型仍在使用。 */
  blockers: string[];
}

export interface OpResult {
  status: 'applied' | 'aborted';
  project: Project;
  impact: Impact;
}

export interface UnbindOptions {
  /** 冲突 key → 保留的连线 id；同组其余连线会被删除。 */
  keep?: Record<string, string>;
}

function emptyImpact(): Impact {
  return {
    removedNodeIds: [],
    removedEdgeIds: [],
    unboundEdgeIds: [],
    changedSteps: [],
    removedSteps: [],
    reviewSteps: [],
    clearedValues: [],
    affectedNodeIds: [],
    conflicts: [],
    blockers: [],
  };
}

function aborted(project: Project, impact: Impact): OpResult {
  return { status: 'aborted', project, impact };
}

function findDiagram(project: Project, diagramId: string): Diagram {
  const diagram = project.diagrams.find((d) => d.id === diagramId);
  if (!diagram) throw new Error(`图 ${diagramId} 不存在`);
  return diagram;
}

function findNode(diagram: Diagram, nodeId: string): CardNode {
  const node = diagram.nodes.find((n) => n.id === nodeId);
  if (!node) throw new Error(`图『${diagram.name}』里没有卡片 ${nodeId}`);
  return node;
}

function stepRef(diagram: Diagram, path: Path, index: number): StepRef {
  return { diagramId: diagram.id, pathId: path.id, pathName: path.name, stepId: path.steps[index].id, stepNumber: index + 1 };
}

// ---------- ID ----------

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 短随机 ID，保证不和 taken 里的重复。taken 由调用方按 PRD 6.4 的唯一范围提供。 */
export function createId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const id = `${prefix}-${Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('')}`;
    if (!used.has(id)) return id;
  }
}

// ---------- 路径步骤 ----------

/**
 * 从图中所有路径里移除指定的卡片和连线。步骤没有卡片了就删除。
 * 复核规则（F7.8）：一步能高亮哪些连线取决于这一步和上一步的卡片（F7.4），所以
 * - 这一步的卡片或连线变了：这一步要复核；
 * - 这一步的卡片变了，或这一步被删除：下一步也要复核。
 */
function removeFromPaths(diagram: Diagram, nodeIds: ReadonlySet<string>, edgeIds: ReadonlySet<string>, impact: Impact): void {
  for (const path of diagram.paths) {
    const kept: { step: Path['steps'][number]; needsReview: boolean }[] = [];
    let isNextReview = false;
    path.steps.forEach((step, index) => {
      const nextNodeIds = step.nodeIds.filter((id) => !nodeIds.has(id));
      const nextEdgeIds = step.edgeIds.filter((id) => !edgeIds.has(id));
      const isNodesChanged = nextNodeIds.length !== step.nodeIds.length;
      const isChanged = isNodesChanged || nextEdgeIds.length !== step.edgeIds.length;
      if (nextNodeIds.length === 0) {
        impact.removedSteps.push(stepRef(diagram, path, index));
        isNextReview = true;
        return;
      }
      if (isChanged) impact.changedSteps.push(stepRef(diagram, path, index));
      kept.push({ step: { ...step, nodeIds: nextNodeIds, edgeIds: nextEdgeIds }, needsReview: isChanged || isNextReview });
      isNextReview = isNodesChanged;
    });
    path.steps = kept.map((entry) => entry.step);
    kept.forEach((entry, index) => {
      if (entry.needsReview) impact.reviewSteps.push(stepRef(diagram, path, index));
    });
  }
}

function findStepsUsingEdge(diagram: Diagram, edgeId: string): StepRef[] {
  return diagram.paths.flatMap((path) =>
    path.steps.flatMap((step, index) => (step.edgeIds.includes(edgeId) ? [stepRef(diagram, path, index)] : [])),
  );
}

function removeEdges(diagram: Diagram, edgeIds: ReadonlySet<string>, impact: Impact): void {
  if (edgeIds.size === 0) return;
  diagram.edges = diagram.edges.filter((link) => !edgeIds.has(link.id));
  impact.removedEdgeIds.push(...edgeIds);
  removeFromPaths(diagram, new Set(), edgeIds, impact);
}

// ---------- 解绑和重复检查 ----------

/**
 * 把 unbind 里的连线改为不绑定分支，typeId 取给定的连线类型（删分支时就是分支当时的类型，颜色不变）。
 * 先检查解绑后会不会出现重复连线：有冲突且 keep 里没选，返回冲突列表，不做任何修改。
 */
function applyUnbind(diagram: Diagram, unbind: ReadonlyMap<string, string>, options: UnbindOptions, impact: Impact): LinkConflict[] {
  const groups = new Map<string, Link[]>();
  for (const link of diagram.edges) {
    const key = `${diagram.id}:${getLinkDedupeKey(unbind.has(link.id) ? { ...link, sourceBranchId: undefined } : link)}`;
    groups.set(key, [...(groups.get(key) ?? []), link]);
  }
  const unresolved: LinkConflict[] = [];
  const losers = new Set<string>();
  for (const [key, links] of groups) {
    if (links.length < 2 || !links.some((link) => unbind.has(link.id))) continue;
    const keepId = options.keep?.[key];
    if (keepId && links.some((link) => link.id === keepId)) {
      links.filter((link) => link.id !== keepId).forEach((link) => losers.add(link.id));
      continue;
    }
    unresolved.push({
      key,
      diagramId: diagram.id,
      linkIds: links.map((link) => link.id),
      references: links.map((link) => ({ linkId: link.id, steps: findStepsUsingEdge(diagram, link.id) })),
    });
  }
  if (unresolved.length > 0) return unresolved;

  for (const link of diagram.edges) {
    const typeId = unbind.get(link.id);
    if (typeId === undefined || losers.has(link.id)) continue;
    delete link.sourceBranchId;
    link.typeId = typeId;
    impact.unboundEdgeIds.push(link.id);
  }
  removeEdges(diagram, losers, impact);
  return [];
}

/** 某张卡上绑定到指定分支的连线 → 解绑后的连线类型。 */
function collectBranchLinks(project: Project, diagram: Diagram, node: CardNode, branchIds?: ReadonlySet<string>): Map<string, string> {
  const cardType = project.cardTypes.find((type) => type.id === node.typeId);
  const branches = getBranches(node, cardType).filter((branch) => !branchIds || branchIds.has(branch.id));
  const result = new Map<string, string>();
  for (const link of diagram.edges) {
    const branch = branches.find((b) => link.source === node.id && b.id === link.sourceBranchId);
    if (branch) result.set(link.id, branch.edgeTypeId);
  }
  return result;
}

/** 对多张图分别解绑；任何一张图有未解决的冲突，整个操作中止。 */
function unbindAcrossDiagrams(next: Project, plans: Map<string, Map<string, string>>, options: UnbindOptions, impact: Impact): boolean {
  const conflicts: LinkConflict[] = [];
  for (const [diagramId, unbind] of plans) {
    if (unbind.size > 0) conflicts.push(...applyUnbind(findDiagram(next, diagramId), unbind, options, impact));
  }
  impact.conflicts.push(...conflicts);
  return conflicts.length === 0;
}

// ---------- 卡片、连线、分支 ----------

export function deleteNode(project: Project, diagramId: string, nodeId: string): OpResult {
  const next = structuredClone(project);
  const diagram = findDiagram(next, diagramId);
  findNode(diagram, nodeId);
  const impact = emptyImpact();
  const edgeIds = new Set(diagram.edges.filter((l) => l.source === nodeId || l.target === nodeId).map((l) => l.id));
  diagram.nodes = diagram.nodes.filter((node) => node.id !== nodeId);
  diagram.edges = diagram.edges.filter((link) => !edgeIds.has(link.id));
  impact.removedNodeIds.push(nodeId);
  impact.removedEdgeIds.push(...edgeIds);
  removeFromPaths(diagram, new Set([nodeId]), edgeIds, impact);
  return { status: 'applied', project: next, impact };
}

export function deleteEdge(project: Project, diagramId: string, edgeId: string): OpResult {
  const next = structuredClone(project);
  const diagram = findDiagram(next, diagramId);
  if (!diagram.edges.some((link) => link.id === edgeId)) throw new Error(`图『${diagram.name}』里没有连线 ${edgeId}`);
  const impact = emptyImpact();
  removeEdges(diagram, new Set([edgeId]), impact);
  return { status: 'applied', project: next, impact };
}

export function deleteBranch(project: Project, diagramId: string, nodeId: string, branchId: string, options: UnbindOptions = {}): OpResult {
  const next = structuredClone(project);
  const diagram = findDiagram(next, diagramId);
  const node = findNode(diagram, nodeId);
  const field = findBranchesField(next.cardTypes.find((type) => type.id === node.typeId));
  const branches = field ? node.values[field.id] : undefined;
  if (!field || !Array.isArray(branches) || !(branches as { id: string }[]).some((b) => b.id === branchId)) {
    throw new Error(`卡片 ${nodeId} 上没有分支 ${branchId}`);
  }
  const impact = emptyImpact();
  const plan = new Map([[diagramId, collectBranchLinks(next, diagram, node, new Set([branchId]))]]);
  if (!unbindAcrossDiagrams(next, plan, options, impact)) return aborted(project, impact);
  node.values[field.id] = (branches as { id: string }[]).filter((b) => b.id !== branchId) as typeof node.values[string];
  return { status: 'applied', project: next, impact };
}

/** 手动把连线改成不绑定分支，并指定连线类型。 */
export function unbindLink(project: Project, diagramId: string, linkId: string, typeId: string, options: UnbindOptions = {}): OpResult {
  const next = structuredClone(project);
  const diagram = findDiagram(next, diagramId);
  const link = diagram.edges.find((l) => l.id === linkId);
  if (!link || link.sourceBranchId === undefined) throw new Error(`连线 ${linkId} 不存在或没有绑定分支`);
  if (!next.edgeTypes.some((type) => type.id === typeId)) throw new Error(`连线类型 ${typeId} 不存在`);
  const impact = emptyImpact();
  if (!unbindAcrossDiagrams(next, new Map([[diagramId, new Map([[linkId, typeId]])]]), options, impact)) {
    return aborted(project, impact);
  }
  return { status: 'applied', project: next, impact };
}

// ---------- 字段和卡型 ----------

/** 所有图里属于某卡型的卡片上，指定分支字段的全部分支连线。 */
function planBranchFieldUnbind(next: Project, cardTypeId: string): Map<string, Map<string, string>> {
  const plans = new Map<string, Map<string, string>>();
  for (const diagram of next.diagrams) {
    const unbind = new Map<string, string>();
    for (const node of diagram.nodes.filter((n) => n.typeId === cardTypeId)) {
      collectBranchLinks(next, diagram, node).forEach((typeId, linkId) => unbind.set(linkId, typeId));
    }
    plans.set(diagram.id, unbind);
  }
  return plans;
}

function clearFieldValues(next: Project, cardTypeId: string, fieldId: string, impact: Impact): void {
  for (const diagram of next.diagrams) {
    for (const node of diagram.nodes) {
      if (node.typeId !== cardTypeId || !(fieldId in node.values)) continue;
      delete node.values[fieldId];
      impact.clearedValues.push({ diagramId: diagram.id, nodeId: node.id, fieldId });
    }
  }
}

export function deleteField(project: Project, cardTypeId: string, fieldId: string, options: UnbindOptions = {}): OpResult {
  const next = structuredClone(project);
  const cardType = next.cardTypes.find((type) => type.id === cardTypeId);
  const field = cardType?.fields.find((f) => f.id === fieldId);
  if (!cardType || !field) throw new Error(`卡型 ${cardTypeId} 上没有字段 ${fieldId}`);
  const impact = emptyImpact();
  if (field.type === 'branches' && !unbindAcrossDiagrams(next, planBranchFieldUnbind(next, cardTypeId), options, impact)) {
    return aborted(project, impact);
  }
  cardType.fields = cardType.fields.filter((f) => f.id !== fieldId);
  cardType.displayFields = cardType.displayFields.filter((id) => id !== fieldId);
  clearFieldValues(next, cardTypeId, fieldId, impact);
  return { status: 'applied', project: next, impact };
}

/** 旧值能否原样留在新字段里：单行和多行文本都是文字，可以互换；引用要指向同一张表。 */
function isSameValueShape(a: FieldDef, b: FieldDef): boolean {
  const isText = (type: FieldDef['type']) => type === 'text' || type === 'longtext';
  if (isText(a.type) && isText(b.type)) return true;
  if (a.type !== b.type) return false;
  if (a.type === 'ref' && b.type === 'ref') return a.tableId === b.tableId;
  return true;
}

/** 修改字段定义（id 不变）。值的格式不兼容时清空；从分支列表改成别的类型时先解绑。 */
export function changeField(project: Project, cardTypeId: string, newField: FieldDef, options: UnbindOptions = {}): OpResult {
  const next = structuredClone(project);
  const cardType = next.cardTypes.find((type) => type.id === cardTypeId);
  const index = cardType?.fields.findIndex((f) => f.id === newField.id) ?? -1;
  if (!cardType || index < 0) throw new Error(`卡型 ${cardTypeId} 上没有字段 ${newField.id}`);
  const oldField = cardType.fields[index];
  const impact = emptyImpact();
  if (newField.type === 'branches' && oldField.type !== 'branches' && findBranchesField(cardType)) {
    impact.blockers.push(`卡型『${cardType.name}』已经有分支列表字段，最多只能有 1 个`);
    return aborted(project, impact);
  }
  const isLeavingBranches = oldField.type === 'branches' && newField.type !== 'branches';
  if (isLeavingBranches && !unbindAcrossDiagrams(next, planBranchFieldUnbind(next, cardTypeId), options, impact)) {
    return aborted(project, impact);
  }
  cardType.fields[index] = structuredClone(newField);
  if (!isSameValueShape(oldField, newField)) clearFieldValues(next, cardTypeId, newField.id, impact);
  return { status: 'applied', project: next, impact };
}

/**
 * 卡片换卡型：保留新卡型里同 id、同格式的字段值，其余清空。
 * 分支没能保留下来的连线先解绑（有重复时需要作者选择）。
 */
export function changeNodeType(project: Project, diagramId: string, nodeId: string, newTypeId: string, options: UnbindOptions = {}): OpResult {
  const next = structuredClone(project);
  const diagram = findDiagram(next, diagramId);
  const node = findNode(diagram, nodeId);
  const oldType = next.cardTypes.find((type) => type.id === node.typeId);
  const newType = next.cardTypes.find((type) => type.id === newTypeId);
  if (!newType) throw new Error(`卡型 ${newTypeId} 不存在`);
  const impact = emptyImpact();
  const keptFieldIds = new Set(
    (oldType?.fields ?? []).filter((f) => newType.fields.some((g) => g.id === f.id && isSameValueShape(f, g))).map((f) => f.id),
  );
  const oldBranchField = findBranchesField(oldType);
  if (oldBranchField && !keptFieldIds.has(oldBranchField.id)) {
    const plan = new Map([[diagramId, collectBranchLinks(next, diagram, node)]]);
    if (!unbindAcrossDiagrams(next, plan, options, impact)) return aborted(project, impact);
  }
  for (const fieldId of Object.keys(node.values)) {
    if (keptFieldIds.has(fieldId)) continue;
    delete node.values[fieldId];
    impact.clearedValues.push({ diagramId, nodeId, fieldId });
  }
  node.typeId = newTypeId;
  return { status: 'applied', project: next, impact };
}

export function deleteCardType(project: Project, cardTypeId: string): OpResult {
  const impact = emptyImpact();
  const users = project.diagrams.flatMap((d) => d.nodes.filter((n) => n.typeId === cardTypeId).map((n) => n.id));
  if (users.length > 0) {
    impact.affectedNodeIds.push(...users);
    impact.blockers.push(`有 ${users.length} 张卡片在用这个卡型，请先换成别的卡型`);
    return aborted(project, impact);
  }
  const next = structuredClone(project);
  next.cardTypes = next.cardTypes.filter((type) => type.id !== cardTypeId);
  return { status: 'applied', project: next, impact };
}

// ---------- 数据表和条目 ----------

/**
 * 删除条目。removeReferences 为 true 时同时从卡片里移除对它的引用；
 * 否则引用保留，打开时显示为失效引用。它的下级条目改挂到它的上级。
 */
export function deleteItem(project: Project, tableId: string, itemId: string, removeReferences: boolean): OpResult {
  const next = structuredClone(project);
  const table = next.tables.find((t) => t.id === tableId);
  const item = table?.items.find((i) => i.id === itemId);
  if (!table || !item) throw new Error(`数据表 ${tableId} 里没有条目 ${itemId}`);
  const impact = emptyImpact();
  table.items = table.items.filter((i) => i.id !== itemId);
  for (const child of table.items.filter((i) => i.parentId === itemId)) {
    if (item.parentId === undefined) delete child.parentId;
    else child.parentId = item.parentId;
  }
  const refFieldIds = new Map(
    next.cardTypes.map((type) => [type.id, type.fields.filter((f) => f.type === 'ref' && f.tableId === tableId).map((f) => f.id)]),
  );
  for (const diagram of next.diagrams) {
    for (const node of diagram.nodes) {
      for (const fieldId of refFieldIds.get(node.typeId) ?? []) {
        const value = node.values[fieldId];
        if (!Array.isArray(value) || !(value as string[]).includes(itemId)) continue;
        impact.affectedNodeIds.push(node.id);
        if (removeReferences) node.values[fieldId] = (value as string[]).filter((id) => id !== itemId);
      }
    }
  }
  return { status: 'applied', project: next, impact };
}

export function deleteTable(project: Project, tableId: string): OpResult {
  const impact = emptyImpact();
  const fields = project.cardTypes.flatMap((type) =>
    type.fields.filter((f) => f.type === 'ref' && f.tableId === tableId).map((f) => `卡型『${type.name}』的字段「${f.label}」`),
  );
  if (fields.length > 0) {
    impact.blockers.push(`数据表仍被引用字段使用：${fields.join('、')}。请先删除或修改这些字段`);
    return aborted(project, impact);
  }
  const next = structuredClone(project);
  next.tables = next.tables.filter((t) => t.id !== tableId);
  return { status: 'applied', project: next, impact };
}

// ---------- 连线类型和图 ----------

export function deleteEdgeType(project: Project, edgeTypeId: string): OpResult {
  const impact = emptyImpact();
  let branchCount = 0;
  let linkCount = 0;
  for (const diagram of project.diagrams) {
    linkCount += diagram.edges.filter((link) => link.typeId === edgeTypeId).length;
    for (const node of diagram.nodes) {
      const cardType = project.cardTypes.find((type) => type.id === node.typeId);
      branchCount += getBranches(node, cardType).filter((b) => b.edgeTypeId === edgeTypeId).length;
    }
  }
  if (branchCount + linkCount > 0) {
    impact.blockers.push(`有 ${branchCount} 个分支、${linkCount} 条连线在用这个连线类型，请先改成别的类型`);
    return aborted(project, impact);
  }
  const next = structuredClone(project);
  next.edgeTypes = next.edgeTypes.filter((type) => type.id !== edgeTypeId);
  return { status: 'applied', project: next, impact };
}

export function deleteDiagram(project: Project, diagramId: string): OpResult {
  const impact = emptyImpact();
  if (project.homeDiagramId === diagramId) {
    impact.blockers.push('不能删除首页图');
    return aborted(project, impact);
  }
  const next = structuredClone(project);
  findDiagram(next, diagramId);
  next.diagrams = next.diagrams.filter((d) => d.id !== diagramId);
  for (const diagram of next.diagrams) {
    for (const node of diagram.nodes) {
      if (node.openDiagramId !== diagramId) continue;
      delete node.openDiagramId;
      impact.affectedNodeIds.push(node.id);
    }
  }
  return { status: 'applied', project: next, impact };
}
