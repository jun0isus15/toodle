/**
 * 온라인 편집기와 관리 화면이 함께 쓰는 서버. 로그인 검사와 글 저장이 여기 있다.
 *
 * 로컬 편집기의 studio/server.mjs 와 같은 주소(/api/...)를 쓰되 저장하는 곳이 다르다.
 *   초고·내린 글·공개 전 사진 → D1 (나만 볼 수 있음)
 *   공개 글                   → GitHub 커밋 → 자동 배포
 */
import matter from 'gray-matter';
import { safeSlug } from '../../studio/slug.mjs';
import { whoIs } from './auth.mjs';
import { Conflict, github } from './github.mjs';
import { BadPhoto, cleanPhoto } from './photo.mjs';

/** D1 한 줄이 2MB 까지라, base64 로 늘어난 뒤에도 들어가는 크기. */
const MAX_PHOTO = 1_450_000;
const MAX_POST = 1_800_000;

const SECURITY_HEADERS = {
  'content-security-policy': [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
    "font-src 'self' https://cdn.jsdelivr.net https://fonts.gstatic.com",
    "img-src 'self' blob: data: https:",
    "connect-src 'self' https://nominatim.openstreetmap.org",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'x-content-type-options': 'nosniff',
  // 지도 타일 서버는 어디서 온 요청인지 알려 주길 요구한다. 주소의 앞부분만 보낸다.
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-robots-tag': 'noindex, nofollow',
};

export class BadRequest extends Error {}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const day = (v) => (v instanceof Date ? v.toISOString() : String(v ?? '')).slice(0, 10);

const summary = (slug, fm, draft) => ({
  slug,
  title: fm.title ?? '(제목 없음)',
  date: day(fm.date),
  category: fm.category ?? '',
  kind: fm.kind ?? '',
  draft,
});

const MIME = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml' };

/** 글이 쓰는 우리 사이트 사진 경로를 모두 모은다 (본문 + 대표 사진 + 전시 사진). */
export function photosIn(html, fm) {
  const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const shows = Array.isArray(fm.exhibition) ? fm.exhibition : [];
  const all = [
    ...[...html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g)].map((m) => unescape(m[1])),
    fm.cover,
    ...shows.map((e) => e?.photo),
  ];
  return [...new Set(all.filter((s) => typeof s === 'string' && s.startsWith('/images/')))];
}

export async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_POST) throw new BadRequest('글이 너무 깁니다.');
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequest('잘못된 요청입니다.');
  }
}

export const postRoutes = {
  'GET /api/posts': async ({ gh, db }) => {
    const [live, drafts] = await Promise.all([
      gh.posts(),
      db.prepare('SELECT slug, frontmatter FROM drafts').all(),
    ]);
    const posts = live.map((p) => {
      const fm = matter(p.raw, {}).data;
      return summary(p.slug, fm, Boolean(fm.draft));
    });
    const taken = new Set(posts.map((p) => p.slug));
    for (const d of drafts.results) {
      if (!taken.has(d.slug)) posts.push(summary(d.slug, JSON.parse(d.frontmatter), true));
    }
    posts.sort((a, b) => b.date.localeCompare(a.date));
    return json({ posts });
  },

  'GET /api/post': async ({ url, gh, db }) => {
    const slug = safeSlug(url.searchParams.get('slug'));
    const live = await gh.post(slug);
    if (live) {
      const { data, content } = matter(live.raw, {});
      return json({ slug, frontmatter: data, body: content, rev: `live:${live.sha}` });
    }
    const d = await db.prepare('SELECT * FROM drafts WHERE slug = ?').bind(slug).first();
    if (!d) return json({ error: '글을 찾을 수 없습니다.' }, 404);
    return json({ slug, frontmatter: JSON.parse(d.frontmatter), body: d.body, rev: `draft:${d.rev}` });
  },

  /**
   * 저장.
   *   초고 → D1 에만. 인터넷 어디에도 올라가지 않는다.
   *   공개 → GitHub 커밋 하나 (글 + 사진).
   * rev 는 이 글을 열었을 때의 판. 그 사이 다른 곳에서 바뀌었으면 덮어쓰지 않는다.
   */
  'POST /api/save': async ({ request, gh, db }) => {
    const { slug: rawSlug, frontmatter: fm, html, rev = null, unpublish = false } = await readJson(request);
    if (!fm || typeof fm !== 'object' || typeof html !== 'string' || !fm.title) throw new BadRequest('잘못된 요청입니다.');
    const slug = safeSlug(rawSlug);
    const file = `content/posts/${slug}.md`;
    const from = rev?.startsWith('live:') ? 'live' : rev?.startsWith('draft:') ? 'draft' : 'new';
    const seen = rev?.slice(rev.indexOf(':') + 1);
    const body = html.trim();

    if (fm.draft) {
      const next = crypto.randomUUID();
      const data = JSON.stringify(fm);
      const now = new Date().toISOString();

      if (from === 'draft') {
        const r = await db
          .prepare('UPDATE drafts SET frontmatter = ?, body = ?, rev = ?, updated_at = ? WHERE slug = ? AND rev = ?')
          .bind(data, body, next, now, slug, seen)
          .run();
        if (!r.meta.changes) throw new Conflict('다른 곳에서 이 글이 바뀌었습니다. 내용을 복사해 두고 글을 다시 열어 주세요.');
        return json({ ok: true, slug, rev: `draft:${next}`, where: 'draft' });
      }

      if (from === 'live' && !unpublish) throw new BadRequest('공개 중인 글입니다.');
      if (from === 'new' && (await gh.post(slug))) throw new Conflict('같은 파일 이름의 공개 글이 이미 있습니다.');
      const r = await db
        .prepare('INSERT INTO drafts (slug, frontmatter, body, rev, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .bind(slug, data, body, next, now)
        .run();
      if (!r.meta.changes) throw new Conflict('같은 파일 이름의 초고가 이미 있습니다.');

      if (from === 'live') {
        try {
          const done = await gh.commit(`글 내림: ${fm.title}`, (files) => {
            if (files.get(file) !== seen) throw new Conflict('다른 곳에서 이 글이 바뀌었습니다. 글을 다시 열어 주세요.');
            return [{ path: file, mode: '100644', type: 'blob', sha: null }];
          });
          return json({ ok: true, slug, rev: `draft:${next}`, where: 'draft', commit: done.commit });
        } catch (err) {
          await db.prepare('DELETE FROM drafts WHERE slug = ? AND rev = ?').bind(slug, next).run();
          throw err;
        }
      }
      return json({ ok: true, slug, rev: `draft:${next}`, where: 'draft' });
    }

    // ── 공개 ──
    const draft = await db.prepare('SELECT rev FROM drafts WHERE slug = ?').bind(slug).first();
    if (from === 'draft' && draft?.rev !== seen)
      throw new Conflict('다른 곳에서 이 글이 바뀌었습니다. 내용을 복사해 두고 글을 다시 열어 주세요.');
    if (from === 'new' && draft) throw new Conflict('같은 파일 이름의 초고가 이미 있습니다.');

    const text = matter.stringify(`\n${body}\n`, fm);
    const waiting = new Map();
    for (const src of photosIn(html, fm)) {
      const p = await db.prepare('SELECT blob_sha FROM photos WHERE path = ?').bind(src).first();
      if (p) waiting.set(src, p.blob_sha);
    }

    let published = [];
    const done = await gh.commit(`${from === 'live' ? '글 고침' : '글 올림'}: ${fm.title}`, (files) => {
      const now = files.get(file);
      if (from === 'live' ? now !== seen : now)
        throw new Conflict(
          from === 'live'
            ? '다른 곳에서 이 글이 바뀌었습니다. 내용을 복사해 두고 글을 다시 열어 주세요.'
            : '같은 파일 이름의 공개 글이 이미 있습니다.',
        );
      const changes = [{ path: file, mode: '100644', type: 'blob', content: text }];
      published = [];
      for (const src of photosIn(html, fm)) {
        if (waiting.has(src)) {
          const sha = waiting.get(src);
          if (!sha) throw new BadRequest('사진 준비가 끝나지 않았습니다. 다시 저장해 주세요.');
          changes.push({ path: `public${src}`, mode: '100644', type: 'blob', sha });
          published.push(src);
        } else if (!files.has(`public${src}`)) {
          // 없는 사진이 섞이면 배포 검사에서 사이트 전체가 멈춘다. 올리기 전에 막는다.
          throw new BadRequest(`사진을 찾을 수 없습니다: ${src}`);
        }
      }
      return changes;
    });

    // GitHub 에 안전하게 올라간 뒤에만 여기 있던 것을 지운다.
    await db.batch([
      db.prepare('DELETE FROM drafts WHERE slug = ?').bind(slug),
      ...published.map((src) => db.prepare('DELETE FROM photos WHERE path = ?').bind(src)),
    ]);
    const live = await gh.blobAt(done.commit, file);
    return json({ ok: true, slug, rev: `live:${live}`, where: 'live', commit: done.commit, changed: done.changed });
  },

  /** 공개 직전에 사진을 한 장씩 GitHub 로 보낸다. 커밋 전까지는 어디에도 보이지 않는다. */
  'POST /api/stage': async ({ request, gh, db }) => {
    const { src } = await readJson(request);
    const p = await db.prepare('SELECT data FROM photos WHERE path = ?').bind(String(src ?? '')).first();
    if (p) {
      await db.prepare('UPDATE photos SET blob_sha = ? WHERE path = ?').bind(await gh.blob(p.data), src).run();
    }
    return json({ ok: true });
  },

  /** 내리기: 지우지 않고 휴지통(D1)으로 옮긴다. */
  'POST /api/delete': async ({ request, gh, db }) => {
    const { slug: rawSlug, rev } = await readJson(request);
    const slug = safeSlug(rawSlug);
    const id = crypto.randomUUID();
    const bury = (fm, body) =>
      db
        .prepare('INSERT INTO trash (id, slug, frontmatter, body, deleted_at) VALUES (?, ?, ?, ?, ?)')
        .bind(id, slug, JSON.stringify(fm), body, new Date().toISOString());

    const live = await gh.post(slug);
    if (live) {
      if (rev !== `live:${live.sha}`) throw new Conflict('다른 곳에서 이 글이 바뀌었습니다. 글을 다시 열어 주세요.');
      const { data, content } = matter(live.raw, {});
      await bury(data, content.trim()).run();
      const file = `content/posts/${slug}.md`;
      try {
        const done = await gh.commit(`글 내림: ${data.title ?? slug}`, (files) => {
          if (files.get(file) !== live.sha) throw new Conflict('다른 곳에서 이 글이 바뀌었습니다. 글을 다시 열어 주세요.');
          return [{ path: file, mode: '100644', type: 'blob', sha: null }];
        });
        return json({ ok: true, commit: done.commit });
      } catch (err) {
        await db.prepare('DELETE FROM trash WHERE id = ?').bind(id).run();
        throw err;
      }
    }

    const d = await db.prepare('SELECT * FROM drafts WHERE slug = ?').bind(slug).first();
    if (!d) return json({ error: '글을 찾을 수 없습니다.' }, 404);
    if (rev !== `draft:${d.rev}`) throw new Conflict('다른 곳에서 이 글이 바뀌었습니다. 글을 다시 열어 주세요.');
    await db.batch([bury(JSON.parse(d.frontmatter), d.body), db.prepare('DELETE FROM drafts WHERE slug = ?').bind(slug)]);
    return json({ ok: true });
  },

  'GET /api/trash': async ({ db }) => {
    const r = await db.prepare('SELECT id, slug, frontmatter, deleted_at FROM trash ORDER BY deleted_at DESC').all();
    return json({
      posts: r.results.map((t) => ({ id: t.id, slug: t.slug, title: JSON.parse(t.frontmatter).title, deletedAt: t.deleted_at })),
    });
  },

  /** 되살리기: 언제나 초고로 돌아온다. 바로 공개되지 않는다. */
  'POST /api/restore': async ({ request, gh, db }) => {
    const { id } = await readJson(request);
    const t = await db.prepare('SELECT * FROM trash WHERE id = ?').bind(String(id ?? '')).first();
    if (!t) return json({ error: '휴지통에서 글을 찾을 수 없습니다.' }, 404);
    if (await gh.post(t.slug)) throw new Conflict('같은 파일 이름의 공개 글이 이미 있습니다.');
    const fm = JSON.stringify({ ...JSON.parse(t.frontmatter), draft: true });
    const r = await db
      .prepare('INSERT INTO drafts (slug, frontmatter, body, rev, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(t.slug, fm, t.body, crypto.randomUUID(), new Date().toISOString())
      .run();
    if (!r.meta.changes) throw new Conflict('같은 파일 이름의 초고가 이미 있습니다.');
    await db.prepare('DELETE FROM trash WHERE id = ?').bind(t.id).run();
    return json({ ok: true, slug: t.slug });
  },

  'POST /api/upload': async ({ request, gh, db }) => {
    if (Number(request.headers.get('content-length')) > MAX_PHOTO) throw new BadRequest('사진이 너무 큽니다.');
    const slug = safeSlug(decodeURIComponent(request.headers.get('x-slug') ?? ''));
    const photo = cleanPhoto(new Uint8Array(await request.arrayBuffer()));
    if (photo.bytes.length > MAX_PHOTO) throw new BadRequest('사진이 너무 큽니다.');

    const base =
      decodeURIComponent(request.headers.get('x-filename') ?? 'photo')
        .normalize('NFC')
        .split(/[/\\]/)
        .pop()
        .replace(/\.[^.]+$/, '')
        .replace(/[^\p{L}\p{N}\p{M}_-]+/gu, '-')
        .slice(0, 60) || 'photo';

    const dir = `/images/posts/${slug}/`;
    const mine = await db.prepare('SELECT path FROM photos WHERE slug = ?').bind(slug).all();
    const names = [...(await gh.photoNames(slug)), ...mine.results.map((p) => p.path.slice(dir.length))];
    let n = names.reduce((max, name) => Math.max(max, Number.parseInt(name, 10) || 0), 0);

    const data = Buffer.from(photo.bytes).toString('base64');
    for (let tries = 0; tries < 20; tries++) {
      const src = `${dir}${String(++n).padStart(2, '0')}-${base}.${photo.ext}`;
      const r = await db
        .prepare('INSERT INTO photos (path, slug, type, data) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .bind(src, slug, photo.type, data)
        .run();
      if (r.meta.changes) return json({ ok: true, src, bytes: photo.bytes.length });
    }
    throw new Error('사진 이름을 정하지 못했습니다. 다시 올려 주세요.');
  },

  'GET /api/deploy': async ({ url, gh }) => {
    const sha = url.searchParams.get('sha') ?? '';
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new BadRequest('잘못된 요청입니다.');
    return json(await gh.deploy(sha));
  },

  'GET /api/icons': ({ url, env }) => env.ASSETS.fetch(new URL('/icons.json', url)),
};

async function servePhoto({ url, gh, db }) {
  const src = decodeURIComponent(url.pathname).normalize('NFC');
  if (src.includes('..')) return new Response('Not found', { status: 404 });
  const type = MIME[src.split('.').pop().toLowerCase()];
  if (!type) return new Response('Not found', { status: 404 });

  const mine = await db.prepare('SELECT data, type FROM photos WHERE path = ?').bind(src).first();
  const body = mine ? Buffer.from(mine.data, 'base64') : await gh.photo(url.pathname.startsWith('/img/') ? `home${src}` : `public${src}`);
  if (!body) return new Response('Not found', { status: 404 });
  return new Response(body, { headers: { 'content-type': mine?.type ?? type, 'cache-control': 'private, max-age=300' } });
}

async function handle(request, env, routes, folder) {
  const url = new URL(request.url);
  const isApi = url.pathname.startsWith('/api/');

  // 로그인 검사가 맨 앞이다. 통과하기 전에는 아무것도 하지 않는다.
  if (!(await whoIs(request, env))) {
    return isApi
      ? json({ error: '로그인이 필요합니다.' }, 401)
      : new Response('들어올 수 없습니다.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  const ctx = { request, url, env, db: env.DB, gh: github(env) };

  if (isApi) {
    const route = routes[`${request.method} ${url.pathname}`];
    if (!route) return json({ error: 'not found' }, 404);
    // 다른 사이트가 내 로그인을 빌려 글을 바꾸지 못하게 한다.
    if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return json({ error: '잘못된 요청입니다.' }, 403);
    try {
      return await route(ctx);
    } catch (err) {
      if (err instanceof Conflict) return json({ error: err.message }, 409);
      if (err instanceof BadRequest || err instanceof BadPhoto) return json({ error: err.message }, 400);
      console.error('[admin]', url.pathname, err);
      return json({ error: String(err?.message ?? err) }, 500);
    }
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  if (/^\/(images|img)\//.test(url.pathname)) return servePhoto(ctx);
  const file = (p) => env.ASSETS.fetch(new Request(new URL(p, url), request));
  if (!folder) return file(url.pathname);
  // 관리 화면의 /edit 은 build/ 바로 아래의 편집기다. 편집기 파일(/assets/…)도 거기서 찾는다.
  if (url.pathname === '/edit') return file('/');
  const res = await file(folder + url.pathname);
  return res.status === 404 ? file(url.pathname) : res;
}

/** folder 는 build/ 안에서 그 화면의 파일이 있는 곳. */
export const serve = (routes, folder = '') => ({
  async fetch(request, env) {
    const res = await handle(request, env, routes, folder);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    return out;
  },
});
