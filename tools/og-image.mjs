import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const width = 1200;
const height = 630;
const background = [247, 248, 250];
const ink = [23, 25, 29];
const blue = [84, 123, 255];

const pixels = Buffer.alloc(width * height * 3);
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    let color = background;
    if (x % 40 === 0 || y % 40 === 0) color = [221, 225, 232];
    if (x >= 96 && x <= 346 && y >= 120 && y <= 370 && (x < 100 || x > 342 || y < 124 || y > 366)) color = ink;
    if (x >= 96 && x <= 300 && y >= 430 && y <= 454) color = ink;
    const dx = x - 860;
    const dy = y - 280;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance <= 120) color = blue;
    else if (distance >= 156 && distance <= 160) color = blue;
    const offset = (y * width + x) * 3;
    pixels[offset] = color[0];
    pixels[offset + 1] = color[1];
    pixels[offset + 2] = color[2];
  }
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const body = Buffer.concat([name, data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const raw = Buffer.alloc(height * (1 + width * 3));
for (let y = 0; y < height; y += 1) {
  const start = y * (1 + width * 3);
  raw[start] = 0;
  pixels.copy(raw, start + 1, y * width * 3, (y + 1) * width * 3);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header[8] = 8;
header[9] = 2;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(raw)),
  chunk("IEND", Buffer.alloc(0))
]);

writeFileSync(new URL("../assets/og.png", import.meta.url), png);
console.log(png.length);
