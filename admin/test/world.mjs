/**
 * 시험용 세상: 가짜 GitHub + 가짜 Cloudflare 로그인 + 진짜 admin 서버(로컬).
 * admin 코드에는 시험용 우회로가 없다. 가짜 로그인 서버가 서명한 표로 정식으로 들어간다.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';

const ADMIN = path.resolve(import.meta.dirname, '..');
const ROOT = path.resolve(ADMIN, '..');
export const ME = 'me@example.test';
const AUD = 'test-aud';
const WRANGLER = path.join(ADMIN, 'node_modules/.bin/wrangler');

const sha = (type, buf) => createHash('sha1').update(`${type} ${buf.length}\0`).update(buf).digest('hex');
const read = async (req) => { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c); };
const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const freePort = async () => { const s = net.createServer(); const p = await listen(s); await new Promise((r) => s.close(r)); return p; };

/** 필요한 만큼만 흉내 낸 GitHub. 파일은 실제 글로 채운다. */
export async function fakeGitHub() {
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const put = (buf) => { const s = sha('blob', buf); blobs.set(s, buf); return s; };
  const putTree = (files) => { const s = sha('tree', Buffer.from(JSON.stringify([...files].sort()))); trees.set(s, files); return s; };
  const gh = { head: null, beforeMove: null, writes: 0, commits, blobs };
  const putCommit = (tree, message, parents, author) => { const s = sha('commit', Buffer.from(randomUUID())); commits.set(s, { tree, message, parents, author }); return s; };

  const files = new Map();
  for (const dir of ['content', 'public/images/posts', 'home']) {
    for (const f of await readdir(path.join(ROOT, dir), { recursive: true, withFileTypes: true })) {
      if (!f.isFile() || f.name.startsWith('.')) continue;
      const full = path.join(f.parentPath, f.name);
      files.set(path.relative(ROOT, full).normalize('NFC'), put(await readFile(full)));
    }
  }
  gh.head = putCommit(putTree(files), 'start', []);
  gh.files = () => trees.get(commits.get(gh.head).tree);
  gh.text = (p) => blobs.get(gh.files().get(p))?.toString('utf8');
  /** 다른 사람이 끼어들어 커밋한 상황 */
  gh.outside = (p, text) => { const next = new Map(gh.files()); next.set(p, put(Buffer.from(text))); gh.head = putCommit(putTree(next), 'outside', [gh.head]); };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const body = await read(req);
    const send = (data, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.headers.authorization !== 'Bearer test-token') return send({ message: 'Bad credentials' }, 401);
    if (!req.headers['user-agent']) return send({ message: 'no UA' }, 403);
    const p = decodeURIComponent(url.pathname).replace('/repos/jun0isus15/toodle', '');
    const at = (ref) => trees.get(commits.get(!ref || ref === 'main' ? gh.head : ref).tree);

    if (p === '/graphql') {
      const dir = `${JSON.parse(body).variables.expr.split(':')[1]}/`;
      const entries = [...gh.files()].filter(([f]) => f.startsWith(dir) && !f.slice(dir.length).includes('/')).map(([f, s]) => ({ name: f.split('/').pop(), oid: s, object: { text: blobs.get(s).toString('utf8') } }));
      return send({ data: { repository: { object: { entries } } } });
    }
    if (p.startsWith('/contents/')) {
      const f = p.slice(10); const tree = at(url.searchParams.get('ref'));
      if (tree.has(f)) {
        const buf = blobs.get(tree.get(f));
        if (req.headers.accept.includes('raw')) { res.writeHead(200); return res.end(buf); }
        return send({ sha: tree.get(f), content: buf.toString('base64').replace(/.{60}/g, '$&\n') });
      }
      const inside = [...tree.keys()].filter((k) => k.startsWith(`${f}/`));
      return inside.length ? send(inside.map((k) => ({ name: k.slice(f.length + 1) }))) : send({ message: 'Not Found' }, 404);
    }
    if (p === '/git/ref/heads/main') return send({ object: { sha: gh.head } });
    if (p.startsWith('/git/commits/')) return send({ tree: { sha: commits.get(p.slice(13)).tree } });
    if (p.startsWith('/git/trees/')) return send({ truncated: false, tree: [...trees.get(p.slice(11))].map(([k, s]) => ({ path: k, type: 'blob', sha: s })) });
    if (p === '/actions/runs') return send({ workflow_runs: [{ status: 'completed', conclusion: 'success', html_url: 'https://example.test/run', display_title: '글 올림: 시험', created_at: '2027-01-01T08:39:35Z' }] });

    gh.writes++;
    const data = JSON.parse(body);
    if (p === '/git/blobs') return send({ sha: put(Buffer.from(data.content, data.encoding)) }, 201);
    if (p === '/git/trees') {
      const next = new Map(trees.get(data.base_tree));
      for (const c of data.tree) {
        if (c.sha === null) { if (!next.delete(c.path)) return send({ message: 'missing' }, 422); }
        else if (c.sha && !blobs.has(c.sha)) return send({ message: 'bad sha' }, 422);
        else next.set(c.path, c.sha ?? put(Buffer.from(c.content)));
      }
      return send({ sha: putTree(next) }, 201);
    }
    if (p === '/git/commits') return send({ sha: putCommit(data.tree, data.message, data.parents, data.author) }, 201);
    if (p === '/git/refs/heads/main') {
      const hook = gh.beforeMove; gh.beforeMove = null; hook?.();
      if (commits.get(data.sha).parents[0] !== gh.head) return send({ message: 'Update is not a fast forward' }, 422);
      gh.head = data.sha;
      return send({ object: { sha: gh.head } });
    }
    send({ message: 'Not Found' }, 404);
  });
  gh.port = await listen(server);
  gh.close = () => server.close();
  return gh;
}

/** 팀 로그인 서버: 공개키를 내주고 표를 서명한다. */
export async function fakeAccess() {
  const real = await generateKeyPair('RS256');
  const stranger = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(real.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const server = http.createServer((req, res) => {
    res.writeHead(req.url === '/cdn-cgi/access/certs' ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  const issuer = `http://127.0.0.1:${await listen(server)}`;
  const ticket = ({ email = ME, aud = AUD, iss = issuer, exp = '1h', forged = false } = {}) =>
    new SignJWT(email === null ? {} : { email })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(iss).setAudience([aud]).setIssuedAt().setExpirationTime(exp)
      .sign(forged ? stranger.privateKey : real.privateKey);
  return { issuer, ticket, close: () => server.close() };
}

/**
 * at 은 켤 서버의 폴더. 없으면 편집기, 'manage' 면 관리 화면, 'count' 면 방문 집계.
 * dir 을 주면 다른 서버와 같은 데이터베이스를 쓴다. sql 은 집계에 미리 넣을 내용.
 */
export async function startAdmin({ gh, access, omit = [], at = '', dir: shared, sql = '', vars: more = {} }) {
  const cwd = path.join(ADMIN, at === 'count' ? at : '');
  const dir = shared ?? (await mkdtemp(path.join(os.tmpdir(), 'toodle-admin-')));
  const vars = {
    TEAM_DOMAIN: access.issuer, POLICY_AUD: AUD, ALLOWED_EMAIL: ME,
    GITHUB_TOKEN: 'test-token', GITHUB_API: `http://127.0.0.1:${gh.port}`, ...more,
  };
  for (const k of omit) delete vars[k];
  const envFile = path.join(dir, `env-${at}`);
  await writeFile(envFile, Object.entries(vars).map(([k, v]) => `${k}=${v}\n`).join(''));
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CI: '1' };

  const fill = (name, file) => {
    const made = spawnSync(WRANGLER, ['d1', 'execute', name, '--local', '--persist-to', dir, '--file', file], { cwd, env, encoding: 'utf8' });
    if (made.status) throw new Error(made.stdout + made.stderr);
  };
  if (at !== 'count') fill('toodle-admin', path.join(ADMIN, 'schema.sql'));
  if (at === 'manage') {
    const file = path.join(dir, 'stats.sql');
    await writeFile(file, (await readFile(path.join(ADMIN, 'count/schema.sql'), 'utf8')) + sql);
    fill('toodle-stats', file);
  }

  const port = await freePort();
  const child = spawn(WRANGLER, ['dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(await freePort()), '--persist-to', dir, '--env-file', envFile, '--show-interactive-dev-session=false', ...(at === 'manage' ? ['--host', 'admin.toodle.page'] : [])], { cwd, env });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));

  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { await fetch(url); break; } catch { /* 아직 */ }
    if (i > 150 || child.exitCode !== null) throw new Error(`admin 이 켜지지 않았습니다.\n${log}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    url, dir, log: () => log,
    close: async () => { const gone = new Promise((r) => child.once('exit', r)); child.kill(); await gone; if (!shared) await rm(dir, { recursive: true, force: true }); },
  };
}
