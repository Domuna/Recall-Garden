import { Sprite, stipple, width } from './pixels.mjs';
import { tuft } from './terrain.mjs';

export function drawField(art, p) {
  art.poly([[92, 78], [114, 64], [137, 77], [136, 81], [115, 95], [92, 82]], p.shadow);
  const patch = new Sprite();
  patch.poly([[93, 77], [114, 64], [136, 77], [115, 91]], p.meadow);
  stipple(patch, [92, 64, 45, 28], 430, [p.meadow, p.grassLight, p.grass, p.grassShade], 87);
  art.stamp(patch);
  for (const [x, y] of [[96, 76], [102, 72], [108, 68], [114, 65], [120, 68], [126, 72], [132, 75]]) {
    art.rect(x, y - 4, 2, 5, p.fence);
    art.dot(x, y - 4, p.fenceLight);
  }
  art.line(96, 74, 114, 63, p.fence);
  art.line(115, 63, 133, 73, p.fence);
  art.line(96, 76, 114, 65, p.fenceLight);
  art.line(115, 65, 133, 75, p.fenceLight);
  art.line(124, 76, 125, 83, p.woodDark);
  art.line(119, 80, 119, 86, p.woodDark);
  art.poly([[118, 70], [123, 67], [128, 69], [130, 73], [129, 78], [123, 81], [118, 79], [116, 75]], p.woodDark);
  art.poly([[119, 71], [124, 68], [128, 71], [128, 76], [123, 79], [119, 77]], p.woodLight);
  art.poly([[120, 72], [124, 70], [127, 72], [127, 75], [124, 77], [120, 75]], p.target);
  art.rect(123, 73, 2, 2, p.sign);
  tuft(art, 98, 80, p, true);
  tuft(art, 105, 86, p, true);
  tuft(art, 126, 87, p, true);
  tuft(art, 133, 80, p);
}

function lily(art, x, y, flower, p) {
  art.poly([[x - 5, y], [x - 1, y - 3], [x + 4, y - 2], [x + 5, y], [x + 2, y + 2], [x - 2, y + 2]], p.lilyShade);
  art.poly([[x - 4, y], [x - 1, y - 2], [x + 3, y - 2], [x + 4, y], [x + 1, y + 1], [x - 2, y]], p.lily);
  art.dot(x - 1, y, p.water);
  if (flower) {
    art.rect(x, y - 2, 3, 2, p.flower);
    art.dot(x + 1, y - 3, p.sign);
  }
}

export function drawPond(art, p) {
  art.poly([[128, 103], [140, 92], [161, 84], [179, 86], [195, 94], [201, 105], [196, 114],
    [181, 124], [159, 127], [141, 121], [129, 112]], p.shoreShade);
  art.poly([[129, 102], [143, 91], [161, 85], [177, 86], [194, 95], [199, 104], [193, 114],
    [179, 122], [160, 125], [143, 119], [131, 110]], p.shore);
  const water = new Sprite();
  water.poly([[132, 103], [145, 93], [162, 88], [177, 89], [191, 96], [196, 104], [191, 112],
    [178, 119], [160, 122], [145, 117], [134, 109]], p.waterEdge);
  water.poly([[138, 103], [149, 95], [164, 91], [176, 92], [189, 98], [193, 104], [189, 110],
    [175, 117], [162, 119], [147, 114], [141, 109]], p.water);
  water.poly([[146, 102], [162, 94], [179, 95], [190, 102], [186, 110], [171, 115],
    [154, 112], [148, 108]], p.waterDeep);
  stipple(water, [132, 88, 64, 35], 760, [p.water, p.waterDeep, p.waterEdge, p.rippleShade], 263);
  for (const [x, y, length] of [[155, 95, 7], [178, 99, 8], [170, 103, 5], [180, 112, 6], [153, 114, 5], [158, 108, 8]]) {
    water.rect(x, y, length, 1, p.rippleShade);
    water.rect(x + 1, y - 1, 2, 1, p.ripple);
  }
  art.stamp(water);
  for (const [x, y] of [[141, 95], [148, 91], [179, 89], [191, 96], [194, 111], [186, 117], [176, 123], [161, 123], [151, 119]]) {
    art.line(x - 1, y, x + 1, y, p.rockLight);
    art.dot(x, y - 1, p.shoreShade);
  }
  lily(art, 177, 96, true, p);
  lily(art, 187, 104, false, p);
  lily(art, 176, 115, true, p);
  // Plank pier and posts sit above the waterline.
  const dock = new Sprite();
  dock.poly([[131, 108], [141, 102], [158, 111], [150, 118], [131, 112]], p.woodDark);
  dock.poly([[131, 108], [141, 102], [158, 111], [149, 115]], p.wood);
  for (let row = 103; row <= 115; row++) {
    for (let col = 131; col < 158; col++) {
      if (dock.pixels[row * width + col] !== (p.wood | 0xff000000) >>> 0) continue;
      const strip = row - Math.floor((col - 131) / 2);
      if (strip % 3 === 0) dock.dot(col, row, p.woodDark);
      else if (strip % 3 === 1) dock.dot(col, row, p.woodLight);
    }
  }
  art.stamp(dock);
  for (const [x, y] of [[134, 107], [141, 103], [149, 114], [155, 111]]) {
    art.rect(x, y - 2, 2, 5, p.woodDark);
    art.dot(x, y - 2, p.woodLight);
  }
  for (const [x, y] of [[137, 101], [143, 96], [186, 115], [195, 104], [185, 92]]) {
    tuft(art, x, y, p);
    art.line(x, y, x + 1, y - 5, p.woodLight);
    art.dot(x + 1, y - 6, p.wood);
  }
}

export function drawFish(art, p) {
  art.poly([[156, 105], [157, 102], [159, 104], [162, 102], [166, 103], [168, 105],
    [165, 107], [161, 107], [159, 106], [156, 108]], p.fish);
  art.line(162, 103, 166, 104, p.sign);
  art.dot(165, 105, p.woodDark);
}

export function drawRipples(art, p) {
  art.rect(151, 98, 6, 1, p.ripple);
  art.rect(152, 99, 2, 1, p.rippleShade);
  art.rect(171, 109, 9, 1, p.ripple);
  art.rect(172, 110, 4, 1, p.rippleShade);
  art.rect(179, 106, 5, 1, p.ripple);
}

export function drawBreeze(art, p) {
  tuft(art, 94, 87, p, true);
  tuft(art, 107, 96, p);
  tuft(art, 191, 112, p);
  for (const [x, y] of [[33, 92], [126, 51], [146, 65], [197, 89], [93, 124]]) {
    art.dot(x, y, p.leafTip);
    art.rect(x - 1, y + 2, 2, 1, p.treeLight);
    art.dot(x + 1, y + 3, p.tree);
  }
}

export function drawBoomerang(art, p) {
  art.poly([[105, 78], [110, 82], [115, 76], [117, 78], [113, 85], [110, 87], [107, 84], [103, 80]], p.woodDark);
  art.poly([[105, 79], [110, 83], [115, 77], [116, 78], [111, 85], [109, 85], [104, 80]], p.parcel);
  art.dot(110, 84, p.lamp);
}

export function drawLanterns(art, p) {
  for (const [x, y] of [[47, 93], [72, 107], [76, 133]]) {
    art.rect(x + 1, y + 1, 1, 5, p.woodDark);
    art.rect(x, y, 3, 3, p.glass);
    art.dot(x + 1, y + 1, p.lamp);
    art.dot(x + 1, y + 3, p.reflection);
  }
}
