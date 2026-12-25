// 结构检查：外部文件的每个对象是否有必填字段、字段类型是否正确。
// 只有结构全部正确，validate.ts 才继续做引用和唯一性等语义检查。
import type { Issue } from './validate';

type Rec = Record<string, unknown>;
type Kind = 'string' | 'number' | 'boolean' | 'array' | 'object' | 'string[]';

interface FieldRule {
  key: string;
  kind: Kind;
  isOptional?: boolean;
  oneOf?: readonly string[];
}

const KIND_LABEL: Record<Kind, string> = {
  string: '文字',
  number: '数字',
  boolean: '布尔值',
  array: '数组',
  object: '对象',
  'string[]': '文字数组',
};

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const FIELD_TYPES = ['text', 'longtext', 'branches', 'endpoints', 'kv', 'ref', 'select'] as const;
const EDGE_ICONS = ['check', 'clock', 'stop'] as const;

const PROJECT_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'homeDiagramId', kind: 'string' },
  { key: 'tables', kind: 'array' },
  { key: 'cardTypes', kind: 'array' },
  { key: 'edgeTypes', kind: 'array' },
  { key: 'diagrams', kind: 'array' },
];
const TABLE_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'items', kind: 'array' },
];
const ITEM_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'code', kind: 'string', isOptional: true },
  { key: 'parentId', kind: 'string', isOptional: true },
  { key: 'note', kind: 'string', isOptional: true },
];
const CARD_TYPE_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'color', kind: 'string' },
  { key: 'badge', kind: 'string' },
  { key: 'fields', kind: 'array' },
  { key: 'displayFields', kind: 'string[]' },
];
const FIELD_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'label', kind: 'string' },
  { key: 'type', kind: 'string', oneOf: FIELD_TYPES },
];
const REF_FIELD_RULES: FieldRule[] = [
  { key: 'tableId', kind: 'string' },
  { key: 'multiple', kind: 'boolean' },
];
const SELECT_FIELD_RULES: FieldRule[] = [
  { key: 'options', kind: 'array' },
  { key: 'multiple', kind: 'boolean' },
];
const OPTION_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'label', kind: 'string' },
];
const EDGE_TYPE_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'color', kind: 'string' },
  { key: 'dashed', kind: 'boolean' },
  { key: 'icon', kind: 'string', isOptional: true, oneOf: EDGE_ICONS },
];
const DIAGRAM_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'views', kind: 'array' },
  { key: 'nodes', kind: 'array' },
  { key: 'edges', kind: 'array' },
  { key: 'paths', kind: 'array' },
];
const VIEW_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'x', kind: 'number' },
  { key: 'y', kind: 'number' },
  { key: 'width', kind: 'number' },
  { key: 'height', kind: 'number' },
];
const NODE_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'typeId', kind: 'string' },
  { key: 'title', kind: 'string' },
  { key: 'x', kind: 'number' },
  { key: 'y', kind: 'number' },
  { key: 'width', kind: 'number', isOptional: true },
  { key: 'values', kind: 'object' },
  { key: 'openDiagramId', kind: 'string', isOptional: true },
];
const LINK_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'source', kind: 'string' },
  { key: 'target', kind: 'string' },
  { key: 'fromSide', kind: 'string', oneOf: SIDES },
  { key: 'toSide', kind: 'string', oneOf: SIDES },
  { key: 'sourceBranchId', kind: 'string', isOptional: true },
  { key: 'typeId', kind: 'string', isOptional: true },
  { key: 'via', kind: 'object', isOptional: true },
  { key: 'label', kind: 'string', isOptional: true },
];
const POINT_RULES: FieldRule[] = [
  { key: 'x', kind: 'number' },
  { key: 'y', kind: 'number' },
];
const PATH_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'name', kind: 'string' },
  { key: 'story', kind: 'string', isOptional: true },
  { key: 'steps', kind: 'array' },
];
const STEP_RULES: FieldRule[] = [
  { key: 'id', kind: 'string' },
  { key: 'nodeIds', kind: 'string[]' },
  { key: 'edgeIds', kind: 'string[]' },
];

export function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matchesKind(value: unknown, kind: Kind): boolean {
  switch (kind) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isRecord(value);
    case 'string[]':
      return Array.isArray(value) && value.every((item) => typeof item === 'string');
  }
}

/** 按规则检查一个对象；返回 false 表示它连对象都不是，调用方不再往下检查。 */
function checkObject(value: unknown, rules: FieldRule[], where: string, issues: Issue[]): value is Rec {
  if (!isRecord(value)) {
    issues.push({ code: 'shape', message: `${where}应为对象` });
    return false;
  }
  for (const rule of rules) {
    const field = value[rule.key];
    if (field === undefined) {
      if (!rule.isOptional) issues.push({ code: 'shape', message: `${where}缺少 ${rule.key}` });
      continue;
    }
    if (!matchesKind(field, rule.kind)) {
      issues.push({ code: 'shape', message: `${where}的 ${rule.key} 应为${KIND_LABEL[rule.kind]}` });
    } else if (rule.oneOf && !rule.oneOf.includes(field as string)) {
      issues.push({ code: 'shape', message: `${where}的 ${rule.key} 不能是「${String(field)}」，可选值：${rule.oneOf.join('、')}` });
    }
  }
  return true;
}

/** 对象的定位文字：有字符串 id 用 id，否则用序号。 */
function label(kind: string, value: unknown, index: number): string {
  const id = isRecord(value) && typeof value.id === 'string' ? value.id : `第 ${index + 1} 个`;
  return `${kind} ${id}`;
}

function eachArray(value: unknown, visit: (item: unknown, index: number) => void): void {
  if (Array.isArray(value)) value.forEach(visit);
}

function checkCardTypeShape(cardType: unknown, where: string, issues: Issue[]): void {
  if (!checkObject(cardType, CARD_TYPE_RULES, where, issues)) return;
  eachArray(cardType.fields, (field, index) => {
    const fieldWhere = `${where}的${label('字段', field, index)}`;
    if (!checkObject(field, FIELD_RULES, fieldWhere, issues)) return;
    if (field.type === 'ref') checkObject(field, REF_FIELD_RULES, fieldWhere, issues);
    if (field.type === 'select' && checkObject(field, SELECT_FIELD_RULES, fieldWhere, issues)) {
      eachArray(field.options, (option, i) => checkObject(option, OPTION_RULES, `${fieldWhere}的${label('选项', option, i)}`, issues));
    }
  });
}

function checkDiagramShape(diagram: unknown, where: string, issues: Issue[]): void {
  if (!checkObject(diagram, DIAGRAM_RULES, where, issues)) return;
  eachArray(diagram.views, (view, i) => {
    const viewWhere = `${where}的${label('视角', view, i)}`;
    if (!checkObject(view, VIEW_RULES, viewWhere, issues)) return;
    if (!((view.width as number) > 0 && (view.height as number) > 0)) {
      issues.push({ code: 'shape', message: `${viewWhere}的宽高必须大于 0` });
    }
  });
  eachArray(diagram.nodes, (node, i) => {
    const nodeWhere = `${where}的${label('卡片', node, i)}`;
    if (checkObject(node, NODE_RULES, nodeWhere, issues) && node.width !== undefined && !((node.width as number) > 0)) {
      issues.push({ code: 'shape', message: `${nodeWhere}的 width 必须大于 0` });
    }
  });
  eachArray(diagram.edges, (link, i) => {
    const linkWhere = `${where}的${label('连线', link, i)}`;
    if (checkObject(link, LINK_RULES, linkWhere, issues) && isRecord(link.via)) {
      checkObject(link.via, POINT_RULES, `${linkWhere}的途经点`, issues);
    }
  });
  eachArray(diagram.paths, (path, i) => {
    const pathWhere = `${where}的${label('路径', path, i)}`;
    if (!checkObject(path, PATH_RULES, pathWhere, issues)) return;
    eachArray(path.steps, (step, j) => checkObject(step, STEP_RULES, `${pathWhere}的${label('步骤', step, j)}`, issues));
  });
}

export function checkProjectShape(input: unknown): Issue[] {
  const issues: Issue[] = [];
  if (!checkObject(input, PROJECT_RULES, '项目', issues)) return issues;
  if (input.schemaVersion !== 1) {
    issues.push({ code: 'shape', message: `不支持的 schemaVersion「${String(input.schemaVersion)}」，当前只支持 1` });
  }
  eachArray(input.tables, (table, i) => {
    const where = label('数据表', table, i);
    if (!checkObject(table, TABLE_RULES, where, issues)) return;
    eachArray(table.items, (item, j) => checkObject(item, ITEM_RULES, `${where}的${label('条目', item, j)}`, issues));
  });
  eachArray(input.cardTypes, (cardType, i) => checkCardTypeShape(cardType, label('卡型', cardType, i), issues));
  eachArray(input.edgeTypes, (edgeType, i) => checkObject(edgeType, EDGE_TYPE_RULES, label('连线类型', edgeType, i), issues));
  eachArray(input.diagrams, (diagram, i) => checkDiagramShape(diagram, label('图', diagram, i), issues));
  return issues;
}
