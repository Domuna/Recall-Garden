// Original Recall Garden sprites. Coordinates are 1 art pixel = 2 logical pixels at standard size.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Sprite } from './pixels.mjs';
import { drawTerrain, drawTrees } from './terrain.mjs';
import { drawPost, drawLibrary, drawDeliveredParcels } from './buildings.mjs';
import { drawField, drawPond, drawFish, drawRipples, drawBreeze, drawBoomerang, drawLanterns } from './garden.mjs';
import { drawPondScene, drawWaterGlints, drawRod, drawLine, drawFloat, drawSplash, pondHeight, pondWidth, pondPalette } from './pond-panel.mjs';

const colors = {
  rockDeep: ['483c32', '252a39'], rock: ['977251', '555161'], rockShade: ['71513f', '3d3b50'],
  rockLight: ['ae8c62', '696270'], grass: ['91ae62', '426353'], grassShade: ['7b9e57', '345649'],
  grassLight: ['a9bd70', '52735c'], meadow: ['bed183', '587965'], edge: ['607c48', '2b4c44'],
  edgeShade: ['486642', '253e3d'], pathEdge: ['8b8b60', '495650'], path: ['ccaa76', '777063'],
  pathLight: ['dcc28b', '908274'], pathShade: ['b7a173', '645f61'], shadow: ['68854e', '2c4942'],
  treeEdge: ['395d43', '264741'], tree: ['547b49', '3a5c4c'], treeLight: ['719b55', '4b6d55'],
  leafTip: ['92ac5d', '618165'], trunk: ['765138', '504959'], flower: ['dd9267', 'a887a2'],
  lamp: ['f6d492', 'ffe5a6'], woodDark: ['573b34', '2e2d3b'], wood: ['a8774c', '65504c'],
  woodLight: ['c59861', '8c7056'], plaster: ['e8cf9e', '877765'], plasterShade: ['c2a374', '6c6159'],
  plasterLight: ['f1dbad', '9a856b'], brick: ['ae6b52', '794f59'], glass: ['79a6a3', 'efb666'],
  reflection: ['bfcac2', 'ffe0a0'], windowCross: ['627a74', 'a77752'], sill: ['ded4ae', '82776b'],
  tileShade: ['854c46', '50384e'], tile: ['b8634f', '804c61'], tileLight: ['d78262', '9a596a'],
  tileRidge: ['e39372', 'ae6873'], sign: ['f0dfab', 'e2c68d'], parcel: ['cf9762', '986a53'],
  parcelShade: ['936541', '634550'], libraryWall: ['ced2ad', '727c74'], libraryShade: ['aab59a', '506460'],
  slate: ['73958d', '416279'], slateShade: ['4d7471', '304c63'], slateLight: ['95b1a2', '577a8b'],
  fence: ['a9a078', '686d5e'], fenceLight: ['dfd1a2', '969479'], target: ['b9694f', '8c5260'],
  lilyShade: ['487557', '294e50'], lily: ['7ca752', '476b61'], water: ['559ca3', '305f77'],
  waterEdge: ['7cb2a7', '457485'], waterDeep: ['47858f', '264b67'], shoreShade: ['537968', '354c57'],
  shore: ['9ab296', '627876'], rippleShade: ['659e9e', '436b83'], ripple: ['a7c6b4', '7695aa'],
  fish: ['db9e65', 'b17d72'],
};
const themes = ['day', 'night'];
const palette = (index) => Object.fromEntries(Object.entries(colors).map(([key, pair]) => [key, Number.parseInt(pair[index], 16)]));
const artwork = {
  terrain: ['terrain', drawTerrain],
  trees: ['props', drawTrees],
  post: ['buildings', drawPost],
  parcels: ['props', drawDeliveredParcels],
  field: ['props', drawField],
  pond: ['terrain', drawPond],
  library: ['buildings', drawLibrary],
  fish: ['fish', drawFish],
  ripples: ['effects', drawRipples],
  breeze: ['effects', drawBreeze],
  boomerang: ['effects', drawBoomerang],
  lanterns: ['effects', drawLanterns],
};
const root = resolve(import.meta.dirname, '../..');
const assets = join(root, 'src/renderer/assets');
const composite = new Sprite();
const sprites = {};
const interactive = new Set(['post', 'field', 'pond', 'library']);

for (const [name, [category, paint]] of Object.entries(artwork)) {
  const layer = new Sprite();
  const versions = themes.map((_, index) => {
    const sprite = new Sprite();
    paint(sprite, palette(index));
    layer.stamp(sprite);
    return sprite;
  });
  const spans = layer.spans();
  const x = Math.min(...spans.map(([left]) => left));
  const y = spans[0][1];
  const right = Math.max(...spans.map(([left, , run]) => left + run));
  const bottom = spans.at(-1)[1] + 1;
  const crop = { x, y, width: right - x, height: bottom - y };
  sprites[name] = { crop, category };
  if (interactive.has(name)) {
    sprites[name].hit = spans.map(([left, row, run]) => `M${left * 2},${row * 2}h${run * 2}v2h-${run * 2}z`).join('');
  }
  if (name !== 'fish' && name !== 'parcels' && category !== 'effects') composite.stamp(layer);
  await mkdir(join(assets, category), { recursive: true });
  for (const [index, theme] of themes.entries()) {
    await writeFile(join(assets, category, `${name}-${theme}.png`), await versions[index].png(crop));
  }
}

const data = JSON.stringify({ sprites, region: composite.spans() });
await writeFile(join(root, 'src/shared/island-art.json'), `${data}\n`);
console.info(`Generated ${Object.keys(sprites).length * themes.length} original sprites and native region data.`);

// Panel art stays outside the island's native hit geometry.
const pondFolder = join(assets, 'pond');
await mkdir(pondFolder, { recursive: true });
const pondLayers = [
  ['bank', drawPondScene, pondWidth, pondHeight],
  ['glints', drawWaterGlints, pondWidth, pondHeight],
  ['rod', drawRod, pondWidth, pondHeight],
  ['line', drawLine, pondWidth, pondHeight],
  ['float', drawFloat, 7, 8],
  ['splash', drawSplash, 25, 14],
];
for (const [name, paint, width, height] of pondLayers) {
  for (const [index, theme] of themes.entries()) {
    const sprite = new Sprite();
    paint(sprite, pondPalette(index));
    await writeFile(join(pondFolder, `${name}-${theme}.png`), await sprite.png({ x: 0, y: 0, width, height }));
  }
}
console.info(`Generated ${pondLayers.length * themes.length} pond panel layers.`);
