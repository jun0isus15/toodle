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
const admin = await startAdmin({ gh, access, at });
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
