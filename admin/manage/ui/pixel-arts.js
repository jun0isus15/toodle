/** 게임 화면 안의 픽셀드로우 그림 올리기. 올린 그림은 모든 방문자가 색칠할 수 있다. */
import { MAX_SIDE, decode, encode } from '../../../scripts/pixel-arts.mjs';
import { exactCells, reduceCells } from './pixels.js';

const SIZES = [16, 24, 32, 48, 64, 96, 128];
const COLORS = [4, 8, 12, 16, 24, 32, 48, 64];

function paint(canvas, { width, height, cells }) {
  const px = Math.max(1, Math.floor(256 / Math.max(width, height)));
  canvas.width = width * px;
  canvas.height = height * px;
  const ctx = canvas.getContext('2d');
  cells.forEach((c, i) => { if (c) { ctx.fillStyle = c; ctx.fillRect((i % width) * px, Math.floor(i / width) * px, px, px); } });
  return canvas;
}

const pixelsOf = (source, width, height) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
};

export function pixelArts({ h, say, api, run, watch }) {
  let arts = null; // 올린 그림. 처음 펼칠 때 불러온다.
  let image = null; // 고른 이미지
  let exact = null; // 이미 픽셀아트면 그 칸들
  let made = null; // 지금 설정으로 만든 결과

  const title = h('input', { maxLength: 30, placeholder: '예: 딸기' });
  const size = h('select', { onchange: make }, SIZES.map((n) => h('option', { value: n, selected: n === 32 }, `${n}칸`)));
  const colors = h('select', { onchange: make }, COLORS.map((n) => h('option', { value: n, selected: n === 16 }, `${n}색`)));
  const white = h('input', { type: 'checkbox', onchange: make });
  const same = h('input', { type: 'checkbox', onchange: make });
  const sameLine = h('label', { className: 'check' }, same, '원래 칸과 색 그대로');
  const convert = h('div', { className: 'convert' },
    h('label', {}, h('span', {}, '긴 쪽 칸 수'), size), h('label', {}, h('span', {}, '색 수'), colors),
    h('label', { className: 'check' }, white, '바깥쪽 흰 배경 비우기'));
  const preview = h('canvas', { role: 'img', 'aria-label': '올릴 그림 미리보기' });
  const info = h('p', { className: 'addr' });
  const send = h('button', { type: 'button', className: 'btn red', onclick: run(upload) }, '사이트에 올리기');
  const ready = h('div', { className: 'ready', hidden: true }, preview,
    h('div', { className: 'form' }, h('label', {}, h('span', {}, '제목'), title), sameLine, convert, info, h('div', {}, send)));
  const file = h('input', { type: 'file', accept: 'image/*', onchange: (e) => e.target.files[0] && choose(e.target.files[0]) });
  const list = h('ul', { className: 'rows arts' });
  const summary = h('summary', {}, '픽셀 아트 올리기');
  const box = h('details', { ontoggle: () => { if (box.open && !arts) load(); } },
    summary,
    h('div', { className: 'form' },
      h('p', { className: 'addr' }, '여기에서 올린 그림은 픽셀드로우 맨 위에 나오고 누구나 색칠할 수 있습니다. 픽셀드로우에서 그린 그림은 "복사"를 누른 뒤 이 화면에서 붙여넣으면 됩니다.'),
      h('label', {}, h('span', {}, '이미지 고르기 또는 붙여넣기 (Ctrl+V, ⌘V)'), file),
      ready),
    list);

  document.addEventListener('paste', (e) => {
    const pasted = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (!pasted || !box.open || !box.isConnected) return;
    e.preventDefault();
    file.value = '';
    choose(pasted);
  });

  async function load() {
    list.replaceChildren(h('li', { className: 'none' }, '불러오는 중입니다.'));
    try { arts = (await api('/api/pixel-arts')).arts; } catch (err) {
      return list.replaceChildren(h('li', {}, h('span', { className: 'what' }, err.message), h('button', { type: 'button', className: 'btn', onclick: load }, '다시 불러오기')));
    }
    draw();
  }

  function draw() {
    summary.textContent = `픽셀 아트 올리기 (올린 그림 ${arts.length}개)`;
    list.replaceChildren(...(arts.length ? arts.map(row) : [h('li', { className: 'none' }, '아직 올린 그림이 없습니다.')]));
  }

  const row = (art) => h('li', {},
    paint(h('canvas', { 'aria-hidden': 'true' }), { ...art, cells: decode(art) }),
    h('div', { className: 'what' }, h('b', {}, art.title), h('span', {}, `${art.width}×${art.height}칸 · ${art.palette.length}색`)),
    h('button', { type: 'button', className: 'btn', 'aria-label': `${art.title} 제목 고치기`, onclick: run(() => rename(art)) }, '제목 고치기'),
    h('button', { type: 'button', className: 'btn', 'aria-label': `${art.title} 내리기`, onclick: run(() => remove(art)) }, '내리기'));

  async function choose(blob) {
    try {
      image = await createImageBitmap(blob);
    } catch { return say('이미지를 읽지 못했습니다. 다른 파일을 골라 주세요.', true); }
    say('');
    exact = image.width * image.height <= 16_000_000 ? exactCells(pixelsOf(image, image.width, image.height)) : null;
    same.checked = !!exact;
    sameLine.hidden = !exact;
    if (!title.value && blob.name && file.value) title.value = blob.name.replace(/\.[^.]+$/, '').normalize('NFC').slice(0, 30);
    ready.hidden = false;
    make();
  }

  function make() {
    convert.hidden = same.checked;
    if (same.checked) made = exact;
    else {
      const scale = Math.min(Number(size.value), MAX_SIDE) / Math.max(image.width, image.height);
      made = reduceCells(pixelsOf(image, Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale))), Number(colors.value), white.checked);
    }
    send.disabled = !made;
    preview.hidden = !made;
    if (!made) { info.textContent = '남은 그림이 없습니다. 설정을 바꿔 주세요.'; return; }
    paint(preview, made);
    info.textContent = `${made.width}×${made.height}칸 · ${new Set(made.cells.filter(Boolean)).size}색`;
  }

  async function upload() {
    if (!title.value.trim()) { title.focus(); throw new Error('제목을 적어 주세요.'); }
    if (!confirm(`"${title.value.trim()}" 그림을 사이트에 올릴까요?\n\n모든 방문자가 보고 색칠할 수 있습니다.`)) return;
    const { width, height, cells } = made;
    const r = await api('/api/pixel-art', { title: title.value, width, height, ...encode(cells) });
    arts?.unshift(r.art);
    title.value = '';
    file.value = '';
    ready.hidden = true;
    if (arts) draw(); else await load();
    watch(r.commit, '그림을 올렸습니다.');
  }

  async function rename(art) {
    const next = prompt('새 제목 (30자까지)', art.title)?.trim();
    if (!next || next === art.title) return;
    const r = await api('/api/pixel-art-title', { id: art.id, title: next });
    art.title = next;
    draw();
    watch(r.commit, '제목을 고쳤습니다.');
  }

  async function remove(art) {
    if (!confirm(`"${art.title}" 그림을 사이트에서 내릴까요?\n\n이 그림을 색칠하던 방문자도 더는 볼 수 없습니다.`)) return;
    const r = await api('/api/pixel-art-remove', { id: art.id });
    arts = arts.filter((a) => a !== art);
    draw();
    watch(r.commit, '그림을 내렸습니다.');
  }

  return { panel: () => box };
}
