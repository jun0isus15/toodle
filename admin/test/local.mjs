/**
 * 이 컴퓨터에서 온라인 admin 을 눌러 보기.   npm run local
 * 가짜 GitHub 에 저장하므로 진짜 글은 바뀌지 않는다. 끄면 모두 사라진다.
 */
import http from 'node:http';
import { fakeAccess, fakeGitHub, startAdmin } from './world.mjs';

const PORT = 4330;
const gh = await fakeGitHub();
const access = await fakeAccess();
const admin = await startAdmin({ gh, access });
const { port } = new URL(admin.url);

// Cloudflare Access 가 하는 일을 흉내 낸다: 로그인한 사람의 표를 붙여 넘긴다.
http.createServer(async (req, res) => {
  const headers = { ...req.headers, 'cf-access-jwt-assertion': await access.ticket() };
  if (headers.origin === `http://127.0.0.1:${PORT}` || headers.origin === `http://localhost:${PORT}`) headers.origin = 'http://writer.toodle.page';
  const up = http.request({ host: '127.0.0.1', port, path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(up);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}  (시험용 — 진짜 글은 바뀌지 않습니다)`));

const stop = async () => { await admin.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
