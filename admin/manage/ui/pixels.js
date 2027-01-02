/** 이미지를 픽셀드로우 칸으로 바꾼다. 화면(DOM)을 쓰지 않아 시험에서도 그대로 부른다. */
import { MAX_COLORS, MAX_SIDE } from '../../../scripts/pixel-arts.mjs';

const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

/**
 * 이미 픽셀아트인 이미지(픽셀드로우의 "이미지 복사"처럼 한 칸이 여러 픽셀인 것)면 원래 칸을 그대로 되찾는다.
 * 사진이나 번진 그림이면 null.
 */
export function exactCells({ data, width, height }) {
  const px = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const clear = (i) => data[i * 4 + 3] === 0;
  const colors = new Set();
  for (let i = 0; i < px.length; i++) {
    if (clear(i)) continue;
    if (data[i * 4 + 3] !== 255) return null;
    colors.add(px[i]);
    if (colors.size > MAX_COLORS) return null;
  }
  if (!colors.size) return null;
  let step = gcd(width, height);
  const differ = (a, b) => (clear(a) ? !clear(b) : clear(b) || px[a] !== px[b]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x && x % step && differ(i, i - 1)) step = gcd(step, x);
      if (y && y % step && differ(i, i - width)) step = gcd(step, y);
    }
  }
  const w = width / step;
  const h = height / step;
  if (w > MAX_SIDE || h > MAX_SIDE) return null;
  const cells = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * width + x) * step;
      cells.push(clear(i) ? null : hex(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
    }
  }
  return trim({ width: w, height: h, cells });
}

/** 칸 크기로 줄인 이미지에서 색을 limit 개 안으로 모은다. dropWhite 면 가장자리와 이어진 흰 배경을 비운다. */
export function reduceCells({ data, width, height }, limit, dropWhite) {
  const points = Array.from({ length: width * height }, (_, i) => (data[i * 4 + 3] < 128 ? null : [...data.subarray(i * 4, i * 4 + 3)]));
  if (dropWhite) {
    const queue = [];
    const visit = (x, y) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const p = points[y * width + x];
      if (p && p.every((v) => v > 242)) { points[y * width + x] = null; queue.push([x, y]); }
    };
    for (let x = 0; x < width; x++) { visit(x, 0); visit(x, height - 1); }
    for (let y = 0; y < height; y++) { visit(0, y); visit(width - 1, y); }
    while (queue.length) { const [x, y] = queue.pop(); visit(x - 1, y); visit(x + 1, y); visit(x, y - 1); visit(x, y + 1); }
  }
  const solid = points.filter(Boolean);
  const far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const nearest = (p) => centers.reduce((best, c, i) => (far(p, c) < far(p, centers[best]) ? i : best), 0);
  // 이미 고른 색에서 가장 먼 색을 차례로 골라 시작한다. 같은 이미지는 언제나 같은 결과가 된다.
  const centers = solid.length ? [solid[0]] : [];
  const gap = solid.map((p) => far(p, centers[0]));
  while (centers.length < limit) {
    const at = gap.reduce((best, d, i) => (d > gap[best] ? i : best), 0);
    if (!gap[at]) break;
    centers.push(solid[at]);
    solid.forEach((p, i) => { gap[i] = Math.min(gap[i], far(p, solid[at])); });
  }
  for (let round = 0; round < 8; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const p of solid) { const s = sums[nearest(p)]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
    sums.forEach((s, i) => { if (s[3]) centers[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const names = centers.map((c) => hex(...c));
  return trim({ width, height, cells: points.map((p) => p && names[nearest(p)]) });
}

/** 둘레의 빈 줄을 잘라낸다. 그림이 없으면 null. */
function trim({ width, height, cells }) {
  let [left, right, top, bottom] = [width, -1, height, -1];
  cells.forEach((c, i) => {
    if (!c) return;
    const x = i % width;
    const y = Math.floor(i / width);
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  });
  if (right < 0) return null;
  const out = [];
  for (let y = top; y <= bottom; y++) out.push(...cells.slice(y * width + left, y * width + right + 1));
  return { width: right - left + 1, height: bottom - top + 1, cells: out };
}
