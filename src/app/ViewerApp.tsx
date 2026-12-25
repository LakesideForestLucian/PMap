import { ReactFlowProvider, useNodesInitialized, useReactFlow, useViewport } from '@xyflow/react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DiagramCanvas } from '../canvas/DiagramCanvas';
import { getViewBounds, type Rect } from '../canvas/viewFit';
import type { Project, View } from '../model/types';
import type { Issue } from '../model/validate';

export type ViewerLoad = { project: Project; warnings: Issue[] } | { errors: Issue[] };

const ZOOM_DURATION = 200;
/** 顶部留出导航条、底部留出画布工具的高度；四边都要容纳伸出卡片外的自环（约 45px）。 */
const FIT_PADDING = { top: '96px', bottom: '80px', x: '64px' } as const;

export function ViewerApp({ load }: { load: ViewerLoad }) {
  if ('errors' in load) {
    return (
      <main className="pm-load-error">
        <h1>无法打开这个文件</h1>
        <ul>
          {load.errors.map((issue, index) => (
            <li key={index}>{issue.message}</li>
          ))}
        </ul>
      </main>
    );
  }
  return (
    <ReactFlowProvider>
      <ViewerShell project={load.project} warnings={load.warnings} />
    </ReactFlowProvider>
  );
}

function ViewerShell({ project, warnings }: { project: Project; warnings: Issue[] }) {
  const diagram = project.diagrams.find((d) => d.id === project.homeDiagramId) ?? project.diagrams[0];
  const [activeViewId, setActiveViewId] = useState<string | null>(diagram.views[0]?.id ?? null);
  const { fitBounds, fitView, zoomIn, zoomOut, zoomTo, getInternalNode } = useReactFlow();
  const isMeasured = useNodesInitialized();
  const hasInitialFit = useRef(false);

  const focusView = useCallback(
    (view: View | undefined, duration: number) => {
      if (!view) {
        void fitView({ padding: FIT_PADDING, duration });
        return;
      }
      const cards: Rect[] = diagram.nodes.flatMap((node) => {
        const internal = getInternalNode(node.id);
        const { width, height } = internal?.measured ?? {};
        if (!internal || !width || !height) return [];
        return [{ ...internal.internals.positionAbsolute, width, height }];
      });
      void fitBounds(getViewBounds(view, cards), { padding: FIT_PADDING, duration });
    },
    [diagram, fitBounds, fitView, getInternalNode],
  );

  useEffect(() => {
    if (!isMeasured || hasInitialFit.current) return;
    hasInitialFit.current = true;
    focusView(diagram.views.find((v) => v.id === activeViewId), 0);
  }, [isMeasured, focusView, diagram, activeViewId]);

  function selectView(view: View) {
    setActiveViewId(view.id);
    focusView(view, 360);
  }

  return (
    <div className="pm-viewer">
      <header className="pm-topbar">
        <div className="pm-breadcrumb">
          <strong>{project.name}</strong>
          <span aria-hidden="true">/</span>
          <span>{diagram.name}</span>
        </div>
        {diagram.views.length > 0 && (
          <nav className="pm-views" aria-label="视角">
            {diagram.views.map((view) => (
              <button key={view.id} aria-pressed={view.id === activeViewId} onClick={() => selectView(view)}>
                {view.name}
              </button>
            ))}
          </nav>
        )}
        {warnings.length > 0 && (
          <span className="pm-warning-badge" title={warnings.map((w) => w.message).join('\n')}>
            {warnings.length} 条提醒
          </span>
        )}
      </header>
      <div className="pm-canvas">
        <DiagramCanvas project={project} diagram={diagram} />
      </div>
      <div className="pm-tools" role="group" aria-label="画布工具">
        <button aria-label="缩小" onClick={() => void zoomOut({ duration: ZOOM_DURATION })}>
          <Minus size={16} />
        </button>
        <button className="pm-zoom-value" title="按 100% 查看" onClick={() => void zoomTo(1, { duration: ZOOM_DURATION })}>
          <ZoomValue />
        </button>
        <button aria-label="放大" onClick={() => void zoomIn({ duration: ZOOM_DURATION })}>
          <Plus size={16} />
        </button>
        <button
          onClick={() => {
            setActiveViewId(null);
            void fitView({ padding: FIT_PADDING, duration: 360 });
          }}
        >
          <Maximize size={15} />
          适应全图
        </button>
      </div>
    </div>
  );
}

function ZoomValue() {
  const { zoom } = useViewport();
  return <>{Math.round(zoom * 100)}%</>;
}
