// Generează iconițele aplicației (PNG) fără nicio dependență: un ochi pe fond închis.
// Rulare: node tools/make-icons.mjs

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(w, h, rgba) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // biți pe canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BG = [11, 16, 32];
const RING = [255, 212, 0];
const WHITE = [248, 250, 252];
const IRIS = [29, 78, 216];
const PUPIL = [0, 0, 0];

const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;
// Forma ochiului = intersecția a două cercuri.
const inEye = (x, y, r) => inCircle(x, y, 0.5, 0.68, r) && inCircle(x, y, 0.5, 0.32, r);

function color(x, y) {
  if (inCircle(x, y, 0.545, 0.455, 0.025)) return WHITE;
  if (inCircle(x, y, 0.5, 0.5, 0.06)) return PUPIL;
  if (inCircle(x, y, 0.5, 0.5, 0.13)) return IRIS;
  if (inEye(x, y, 0.35)) return WHITE;
  if (inEye(x, y, 0.38)) return RING;
  return BG;
}

function render(size) {
  const S = 4; // eșantioane pe latură, pentru margini netede
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = color((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const i = (py * size + px) * 4;
      out[i] = Math.round(r / (S * S));
      out[i + 1] = Math.round(g / (S * S));
      out[i + 2] = Math.round(b / (S * S));
      out[i + 3] = 255;
    }
  }
  return png(size, size, out);
}

const dir = new URL('../icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
  writeFileSync(new URL(name, dir), render(size));
  console.log(`icons/${name} (${size}×${size})`);
}
