import type { DragEvent, KeyboardEvent } from 'react';
import { useEffect, useState } from 'react';
import type { WidgetAppearance } from '../shared/appearance';
import { moduleLabels } from '../shared/ipc-contract';
import type { PanelRoute } from '../shared/ipc-contract';
import { islandHeight, islandWidth, sceneModules, sprites } from '../shared/island';
import { linkFromText } from '../shared/parcels';
import type { ParcelWidgetState } from '../shared/parcels';
import type { CardWidgetState } from '../shared/cards';
import { islandFishLimit } from '../shared/fish';

const urls = import.meta.glob<string>(['./assets/**/*.png', '!./assets/pond/*.png'], { eager: true, query: '?url', import: 'default' });
type SpriteName = keyof typeof sprites;
const fishOffsets = [[1, -8], [32, 1], [9, 22]] as const;

function IslandSprite({ name, theme, className }: { name: SpriteName; theme: WidgetAppearance['theme']; className?: string }) {
  const { crop, category } = sprites[name];
  return <image className={className} href={urls[`./assets/${category}/${name}-${theme}.png`]}
    x={crop.x * 2} y={crop.y * 2} width={crop.width * 2} height={crop.height * 2} aria-hidden="true" />;
}

export function IslandScene({ active, open, appearance, parcels, cards }: {
  active: PanelRoute | null;
  open: (route: PanelRoute) => void;
  appearance: WidgetAppearance;
  parcels: ParcelWidgetState;
  cards: CardWidgetState;
}) {
  const { theme, animations, visible } = appearance;
  const [finishedArrival, setFinishedArrival] = useState(0);
  const [finishedSent, setFinishedSent] = useState(0);
  const [finishedReturn, setFinishedReturn] = useState(0);
  const [finishedThrow, setFinishedThrow] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const motion = visible && animations && !reducedMotion;

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const listener = () => setReducedMotion(media.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    if (!motion) {
      setFinishedArrival(parcels.arrival);
      setFinishedSent(parcels.sent);
      setFinishedReturn(cards.returned);
      setFinishedThrow(cards.thrown);
    }
  }, [motion, parcels.arrival, parcels.sent, cards.returned, cards.thrown]);

  function activate(event: KeyboardEvent<SVGGElement>, route: PanelRoute): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) open(route);
    }
  }

  function acceptDrag(event: DragEvent<SVGGElement>): void {
    if (event.dataTransfer.types.some((type) => type === 'text/uri-list' || type === 'text/plain')
      && !event.dataTransfer.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  function dropLink(event: DragEvent<SVGGElement>): void {
    event.preventDefault();
    if (event.dataTransfer.types.includes('Files')) return;
    const uri = event.dataTransfer.getData('text/uri-list').split(/\r?\n/)
      .filter((line) => line && !line.startsWith('#')).join('\n');
    const link = linkFromText(uri || event.dataTransfer.getData('text/plain'));
    if (link) void window.recallGarden.parcels.dropLink(link);
  }

  function dropExcerpt(event: DragEvent<SVGGElement>): void {
    event.preventDefault();
    if (event.dataTransfer.types.includes('Files')) return;
    const text = event.dataTransfer.getData('text/plain');
    if (text.trim()) void window.recallGarden.cards.dropExcerpt(text);
  }

  return <svg className="island" viewBox={`0 0 ${islandWidth} ${islandHeight}`} preserveAspectRatio="none"
    data-motion={motion ? 'on' : 'off'} role="group" aria-label="知识岛">
    <IslandSprite name="terrain" theme={theme} />
    <IslandSprite name="trees" theme={theme} />
    {sceneModules.map(({ route, label }) => <g key={route} className="scene-target" role="button"
      tabIndex={0} aria-label={moduleLabels[route].short} aria-pressed={active === route}
      aria-describedby={route === 'field' || route === 'pond' ? `scene-${route}-status` : undefined}
      onClick={() => open(route)} onKeyDown={(event) => activate(event, route)}
      onDragOver={route === 'post' || route === 'field' ? acceptDrag : undefined}
      onDrop={route === 'post' ? dropLink : route === 'field' ? dropExcerpt : undefined}>
      <title>{route === 'post' && parcels.dueCount ? `明日快递 · ${parcels.dueCount} 件待签收`
        : route === 'field' ? `知识回旋镖 · ${cards.flying} 条飞行中 · ${cards.due} 条已返回`
          : route === 'pond' ? `知识钓鱼池 · ${cards.due} 条待复习` : moduleLabels[route].title}</title>
      {route === 'field' && <desc id="scene-field-status">{cards.flying} 条飞行中，{cards.due} 条已返回待复习</desc>}
      {route === 'pond' && <desc id="scene-pond-status">{cards.due} 条待复习</desc>}
      <IslandSprite name={route} theme={theme} className="scene-art" />
      <path className="scene-hit" d={sprites[route].hit} aria-hidden="true" />
      <rect className="scene-label" {...label} />
      <text x={label.x + label.width / 2} y={label.y + label.height / 2} dy=".35em"
        textAnchor="middle">{moduleLabels[route].short}</text>
    </g>)}
    <g className="ambient" aria-hidden="true">
      {parcels.dueCount > 0 && <g className="widget-parcels" data-count={parcels.dueCount}>
        <g key={parcels.arrival} onAnimationEnd={() => setFinishedArrival(parcels.arrival)}>
          <IslandSprite name="parcels" theme={theme}
            className={motion && parcels.arrival > finishedArrival ? 'parcel-arrival motion' : undefined} />
        </g>
        <rect x="143" y="185" width="27" height="16" className="parcel-count-bg" />
        <text x="156.5" y="196.5" textAnchor="middle" className="parcel-count" textLength={parcels.dueCount >= 100 ? 21 : undefined}
          lengthAdjust="spacingAndGlyphs">{parcels.dueCount}</text>
      </g>}
      {motion && parcels.sent > finishedSent && <g key={parcels.sent} className="parcel-sent motion" onAnimationEnd={() => setFinishedSent(parcels.sent)}>
        <rect x="132" y="152" width="16" height="10" />
        <path d="M133 153l7 5 7-5" fill="none" />
      </g>}
      <IslandSprite name="ripples" theme={theme} className="ripples motion" />
      {cards.due > 0 && <g className="widget-pond" data-count={cards.due}>
        {fishOffsets.slice(0, Math.min(cards.due, islandFishLimit)).map(([dx, dy], index) => <g key={dx + ':' + dy} className="knowledge-fish"
          transform={`translate(${dx} ${dy})`} style={{ animationDelay: `-${index * 2}s` }}>
          <IslandSprite name="fish" theme={theme} className="fish motion" />
        </g>)}
        <IslandCount x={333} y={234} count={cards.due} kind="returned" />
      </g>}
      <IslandSprite name="breeze" theme={theme} className="breeze motion" />
      <g key={cards.thrown + ':' + cards.returned} onAnimationEnd={() => {
        setFinishedThrow(cards.thrown); setFinishedReturn(cards.returned);
      }}>
        <IslandSprite name="boomerang" theme={theme} className={motion && cards.thrown > finishedThrow ? 'card-throw motion'
          : motion && cards.returned > finishedReturn ? 'card-return motion' : cards.flying > 0 ? 'boomerang motion' : undefined} />
      </g>
      {(cards.flying > 0 || cards.due > 0) && <g className="widget-knowledge" data-flying={cards.flying} data-due={cards.due}>
        {cards.flying > 0 && <IslandCount x={202} y={130} count={cards.flying} kind="flying" />}
        {cards.due > 0 && <IslandCount x={235} y={130} count={cards.due} kind="returned" />}
      </g>}
      {theme === 'night' && <IslandSprite name="lanterns" theme={theme} className="lanterns motion" />}
    </g>
  </svg>;
}

function IslandCount({ x, y, count, kind }: { x: number; y: number; count: number; kind: 'flying' | 'returned' }) {
  return <g className={`knowledge-count-mark ${kind}`} transform={`translate(${x} ${y})`}>
    <rect width="26" height="15" />
    <path d={kind === 'flying' ? 'M3 10l4-5v4h3' : 'M3 6h7L6 10z'} />
    <text x="17.5" y="10.8" textAnchor="middle" textLength={count >= 10 ? 13 : undefined} lengthAdjust="spacingAndGlyphs">{count}</text>
  </g>;
}
