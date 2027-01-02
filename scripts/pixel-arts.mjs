/**
 * 픽셀드로우에 올린 그림(content/pixel-arts/<id>.json)의 규칙. 사이트 빌드와 온라인 관리 화면이 함께 쓴다.
 *
 * 그림 하나는 { title, width, height, palette, rle, createdAt }.
 * rle 은 왼쪽 위부터 한 줄씩 "색번호*이어진칸수" 를 쉼표로 이은 것이고, -1 은 빈칸이다. 게임이 쓰는 모양과 같다.
 */
export const DIR = 'content/pixel-arts';
export const MAX_SIDE = 256;
export const MAX_COLORS = 64;
export const MAX_ARTS = 200;
export const ID = /^pub_[a-z0-9]{6,40}$/;

/** 칸 배열('#RRGGBB' 또는 null) → { palette, rle } */
export function encode(cells) {
  const palette = [];
  const runs = [];
  let last = null;
  let count = 0;
  const flush = () => count && runs.push(count > 1 ? `${last}*${count}` : `${last}`);
  for (const c of cells) {
    let code = c ? palette.indexOf(c) : -1;
    if (c && code < 0) code = palette.push(c) - 1;
    if (code === last) { count++; continue; }
    flush();
    last = code;
    count = 1;
  }
  flush();
  return { palette, rle: runs.join(',') };
}

/** { palette, rle } → 칸 배열 */
export function decode({ palette, rle }) {
  const cells = [];
  for (const run of rle.split(',')) {
    const [code, count = 1] = run.split('*').map(Number);
    for (let i = 0; i < count; i++) cells.push(code < 0 ? null : palette[code]);
  }
  return cells;
}

export const titleProblem = (t) => (typeof t === 'string' && t.trim() !== '' && t.length <= 30 ? null : '제목을 30자 안으로 적어 주세요.');

/** 잘못된 점을 사람이 읽을 문장으로 돌려준다. 없으면 null. */
export function problemIn(art) {
  const bad = titleProblem(art?.title);
  if (bad) return bad;
  const side = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_SIDE;
  if (!side(art.width) || !side(art.height)) return `그림 크기는 가로세로 ${MAX_SIDE}칸까지입니다.`;
  const { palette, rle } = art;
  if (!Array.isArray(palette) || !palette.length || palette.length > MAX_COLORS || new Set(palette).size !== palette.length || !palette.every((c) => /^#[0-9A-F]{6}$/.test(c)))
    return `색은 1개부터 ${MAX_COLORS}개까지 쓸 수 있습니다.`;
  if (typeof rle !== 'string' || !/^(-1|\d{1,2})(\*[1-9]\d{0,4})?(,(-1|\d{1,2})(\*[1-9]\d{0,4})?)*$/.test(rle)) return '그림 내용이 올바르지 않습니다.';
  let cells = 0;
  const used = new Set();
  for (const run of rle.split(',')) {
    const [code, count = 1] = run.split('*').map(Number);
    if (code >= palette.length) return '그림 내용이 올바르지 않습니다.';
    cells += count;
    if (code >= 0) used.add(code);
  }
  if (cells !== art.width * art.height || used.size !== palette.length) return '그림 내용이 올바르지 않습니다.';
  if (Number.isNaN(Date.parse(art.createdAt))) return '올린 날짜가 올바르지 않습니다.';
  return null;
}

/** 파일들([{ name, text }])을 새로 올린 순서로 모은다. 잘못된 파일이 있으면 멈춘다. */
export function collect(files) {
  return files.map(({ name, text }) => {
    const id = name.replace(/\.json$/, '');
    const { title, width, height, palette, rle, createdAt } = JSON.parse(text);
    const art = { id, title, width, height, palette, rle, createdAt };
    const problem = ID.test(id) ? problemIn(art) : '파일 이름이 올바르지 않습니다.';
    if (problem) throw new Error(`${DIR}/${name}: ${problem}`);
    return art;
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
