import { Sprite, seeded, stipple, width } from './pixels.mjs';

export function greenery(art, x, y, scale, p) {
  const q = (ax, ay) => [x + Math.round(ax * scale), y + Math.round(ay * scale)];
  const shape = (points, color) => art.poly(points.map(([ax, ay]) => q(ax, ay)), color);
  shape([[-8, 0], [-1, -4], [9, 0], [6, 3], [-1, 4]], p.shadow);
  art.rect(...q(-1, -5), Math.max(2, Math.round(2 * scale)), Math.max(3, Math.round(6 * scale)), p.trunk);
  shape([[-8, -5], [-6, -10], [-5, -14], [-3, -16], [-1, -21], [2, -19], [4, -15],
    [6, -13], [7, -8], [9, -5], [5, -2], [-3, -2]], p.treeEdge);
  shape([[-7, -6], [-4, -11], [-5, -12], [-2, -16], [-1, -20], [1, -17], [3, -14],
    [2, -11], [5, -8], [4, -5], [-2, -3]], p.tree);
  shape([[-6, -7], [-3, -11], [-4, -12], [-1, -16], [-1, -19], [0, -17], [0, -13],
    [-1, -11], [0, -8], [-3, -6]], p.treeLight);
  art.dot(...q(-2, -12), p.leafTip);
  art.dot(...q(3, -7), p.tree);
  art.dot(...q(-3, -7), p.leafTip);
}

export function tuft(art, x, y, p, blossom = false) {
  art.line(x, y, x, y - 3, p.tree);
  art.line(x, y - 1, x - 2, y - 3, p.treeLight);
  art.line(x, y, x + 2, y - 2, p.treeEdge);
  if (blossom) {
    art.dot(x - 1, y - 4, p.flower);
    art.dot(x, y - 4, p.lamp);
  }
}

export function drawTerrain(art, p) {
  const top = [[15, 97], [113, 42], [117, 42], [215, 96], [215, 100], [117, 154], [113, 154], [15, 101]];
  art.poly([[15, 97], [115, 43], [215, 97], [215, 114], [211, 119], [192, 130], [170, 143],
    [144, 157], [117, 173], [112, 173], [87, 160], [66, 148], [43, 136], [20, 122], [15, 116]], p.rockDeep);
  art.poly([[16, 99], [115, 153], [115, 170], [106, 167], [95, 159], [91, 159], [70, 147],
    [67, 145], [58, 141], [43, 132], [35, 129], [28, 123], [20, 119], [16, 115]], p.rock);
  art.poly([[115, 151], [213, 99], [214, 114], [208, 117], [202, 122], [182, 132], [167, 142],
    [159, 145], [146, 153], [141, 157], [121, 167], [115, 171]], p.rockShade);
  const random = seeded(176);
  for (const side of [-1, 1]) {
    for (let t = 1; t < 96; t += 2) {
      const x = 115 + side * t;
      const y = 152 - Math.round(t * 0.545);
      const detail = random();
      art.rect(x, y + 6 + Math.floor(7 * random()), 1 + Math.floor(4 * detail), 1, side < 0 ? p.rockLight : p.rock);
      if (detail > 0.33) art.rect(x, y + 12 + Math.floor(3 * random()), 2, 1, p.rockDeep);
      if (detail > 0.6) art.rect(x, y + 3, 1, 4, p.edgeShade);
    }
  }
  art.poly(top, p.edge);
  const sod = new Sprite();
  sod.poly([[17, 97], [115, 43], [213, 97], [213, 99], [115, 152], [17, 99]], p.grass);
  const patches = [
    { points: [[30, 91], [70, 72], [99, 70], [110, 88], [73, 108], [41, 105]], color: p.grassLight },
    { points: [[81, 63], [115, 44], [153, 66], [150, 74], [124, 82], [94, 77]], color: p.grassShade },
    { points: [[66, 116], [87, 101], [116, 107], [130, 125], [107, 144], [86, 136]], color: p.grassLight },
    { points: [[151, 82], [180, 80], [210, 97], [178, 116], [154, 117]], color: p.grassShade },
  ];
  for (const { points, color } of patches) sod.poly(points, color);
  stipple(sod, [16, 44, 198, 108], 3350, [p.grass, p.grassShade, p.grassLight, p.edge], 904);
  art.stamp(sod);
  // Soil bed and stepping-stone paths connect each of the four scenes.
  const roads = new Sprite();
  roads.poly([[62, 85], [69, 82], [108, 102], [143, 82], [150, 86], [118, 106], [143, 119],
    [136, 123], [111, 111], [86, 125], [80, 121], [105, 107]], p.pathEdge);
  roads.poly([[64, 85], [70, 84], [110, 104], [144, 84], [147, 86], [115, 106], [140, 118],
    [136, 120], [110, 109], [85, 123], [82, 121], [107, 107]], p.path);
  stipple(roads, [61, 81, 88, 45], 640, [p.pathShade, p.path, p.pathLight], 197);
  art.stamp(roads);
  for (let i = 0; i < 115; i++) {
    const x = 22 + Math.floor(random() * 187);
    const y = 48 + Math.floor(random() * 102);
    if (!sod.pixels[y * width + x] || !sod.pixels[(y - 4) * width + x - 2]
      || !sod.pixels[(y - 3) * width + x + 2] || roads.pixels[y * width + x]) continue;
    tuft(art, x, y, p, i % 7 === 0);
  }
  art.line(18, 101, 67, 128, p.edgeShade);
  art.line(68, 128, 114, 153, p.edgeShade);
  art.line(117, 153, 213, 100, p.edgeShade);
  for (let t = 0; t < 92; t += 3) {
    if (random() > 0.48) continue;
    const side = random() > 0.5 ? 1 : -1;
    const x = 115 + side * t;
    const y = 153 - Math.round(t * 0.545);
    art.rect(x, y - 2, 1, 2 + Math.floor(random() * 4), p.edge);
  }
}

export function drawTrees(art, p) {
  for (const [x, y, scale] of [[104, 61, 0.65], [129, 60, 0.85], [148, 73, 0.6], [88, 72, 0.7],
    [35, 102, 0.88], [199, 100, 0.83], [43, 112, 0.68], [189, 119, 0.7], [96, 136, 0.8]]) {
    greenery(art, x, y, scale, p);
  }
}
