/** 공개된 글이 사는 곳(GitHub)과의 통신. 쓰기는 모두 커밋 하나로 묶는다. */

export class Conflict extends Error {}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

export function github(env) {
  const base = env.GITHUB_API || 'https://api.github.com';
  const repo = `${base}/repos/${env.REPO}`;

  async function call(url, { method = 'GET', body, accept = 'application/vnd.github+json', allow = [] } = {}) {
    const res = await fetch(url, {
      method,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      headers: {
        accept,
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        'user-agent': 'toodle-admin',
        'x-github-api-version': '2022-11-28',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
    });
    if (res.ok || allow.includes(res.status)) return res;
    const detail = (await res.text()).slice(0, 300);
    console.error('[github]', method, url, res.status, detail);
    if (res.status === 401) throw new Error('GitHub 토큰이 만료됐거나 잘못됐습니다. 새로 발급해 넣어 주세요.');
    if (res.status === 403 || res.status === 404)
      throw new Error('GitHub 가 거절했습니다. 토큰이 toodle 저장소의 Contents 쓰기 권한을 가졌는지 확인해 주세요.');
    throw new Error(`GitHub 오류 (${res.status})`);
  }

  const json = async (...args) => (await call(...args)).json();

  /** 지금 저장소의 모습. files 는 Map 경로→sha. */
  async function now() {
    const parent = (await json(`${repo}/git/ref/heads/${env.BRANCH}`)).object.sha;
    const baseTree = (await json(`${repo}/git/commits/${parent}`)).tree.sha;
    const listing = await json(`${repo}/git/trees/${baseTree}?recursive=1`);
    if (listing.truncated) throw new Error('저장소 파일이 너무 많아 안전하게 확인할 수 없습니다.');
    return { parent, baseTree, files: new Map(listing.tree.filter((t) => t.type === 'blob').map((t) => [t.path, t.sha])) };
  }

  return {
    now,

    /** 파일 하나의 내용을 그 판(commit) 그대로 읽는다. */
    async text(path, commit) {
      const f = await json(`${repo}/contents/${encodePath(path)}?ref=${commit}`);
      return Buffer.from(f.content, 'base64').toString('utf8');
    },

    /** 폴더 하나의 파일 내용을 요청 한 번으로 모두 읽는다. 폴더가 없으면 빈 배열. */
    async texts(dir) {
      const [owner, name] = env.REPO.split('/');
      const query = `query($owner:String!,$name:String!,$expr:String!){
        repository(owner:$owner,name:$name){ object(expression:$expr){ ... on Tree {
          entries { name oid object { ... on Blob { text } } } } } } }`;
      const r = await json(`${base}/graphql`, {
        method: 'POST',
        body: { query, variables: { owner, name, expr: `${env.BRANCH}:${dir}` } },
      });
      if (r.errors) throw new Error(`GitHub 오류: ${r.errors[0]?.message}`);
      return (r.data.repository?.object?.entries ?? []).map((e) => ({ name: e.name, sha: e.oid, text: e.object?.text ?? '' }));
    },

    /** 공개 글 전체. */
    async posts() {
      return (await this.texts('content/posts'))
        .filter((e) => e.name.endsWith('.md'))
        .map((e) => ({ slug: e.name.replace(/\.md$/, ''), sha: e.sha, raw: e.text }));
    },

    /** 공개 글 한 편. 없으면 null. */
    async post(slug) {
      const res = await call(`${repo}/contents/${encodePath(`content/posts/${slug}.md`)}?ref=${env.BRANCH}`, { allow: [404] });
      if (res.status === 404) return null;
      const f = await res.json();
      return { sha: f.sha, raw: Buffer.from(f.content, 'base64').toString('utf8') };
    },

    /** 방금 만든 커밋 안에서 파일의 sha. 다음 저장 때 비교할 기준이 된다. */
    async blobAt(commit, path) {
      return (await json(`${repo}/contents/${encodePath(path)}?ref=${commit}`)).sha;
    },

    async photo(path) {
      const res = await call(`${repo}/contents/${encodePath(path)}?ref=${env.BRANCH}`, {
        accept: 'application/vnd.github.raw+json',
        allow: [404],
      });
      return res.status === 404 ? null : res.body;
    },

    /** 글 하나의 사진 폴더에 이미 있는 파일 이름들. */
    async photoNames(slug) {
      const res = await call(`${repo}/contents/${encodePath(`public/images/posts/${slug}`)}?ref=${env.BRANCH}`, { allow: [404] });
      return res.status === 404 ? [] : (await res.json()).map((f) => f.name);
    },

    /** base64 는 특수문자가 없으므로 JSON 을 손으로 이어 붙인다. 큰 사진에서 계산 시간을 아낀다. */
    async blob(base64) {
      return (await json(`${repo}/git/blobs`, { method: 'POST', body: `{"encoding":"base64","content":"${base64}"}` })).sha;
    },

    /**
     * 커밋 하나를 만든다. build(files) 는 지금 저장소의 파일 목록(Map 경로→sha)을 받아
     * 바꿀 항목을 돌려준다. 그 사이 다른 커밋이 끼어들면 최신 상태로 처음부터 다시 한다.
     */
    async commit(message, build) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const { parent, baseTree, files } = await now();
        const changes = await build(files);
        const tree = await json(`${repo}/git/trees`, { method: 'POST', body: { base_tree: baseTree, tree: changes } });
        if (tree.sha === baseTree) return { commit: parent, changed: false };
        const commit = await json(`${repo}/git/commits`, {
          method: 'POST',
          // 작성자를 적지 않으면 계정의 진짜 이메일이 공개 기록에 남을 수 있다.
          body: { message, tree: tree.sha, parents: [parent], author: { name: env.COMMIT_NAME, email: env.COMMIT_EMAIL } },
        });
        const moved = await call(`${repo}/git/refs/heads/${env.BRANCH}`, {
          method: 'PATCH',
          body: { sha: commit.sha, force: false },
          allow: [409, 422],
        });
        if (moved.ok) return { commit: commit.sha, tree: tree.sha, changed: true };
      }
      throw new Conflict('저장소가 계속 바뀌고 있어 올리지 못했습니다. 잠시 뒤 다시 저장해 주세요.');
    },

    /** 이 커밋의 배포가 어디까지 왔는지. sha 가 없으면 가장 최근 배포. */
    async deploy(sha) {
      const r = await json(`${repo}/actions/runs?${sha ? `head_sha=${sha}` : `branch=${env.BRANCH}`}&per_page=1`);
      const run = r.workflow_runs?.[0];
      if (!run) return { state: 'waiting' };
      const what = { title: run.display_title, at: run.created_at, url: run.html_url };
      if (run.status !== 'completed') return { state: 'running', ...what };
      return { state: run.conclusion === 'success' ? 'done' : 'failed', ...what };
    },
  };
}
