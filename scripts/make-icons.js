// Generuje ikony PNG (bez zależności): niebieskie tło, biały znak ">_" jak w terminalu.
// Uruchom: npm run icons
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

function png(size) {
  const px = Buffer.alloc(size * size * 3);
  const dist = (x, y, ax, ay, bx, by) => { // odległość punktu od odcinka AB
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  };
  const w = size * 0.07; // grubość kreski
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / size, y = j / size;
      const on = dist(x, y, .30, .32, .52, .50) < w / size * 1 || dist(x, y, .52, .50, .30, .68) < w / size * 1 ||
        (x > .58 && x < .72 && y > .64 && y < .64 + w / size * 1.6);
      const o = (j * size + i) * 3;
      const c = on ? [255, 255, 255] : [37, 99, 235];
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2];
    }
  }
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let j = 0; j < size; j++) px.copy(raw, j * (size * 3 + 1) + 1, j * size * 3, (j + 1) * size * 3);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync('public/icons', { recursive: true });
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  writeFileSync(`public/icons/${name}.png`, png(size));
}
