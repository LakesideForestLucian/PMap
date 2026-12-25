import { ReactFlowProvider, useNodesInitialized, useReactFlow, useViewport } from '@xyflow/react';
import { ListTree, Maximize, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DiagramCanvas } from '../canvas/DiagramCanvas';
import { getViewBounds, type Rect } from '../canvas/viewFit';
import { getItemReferrers, getPlaybackEmphasis } from '../model/derive';
import type { Diagram, Project, View } from '../model/types';
import type { Issue } from '../model/validate';
import { CatalogPanel } from '../player/CatalogPanel';
import { PlayerBar } from '../player/PlayerBar';
import { usePlayback } from '../player/usePlayback';

export type ViewerLoad = { project: Project; warnings: Issue[] } | { errors: Issue[] };

const ZOOM_DURATION = 200;
const VIEW_DURATION = 360;
/** 顶部留出导航条、底部留出播放条和画布工具的高度；四边都要容纳伸出卡片外的自环（约 45px）。 */
const FIT_PADDING = { top: '96px', bottom: '120px', x: '64px' } as const;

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
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [tableId, setTableId] = useState(project.tables[0]?.id ?? '');
  const [locatedItemId, setLocatedItemId] = useState<string | null>(null);
  const playback = usePlayback(diagram.paths);
  const { path, stepIndex } = playback;
  const focusView = useViewFocus(diagram);

  useEffect(() => setLocatedItemId(null), [path, tableId]);
  const emphasis = useMemo(() => getPlaybackEmphasis(diagram, path, stepIndex), [diagram, path, stepIndex]);
  const locatedNodeIds = useMemo(
    () => new Set(path && locatedItemId ? getItemReferrers(project, diagram, path, tableId, locatedItemId) : []),
    [project, diagram, path, tableId, locatedItemId],
  );

  return (
    <div className="pm-viewer">
      <TopBar
        project={project}
        diagram={diagram}
        warnings={warnings}
        activeViewId={activeViewId}
        onSelectView={(view) => {
          setActiveViewId(view.id);
          focusView(view, VIEW_DURATION);
        }}
        panelLabel={project.tables.find((t) => t.id === tableId)?.name ?? '数据表'}
        isPanelOpen={isPanelOpen}
        onTogglePanel={() => setIsPanelOpen(!isPanelOpen)}
      />
      <div className="pm-canvas">
        <DiagramCanvas project={project} diagram={diagram} emphasis={emphasis} locatedNodeIds={locatedNodeIds} />
      </div>
      <InitialFit diagram={diagram} viewId={activeViewId} focusView={focusView} />
      {isPanelOpen && (
        <CatalogPanel
          project={project}
          diagram={diagram}
          path={path}
          stepIndex={stepIndex}
          tableId={tableId}
          onTableChange={setTableId}
          locatedItemId={locatedItemId}
          onLocate={setLocatedItemId}
          onClose={() => setIsPanelOpen(false)}
        />
      )}
      {diagram.paths.length > 0 && <PlayerBar paths={diagram.paths} playback={playback} />}
      <CanvasTools onFitAll={() => setActiveViewId(null)} />
    </div>
  );
}

interface TopBarProps {
  project: Project;
  diagram: Diagram;
  warnings: Issue[];
  activeViewId: string | null;
  onSelectView: (view: View) => void;
  panelLabel: string;
  isPanelOpen: boolean;
  onTogglePanel: () => void;
}

function TopBar({ project, diagram, warnings, activeViewId, onSelectView, panelLabel, isPanelOpen, onTogglePanel }: TopBarProps) {
  return (
    <header className="pm-topbar">
      <div className="pm-breadcrumb">
        <strong>{project.name}</strong>
        <span aria-hidden="true">/</span>
        <span>{diagram.name}</span>
      </div>
      {diagram.views.length > 0 && (
        <nav className="pm-views" aria-label="视角">
          {diagram.views.map((view) => (
            <button key={view.id} aria-pressed={view.id === activeViewId} onClick={() => onSelectView(view)}>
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
      {project.tables.length > 0 && (
        <button className="pm-panel-toggle" aria-pressed={isPanelOpen} onClick={onTogglePanel}>
          <ListTree size={16} />
          {panelLabel}
        </button>
      )}
    </header>
  );
}

/** 视角定位：保存的矩形 ∪ 其中卡片的实际范围（F5.5）；没有视角时适应全图。 */
function useViewFocus(diagram: Diagram) {
  const { fitBounds, fitView, getInternalNode } = useReactFlow();
  return useCallback(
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
}

/** 卡片测量完成后，定位到当前视角一次。 */
function InitialFit({ diagram, viewId, focusView }: { diagram: Diagram; viewId: string | null; focusView: ReturnType<typeof useViewFocus> }) {
  const isMeasured = useNodesInitialized();
  const hasFitted = useRef(false);
  useEffect(() => {
    if (!isMeasured || hasFitted.current) return;
    hasFitted.current = true;
    focusView(diagram.views.find((v) => v.id === viewId), 0);
  }, [isMeasured, focusView, diagram, viewId]);
  return null;
}

function CanvasTools({ onFitAll }: { onFitAll: () => void }) {
  const { fitView, zoomIn, zoomOut, zoomTo } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <div className="pm-tools" role="group" aria-label="画布工具">
      <button aria-label="缩小" onClick={() => void zoomOut({ duration: ZOOM_DURATION })}>
        <Minus size={16} />
      </button>
      <button className="pm-zoom-value" title="按 100% 查看" onClick={() => void zoomTo(1, { duration: ZOOM_DURATION })}>
        {Math.round(zoom * 100)}%
      </button>
      <button aria-label="放大" onClick={() => void zoomIn({ duration: ZOOM_DURATION })}>
        <Plus size={16} />
      </button>
      <button
        onClick={() => {
          onFitAll();
          void fitView({ padding: FIT_PADDING, duration: VIEW_DURATION });
        }}
      >
        <Maximize size={15} />
        适应全图
      </button>
    </div>
  );
}
