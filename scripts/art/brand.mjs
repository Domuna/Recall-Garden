import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Sprite } from './pixels.mjs';

const brand = resolve(import.meta.dirname, '../../src/renderer/assets/brand');
const source = new Sprite(32, 32);
const shape = (coordinates, color) => source.poly(coordinates, color);
const ink = 0x314839;
shape([[1, 18], [13, 12], [23, 12], [31, 18], [29, 24], [20, 30], [12, 30], [3, 24]], ink);
shape([[2, 19], [15, 13], [30, 19], [27, 24], [19, 29], [12, 28], [5, 23]], 0x85634a);
shape([[15, 24], [30, 19], [27, 24], [19, 29], [15, 28]], 0x624a3f);
shape([[2, 18], [14, 11], [23, 13], [30, 18], [19, 24], [12, 24]], 0x709b58);
shape([[3, 18], [14, 12], [23, 13], [29, 18], [19, 22], [12, 23]], 0xa1c16e);
shape([[18, 18], [23, 15], [27, 17], [27, 19], [22, 22], [17, 21]], 0x437074);
shape([[18, 19], [23, 16], [26, 17], [25, 19], [22, 21], [18, 21]], 0x67a6aa);
source.line(21, 19, 23, 18, 0xb3d1bb);
shape([[7, 12], [13, 8], [19, 12], [19, 16], [13, 20], [7, 17]], ink);
shape([[8, 11], [14, 13], [14, 18], [8, 16]], 0xe8c38a);
shape([[14, 12], [18, 11], [18, 15], [14, 18]], 0xb58a61);
source.rect(10, 14, 2, 4, 0x745541);
shape([[6, 12], [10, 5], [14, 3], [20, 8], [20, 12], [15, 15], [13, 14], [10, 10]], 0x743e37);
shape([[10, 6], [14, 4], [19, 8], [14, 11]], 0xcf7955);
shape([[14, 11], [19, 8], [19, 11], [15, 13]], 0xa65342);
source.line(12, 6, 16, 9, 0xe39166);
source.line(23, 10, 23, 15, 0x72523c);
shape([[24, 5], [26, 8], [26, 12], [23, 14], [20, 12], [21, 8]], 0x395e44);
shape([[24, 6], [25, 9], [25, 11], [22, 12], [21, 10]], 0x769860);
source.dot(6, 18, 0xf3d887);
source.dot(15, 21, 0xf3d887);

async function image(size) {
  const result = new Sprite(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pixel = source.pixels[Math.floor(y * 32 / size) * source.width + Math.floor(x * 32 / size)];
      if (pixel) result.dot(x, y, pixel);
    }
  }
  return result.png({ x: 0, y: 0, width: size, height: size });
}

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = await Promise.all(sizes.map(image));
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
for (const [index, size] of sizes.entries()) {
  const entry = 6 + index * 16;
  const png = images[index];
  header[entry] = header[entry + 1] = size % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += png.length;
}
await mkdir(brand, { recursive: true });
await Promise.all([
  writeFile(resolve(brand, 'application.png'), images.at(-1)),
  writeFile(resolve(brand, 'application.ico'), Buffer.concat([header, ...images])),
  writeFile(resolve(brand, 'tray.png'), images[0]),
  writeFile(resolve(brand, 'tray@2x.png'), images[3]),
]);
