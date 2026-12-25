// 打开文件时的校验，对应 PRD 6.4。硬错误拒绝打开，软问题打开后列出警告。
import {
  findBranchesField,
  getBranches,
  getLinkDedupeKey,
  isEdgeAllowedInStep,
  isSelfLoop,
  isSelfLoopSidesValid,
} from './derive';
import { checkProjectShape, isRecord } from './shape';
import type { CardNode, CardType, DataTable, Diagram, FieldDef, Link, Path, Project, TableItem } from './types';

export type IssueCode =
  // 硬错误
  | 'shape'
  | 'value-shape'
  | 'duplicate-id'
  | 'duplicate-code'
  | 'missing-ref'
  | 'parent-cycle'
  | 'branches-field-count'
  | 'link-binding'
  | 'self-loop-sides'
  | 'duplicate-link'
  // 软问题
  | 'dangling-item-ref'
  | 'dangling-open-diagram'
  | 'unknown-value-field'
  | 'step-missing-node'
  | 'step-missing-edge'
  | 'step-edge-not-allowed';

export interface Issue {
  code: IssueCode;
  message: string;
}

export interface ValidationResult {
  errors: Issue[];
  warnings: Issue[];
  /** 没有硬错误时才返回，类型已确认可以当作 Project 使用。 */
  project: Project | null;
}

interface Report {
  errors: Issue[];
  warnings: Issue[];
}

export function validate(input: unknown): ValidationResult {
  const shapeIssues = checkProjectShape(input);
  if (shapeIssues.length > 0) return { errors: shapeIssues, warnings: [], project: null };

  const project = input as Project;
  const report: Report = { errors: [], warnings: [] };
  checkUniqueIds(project.tables, '项目里的数据表', report);
  checkUniqueIds(project.cardTypes, '项目里的卡型', report);
  checkUniqueIds(project.edgeTypes, '项目里的连线类型', report);
  checkUniqueIds(project.diagrams, '项目里的图', report);
  if (!project.diagrams.some((d) => d.id === project.homeDiagramId)) {
    report.errors.push({ code: 'missing-ref', message: `项目的首页图 ${project.homeDiagramId} 不存在` });
  }
  project.tables.forEach((table) => checkTable(table, report));
  project.cardTypes.forEach((cardType) => checkCardType(project, cardType, report));
  for (const diagram of project.diagrams) {
    checkDiagramNodes(project, diagram, report);
    checkLinks(project, diagram, report);
    checkPaths(diagram, report);
  }
  return { ...report, project: report.errors.length === 0 ? project : null };
}

function checkUniqueIds(list: { id: string }[], scope: string, report: Report): void {
  const seen = new Set<string>();
  const duplicated = new Set<string>();
  for (const { id } of list) {
    if (seen.has(id)) duplicated.add(id);
    seen.add(id);
  }
  for (const id of duplicated) {
    report.errors.push({ code: 'duplicate-id', message: `${scope} ID「${id}」重复` });
  }
}

function itemLabel(item: TableItem): string {
  return item.code ? `${item.code} · ${item.name}` : item.name;
}

function checkTable(table: DataTable, report: Report): void {
  const where = `数据表『${table.name}』`;
  checkUniqueIds(table.items, `${where}里的条目`, report);
  const itemsById = new Map(table.items.map((item) => [item.id, item]));
  const codeOwners = new Map<string, string[]>();
  for (const item of table.items) {
    if (item.code) codeOwners.set(item.code, [...(codeOwners.get(item.code) ?? []), item.name]);
    if (item.parentId !== undefined && !itemsById.has(item.parentId)) {
      report.errors.push({ code: 'missing-ref', message: `${where}的条目「${itemLabel(item)}」的上级 ${item.parentId} 不存在` });
    }
  }
  for (const [code, names] of codeOwners) {
    if (names.length > 1) {
      report.errors.push({ code: 'duplicate-code', message: `${where}里的编号「${code}」重复：${names.join('、')}` });
    }
  }
  const cycleItems = table.items.filter((item) => isInParentCycle(item, itemsById));
  if (cycleItems.length > 0) {
    report.errors.push({ code: 'parent-cycle', message: `${where}的上级关系成环：${cycleItems.map(itemLabel).join('、')}` });
  }
}

/** 从这个条目沿上级往上走，能回到它自己就说明它在环里。 */
function isInParentCycle(item: TableItem, itemsById: Map<string, TableItem>): boolean {
  const visited = new Set<string>();
  let parentId = item.parentId;
  while (parentId !== undefined && !visited.has(parentId)) {
    if (parentId === item.id) return true;
    visited.add(parentId);
    parentId = itemsById.get(parentId)?.parentId;
  }
  return false;
}

function checkCardType(project: Project, cardType: CardType, report: Report): void {
  const where = `卡型『${cardType.name}』`;
  checkUniqueIds(cardType.fields, `${where}里的字段`, report);
  for (const field of cardType.fields) {
    if (field.type === 'ref' && !project.tables.some((t) => t.id === field.tableId)) {
      report.errors.push({ code: 'missing-ref', message: `${where}的字段「${field.label}」引用的数据表 ${field.tableId} 不存在` });
    }
    if (field.type === 'select') checkUniqueIds(field.options, `${where}的字段「${field.label}」里的选项`, report);
  }
  const branchFieldCount = cardType.fields.filter((field) => field.type === 'branches').length;
  if (branchFieldCount > 1) {
    report.errors.push({ code: 'branches-field-count', message: `${where}有 ${branchFieldCount} 个分支列表字段，最多只能有 1 个` });
  }
  for (const fieldId of cardType.displayFields) {
    if (!cardType.fields.some((field) => field.id === fieldId)) {
      report.errors.push({ code: 'missing-ref', message: `${where}的卡面显示字段 ${fieldId} 不存在` });
    }
  }
}

function isStringRecord(value: unknown, keys: string[]): boolean {
  return isRecord(value) && keys.every((key) => typeof value[key] === 'string');
}

function isValueShapeValid(field: FieldDef, value: unknown): boolean {
  switch (field.type) {
    case 'text':
    case 'longtext':
      return typeof value === 'string';
    case 'ref':
    case 'select':
      return (
        Array.isArray(value) && value.every((v) => typeof v === 'string') && (field.multiple || value.length <= 1)
      );
    case 'branches':
      return Array.isArray(value) && value.every((v) => isStringRecord(v, ['id', 'condition', 'outcome', 'edgeTypeId']));
    case 'endpoints':
      return isStringRecord(value, ['from', 'to']);
    case 'kv':
      return Array.isArray(value) && value.every((v) => isStringRecord(v, ['key', 'value']));
  }
}

function checkDiagramNodes(project: Project, diagram: Diagram, report: Report): void {
  const where = `图『${diagram.name}』`;
  checkUniqueIds(diagram.nodes, `${where}里的卡片`, report);
  checkUniqueIds(diagram.edges, `${where}里的连线`, report);
  checkUniqueIds(diagram.views, `${where}里的视角`, report);
  checkUniqueIds(diagram.paths, `${where}里的路径`, report);
  for (const node of diagram.nodes) {
    const nodeWhere = `${where}的卡片 ${node.id}『${node.title}』`;
    const cardType = project.cardTypes.find((type) => type.id === node.typeId);
    if (!cardType) {
      report.errors.push({ code: 'missing-ref', message: `${nodeWhere}的卡型 ${node.typeId} 不存在` });
    } else {
      checkNodeValues(project, node, cardType, nodeWhere, report);
    }
    if (node.openDiagramId !== undefined && !project.diagrams.some((d) => d.id === node.openDiagramId)) {
      report.warnings.push({ code: 'dangling-open-diagram', message: `${nodeWhere}的专题入口指向的图 ${node.openDiagramId} 不存在` });
    }
  }
}

function checkNodeValues(project: Project, node: CardNode, cardType: CardType, where: string, report: Report): void {
  for (const [fieldId, value] of Object.entries(node.values)) {
    const field = cardType.fields.find((f) => f.id === fieldId);
    if (!field) {
      report.warnings.push({ code: 'unknown-value-field', message: `${where}有卡型里没有定义的字段值 ${fieldId}，会被忽略` });
    } else if (!isValueShapeValid(field, value)) {
      report.errors.push({ code: 'value-shape', message: `${where}的字段「${field.label}」的值不符合${field.type}类型的格式` });
    } else if (field.type === 'ref') {
      const table = project.tables.find((t) => t.id === field.tableId);
      for (const itemId of value as string[]) {
        if (table && !table.items.some((item) => item.id === itemId)) {
          report.warnings.push({ code: 'dangling-item-ref', message: `${where}的字段「${field.label}」有失效引用 ${itemId}` });
        }
      }
    }
  }
  const branches = getBranches(node, cardType);
  checkUniqueIds(branches, `${where}里的分支`, report);
  for (const branch of branches) {
    if (!project.edgeTypes.some((type) => type.id === branch.edgeTypeId)) {
      report.errors.push({ code: 'missing-ref', message: `${where}的分支「${branch.condition}」的连线类型 ${branch.edgeTypeId} 不存在` });
    }
  }
}

function checkLinks(project: Project, diagram: Diagram, report: Report): void {
  const where = `图『${diagram.name}』`;
  const linksByKey = new Map<string, string[]>();
  for (const link of diagram.edges) {
    checkLink(project, diagram, link, `${where}的连线 ${link.id}`, report);
    const key = getLinkDedupeKey(link);
    linksByKey.set(key, [...(linksByKey.get(key) ?? []), link.id]);
  }
  for (const linkIds of linksByKey.values()) {
    if (linkIds.length > 1) {
      report.errors.push({
        code: 'duplicate-link',
        message: `${where}的连线 ${linkIds.join('、')} 起点卡、起点分支、终点卡完全相同，只能保留一条`,
      });
    }
  }
}

function checkLink(project: Project, diagram: Diagram, link: Link, where: string, report: Report): void {
  const source = diagram.nodes.find((node) => node.id === link.source);
  for (const [end, nodeId] of [['起点', link.source], ['终点', link.target]] as const) {
    if (!diagram.nodes.some((node) => node.id === nodeId)) {
      report.errors.push({ code: 'missing-ref', message: `${where}的${end}指向不存在的卡片 ${nodeId}` });
    }
  }
  const hasBranch = link.sourceBranchId !== undefined;
  if (hasBranch === (link.typeId !== undefined)) {
    report.errors.push({ code: 'link-binding', message: `${where}必须在「绑定分支」和「连线类型」中二选一填写` });
  } else if (hasBranch && source) {
    const cardType = project.cardTypes.find((type) => type.id === source.typeId);
    const isBranchFound = getBranches(source, cardType).some((branch) => branch.id === link.sourceBranchId);
    // 卡型不存在时已在 checkDiagramNodes 报错，这里不重复报。
    if (cardType && !findBranchesField(cardType)) {
      report.errors.push({ code: 'missing-ref', message: `${where}绑定了分支，但起点卡片 ${source.id} 的卡型没有分支列表字段` });
    } else if (cardType && !isBranchFound) {
      report.errors.push({ code: 'missing-ref', message: `${where}绑定的分支 ${link.sourceBranchId} 在起点卡片 ${source.id} 上不存在` });
    }
  } else if (!hasBranch && !project.edgeTypes.some((type) => type.id === link.typeId)) {
    report.errors.push({ code: 'missing-ref', message: `${where}的连线类型 ${link.typeId} 不存在` });
  }
  if (isSelfLoop(link) && !isSelfLoopSidesValid(link)) {
    report.errors.push({
      code: 'self-loop-sides',
      message: `${where}是回到本卡的连线，只能连接相邻的两条边，不能从 ${link.fromSide} 到 ${link.toSide}`,
    });
  }
}

function checkPaths(diagram: Diagram, report: Report): void {
  const nodeIds = new Set(diagram.nodes.map((node) => node.id));
  const linksById = new Map(diagram.edges.map((link) => [link.id, link]));
  for (const path of diagram.paths) {
    const where = `图『${diagram.name}』的路径『${path.name}』`;
    checkUniqueIds(path.steps, `${where}里的步骤`, report);
    path.steps.forEach((step, index) => {
      const stepWhere = `${where}第 ${index + 1} 步`;
      for (const nodeId of step.nodeIds) {
        if (!nodeIds.has(nodeId)) {
          report.warnings.push({ code: 'step-missing-node', message: `${stepWhere}的卡片 ${nodeId} 已不存在` });
        }
      }
      checkStepEdges(path, index, linksById, stepWhere, report);
    });
  }
}

function checkStepEdges(path: Path, index: number, linksById: Map<string, Link>, where: string, report: Report): void {
  const previousNodeIds = new Set(path.steps[index - 1]?.nodeIds ?? []);
  const currentNodeIds = new Set(path.steps[index].nodeIds);
  for (const edgeId of path.steps[index].edgeIds) {
    const link = linksById.get(edgeId);
    if (!link) {
      report.warnings.push({ code: 'step-missing-edge', message: `${where}的连线 ${edgeId} 已不存在` });
    } else if (!isEdgeAllowedInStep(link, previousNodeIds, currentNodeIds)) {
      const reason = isSelfLoop(link)
        ? '回到本卡的连线要求这张卡同时出现在上一步和这一步'
        : '要求终点在这一步、起点在上一步或这一步';
      report.warnings.push({ code: 'step-edge-not-allowed', message: `${where}的连线 ${edgeId} 不满足高亮规则：${reason}` });
    }
  }
}
