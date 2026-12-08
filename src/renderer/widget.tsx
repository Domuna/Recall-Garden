import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { moduleLabels } from '../shared/ipc-contract';
import type { PanelRoute } from '../shared/ipc-contract';
import type { WidgetAppearance } from '../shared/appearance';
import { islandHeight, islandWidth, navBounds } from '../shared/island';
import { IslandScene } from './island-scene';
import { emptyParcelWidget } from '../shared/parcels';
import { emptyCardWidget } from '../shared/cards';
import './style.css';

const navigation: PanelRoute[] = ['post', 'field', 'pond', 'library', 'settings'];

function Widget() {
  const [route, setRoute] = useState<PanelRoute | null>(null);
  const [appearance, setAppearance] = useState<WidgetAppearance>({ theme: 'day', animations: false, visible: false });
  const [parcels, setParcels] = useState(emptyParcelWidget);
  const [cards, setCards] = useState(emptyCardWidget);
  const desktop = window.recallGarden;
  useEffect(() => desktop.onPanelRouteChanged(setRoute), [desktop]);
  useEffect(() => {
    let initial = true;
    const unlisten = desktop.onWidgetAppearanceChanged((next) => {
      initial = false;
      setAppearance(next);
    });
    void desktop.getWidgetAppearance().then((result) => {
      if (initial && result.ok) setAppearance(result.data);
    });
    return () => { initial = false; unlisten(); };
  }, [desktop]);
  useEffect(() => {
    let initial = true;
    const unlisten = desktop.cards.onWidgetChanged((state) => { initial = false; setCards(state); });
    void desktop.cards.widgetState().then((result) => { if (initial && result.ok) setCards(result.data); });
    return () => { initial = false; unlisten(); };
  }, [desktop]);
  useEffect(() => {
    let initial = true;
    const unlisten = desktop.parcels.onWidgetChanged((state) => { initial = false; setParcels(state); });
    void desktop.parcels.widgetState().then((result) => { if (initial && result.ok) setParcels(result.data); });
    return () => { initial = false; unlisten(); };
  }, [desktop]);

  function open(next: PanelRoute) { void desktop.openPanel(next); }
  function close() { void desktop.hidePanel(); }

  return <main aria-label="Recall Garden" data-theme={appearance.theme}
    onKeyDown={(event) => { if (event.key === 'Escape') close(); }}>
    <nav className="quick-nav" aria-label="小岛快捷导航" style={{
      left: `${100 * navBounds.x / islandWidth}%`, top: `${100 * navBounds.y / islandHeight}%`,
      width: `${100 * navBounds.width / islandWidth}%`, height: `${100 * navBounds.height / islandHeight}%`,
    }}>
      <span className="drag-handle" title="拖动小岛" aria-hidden="true">⠿</span>
      <button type="button" aria-pressed={route === null} onClick={close}>小岛</button>
      {navigation.map((item) => <button type="button" key={item} onClick={() => open(item)} aria-pressed={route === item}>
        {moduleLabels[item].short}
      </button>)}
    </nav>
    <IslandScene active={route} open={open} appearance={appearance} parcels={parcels} cards={cards} />
  </main>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Widget root is missing');
createRoot(root).render(<Widget />);
