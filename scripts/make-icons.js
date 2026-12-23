const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

function crc32(buffer) {
  let crc = ~0;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([length, typeBuf, data, crc]);
}

function inRoundedRect(x, y, size, radius) {
  const min = radius;
  const max = size - radius - 1;
  if (x >= min && x <= max) return y >= 0 && y < size;
  if (y >= min && y <= max) return x >= 0 && x < size;
  const cx = x < min ? min : max;
  const cy = y < min ? min : max;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function drawS(x, y, size) {
  const left = size * 0.34;
  const right = size * 0.66;
  const top = size * 0.28;
  const mid = size * 0.5;
  const bottom = size * 0.72;
  const thick = size * 0.08;
  const inTop = y >= top && y <= top + thick && x >= left && x <= right;
  const inMid = y >= mid - thick / 2 && y <= mid + thick / 2 && x >= left && x <= right;
  const inBottom = y >= bottom - thick && y <= bottom && x >= left && x <= right;
  const inUpper = x >= left && x <= left + thick && y >= top && y <= mid;
  const inLower = x >= right - thick && x <= right && y >= mid && y <= bottom;
  return inTop || inMid || inBottom || inUpper || inLower;
}

function createPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const i = row + 1 + x * 4;
      const inside = inRoundedRect(x, y, size, size * 0.22);
      if (!inside) {
        raw[i] = 247;
        raw[i + 1] = 243;
        raw[i + 2] = 242;
        raw[i + 3] = 255;
      } else if (drawS(x, y, size)) {
        raw[i] = 255;
        raw[i + 1] = 255;
        raw[i + 2] = 255;
        raw[i + 3] = 255;
      } else {
        raw[i] = 181;
        raw[i + 1] = 107;
        raw[i + 2] = 113;
        raw[i + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.join(__dirname, "..", "public", "icons");
fs.mkdirSync(outDir, { recursive: true });
for (const size of [180, 192, 512]) {
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), createPng(size));
}
fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), createPng(180));
console.log("Wrote PWA icons");
