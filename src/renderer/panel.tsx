import { lazy, Suspense, useEffect, useState } from 'react';
import type { PointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { moduleLabels, panelEdges } from '../shared/ipc-contract';
import type { PanelEdge, PanelRoute } from '../shared/ipc-contract';
import './post-office.css';
import './knowledge.css';
import './pond.css';
import './library.css';
import './style.css';

const UnifiedSettings = lazy(() => import('./unified-settings').then(({ UnifiedSettings }) => ({ default: UnifiedSettings })));
const LibraryPanel = lazy(() => import('./library-panel').then(({ LibraryPanel }) => ({ default: LibraryPanel })));
const PostOffice = lazy(() => import('./post-office').then(({ PostOffice }) => ({ default: PostOffice })));
const KnowledgePanel = lazy(() => import('./knowledge-panel').then(({ KnowledgePanel }) => ({ default: KnowledgePanel })));
const PondPanel = lazy(() => import('./pond-panel').then(({ PondPanel }) => ({ default: PondPanel })));
const WelcomeGuide = lazy(() => import('./welcome-guide').then(({ WelcomeGuide }) => ({ default: WelcomeGuide })));
const loading = <p role="status">正在打开面板…</p>;

function Panel() {
  const [route, setRoute] = useState<PanelRoute | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [postVisited, setPostVisited] = useState(false);
  const [fieldVisited, setFieldVisited] = useState(false);
  const [restored, setRestored] = useState(0);
  const desktop = window.recallGarden;

  useEffect(() => {
    let awaitingInitialRoute = true;
    const acceptRoute = (next: PanelRoute) => {
      setRoute(next);
      setPanelOpen(true);
      if (next === 'post') setPostVisited(true);
      if (next === 'field') setFieldVisited(true);
    };
    const unlisten = desktop.onPanelRouteChanged((next) => {
      awaitingInitialRoute = false;
      if (next) acceptRoute(next);
      else setPanelOpen(false);
    });
    const unlistenRestore = desktop.backup.onRestored(() => setRestored((value) => value + 1));
    void desktop.getPanelRoute().then((result) => {
      if (awaitingInitialRoute && result.ok && result.data) acceptRoute(result.data);
    });
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void desktop.hidePanel();
    };
    window.addEventListener('keydown', handleEscape);
    return () => {
      awaitingInitialRoute = false;
      unlisten();
      unlistenRestore();
      window.removeEventListener('keydown', handleEscape);
    };
  }, [desktop]);

  if (!route) return null;
  function beginGesture(event: PointerEvent<HTMLElement>, edge?: PanelEdge) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    desktop.movePanel('start', event.clientX, event.clientY, edge);
  }
  function continueGesture(event: PointerEvent<HTMLElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) desktop.movePanel('move');
  }
  const endGesture = () => desktop.movePanel('end');
  return <main className="panel" aria-labelledby="panel-title">
    <header className="panel-header" title="拖动标题可移动面板">
      <h1 id="panel-title" aria-live="polite" onPointerDown={(event) => beginGesture(event)}
        onPointerMove={continueGesture} onLostPointerCapture={endGesture}>{moduleLabels[route].title}</h1>
      <button className="panel-close" type="button" aria-label="关闭面板" onClick={() => void desktop.hidePanel()}>×</button>
    </header>
    <div className="panel-content">
      {postVisited && <div hidden={route !== 'post'}><Suspense fallback={loading}>
        <PostOffice key={restored} active={panelOpen && route === 'post'} />
      </Suspense></div>}
      {fieldVisited && <div hidden={route !== 'field'}><Suspense fallback={loading}>
        <KnowledgePanel key={restored} active={panelOpen && route === 'field'} />
      </Suspense></div>}
      <Suspense key={route} fallback={loading}>
        {panelOpen && route === 'settings' && <UnifiedSettings />}
        {panelOpen && route === 'pond' && <PondPanel />}
        {panelOpen && route === 'library' && <LibraryPanel />}
        {panelOpen && route === 'help' && <WelcomeGuide />}
      </Suspense>
    </div>
    {panelOpen && panelEdges.map((edge) => <span className="panel-sizer" key={edge} aria-hidden="true" data-edge={edge}
      onPointerDown={(event) => beginGesture(event, edge)} onPointerMove={continueGesture} onLostPointerCapture={endGesture} />)}
  </main>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Panel root is missing');
createRoot(root).render(<Panel />);
