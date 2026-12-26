import { Background, ConnectionMode, ReactFlow, useNodesState } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { resolveEdgeType, type PlaybackEmphasis } from '../model/derive';
import type { Diagram, Project } from '../model/types';
import { CardNodeView, type CardFlowNode } from './CardNodeView';
import { ArrowMarkers, LinkEdgeView, type LinkFlowEdge } from './LinkEdgeView';

export const GRID_STEP = 20;
const DOT_SIZE = 2;
const FALLBACK_MARKER = { markerId: 'pm-arrow-fallback', color: '#1f2430' };
const EDGE_Z_INDEX = { current: 3, walked: 2, path: 1, dim: 0 } as const;

const nodeTypes = { card: CardNodeView };
const edgeTypes = { link: LinkEdgeView };

/** marker id 用序号生成，避免连线类型 id 里的字符破坏 url(#…) 引用。 */
function getMarkers(project: Project) {
  return [...project.edgeTypes.map((type, index) => ({ markerId: `pm-arrow-${index}`, color: type.color })), FALLBACK_MARKER];
}

interface DiagramCanvasProps {
  project: Project;
  diagram: Diagram;
  emphasis: PlaybackEmphasis;
  /** 从清单定位到的卡片。 */
  locatedNodeIds: ReadonlySet<string>;
}

export function DiagramCanvas({ project, diagram, emphasis, locatedNodeIds }: DiagramCanvasProps) {
  const markers = useMemo(() => getMarkers(project), [project]);

  const baseNodes = useMemo<CardFlowNode[]>(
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

  const getNodeClass = useCallback(
    (nodeId: string) => {
      const level = emphasis.nodes.get(nodeId);
      return [level && `pm-em-${level}`, locatedNodeIds.has(nodeId) && 'pm-located'].filter(Boolean).join(' ') || undefined;
    },
    [emphasis, locatedNodeIds],
  );

  // 只读画布也要接收 React Flow 的尺寸测量结果，否则 useNodesInitialized 一直为 false。
  // 突出程度变化时只改 className，保留节点上已经测好的尺寸，避免重新测量时闪烁。
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState(baseNodes);
  const getNodeClassRef = useRef(getNodeClass);
  getNodeClassRef.current = getNodeClass;
  useEffect(() => {
    setFlowNodes(baseNodes.map((node) => ({ ...node, className: getNodeClassRef.current(node.id) })));
  }, [baseNodes, setFlowNodes]);
  useEffect(() => {
    setFlowNodes((current) =>
      current.map((node) => {
        const className = getNodeClass(node.id);
        return className === node.className ? node : { ...node, className };
      }),
    );
  }, [getNodeClass, setFlowNodes]);

  const edges = useMemo<LinkFlowEdge[]>(
    () =>
      diagram.edges.map((link) => {
        const edgeType = resolveEdgeType(project, diagram, link);
        const index = edgeType ? project.edgeTypes.indexOf(edgeType) : -1;
        const level = emphasis.edges.get(link.id);
        return {
          id: link.id,
          type: 'link',
          source: link.source,
          target: link.target,
          sourceHandle: link.fromSide,
          targetHandle: link.toSide,
          selectable: false,
          zIndex: level ? EDGE_Z_INDEX[level] : 0,
          data: {
            link,
            edgeType,
            markerId: index >= 0 ? markers[index].markerId : FALLBACK_MARKER.markerId,
            emphasis: level,
          },
        };
      }),
    [project, diagram, markers, emphasis],
  );

  return (
    <>
      <ArrowMarkers edgeTypes={markers} />
      <ReactFlow
        forceColorMode="light"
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
