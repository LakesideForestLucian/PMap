import { Background, ConnectionMode, ReactFlow, useNodesState } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useMemo } from 'react';
import { resolveEdgeType } from '../model/derive';
import type { Diagram, Project } from '../model/types';
import { CardNodeView, type CardFlowNode } from './CardNodeView';
import { ArrowMarkers, LinkEdgeView, type LinkFlowEdge } from './LinkEdgeView';

export const GRID_STEP = 20;
const DOT_SIZE = 2;
const FALLBACK_MARKER = { markerId: 'pm-arrow-fallback', color: '#1f2430' };

const nodeTypes = { card: CardNodeView };
const edgeTypes = { link: LinkEdgeView };

/** marker id 用序号生成，避免连线类型 id 里的字符破坏 url(#…) 引用。 */
function getMarkers(project: Project) {
  return [...project.edgeTypes.map((type, index) => ({ markerId: `pm-arrow-${index}`, color: type.color })), FALLBACK_MARKER];
}

export function DiagramCanvas({ project, diagram }: { project: Project; diagram: Diagram }) {
  const markers = useMemo(() => getMarkers(project), [project]);

  const nodes = useMemo<CardFlowNode[]>(
    () =>
      diagram.nodes.map((node) => ({
        id: node.id,
        type: 'card',
        position: { x: node.x, y: node.y },
        data: { node, cardType: project.cardTypes.find((type) => type.id === node.typeId), project },
        draggable: false,
        selectable: false,
        connectable: false,
      })),
    [project, diagram],
  );

  // 只读画布也要接收 React Flow 的尺寸测量结果，否则 useNodesInitialized 一直为 false。
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState(nodes);
  useEffect(() => setFlowNodes(nodes), [nodes, setFlowNodes]);

  const edges = useMemo<LinkFlowEdge[]>(
    () =>
      diagram.edges.map((link) => {
        const edgeType = resolveEdgeType(project, diagram, link);
        const index = edgeType ? project.edgeTypes.indexOf(edgeType) : -1;
        return {
          id: link.id,
          type: 'link',
          source: link.source,
          target: link.target,
          sourceHandle: link.fromSide,
          targetHandle: link.toSide,
          selectable: false,
          data: { link, edgeType, markerId: index >= 0 ? markers[index].markerId : FALLBACK_MARKER.markerId },
        };
      }),
    [project, diagram, markers],
  );

  return (
    <>
      <ArrowMarkers edgeTypes={markers} />
      <ReactFlow
        nodes={flowNodes}
        onNodesChange={onNodesChange}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        zoomOnDoubleClick={false}
        minZoom={0.05}
        maxZoom={2.25}
      >
        <Background color="#d5d9df" gap={GRID_STEP} size={DOT_SIZE} />
      </ReactFlow>
    </>
  );
}
