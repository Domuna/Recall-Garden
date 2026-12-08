import type { WidgetAppearance } from '../shared/appearance';
import { pondFishLimit } from '../shared/fish';

const art = import.meta.glob<string>(['./assets/pond/*.png', './assets/fish/*.png'], {
  eager: true, query: '?url', import: 'default',
});

const fishSpots = [[41, 46], [65, 38], [71, 53], [83, 61], [55, 71], [45, 62], [84, 46], [67, 75]] as const;
export type PondScenePhase = 'idle' | 'casting' | 'hooked' | 'review' | 'releasing' | 'done';

export function PondScene({ theme, due, phase, motion }: {
  theme: WidgetAppearance['theme']; due: number; phase: PondScenePhase; motion: boolean;
}) {
  const image = (name: string) => art['./assets/pond/' + name + '-' + theme + '.png'];
  const onLine = phase === 'hooked' || phase === 'review';
  const active = phase === 'casting' || onLine || phase === 'releasing';
  return <div className="pond-scene" data-theme={theme} data-phase={phase} data-motion={motion ? 'on' : 'off'} aria-hidden="true">
    <img className="pond-layer" src={image('bank')} alt="" draggable={false} />
    <img className="pond-layer pond-glints" src={image('glints')} alt="" draggable={false} />
    {fishSpots.slice(0, Math.min(due, pondFishLimit)).map(([x, y], index) => <img key={x} className={index === 0 && onLine ? 'pond-fish is-hooked' : 'pond-fish'}
      data-pond-fish="" src={art['./assets/fish/fish-' + theme + '.png']} alt="" draggable={false}
      style={{ left: (index === 0 && onLine ? 58 : x) + '%', top: (index === 0 && onLine ? 49 : y) + '%',
        animationDelay: '-' + index * 660 + 'ms' }} />)}
    <img className="pond-layer pond-rod" src={image('rod')} alt="" draggable={false} />
    {active && <img className="pond-layer pond-line" src={image('line')} alt="" draggable={false} />}
    <img className={'pond-float' + (active ? ' is-cast' : '')} src={image('float')} alt="" draggable={false} />
    {(phase === 'hooked' || phase === 'releasing') && <img className="pond-splash" src={image('splash')} alt="" draggable={false} />}
  </div>;
}
