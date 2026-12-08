import art from './island-art.json';
import type { PanelRoute } from './ipc-contract';

export interface Rect { x: number; y: number; width: number; height: number }

export const islandWidth = 460;
export const islandHeight = 354;
export const navBounds = { x: 75, y: 13, width: 310, height: 32 };
export const sprites = art.sprites;

type SceneRoute = Exclude<PanelRoute, 'settings' | 'help'>;
export const sceneModules: { route: SceneRoute; label: Rect; point: readonly [number, number] }[] = [
  { route: 'post', label: { x: 84, y: 102, width: 49, height: 17 }, point: [128, 152] },
  { route: 'field', label: { x: 199, y: 104, width: 48, height: 17 }, point: [230, 160] },
  { route: 'pond', label: { x: 310, y: 254, width: 43, height: 17 }, point: [297, 221] },
  { route: 'library', label: { x: 112, y: 273, width: 57, height: 17 }, point: [145, 240] },
];

// Art is painted at half the widget's logical resolution. Data is generated from the PNG alpha.
export const windowPixels: Rect[] = art.region.flatMap(([x, y, span]) =>
  x === undefined || y === undefined || span === undefined ? [] : [{ x: x * 2, y: y * 2, width: span * 2, height: 2 }]);
windowPixels.push(navBounds, ...sceneModules.map(({ label }) => label));
