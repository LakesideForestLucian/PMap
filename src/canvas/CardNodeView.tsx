import { Handle, type Node, type NodeProps } from '@xyflow/react';
import type { CSSProperties } from 'react';
import { FieldBlock, FieldRows, isEmptyValue, isRowField } from '../fields/FieldViews';
import type { CardNode, CardType, FieldDef, FieldValue, Project, Side } from '../model/types';
import { SIDE_POSITION } from './routing';

export type CardNodeData = {
  node: CardNode;
  cardType: CardType | undefined;
  project: Project;
};

export type CardFlowNode = Node<CardNodeData, 'card'>;

const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

type FieldGroup =
  | { kind: 'rows'; entries: { field: FieldDef; value: FieldValue }[] }
  | { kind: 'block'; field: FieldDef; value: FieldValue };

/** 按 displayFields 顺序分组：相邻的单行字段合进同一个信息块；空值不占位。 */
function groupDisplayFields(node: CardNode, cardType: CardType | undefined): FieldGroup[] {
  const groups: FieldGroup[] = [];
  for (const fieldId of cardType?.displayFields ?? []) {
    const field = cardType?.fields.find((f) => f.id === fieldId);
    const value = node.values[fieldId];
    if (!field || isEmptyValue(value)) continue;
    const last = groups.at(-1);
    if (!isRowField(field)) {
      groups.push({ kind: 'block', field, value });
    } else if (last?.kind === 'rows') {
      last.entries.push({ field, value });
    } else {
      groups.push({ kind: 'rows', entries: [{ field, value }] });
    }
  }
  return groups;
}

export function CardNodeView({ data }: NodeProps<CardFlowNode>) {
  const { node, cardType, project } = data;
  const style = {
    '--pm-type-color': cardType?.color ?? '#8a8f98',
    width: node.width,
  } as CSSProperties;
  return (
    <section className="pm-card" style={style} data-card={node.id} aria-label={`${cardType?.name ?? '卡片'}：${node.title}`}>
      <div className="pm-heading">
        <h3 className="pm-title">{node.title}</h3>
        {cardType?.badge && <span className="pm-badge">{cardType.badge}</span>}
      </div>
      {groupDisplayFields(node, cardType).map((group) =>
        group.kind === 'rows' ? (
          <FieldRows key={group.entries[0].field.id} entries={group.entries} project={project} />
        ) : (
          <FieldBlock key={group.field.id} field={group.field} value={group.value} project={project} />
        ),
      )}
      {SIDES.map((side) => (
        <Handle key={side} id={side} type="source" position={SIDE_POSITION[side]} isConnectable={false} />
      ))}
    </section>
  );
}
