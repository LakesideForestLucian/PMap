import { X } from 'lucide-react';
import { useMemo } from 'react';
import { getItemReferrers, getStepAsPath, getTableHighlight, type TableHighlight } from '../model/derive';
import type { DataTable, Diagram, Path, Project, TableItem } from '../model/types';

interface CatalogPanelProps {
  project: Project;
  diagram: Diagram;
  path: Path | undefined;
  stepIndex: number | null;
  tableId: string;
  onTableChange: (tableId: string) => void;
  locatedItemId: string | null;
  onLocate: (itemId: string | null) => void;
  onClose: () => void;
}

interface TreeContext {
  childrenOf: Map<string | undefined, TableItem[]>;
  whole: TableHighlight | null;
  step: TableHighlight | null;
  referrerTitles: (itemId: string) => string[];
  locatedItemId: string | null;
  onLocate: (itemId: string | null) => void;
}

/** 按 parentId 分组；上级不存在的条目当作顶层，避免被隐藏。 */
function groupByParent(table: DataTable | undefined): Map<string | undefined, TableItem[]> {
  const ids = new Set(table?.items.map((item) => item.id));
  const groups = new Map<string | undefined, TableItem[]>();
  for (const item of table?.items ?? []) {
    const parentKey = item.parentId && ids.has(item.parentId) ? item.parentId : undefined;
    groups.set(parentKey, [...(groups.get(parentKey) ?? []), item]);
  }
  return groups;
}

export function CatalogPanel(props: CatalogPanelProps) {
  const { project, diagram, path, stepIndex, tableId } = props;
  const table = project.tables.find((t) => t.id === tableId);
  const whole = useMemo(() => (path ? getTableHighlight(project, diagram, path, tableId) : null), [project, diagram, path, tableId]);
  const step = useMemo(
    () => (path && stepIndex !== null ? getTableHighlight(project, diagram, getStepAsPath(path, stepIndex), tableId) : null),
    [project, diagram, path, stepIndex, tableId],
  );
  const context: TreeContext = {
    childrenOf: groupByParent(table),
    whole,
    step,
    referrerTitles: (itemId) =>
      path
        ? getItemReferrers(project, diagram, path, tableId, itemId).map((id) => diagram.nodes.find((n) => n.id === id)?.title ?? id)
        : [],
    locatedItemId: props.locatedItemId,
    onLocate: props.onLocate,
  };

  return (
    <aside className="pm-panel" aria-label="数据表面板">
      <header className="pm-panel-header">
        {project.tables.length > 1 ? (
          <select aria-label="切换数据表" value={tableId} onChange={(event) => props.onTableChange(event.target.value)}>
            {project.tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        ) : (
          <strong>{table?.name ?? '数据表'}</strong>
        )}
        <button aria-label="关闭面板" onClick={props.onClose}>
          <X size={16} />
        </button>
      </header>
      <p className="pm-panel-summary" data-testid="catalog-summary">
        {whole ? (
          <>
            本路径涉及 <b>{whole.count}</b> 项（同一项只算一次）
            {step && (
              <>
                <br />
                当前第 {(stepIndex ?? 0) + 1} 步涉及 <b>{step.count}</b> 项
              </>
            )}
          </>
        ) : (
          '选择讲解路径后，这里点亮它涉及的条目。'
        )}
      </p>
      <ItemTree parentId={undefined} context={context} />
    </aside>
  );
}

function ItemTree({ parentId, context }: { parentId: string | undefined; context: TreeContext }) {
  const items = context.childrenOf.get(parentId) ?? [];
  if (items.length === 0) return null;
  return (
    <ul className="pm-tree">
      {items.map((item) => (
        <li key={item.id}>
          <ItemRow item={item} context={context} />
          <ItemTree parentId={item.id} context={context} />
        </li>
      ))}
    </ul>
  );
}

function ItemRow({ item, context }: { item: TableItem; context: TreeContext }) {
  const isLit = context.whole?.litItemIds.has(item.id) ?? false;
  const isCurrent = context.step?.litItemIds.has(item.id) ?? false;
  const isHint = !isLit && (context.whole?.ancestorItemIds.has(item.id) ?? false);
  const isLocated = context.locatedItemId === item.id;
  const label = (
    <>
      {item.code && <span className="pm-item-code">{item.code}</span>}
      <span>{item.name}</span>
      {isCurrent && <span className="pm-item-tag">当前步</span>}
      {isHint && <span className="pm-item-hint">下含相关项</span>}
    </>
  );
  const className = ['pm-item', isLit && 'is-lit', isCurrent && 'is-current', isHint && 'is-hint'].filter(Boolean).join(' ');
  if (!isLit) {
    return (
      <div className={className} data-item={item.id}>
        {label}
      </div>
    );
  }
  return (
    <button
      className={className}
      data-item={item.id}
      aria-pressed={isLocated}
      title={`引用它的卡片：${context.referrerTitles(item.id).join('、')}\n点击在画布上定位`}
      onClick={() => context.onLocate(isLocated ? null : item.id)}
    >
      {label}
    </button>
  );
}
