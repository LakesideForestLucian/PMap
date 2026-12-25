// 项目文件的数据结构，对应 PRD 6.2。文件里只存作者编辑的内容，派生数据见 derive.ts。

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Project {
  schemaVersion: 1;
  id: string;
  name: string;
  homeDiagramId: string;
  tables: DataTable[];
  cardTypes: CardType[];
  edgeTypes: EdgeType[];
  diagrams: Diagram[];
}

export interface DataTable {
  id: string;
  name: string;
  /** 数组顺序就是同级条目的显示顺序。 */
  items: TableItem[];
}

export interface TableItem {
  id: string;
  code?: string;
  name: string;
  parentId?: string;
  note?: string;
}

export interface CardType {
  id: string;
  name: string;
  color: string;
  badge: string;
  /** 顺序是属性面板里的编辑顺序。 */
  fields: FieldDef[];
  /** 卡面显示的字段 id，顺序是卡面顺序。 */
  displayFields: string[];
}

export type PlainFieldType = 'text' | 'longtext' | 'branches' | 'endpoints' | 'kv';

export type FieldDef =
  | { id: string; label: string; type: PlainFieldType }
  | { id: string; label: string; type: 'ref'; tableId: string; multiple: boolean }
  | { id: string; label: string; type: 'select'; options: SelectOption[]; multiple: boolean };

export type FieldType = FieldDef['type'];

export interface SelectOption {
  id: string;
  label: string;
}

export interface Branch {
  /** 卡内唯一。 */
  id: string;
  condition: string;
  outcome: string;
  edgeTypeId: string;
}

export interface Endpoints {
  from: string;
  to: string;
}

export interface KeyValue {
  key: string;
  value: string;
}

export type FieldValue = string | string[] | Branch[] | Endpoints | KeyValue[];

export type EdgeIcon = 'check' | 'clock' | 'stop';

export interface EdgeType {
  id: string;
  name: string;
  color: string;
  dashed: boolean;
  icon?: EdgeIcon;
}

export interface Diagram {
  id: string;
  name: string;
  views: View[];
  nodes: CardNode[];
  edges: Link[];
  paths: Path[];
}

/** 画布坐标中的镜头范围。 */
export interface View {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CardNode {
  id: string;
  typeId: string;
  title: string;
  /** 左上角，画布坐标。 */
  x: number;
  y: number;
  /** 只有手动拉宽时才存。 */
  width?: number;
  /** key 是字段 id。 */
  values: Record<string, FieldValue>;
  openDiagramId?: string;
}

export interface Link {
  id: string;
  source: string;
  /** 可以等于 source，表示回到本卡。 */
  target: string;
  fromSide: Side;
  toSide: Side;
  /** 和 typeId 二选一：绑定起点卡片的某个分支。 */
  sourceBranchId?: string;
  /** 和 sourceBranchId 二选一：没绑定分支时的连线类型。 */
  typeId?: string;
  via?: { x: number; y: number };
  label?: string;
}

export interface Path {
  id: string;
  name: string;
  story?: string;
  steps: Step[];
}

export interface Step {
  id: string;
  /** 这一步展示的卡片，可以和其他步骤重复。 */
  nodeIds: string[];
  /** 这一步高亮的连线。 */
  edgeIds: string[];
}
