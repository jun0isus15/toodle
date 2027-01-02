/**
 * 방문 집계 (count.toodle.page). 공개 사이트의 /analytics.js 가 부른다.
 *
 * 방문자를 구분하는 값은 저장하지 않는다. 쿠키도 없다.
 * "그 시각, 그 나라에서, 그 글을 연 횟수"처럼 합친 숫자만 하나씩 올린다.
 *
 * GET /summary 는 메인 페이지 그래프가 읽는 최근 7일의 날짜별 방문 수와 나라 수. 누구나 볼 수 있다.
 */
const SITE = 'https://toodle.page';
const EVENTS = new Set(['visit', 'open', 'start', 'done', 's30', 's60', 's180', 's600']);
const CONTENT = /^\/(games|history-blog\/posts)\/[^/]+\/$/;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|scrap/i;

const reply = (status) => new Response(null, { status });
const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#38;|&amp;/g, '&');

function device(ua) {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return 'tablet';
  return /Mobi|iPhone|Android/i.test(ua) ? 'mobile' : 'pc';
}

/** 들어온 곳. 주소 전체가 아니라 사이트 이름만 남긴다. */
function source(from, ua) {
  const s = String(from ?? '').toLowerCase().replace(/^(www|m)\./, '');
  if (/^[\p{L}\p{N}._-]{1,60}$/u.test(s)) return s;
  return /KAKAOTALK/i.test(ua) ? 'kakaotalk' : ''; // 카카오톡은 출처를 알려 주지 않는다
}

/** 처음 보는 주소면 진짜 있는 페이지인지 사이트에서 확인하고 제목을 적어 둔다. 지어낸 주소가 표에 섞이지 않는다. */
async function known(path, url, env) {
  if (await env.STATS.prepare('SELECT 1 FROM pages WHERE path = ?').bind(path).first()) return true;
  const res = await fetch((env.PAGES ?? SITE) + url.pathname, { redirect: 'manual' });
  if (!res.ok) return false;
  const html = await res.text();
  const title = (html.match(/<meta property="og:title" content="([^"]+)"/) ?? html.match(/<title>([^<]+)/))?.[1] ?? path;
  await env.STATS.prepare('INSERT INTO pages (path, title) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(path, unescape(title)).run();
  return true;
}

const koreaDay = (ago) => new Date(Date.now() + 9 * 3600_000 - ago * 86400_000).toISOString().slice(0, 10);

async function summary(request, env) {
  const { success } = await env.LIMIT.limit({ key: `summary ${request.headers.get('cf-connecting-ip') ?? 'none'}` });
  if (!success) return reply(429);
  const since = koreaDay(6);
  const [visits, first, countries] = await env.STATS.batch([
    env.STATS.prepare("SELECT day, SUM(n) AS n FROM hits WHERE event = 'visit' AND day >= ? GROUP BY day").bind(since),
    env.STATS.prepare('SELECT MIN(day) AS day FROM hits'),
    env.STATS.prepare("SELECT COUNT(DISTINCT country) AS n FROM hits WHERE event = 'visit' AND day >= ? AND country NOT IN ('', 'XX', 'T1')").bind(since),
  ]);
  const count = new Map(visits.results.map((r) => [r.day, r.n]));
  const days = [6, 5, 4, 3, 2, 1, 0].map(koreaDay).filter((day) => day >= (first.results[0].day ?? '9')); // 세기 전의 날은 0 이 아니라 없는 날이다
  return Response.json(
    { days: days.map((day) => ({ day, n: count.get(day) ?? 0 })), countries: countries.results[0].n },
    { headers: { 'access-control-allow-origin': SITE, 'cache-control': 'public, max-age=300' } },
  );
}

export default {
  async fetch(request, env) {
    if (request.method === 'GET' && new URL(request.url).pathname === '/summary') return summary(request, env);
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('origin') !== SITE) return reply(403);
    const ua = request.headers.get('user-agent') ?? '';
    if (!ua || BOT.test(ua)) return reply(204);
    // 접속 주소(IP)는 한꺼번에 몰리는 요청을 막는 데만 쓰고 저장하지 않는다.
    const { success } = await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'none' });
    if (!success) return reply(429);

    let event, path, url, from;
    try {
      const text = await request.text();
      if (text.length > 2000) return reply(400);
      ({ event, from } = JSON.parse(text));
      url = new URL(JSON.parse(text).path, SITE);
      path = decodeURIComponent(url.pathname).normalize('NFC');
    } catch {
      return reply(400);
    }
    if (!EVENTS.has(event) || url.origin !== SITE) return reply(400);
    if (event === 'visit') path = '';
    else if (!CONTENT.test(path) || !(await known(path, url, env))) return reply(400);

    const now = new Date(Date.now() + 9 * 3600_000).toISOString(); // 한국 시각
    await env.STATS
      .prepare('INSERT INTO hits (day, hour, event, path, country, source, device, n) VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1')
      .bind(now.slice(0, 10), Number(now.slice(11, 13)), event, path, request.cf?.country ?? '', event === 'visit' ? source(from, ua) : '', device(ua))
      .run();
    return reply(204);
  },
};
