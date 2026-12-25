import { EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react';
import { EDGE_ICON_COMPONENTS } from '../fields/FieldViews';
import type { Emphasis } from '../model/derive';
import type { EdgeType, Link } from '../model/types';
import { getEdgeGeometry } from './routing';

export type LinkEdgeData = {
  link: Link;
  edgeType: EdgeType | undefined;
  markerId: string;
  emphasis: Emphasis | undefined;
};

export type LinkFlowEdge = Edge<LinkEdgeData, 'link'>;

const FALLBACK_COLOR = '#1f2430';

export function LinkEdgeView({ id, source, target, sourceX, sourceY, targetX, targetY, data }: EdgeProps<LinkFlowEdge>) {
  if (!data) return null;
  const { link, edgeType, markerId, emphasis } = data;
  const { path, labelX, labelY } = getEdgeGeometry({
    source: { x: sourceX, y: sourceY },
    target: { x: targetX, y: targetY },
    fromSide: link.fromSide,
    toSide: link.toSide,
    isSelfLoop: source === target,
    via: link.via,
  });
  const color = edgeType?.color ?? FALLBACK_COLOR;
  // 绑定分支的连线，图标和文字已经在起点卡的分支行里；只有没绑定的连线才在线上标图标（F4.3）。
  const Icon = edgeType?.icon && link.sourceBranchId === undefined ? EDGE_ICON_COMPONENTS[edgeType.icon] : null;
  return (
    <>
      <path
        className={emphasis ? `pm-wire pm-wire-${emphasis}` : 'pm-wire'}
        data-edge={id}
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={emphasis === 'current' ? 6 : 4}
        strokeDasharray={edgeType?.dashed ? '10 8' : undefined}
        markerEnd={`url(#${markerId})`}
      />
      {emphasis === 'current' && (
        <circle className="pm-wire-pulse" r="6" fill={color} stroke="#fff" strokeWidth="2">
          <animateMotion path={path} dur="1.4s" repeatCount="indefinite" />
        </circle>
      )}
      {(Icon || link.label) && (
        <EdgeLabelRenderer>
          <div
            className={emphasis === 'dim' ? 'pm-edge-label pm-em-dim' : 'pm-edge-label'}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, color, borderColor: color }}
          >
            {Icon && <Icon size={14} strokeWidth={2.4} aria-label={edgeType?.name} />}
            {link.label && <span>{link.label}</span>}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** 每种连线类型一个箭头，颜色和连线一致。 */
export function ArrowMarkers({ edgeTypes }: { edgeTypes: { markerId: string; color: string }[] }) {
  return (
    <svg className="pm-marker-defs" width="0" height="0" aria-hidden="true">
      <defs>
        {edgeTypes.map(({ markerId, color }) => (
          <marker
            key={markerId}
            id={markerId}
            markerWidth="18"
            markerHeight="18"
            viewBox="0 0 18 18"
            refX="17.5"
            refY="9"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            <path
              d="M3 3.8Q3 2 4.6 2.9L14.6 8.1Q16.2 9 14.6 9.9L4.6 15.1Q3 16 3 14.2Z"
              fill="#fff"
              stroke={color}
              strokeWidth={4}
              strokeLinejoin="round"
            />
          </marker>
        ))}
      </defs>
    </svg>
  );
}
