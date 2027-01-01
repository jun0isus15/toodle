/**
 * 사이트 관리 화면 (admin.toodle.page 로 갈 예정).
 *
 * 글은 목록을 보고 내리는 것까지만 한다. 쓰고 공개하는 일은 내용을 검사하는 편집기가 맡는다.
 * 게임 카드는 content/games.json 하나를 고쳐 커밋 하나로 올린다.
 */
import { problemsIn } from '../../scripts/games.mjs';
import { Conflict } from '../worker/github.mjs';
import { cleanPhoto } from '../worker/photo.mjs';
import { BadRequest, json, postRoutes, readJson, serve } from '../worker/server.mjs';

const LIST = 'content/games.json';
const MAX_IMAGE = 1_450_000;
const gamePage = (slug) => `home/games/${slug}/index.html`;

/** 기간 안의 집계. country 를 주면 그 나라만. 나라 목록은 언제나 전체를 준다. */
async function stats({ url, env }) {
  const days = Number(url.searchParams.get('days'));
  if (![1, 7, 30, 90, 365].includes(days)) throw new BadRequest('잘못된 기간입니다.');
  const country = url.searchParams.get('country');
  const since = new Date(Date.now() + 9 * 3600_000 - (days - 1) * 86400_000).toISOString().slice(0, 10);
  const by = (column, where = '', ...values) =>
    env.STATS.prepare(`SELECT ${column} AS k, event, SUM(n) AS n FROM hits WHERE day >= ? ${where} GROUP BY k, event`).bind(since, ...values);
  const only = country === null ? [] : ['AND country = ?', country];
  const [countries, paths, hours, sources, devices, titles] = await env.STATS.batch([
    by('country'), by('path', ...only), by('hour', ...only), by('source', ...only), by('device', ...only),
    env.STATS.prepare('SELECT path, title FROM pages'),
  ]);
  return json({
    countries: countries.results, paths: paths.results, hours: hours.results, sources: sources.results, devices: devices.results,
    titles: Object.fromEntries(titles.results.map((t) => [t.path, t.title])),
  });
}

const routes = {
  'GET /api/stats': stats,
  'GET /api/posts': postRoutes['GET /api/posts'],
  'GET /api/post': postRoutes['GET /api/post'],
  'GET /api/deploy': postRoutes['GET /api/deploy'],

  'GET /api/last-deploy': async ({ gh }) => json(await gh.deploy()),

  /** 글 내리기: 공개 글을 초고로 되돌린다. 저장 규칙은 편집기 것을 그대로 따른다. */
  'POST /api/unpublish': async (ctx) => {
    const { slug, rev } = await readJson(ctx.request);
    if (!String(rev).startsWith('live:')) throw new BadRequest('공개 중인 글이 아닙니다.');
    const url = new URL(`/api/post?slug=${encodeURIComponent(slug)}`, ctx.url);
    const post = await (await postRoutes['GET /api/post']({ ...ctx, url })).json();
    if (post.error) throw new BadRequest(post.error);
    const body = JSON.stringify({ slug, rev, unpublish: true, html: post.body, frontmatter: { ...post.frontmatter, draft: true } });
    return postRoutes['POST /api/save']({ ...ctx, request: new Request(ctx.url, { method: 'POST', body }) });
  },

  'GET /api/games': async ({ gh }) => {
    const { parent, files } = await gh.now();
    const games = JSON.parse(await gh.text(LIST, parent));
    const listed = new Set(games.map((g) => g.slug));
    const unlisted = [...files.keys()].map((f) => f.match(/^home\/games\/([^/]+)\/index\.html$/)?.[1]).filter((s) => s && !listed.has(s));
    return json({ games, unlisted, rev: files.get(LIST) });
  },

  /** 대표 이미지. 목록을 저장해 커밋에 담기기 전까지는 어디에도 보이지 않는다. */
  'POST /api/game-image': async ({ request, gh }) => {
    if (Number(request.headers.get('content-length')) > MAX_IMAGE) throw new BadRequest('이미지가 너무 큽니다.');
    const image = cleanPhoto(new Uint8Array(await request.arrayBuffer()));
    if (image.bytes.length > MAX_IMAGE) throw new BadRequest('이미지가 너무 큽니다.');
    const sha = await gh.blob(Buffer.from(image.bytes).toString('base64'));
    return json({ src: `/img/game-${sha.slice(0, 12)}.${image.ext}`, sha });
  },

  'POST /api/games': async ({ request, gh }) => {
    const { games, rev, images = {} } = await readJson(request);
    const problems = problemsIn(games);
    if (problems.length) throw new BadRequest(problems.join('\n'));

    const done = await gh.commit('게임 목록 고침', (files) => {
      if (files.get(LIST) !== rev) throw new Conflict('다른 곳에서 게임 목록이 바뀌었습니다. 화면을 새로 고친 뒤 다시 고쳐 주세요.');
      const changes = [{ path: LIST, mode: '100644', type: 'blob', content: `${JSON.stringify(games, null, 2)}\n` }];
      for (const g of games) {
        // 없는 게임이나 사진이 섞이면 배포 검사에서 사이트 전체가 멈춘다. 올리기 전에 막는다.
        if (!files.has(gamePage(g.slug))) throw new BadRequest(`${g.name}: 게임 파일이 저장소에 없습니다.`);
        const path = `home${g.image.src}`;
        if (files.has(path)) continue;
        const sha = images[g.image.src];
        if (!/^[0-9a-f]{40}$/.test(sha) || !g.image.src.includes(sha.slice(0, 12))) throw new BadRequest(`${g.name}: 대표 이미지를 다시 골라 주세요.`);
        changes.push({ path, mode: '100644', type: 'blob', sha });
      }
      return changes;
    });
    return json({ ok: true, rev: await gh.blobAt(done.commit, LIST), commit: done.commit, changed: done.changed });
  },
};

export default serve(routes);
