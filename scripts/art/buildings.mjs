import { Sprite, stipple, width } from './pixels.mjs';

function windowPane(art, x, y, slope, p) {
  art.poly([[x, y], [x + 8, y + slope], [x + 8, y + slope + 11], [x, y + 11]], p.woodDark);
  art.poly([[x + 1, y + 1], [x + 7, y + slope + 1], [x + 7, y + slope + 9], [x + 1, y + 9]], p.glass);
  art.line(x + 2, y + 2, x + 6, y + slope + 2, p.reflection);
  art.line(x + 4, y + Math.round(slope / 2), x + 4, y + Math.round(slope / 2) + 8, p.windowCross);
  art.line(x + 1, y + 5, x + 7, y + slope + 5, p.windowCross);
  art.line(x - 1, y + 10, x + 8, y + slope + 10, p.sill);
}

function roofTiles(art, roof, x, y, w, h, angle, p) {
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      if (!roof.pixels[row * width + col]) continue;
      const course = row - Math.floor(angle * (col - x));
      if (course % 4 === 0) roof.dot(col, row, p.seam);
      else if (course % 4 === 1) roof.dot(col, row, p.ridge);
      else if ((col + Math.floor(course / 4) * 3) % 7 === 0) roof.dot(col, row, p.seam);
    }
  }
  art.stamp(roof);
}

export function drawPost(art, p) {
  art.poly([[40, 89], [63, 75], [88, 88], [92, 96], [68, 108], [44, 98]], p.shadow);
  art.poly([[41, 74], [62, 64], [86, 73], [86, 92], [67, 104], [41, 91]], p.woodDark);
  const front = new Sprite();
  front.poly([[42, 75], [67, 87], [67, 102], [42, 90]], p.plaster);
  front.poly([[67, 87], [85, 77], [85, 92], [67, 102]], p.plasterShade);
  stipple(front, [42, 74, 44, 28], 330, [p.plaster, p.plasterShade, p.plasterLight], 61);
  art.stamp(front);
  for (const [x, y] of [[43, 78], [47, 83], [44, 87], [57, 86], [58, 91], [70, 93], [79, 87], [78, 93]]) {
    art.line(x, y, x + 2, y + (x < 67 ? 1 : -1), p.brick);
    art.dot(x, y + 1, p.plasterLight);
  }
  art.poly([[51, 86], [53, 85], [58, 88], [59, 91], [59, 98], [51, 94]], p.woodDark);
  art.poly([[52, 87], [57, 89], [57, 97], [52, 94]], p.wood);
  art.line(54, 89, 54, 95, p.woodLight);
  art.dot(56, 93, p.lamp);
  art.line(49, 95, 60, 100, p.sill);
  windowPane(art, 73, 85, -4, p);
  art.poly([[39, 76], [56, 54], [76, 61], [88, 75], [66, 88]], p.woodDark);
  const tiles = new Sprite();
  tiles.poly([[39, 75], [56, 54], [77, 64], [65, 85]], p.tileShade);
  tiles.poly([[56, 54], [73, 53], [88, 74], [65, 86]], p.tile);
  roofTiles(art, tiles, 39, 53, 49, 34, 0.51, { seam: p.tileShade, ridge: p.tileLight });
  art.line(39, 75, 56, 54, p.tileLight);
  art.line(56, 54, 73, 53, p.tileRidge);
  art.line(65, 86, 87, 74, p.tileShade);
  art.poly([[73, 54], [73, 49], [78, 47], [81, 49], [81, 60]], p.brick);
  art.rect(72, 48, 10, 2, p.tileShade);
  art.rect(73, 48, 8, 1, p.tileLight);
  // Envelope sign and freestanding mailbox.
  art.poly([[72, 75], [81, 71], [81, 78], [72, 83]], p.woodDark);
  art.poly([[73, 76], [80, 73], [80, 77], [73, 81]], p.sign);
  art.line(74, 77, 77, 78, p.brick);
  art.line(77, 78, 79, 74, p.brick);
  art.rect(39, 92, 2, 7, p.woodDark);
  art.poly([[35, 87], [40, 86], [44, 89], [44, 93], [40, 95], [35, 93]], p.tileShade);
  art.line(35, 88, 39, 89, p.tileLight);
  art.rect(41, 90, 2, 1, p.sign);
}

export function drawDeliveredParcels(art, p) {
  for (const [x, y] of [[61, 96], [64, 100]]) {
    art.poly([[x - 3, y - 2], [x + 1, y - 4], [x + 6, y - 1], [x + 6, y + 3], [x + 1, y + 6], [x - 3, y + 3]], p.parcelShade);
    art.poly([[x - 3, y - 2], [x + 1, y - 4], [x + 6, y - 1], [x + 1, y + 2]], p.parcel);
    art.line(x - 1, y - 3, x + 4, y, p.sign);
  }
}

export function drawLibrary(art, p) {
  art.poly([[52, 124], [68, 109], [90, 118], [94, 128], [73, 141], [51, 130]], p.shadow);
  art.poly([[54, 117], [73, 109], [91, 117], [91, 129], [73, 140], [54, 130]], p.woodDark);
  const walls = new Sprite();
  walls.poly([[55, 116], [73, 126], [73, 138], [55, 129]], p.libraryWall);
  walls.poly([[73, 126], [90, 117], [90, 129], [73, 138]], p.libraryShade);
  stipple(walls, [55, 118, 36, 20], 190, [p.libraryWall, p.libraryShade, p.sill], 229);
  art.stamp(walls);
  art.line(55, 129, 73, 138, p.sill);
  art.line(73, 138, 90, 129, p.sill);
  art.poly([[51, 116], [57, 109], [59, 104], [64, 98], [81, 103], [94, 115], [74, 128]], p.woodDark);
  const roof = new Sprite();
  roof.poly([[52, 115], [57, 109], [59, 104], [64, 99], [77, 104], [72, 112], [71, 121], [73, 126]], p.slate);
  roof.poly([[64, 99], [81, 102], [93, 115], [73, 126], [71, 121], [72, 112], [77, 104]], p.slateShade);
  roofTiles(art, roof, 52, 99, 42, 28, 0.41, { seam: p.slateShade, ridge: p.slateLight });
  art.line(64, 99, 81, 102, p.slateLight);
  art.line(53, 116, 73, 127, p.slateShade);
  art.poly([[63, 122], [64, 120], [70, 123], [70, 135], [63, 132]], p.woodDark);
  art.line(64, 123, 64, 131, p.woodLight);
  art.dot(68, 130, p.lamp);
  windowPane(art, 78, 125, -4, p);
  art.poly([[56, 111], [64, 114], [64, 121], [56, 117]], p.slateShade);
  art.poly([[57, 112], [59, 112], [61, 114], [63, 114], [63, 118], [61, 118], [57, 116]], p.sign);
  art.line(60, 114, 60, 117, p.woodLight);
  art.poly([[60, 132], [71, 137], [71, 140], [65, 141], [59, 138]], p.libraryShade);
  art.line(60, 134, 70, 139, p.sill);
}
