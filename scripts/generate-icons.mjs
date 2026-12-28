import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createIconPng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));

  const bgR = 30;
  const bgG = 90;
  const bgB = 186;
  const corner = Math.max(2, Math.round(size * 0.2));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;

      const dx = Math.max(corner - x - 0.5, 0, x + 0.5 - (size - corner));
      const dy = Math.max(corner - y - 0.5, 0, y + 0.5 - (size - corner));
      const dist = Math.hypot(dx, dy);

      if (dist > corner) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      const nx = x / size;
      const ny = y / size;

      const inTopBar = ny >= 0.27 && ny <= 0.41 && nx >= 0.22 && nx <= 0.78;
      const inBottomBar = ny >= 0.56 && ny <= 0.70 && nx >= 0.22 && nx <= 0.78;

      const isAccentDot = Math.hypot(nx - 0.76, ny - 0.22) <= 0.085;

      if (inTopBar || inBottomBar) {
        raw[idx] = 255;
        raw[idx + 1] = 255;
        raw[idx + 2] = 255;
        raw[idx + 3] = 255;
      } else if (isAccentDot && size >= 32) {
        raw[idx] = 255;
        raw[idx + 1] = 196;
        raw[idx + 2] = 61;
        raw[idx + 3] = 255;
      } else {
        const shade = Math.round((1 - ny) * 18);
        raw[idx] = Math.min(255, bgR + shade);
        raw[idx + 1] = Math.min(255, bgG + shade);
        raw[idx + 2] = Math.min(255, bgB + shade);
        raw[idx + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.join(process.cwd(), 'public', 'assets');
fs.mkdirSync(outDir, { recursive: true });

for (const size of [16, 32, 64, 80, 128]) {
  const file = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(file, createIconPng(size));
}
console.log(`[generate-icons] Generated icons in ${outDir}`);
