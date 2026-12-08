import { seeded, width } from './pixels.mjs';

export const pondWidth = 200;
export const pondHeight = 120;

const colors = {
  shade: ['4e644c', '273b3d'], grass: ['829a63', '40594b'], moss: ['a4af72', '526e56'],
  stem: ['536e52', '314d46'], tip: ['9ab679', '6d8867'], canopy: ['63865e', '36554c'],
  canopyShade: ['436956', '293f40'], canopyLight: ['82a06b', '4c6956'],
  soil: ['6b6954', '3d4843'], sand: ['bfa681', '686657'], sandLight: ['d2bc92', '818172'],
  rock: ['89917e', '556563'], rockLight: ['b3b9a6', '7f9286'], rockShade: ['5b6c64', '3e5353'],
  edge: ['8dae98', '567e78'], shallow: ['78a59a', '426d72'], water: ['629391', '355f6e'],
  deep: ['517f86', '294c61'], ripple: ['b0c4ac', '7196a0'], fleck: ['80a69c', '507d8a'],
  woodDeep: ['543d34', '302c34'], wood: ['9b7252', '67554e'], woodLight: ['bc9268', '8d7762'],
  grain: ['815e47', '51464a'], post: ['d5ac77', 'ad8d67'], bloom: ['dd9a86', 'bd8794'],
  blush: ['ecc3a1', 'e8ae9e'], lamp: ['e6c88c', 'ffd68d'], line: ['e4d6af', 'b7b5a0'],
  float: ['b86d52', 'd98f74'], foam: ['d5dbbd', 'a5c6be'],
};

export function pondPalette(index) {
  return Object.fromEntries(Object.entries(colors).map(([name, pair]) => [name, Number.parseInt(pair[index], 16)]));
}

function shrub(art, x, y, p, light = true) {
  art.poly([[x - 13, y + 4], [x - 10, y - 6], [x - 6, y - 7], [x - 4, y - 12],
    [x + 3, y - 14], [x + 7, y - 9], [x + 12, y - 8], [x + 15, y - 1],
    [x + 10, y + 5], [x - 5, y + 7]], p.canopyShade);
  art.poly([[x - 11, y + 2], [x - 9, y - 5], [x - 5, y - 6], [x - 2, y - 11],
    [x + 3, y - 12], [x + 7, y - 7], [x + 11, y - 6], [x + 13, y - 1],
    [x + 8, y + 3], [x - 2, y + 5]], p.canopy);
  art.poly([[x - 8, y - 3], [x - 2, y - 10], [x + 2, y - 10], [x + 5, y - 7],
    [x + 3, y - 5], [x - 3, y - 4], [x - 6, y + 1]], light ? p.canopyLight : p.stem);
  for (const [dx, dy] of [[-7, -1], [-3, -6], [1, -8], [4, -3], [8, -4], [7, 1]]) {
    art.rect(x + dx, y + dy, 2, 1, light ? p.moss : p.canopyLight);
  }
}

function stone(art, x, y, w, p) {
  art.poly([[x, y], [x + 2, y - 2], [x + w - 2, y - 2], [x + w, y],
    [x + w - 2, y + 2], [x + 1, y + 2]], p.rockShade);
  art.rect(x + 2, y - 1, w - 4, 2, p.rock);
  art.rect(x + 2, y - 2, w - 4, 1, p.rockLight);
}

function reeds(art, x, y, p) {
  art.rect(x - 3, y, 8, 1, p.shade);
  art.line(x, y, x - 3, y - 10, p.stem);
  art.line(x + 1, y, x + 1, y - 14, p.tip);
  art.line(x + 2, y, x + 6, y - 8, p.tip);
  art.line(x - 1, y - 1, x - 6, y - 5, p.moss);
  art.line(x + 3, y - 3, x + 6, y - 3, p.moss);
  art.rect(x, y - 16, 2, 4, p.grain);
  art.rect(x - 3, y - 11, 1, 3, p.woodLight);
}

function pad(art, x, y, p, bloom = false) {
  art.poly([[x - 6, y], [x - 3, y - 3], [x + 4, y - 3], [x + 7, y - 1],
    [x + 5, y + 2], [x + 1, y + 3], [x - 4, y + 2]], p.shade);
  art.poly([[x - 5, y - 1], [x - 2, y - 3], [x + 4, y - 3], [x + 6, y - 1],
    [x + 4, y + 1], [x - 3, y + 2]], p.canopy);
  art.line(x - 3, y - 2, x, y - 2, p.tip);
  art.line(x + 2, y, x + 5, y + 1, p.water);
  if (bloom) {
    art.poly([[x - 3, y - 1], [x - 4, y - 5], [x - 1, y - 4], [x + 1, y - 7],
      [x + 3, y - 4], [x + 5, y - 5], [x + 3, y - 1]], p.bloom);
    art.rect(x, y - 4, 3, 2, p.blush);
    art.dot(x + 1, y - 3, p.lamp);
  }
}

function dock(art, p) {
  const start = 6;
  art.poly([[start, 92], [56, 63], [89, 77], [39, 108], [39, 114], [start, 100]], p.woodDeep);
  art.poly([[start, 91], [56, 62], [89, 76], [39, 106]], p.wood);
  for (let step = 0; step <= 9; step++) {
    const leftX = start + step * 5;
    const topY = 91 - step * 3;
    art.line(leftX, topY, leftX + 32, topY + 14, p.woodDeep);
    art.line(leftX + 2, topY + 1, leftX + 32, topY + 14, p.woodLight);
    art.line(leftX + 12, topY + 5, leftX + 19, topY + 8, p.grain);
    art.dot(leftX + 4, topY + 2, p.post);
    art.dot(leftX + 29, topY + 13, p.grain);
  }
  art.line(39, 106, 88, 77, p.post);
  art.line(40, 109, 88, 80, p.grain);
  for (const [x, y] of [[13, 89], [56, 63], [84, 75], [37, 104]]) {
    art.rect(x + 1, y - 6, 4, 13, p.woodDeep);
    art.rect(x + 1, y - 7, 3, 11, p.woodLight);
    art.rect(x + 1, y - 8, 4, 2, p.post);
    art.rect(x + 1, y - 3, 4, 1, p.grain);
  }
  art.rect(30, 77, 2, 9, p.woodDeep);
  art.rect(28, 73, 6, 5, p.woodDeep);
  art.rect(29, 74, 4, 3, p.lamp);
  art.dot(30, 75, p.blush);
  art.rect(29, 72, 4, 1, p.post);
}

export function drawPondScene(art, p) {
  art.rect(0, 0, pondWidth, pondHeight, p.grass);
  art.poly([[0, 0], [200, 0], [200, 28], [164, 19], [123, 16], [101, 23], [63, 26], [35, 43], [0, 54]], p.shade);
  art.poly([[0, 54], [23, 44], [33, 50], [27, 62], [38, 80], [23, 99], [8, 103], [0, 108]], p.soil);
  art.poly([[0, 58], [20, 48], [26, 51], [22, 63], [32, 79], [20, 95], [6, 96], [0, 101]], p.sand);
  art.line(2, 74, 17, 65, p.sandLight);
  art.line(4, 85, 20, 75, p.sandLight);
  art.poly([[25, 67], [35, 48], [66, 28], [106, 17], [148, 18], [183, 30], [200, 49],
    [200, 81], [177, 104], [134, 119], [78, 119], [43, 105], [24, 86]], p.shade);
  art.poly([[30, 66], [40, 48], [69, 32], [106, 21], [147, 22], [180, 34], [198, 51],
    [198, 78], [174, 101], [132, 116], [79, 115], [46, 102], [29, 84]], p.soil);
  art.poly([[34, 65], [44, 48], [72, 33], [109, 24], [146, 25], [179, 37], [195, 53],
    [196, 77], [172, 98], [131, 112], [79, 112], [48, 99], [33, 82]], p.edge);
  art.poly([[38, 64], [49, 49], [75, 35], [111, 26], [147, 28], [178, 39], [193, 55],
    [192, 77], [171, 96], [131, 110], [80, 109], [50, 97], [37, 81]], p.shallow);
  art.poly([[44, 63], [55, 49], [82, 38], [113, 31], [145, 31], [174, 42], [190, 56],
    [186, 76], [167, 94], [130, 106], [84, 105], [54, 94], [43, 79]], p.water);
  art.poly([[60, 63], [69, 51], [94, 43], [123, 38], [151, 41], [172, 50], [181, 63],
    [173, 80], [151, 90], [124, 98], [94, 96], [67, 85]], p.deep);
  const random = seeded(41907);
  for (let mark = 0; mark < 1250; mark++) {
    const x = Math.floor(random() * pondWidth);
    const y = Math.floor(random() * pondHeight);
    const base = art.pixels[y * width + x];
    const water = [p.water, p.deep, p.shallow].some((color) => base === (color | 0xff000000) >>> 0);
    if (water) {
      art.dot(x, y, mark % 4 === 0 ? p.fleck : p.water);
      if (mark % 7 === 0 && x < 193) art.dot(x + 1, y, p.fleck);
    } else if (base === (p.grass | 0xff000000) >>> 0) art.dot(x, y, mark % 3 ? p.moss : p.stem);
  }
  for (const [x, y, w] of [[42, 47, 8], [51, 41, 6], [63, 36, 5], [96, 25, 9], [118, 22, 7], [154, 27, 8],
    [175, 35, 7], [192, 47, 6], [190, 83, 8], [165, 103, 8], [119, 114, 8], [101, 114, 6], [66, 110, 5], [51, 103, 7]]) stone(art, x, y, w, p);
  for (const [x, y, w] of [[61, 52, 12], [86, 48, 11], [116, 41, 9], [120, 49, 19], [155, 57, 14],
    [67, 63, 8], [96, 65, 13], [134, 67, 18], [163, 80, 9], [114, 90, 19], [76, 97, 13], [145, 93, 10]]) {
    art.rect(x, y, w, 1, p.fleck);
    art.rect(x + 2, y - 1, Math.floor(w / 3), 1, p.shallow);
  }
  for (const [x, y, bloom] of [[161, 44, true], [171, 49, false], [157, 52, false], [176, 87, true], [164, 94, false],
    [81, 97, true], [68, 94, false], [52, 57, false], [46, 63, true]]) pad(art, x, y, p, bloom);
  for (const [x, y] of [[-4, 16], [9, 17], [28, 22], [38, 18], [58, 17], [69, 10], [83, 12],
    [111, 7], [134, 12], [149, 13], [166, 15], [186, 22], [199, 26], [199, 112], [182, 119], [17, 122], [3, 113]]) shrub(art, x, y, p, x % 2 > 0);
  for (const [x, y] of [[22, 44], [36, 52], [47, 43], [71, 31], [137, 23], [183, 38], [193, 50], [189, 85], [175, 108], [48, 114], [8, 110]]) reeds(art, x, y, p);
  dock(art, p);
}

export function drawWaterGlints(art, p) {
  for (const [x, y, w] of [[73, 53, 9], [107, 46, 11], [126, 56, 8], [147, 62, 13], [99, 71, 8],
    [58, 92, 9], [129, 86, 12], [157, 82, 8], [100, 100, 11], [177, 70, 7]]) {
    art.rect(x, y, w, 1, p.fleck);
    art.rect(x + 2, y - 1, Math.floor(w / 2), 1, p.ripple);
    art.dot(x - 3, y, p.fleck);
  }
}

export function drawRod(art, p) {
  art.line(50, 86, 61, 72, p.woodDeep);
  art.line(60, 73, 76, 58, p.woodDeep);
  art.line(75, 58, 88, 50, p.woodDeep);
  art.line(52, 85, 63, 71, p.woodLight);
  art.line(61, 72, 76, 58, p.woodLight);
  art.line(76, 58, 88, 50, p.post);
  art.rect(53, 79, 4, 3, p.post);
  art.rect(55, 80, 3, 3, p.woodDeep);
  art.dot(55, 80, p.lamp);
}

export function drawLine(art, p) {
  art.line(88, 50, 102, 57, p.line);
  art.line(102, 57, 119, 67, p.line);
}

export function drawFloat(art, p) {
  art.rect(3, 0, 1, 3, p.woodDeep);
  art.rect(2, 2, 3, 2, p.float);
  art.rect(1, 4, 5, 2, p.float);
  art.rect(2, 6, 3, 1, p.foam);
  art.dot(3, 4, p.blush);
}

export function drawSplash(art, p) {
  art.line(3, 9, 9, 8, p.ripple);
  art.line(11, 9, 19, 9, p.foam);
  art.line(6, 12, 17, 12, p.ripple);
  art.line(6, 7, 3, 4, p.foam);
  art.line(16, 6, 20, 3, p.foam);
  art.rect(11, 2, 2, 2, p.foam);
  art.dot(1, 7, p.foam);
  art.dot(24, 8, p.ripple);
}
