// 字段类型的卡面渲染。新增字段类型时，在 ROW_RENDERERS 或 BLOCK_RENDERERS 里补一个组件（PRD F3.9）。
import { ArrowRight, Check, CircleStop, Clock3, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Branch, EdgeIcon, Endpoints, FieldDef, FieldType, FieldValue, KeyValue, Project } from '../model/types';

export const EDGE_ICON_COMPONENTS: Record<EdgeIcon, LucideIcon> = { check: Check, clock: Clock3, stop: CircleStop };

interface FieldViewProps {
  field: FieldDef;
  value: FieldValue;
  project: Project;
}

export function isEmptyValue(value: FieldValue | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return value.from.trim() === '' && value.to.trim() === '';
}

/** 引用显示成「编号 · 名称」；没有编号只显示名称；失效引用显示提示。 */
function RefValue({ field, value, project }: FieldViewProps) {
  const table = field.type === 'ref' ? project.tables.find((t) => t.id === field.tableId) : undefined;
  const labels = (value as string[]).map((itemId) => {
    const item = table?.items.find((i) => i.id === itemId);
    if (!item) return `失效引用 ${itemId}`;
    return item.code ? `${item.code} · ${item.name}` : item.name;
  });
  return (
    <>
      {labels.map((label) => (
        <span key={label} className="pm-ref">
          {label}
        </span>
      ))}
    </>
  );
}

function SelectValue({ field, value }: FieldViewProps) {
  const options = field.type === 'select' ? field.options : [];
  const labels = (value as string[]).map((id) => options.find((o) => o.id === id)?.label ?? id);
  return <>{labels.join('、')}</>;
}

/** 单行显示的字段：同一信息块里「标签 — 值」一行。 */
const ROW_RENDERERS: Partial<Record<FieldType, (props: FieldViewProps) => ReactNode>> = {
  text: ({ value }) => value as string,
  ref: RefValue,
  select: SelectValue,
};

export function isRowField(field: FieldDef): boolean {
  return field.type in ROW_RENDERERS;
}

export function FieldRows({ entries, project }: { entries: { field: FieldDef; value: FieldValue }[]; project: Project }) {
  return (
    <div className="pm-info">
      <dl className="pm-rows">
        {entries.map(({ field, value }) => {
          const Render = ROW_RENDERERS[field.type];
          return (
            <div key={field.id}>
              <dt>{field.label}</dt>
              <dd>{Render && <Render field={field} value={value} project={project} />}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function LongTextBlock({ field, value }: FieldViewProps) {
  return (
    <div className="pm-info">
      <span className="pm-label">{field.label}</span>
      <p className="pm-prose">{value as string}</p>
    </div>
  );
}

function BranchesBlock({ field, value, project }: FieldViewProps) {
  return (
    <div className="pm-info">
      <ul className="pm-branches" aria-label={field.label}>
        {(value as Branch[]).map((branch) => {
          const edgeType = project.edgeTypes.find((type) => type.id === branch.edgeTypeId);
          const Icon = edgeType?.icon ? EDGE_ICON_COMPONENTS[edgeType.icon] : null;
          return (
            <li key={branch.id} data-branch={branch.id}>
              <span className="pm-branch-icon" style={{ color: edgeType?.color }} title={edgeType?.name}>
                {Icon ? <Icon size={15} strokeWidth={2.2} aria-label={edgeType?.name} /> : null}
              </span>
              <span>{branch.condition}</span>
              <span>{branch.outcome}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function EndpointsBlock({ field, value }: FieldViewProps) {
  const { from, to } = value as Endpoints;
  return (
    <div className="pm-info" aria-label={field.label}>
      <div className="pm-parties">
        <b>{from}</b>
        <ArrowRight size={24} strokeWidth={1.6} aria-label="调用" />
        <b>{to}</b>
      </div>
    </div>
  );
}

function KeyValueBlock({ field, value }: FieldViewProps) {
  return (
    <div className="pm-info" aria-label={field.label}>
      {(value as KeyValue[]).map(({ key, value: text }, index) => (
        <div key={`${key}-${index}`} className="pm-kv">
          <span className="pm-label">{key}</span>
          <p className="pm-prose">{text}</p>
        </div>
      ))}
    </div>
  );
}

/** 独占一个信息块的字段。 */
const BLOCK_RENDERERS: Partial<Record<FieldType, (props: FieldViewProps) => ReactNode>> = {
  longtext: LongTextBlock,
  branches: BranchesBlock,
  endpoints: EndpointsBlock,
  kv: KeyValueBlock,
};

export function FieldBlock(props: FieldViewProps) {
  const Render = BLOCK_RENDERERS[props.field.type];
  return Render ? <Render {...props} /> : null;
}
