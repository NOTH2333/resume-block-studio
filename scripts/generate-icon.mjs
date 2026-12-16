import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });

// Generate a crisp 256x256 RGBA rounded-square navy/blue "blocks" desktop icon
function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const rCorner = size * 0.21;

  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    if (a === 255) {
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    } else if (a > 0) {
      const alpha = a / 255;
      const inv = 1 - alpha;
      buf[idx] = Math.round(r * alpha + buf[idx] * inv);
      buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
      buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
      buf[idx + 3] = Math.min(255, Math.round(a + buf[idx + 3] * inv));
    }
  };

  const inRoundedRect = (x, y, rx, ry, rw, rh, rad) => {
    const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
    const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
  };

  // Background rounded square with subtle slate-navy gradient
  for (let y = 0; y < size; y++) {
    const t = y / size;
    const bgR = Math.round(15 + t * 14);
    const bgG = Math.round(23 + t * 32);
    const bgB = Math.round(42 + t * 62);
    for (let x = 0; x < size; x++) {
      if (inRoundedRect(x, y, 4, 4, size - 8, size - 8, rCorner)) {
        setPx(x, y, bgR, bgG, bgB, 255);
      }
    }
  }

  // Stylized A4 page + modular resume blocks inside
  const drawRect = (x0, y0, w, h, rad, r, g, b, a = 255) => {
    for (let y = Math.floor(y0); y < Math.ceil(y0 + h); y++) {
      for (let x = Math.floor(x0); x < Math.ceil(x0 + w); x++) {
        if (inRoundedRect(x, y, x0, y0, w, h, rad)) {
          setPx(x, y, r, g, b, a);
        }
      }
    }
  };

  const s = size / 256;
  // White document sheet
  drawRect(44 * s, 32 * s, 168 * s, 192 * s, 14 * s, 255, 255, 255, 255);
  // Header accent bar
  drawRect(66 * s, 56 * s, 84 * s, 16 * s, 5 * s, 15, 23, 42, 255);
  drawRect(66 * s, 80 * s, 124 * s, 7 * s, 3 * s, 148, 163, 184, 255);
  // Blue modular block 1 (L2 card)
  drawRect(66 * s, 102 * s, 124 * s, 36 * s, 7 * s, 37, 99, 235, 255);
  drawRect(78 * s, 113 * s, 68 * s, 7 * s, 3 * s, 255, 255, 255, 240);
  drawRect(78 * s, 125 * s, 96 * s, 5 * s, 2 * s, 219, 234, 254, 230);
  // Subtle block 2 (L1 atoms)
  drawRect(66 * s, 148 * s, 58 * s, 28 * s, 6 * s, 226, 232, 240, 255);
  drawRect(132 * s, 148 * s, 58 * s, 28 * s, 6 * s, 191, 219, 254, 255);
  // Bottom block 3
  drawRect(66 * s, 186 * s, 124 * s, 16 * s, 5 * s, 241, 245, 249, 255);
  drawRect(74 * s, 191 * s, 82 * s, 6 * s, 3 * s, 100, 116, 139, 255);

  return buf;
}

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

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Wrap multi-size PNGs into a valid Windows .ico file (Vista+ PNG-in-ICO format)
function encodeIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;
  for (const { size, png } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pngBuffersWithSizes.map((x) => x.png)]);
}

const sizes = [256, 128, 64, 48, 32, 16];
const pngs = sizes.map((size) => ({
  size,
  png: encodePng(size, size, renderIconRgba(size)),
}));

fs.writeFileSync(path.join(outDir, 'icon.png'), pngs[0].png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeIco(pngs));
console.log('Generated build/icon.png and build/icon.ico successfully.');
