/**
 * 이 컴퓨터에서 온라인 admin 을 눌러 보기.   npm run local (편집기) · npm run local:manage (관리 화면)
 * 가짜 GitHub 에 저장하므로 진짜 글은 바뀌지 않는다. 끄면 모두 사라진다.
 */
import http from 'node:http';
import { fakeAccess, fakeGitHub, startAdmin } from './world.mjs';

const at = process.argv[2] ?? '';
const PORT = at ? 4331 : 4330;
const gh = await fakeGitHub();
const access = await fakeAccess();

/** 통계 화면을 채울 지어낸 숫자. 진짜 방문이 아니다. */
async function madeUpStats() {
  const rows = [];
  const titles = [];
  const paths = ['/games/voyage-marble/', '/games/watercraft/'];
  for (const { raw } of [...gh.files()].filter(([f]) => f.startsWith('content/posts/')).slice(0, 6).map(([f]) => ({ raw: gh.text(f) }))) {
    const title = raw.match(/^title: *['"]?(.+?)['"]?$/m)?.[1] ?? '제목';
    const path = `/history-blog/posts/example-${titles.length}/`;
    paths.push(path);
    titles.push(`('${path}', '${title.replaceAll("'", "''")}')`);
  }
  const countries = [['KR', 9], ['JP', 4], ['US', 3], ['TW', 1]];
  const froms = ['', 'google.com', 'search.naver.com', 'kakaotalk', 'youtube.com'];
  for (let ago = 0; ago < 30; ago++) {
    const day = new Date(Date.now() + 9 * 3600_000 - ago * 86400_000).toISOString().slice(0, 10);
    countries.forEach(([country, size], c) => {
      const hour = [21, 12, 8, 16][(ago + c) % 4];
      const device = (ago + c) % 3 ? 'mobile' : 'pc';
      rows.push([day, hour, 'visit', '', country, froms[(ago + c) % 5], device, size]);
      const path = paths[(ago * 3 + c) % paths.length];
      for (const [event, part] of [['open', 1], ['s30', 0.8], ['start', 0.7], ['s60', 0.6], ['s180', 0.4], ['done', 0.3], ['s600', 0.1]]) {
        const n = Math.round(size * part);
        if (n) rows.push([day, hour, event, path, country, '', device, n]);
      }
    });
  }
  return `INSERT INTO pages VALUES ${titles.join(',')}; INSERT INTO hits VALUES ${rows.map((r) => `(${r.map((v) => (typeof v === 'number' ? v : `'${v}'`)).join(',')})`).join(',')};`;
}
const admin = await startAdmin({ gh, access, at, sql: at ? await madeUpStats() : '' });
const { port } = new URL(admin.url);

// Cloudflare Access 가 하는 일을 흉내 낸다: 로그인한 사람의 표를 붙여 넘긴다.
http.createServer(async (req, res) => {
  const headers = { ...req.headers, 'cf-access-jwt-assertion': await access.ticket() };
  // 편집기 서버는 자기 주소를 writer.toodle.page 로 안다. 관리 화면은 아직 주소가 없어 그대로 둔다.
  if (!at && [`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`].includes(headers.origin)) headers.origin = 'http://writer.toodle.page';
  const up = http.request({ host: '127.0.0.1', port, path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(up);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}  (시험용 — 진짜 글은 바뀌지 않습니다)`));

const stop = async () => { await admin.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
