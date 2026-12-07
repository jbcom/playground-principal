import { deflateSync } from 'node:zlib';

// Draws the extension icon without image tooling: a lavender tile holding a
// 3×3 grid of dark cells, one highlighted (an asset table with a selection).

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function inRoundedRect(x, y, left, top, size, radius) {
  const right = left + size;
  const bottom = top + size;
  if (x < left || x >= right || y < top || y >= bottom) return false;
  const cx = Math.min(Math.max(x, left + radius), right - radius);
  const cy = Math.min(Math.max(y, top + radius), bottom - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

export function iconPng(size) {
  const scale = 4;
  const big = size * scale;
  const tile = [0xcd, 0xbd, 0xff];
  const cell = [0x38, 0x1e, 0x72];
  const accent = [0xff, 0xff, 0xff];
  const margin = big * 0.1;
  const gap = big * 0.06;
  const cellSize = (big - 2 * margin - 2 * gap) / 3;
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    for (let x = 0; x < size; x += 1) {
      const sum = [0, 0, 0, 0];
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const px = x * scale + sx + 0.5;
          const py = y * scale + sy + 0.5;
          let color = null;
          if (inRoundedRect(px, py, 0, 0, big, big * 0.22)) {
            color = tile;
            for (let r = 0; r < 3; r += 1) {
              for (let c = 0; c < 3; c += 1) {
                const left = margin + c * (cellSize + gap);
                const top = margin + r * (cellSize + gap);
                if (inRoundedRect(px, py, left, top, cellSize, cellSize * 0.18)) color = r === 1 && c === 2 ? accent : cell;
              }
            }
          }
          if (color) {
            sum[0] += color[0];
            sum[1] += color[1];
            sum[2] += color[2];
            sum[3] += 255;
          }
        }
      }
      const samples = scale * scale;
      const alpha = sum[3] / samples;
      const offset = 1 + x * 4;
      if (alpha > 0) {
        const covered = sum[3] / 255;
        row[offset] = Math.round(sum[0] / covered);
        row[offset + 1] = Math.round(sum[1] / covered);
        row[offset + 2] = Math.round(sum[2] / covered);
      }
      row[offset + 3] = Math.round(alpha);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
