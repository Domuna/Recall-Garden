import { crc32, deflateSync } from 'node:zlib';

export const width = 230;
export const height = 177;

export function seeded(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0x100000000;
  };
}

function packChunk(type, data) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length);
  header.write(type, 4, 'ascii');
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(data, crc32(header.subarray(4))));
  return Buffer.concat([header, data, checksum]);
}

export class Sprite {
  constructor(w = width, h = height) {
    this.width = w;
    this.height = h;
    this.pixels = new Uint32Array(w * h);
  }

  dot(x, y, color) {
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) this.pixels[y * this.width + x] = (color | 0xff000000) >>> 0;
  }

  rect(x, y, w, h, color) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) this.dot(col, row, color);
    }
  }

  line(x, y, endX, endY, color) {
    const dx = Math.abs(endX - x);
    const dy = -Math.abs(endY - y);
    const stepX = x < endX ? 1 : -1;
    const stepY = y < endY ? 1 : -1;
    let error = dx + dy;
    while (true) {
      this.dot(x, y, color);
      if (x === endX && y === endY) break;
      const next = 2 * error;
      if (next >= dy) { error += dy; x += stepX; }
      if (next <= dx) { error += dx; y += stepY; }
    }
  }

  poly(points, color) {
    const top = Math.min(...points.map(([, y]) => y));
    const bottom = Math.max(...points.map(([, y]) => y));
    for (let row = top; row < bottom; row++) {
      const y = row + 0.5;
      const crossings = [];
      let previous = points.at(-1);
      for (const current of points) {
        const [x0, y0] = previous;
        const [x1, y1] = current;
        if ((y0 <= y && y < y1) || (y1 <= y && y < y0)) crossings.push(x0 + (y - y0) * (x1 - x0) / (y1 - y0));
        previous = current;
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        for (let x = Math.ceil(crossings[i] - 0.5); x < Math.ceil(crossings[i + 1] - 0.5); x++) this.dot(x, row, color);
      }
    }
  }

  stamp(other) {
    other.pixels.forEach((pixel, index) => { if (pixel) this.pixels[index] = pixel; });
  }

  spans() {
    const { width, height } = this;
    const spans = [];
    for (let y = 0; y < height; y++) {
      let x = 0;
      while (x < width) {
        if (!this.pixels[y * width + x]) { x++; continue; }
        const left = x;
        while (x < width && this.pixels[y * width + x]) x++;
        spans.push([left, y, x - left]);
      }
    }
    return spans;
  }

  async png({ x, y, width: w, height: h }) {
    const data = Buffer.alloc((w * 4 + 1) * h);
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        const pixel = this.pixels[(y + row) * this.width + x + col];
        data.writeUInt32BE(((pixel << 8) | (pixel >>> 24)) >>> 0, row * (w * 4 + 1) + 1 + col * 4);
      }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(w);
    header.writeUInt32BE(h, 4);
    header[8] = 8;
    header[9] = 6;
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      packChunk('IHDR', header), packChunk('IDAT', deflateSync(data)), packChunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

export function stipple(sprite, box, count, colors, seed, mask) {
  const random = seeded(seed);
  const canPaint = mask ?? ((x, y) => sprite.pixels[y * width + x] !== 0);
  for (let i = 0; i < count; i++) {
    const x = box[0] + Math.floor(random() * box[2]);
    const y = box[1] + Math.floor(random() * box[3]);
    const color = colors[Math.floor(random() * colors.length)];
    if (canPaint(x, y)) sprite.dot(x, y, color);
    if (i % 5 === 0 && canPaint(x + 1, y)) sprite.dot(x + 1, y, color);
  }
}
