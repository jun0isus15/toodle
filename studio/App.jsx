import { useCallback, useEffect, useState } from 'react';
import { marked } from 'marked';
import Editor from './Editor.jsx';
import Frontmatter from './Frontmatter.jsx';
import CommentQueue from './CommentQueue.jsx';
import Fa from './Fa.jsx';
import Trash from './Trash.jsx';
import { ONLINE, api, photosIn } from './api.js';

const today = () => new Date().toISOString().slice(0, 10);

/** 제목에서 파일 이름(slug)을 만든다. 서버의 safeSlug 와 같은 규칙. */
const slugify = (t) =>
  String(t ?? '')
    .trim()
    .replace(/[/\\]/g, '-')
    .replace(/\.{2,}/g, '')
    .replace(/[<>:"|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 60);

const BLANK = () => ({
  kind: '유산',
  title: '',
  description: '',
  date: today(),
  category: '답사기',
  tags: [],
  draft: true,
  access: { primary: 'transit', asOf: today() },
});

/** 빈 값만 걷어낸다. 불리언은 스키마 기본값과 어긋날 수 있으니 그대로 둔다. */
function clean(v) {
  if (Array.isArray(v)) {
    const arr = v.map(clean).filter((x) => x !== undefined);
    return arr.length ? arr : undefined;
  }
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      const c = clean(val);
      if (c !== undefined) out[k] = c;
    }
    return Object.keys(out).length ? out : undefined;
  }
  if (v === '' || v === null) return undefined;
  return v;
}

/**
 * 종류에 맞지 않는 정보를 떼어낸다.
 *
 * 전시로 썼다가 유산으로 되돌리면 박물관 이름 같은 게 머리말에 남습니다.
 * 화면에는 안 보이는데 지도와 색인은 그걸 읽기 때문에,
 * 엉뚱한 이름이 사이트에 나옵니다. 저장할 때 아예 지웁니다.
 */
function forKind(fm) {
  const out = { ...fm };
  // 전시 글에도 유산은 남긴다 — 전시에 나온 국보·보물이 곧 유산이다.
  if (fm.kind === '유산') delete out.exhibition;
  return out;
}

/** 저장 직전 검증 — 조용히 깨지는 것보다 알려주는 게 낫다. */
function validate(fm, slug) {
  const problems = [];
  if (!slug.trim()) problems.push('파일 이름(slug)이 필요합니다.');
  if (!fm.title?.trim()) problems.push('제목이 필요합니다.');
  if (!fm.kind) problems.push('종류(유산/전시)를 골라 주세요.');
  if (!fm.category) problems.push('카테고리를 골라 주세요.');
  if (!fm.date) problems.push('작성일이 필요합니다.');

  if (fm.kind === '전시') {
    // 전시는 여러 개를 적을 수 있다. 하나하나 같은 기준으로 본다.
    const shows = Array.isArray(fm.exhibition) ? fm.exhibition : [];
    if (!shows.some((e) => e?.museum?.trim()))
      problems.push('전시 글에는 박물관 이름이 적어도 하나 필요합니다.');

    shows.forEach((e, i) => {
      if (!e?.museum?.trim() && !e?.permanent && !e?.start && !e?.end) return; // 빈 칸은 그냥 버린다
      const where = shows.length > 1 ? `${i + 1}번째 전시: ` : '';
      if (!e?.museum?.trim()) problems.push(`${where}박물관 이름이 필요합니다.`);
      if (!e?.permanent && !e?.end)
        problems.push(
          `${where}특별전에는 종료일이 필요합니다. 종료일이 없으면 끝난 전시를 걸러낼 수 없습니다.`,
        );
    });
  } else if (!fm.heritage?.some?.((h) => h?.name?.trim())) {
    problems.push('유산 글에는 유산 이름이 적어도 하나 필요합니다.');
  }

  /*
   * 지역은 위치를 적는 순간 반드시 있어야 한다 — 없으면 빌드가 통째로 멈춘다.
   * 예전에는 이걸 안 막아서, 편집기에서는 저장이 되는데 배포가 실패했다.
   */
  const loc = fm.location;
  const hasLoc = Boolean(loc?.coords?.length || loc?.address?.trim() || loc?.region?.city?.trim());
  if (hasLoc && !loc?.region?.do?.trim())
    problems.push('위치를 적었으면 시·도를 골라야 합니다. (비우려면 위도·경도와 주소도 비워 주세요)');

  const c = fm.location?.coords;
  if (c && (c.length !== 2 || c.some((n) => typeof n !== 'number' || Number.isNaN(n))))
    problems.push('위도·경도는 둘 다 숫자로 넣어야 합니다. (비우면 지도에 표시되지 않습니다)');

  return problems;
}

export default function App() {
  const [list, setList] = useState([]);
  const [slug, setSlug] = useState('');
  const [existing, setExisting] = useState(false);
  const [fm, setFm] = useState(BLANK());
  const [html, setHtml] = useState('<p></p>');
  const [initialHtml, setInitialHtml] = useState('<p></p>');
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState(null);
  const [key, setKey] = useState(0); // 편집기 강제 리마운트
  const [slugTouched, setSlugTouched] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // 온라인: 글을 열었을 때의 판. 다른 곳에서 바뀐 글을 덮어쓰지 않으려고 함께 보낸다.
  const [rev, setRev] = useState(null);
  const [busy, setBusy] = useState(false);
  const live = ONLINE && Boolean(rev?.startsWith('live:'));

  const refresh = useCallback(async () => {
    const r = await api('/api/posts');
    if (r.error) return setStatus({ type: 'err', msg: r.error });
    setList(r.posts ?? []);
  }, []);

  useEffect(() => {
    refresh();
    // 관리 화면의 '편집' 단추는 ?post=글이름 으로 온다
    const asked = new URLSearchParams(location.search).get('post');
    if (ONLINE && asked) open(asked);
  }, [refresh]);

  // 저장 안 한 변경이 있으면 탭을 닫을 때 경고
  useEffect(() => {
    const warn = (e) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const newPost = () => {
    if (dirty && !confirm('저장하지 않은 변경이 있습니다. 새 글로 넘어갈까요?')) return;
    blank();
  };

  const blank = () => {
    setSlug('');
    setExisting(false);
    setRev(null);
    setFm(BLANK());
    setInitialHtml('<p></p>');
    setHtml('<p></p>');
    setDirty(false);
    setStatus(null);
    setSlugTouched(false);
    setKey((k) => k + 1);
  };

  const open = async (s) => {
    if (dirty && !confirm('저장하지 않은 변경이 있습니다. 다른 글을 열까요?')) return;
    const r = await api(`/api/post?slug=${encodeURIComponent(s)}`);
    if (r.error) return setStatus({ type: 'err', msg: r.error });

    const body = r.body ?? '';
    // 마크다운으로 쓰인 기존 글은 HTML 로 변환해 불러온다.
    // 한 번 저장하면 그 글은 HTML 로 보관된다.
    const asHtml = /^\s*</.test(body) ? body : marked.parse(body);

    setSlug(r.slug);
    setExisting(true);
    setRev(r.rev ?? null);
    setFm(r.frontmatter ?? {});
    setInitialHtml(asHtml);
    setHtml(asHtml);
    setDirty(false);
    setStatus(null);
    setSlugTouched(true);
    setKey((k) => k + 1);
  };

  /** 온라인: 올린 글이 실제로 사이트에 보일 때까지 알려준다. */
  const watchDeploy = async (sha, what) => {
    const say = (type, msg) => setStatus((s) => (s?.sha === sha ? { type, msg, sha } : s));
    setStatus({ type: 'ok', msg: `${what} 사이트에 반영하는 중입니다…`, sha });
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 8000));
      const r = await api(`/api/deploy?sha=${sha}`);
      if (r.state === 'done') return say('ok', `${what} 사이트에 반영됐습니다.`);
      if (r.state === 'failed') return say('err', `${what} 그런데 사이트 반영에 실패했습니다.\n기존 사이트는 그대로입니다. 자세히: ${r.url}`);
    }
    say('ok', `${what} 반영이 끝났는지는 확인하지 못했습니다. 잠시 뒤 사이트를 열어 보세요.`);
  };

  const saveOnline = async (cleaned) => {
    const wasDraft = list.find((p) => p.slug === slug)?.draft;
    const unpublish = live && cleaned.draft;
    if (unpublish && !wasDraft && !confirm('공개 중인 글입니다.\n사이트에서 내리고 초고로 보관할까요?')) return;
    if (!live && !cleaned.draft && !confirm('이 글을 사이트에 공개할까요?')) return;

    setBusy(true);
    try {
      if (!cleaned.draft) {
        const photos = photosIn(html, cleaned);
        for (const [i, src] of photos.entries()) {
          setStatus({ type: 'ok', msg: `사진을 올리는 중… ${i + 1}/${photos.length}` });
          const r = await api('/api/stage', { src });
          if (r.error) return setStatus({ type: 'err', msg: r.error });
        }
      }
      setStatus({ type: 'ok', msg: '저장하는 중…' });
      const r = await api('/api/save', { slug, frontmatter: cleaned, html, rev, unpublish });
      if (!r.ok) return setStatus({ type: 'err', msg: r.error ?? '저장에 실패했습니다.' });

      setSlug(r.slug);
      setRev(r.rev);
      setExisting(true);
      setDirty(false);
      refresh();
      if (r.where === 'live' && !r.changed) setStatus({ type: 'ok', msg: '바뀐 내용이 없습니다.' });
      else if (r.where === 'live') watchDeploy(r.commit, '공개했습니다.');
      else if (r.commit) watchDeploy(r.commit, '초고로 되돌렸습니다.');
      else setStatus({ type: 'ok', msg: '초고로 저장했습니다. 나만 볼 수 있습니다.' });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (busy) return;
    const cleaned = forKind(clean(fm) ?? {});
    const problems = validate(cleaned, slug);
    if (problems.length) {
      setStatus({ type: 'err', msg: problems.join('\n') });
      return;
    }
    if (ONLINE) return saveOnline(cleaned);
    const r = await api('/api/save', { slug, frontmatter: cleaned, html });

    if (r.ok) {
      setStatus({ type: 'ok', msg: `저장했습니다 → ${r.path}` });
      setExisting(true);
      setDirty(false);
      refresh();
    } else {
      setStatus({ type: 'err', msg: r.error ?? '저장에 실패했습니다.' });
    }
  };

  /** 글 내리기 — 파일은 content/.trash/ 로 옮겨지고 지워지지 않는다. */
  const remove = async (s) => {
    const where = ONLINE
      ? `${live ? '사이트에서 사라지고 ' : ''}휴지통으로 옮겨집니다. 언제든 되살릴 수 있습니다.`
      : '파일은 content/.trash/ 로 옮겨집니다. 사진도 그대로 남습니다.';
    if (busy || !confirm(`"${s}" 글을 목록에서 내릴까요?\n\n${where}`)) return;
    setBusy(true);
    const r = await api('/api/delete', { slug: s, rev });
    setBusy(false);
    if (!r.ok) return setStatus({ type: 'err', msg: r.error ?? '내리지 못했습니다.' });
    if (s === slug) blank();
    if (r.commit) watchDeploy(r.commit, '휴지통으로 옮겼습니다.');
    else setStatus({ type: 'ok', msg: ONLINE ? '휴지통으로 옮겼습니다.' : `휴지통으로 옮겼습니다 → ${r.movedTo}` });
    refresh();
  };

  const changeTitle = (t) => {
    setFm((f) => ({ ...f, title: t }));
    setDirty(true);
    // 새 글이고 파일 이름을 아직 손대지 않았다면 제목을 따라간다
    if (!existing && !slugTouched) setSlug(slugify(t));
  };

  // 댓글 검토 화면 ↔ 글쓰기 화면
  const [view, setView] = useState('write');
  const [pendingCount, setPendingCount] = useState(0);

  // 편집기를 켜 둔 동안에도 새 댓글이 들어올 수 있으니 주기적으로 센다
  useEffect(() => {
    if (ONLINE) return; // 공개 사이트에 댓글 기능이 아직 없다
    const count = () =>
      fetch('/api/comments/pending')
        .then((x) => x.json())
        .then((r) => setPendingCount((r.comments ?? []).length))
        .catch(() => {});
    count();
    const t = setInterval(count, 30_000);
    return () => clearInterval(t);
  }, []);

  // Cmd+S 로 저장
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="app">
      <aside className="sidebar">
        <header>
          <h1>걷고 보다</h1>
          <p>{ONLINE ? '온라인 admin' : '로컬 편집기'}</p>
        </header>

        <button type="button" className="primary block" onClick={() => { setView('write'); newPost(); }}>
          <Fa name="plus" /> 새 글
        </button>

        {ONLINE ? (
          <button
            type="button"
            className={`block queue-link ${view === 'trash' ? 'on' : ''}`}
            onClick={() => setView(view === 'trash' ? 'write' : 'trash')}
          >
            <Fa name="trash-can" /> 휴지통
          </button>
        ) : (
        <button
          type="button"
          className={`block queue-link ${view === 'comments' ? 'on' : ''}`}
          onClick={() => setView(view === 'comments' ? 'write' : 'comments')}
        >
          <Fa name="comments" /> 댓글 검토
          {pendingCount > 0 && <span className="badge">{pendingCount}</span>}
        </button>
        )}

        <nav>
          {list.map((p) => (
            <div key={p.slug} className={`item ${p.slug === slug ? 'on' : ''}`}>
              <button type="button" onClick={() => { setView('write'); open(p.slug); }}>
                <strong>{p.title}</strong>
                <small>
                  {p.kind} · {p.category} · {String(p.date).slice(0, 10)}
                  {p.draft && <em> · 초고</em>}
                </small>
              </button>
            </div>
          ))}
          {list.length === 0 && <p className="empty">아직 글이 없습니다.</p>}
        </nav>

        <footer>
          {ONLINE ? (
            <>
              <p><strong>초고</strong>로 저장하면 나만 볼 수 있습니다.</p>
              <p><strong>공개</strong>로 저장하면 몇 분 안에 사이트에 올라갑니다.</p>
              {location.pathname === '/edit' && <p><a href="/#posts">← 관리 화면</a></p>}
              <p><a href="/cdn-cgi/access/logout">로그아웃</a></p>
            </>
          ) : (
            <>
              <p>
                이 편집기는 <strong>로컬에서만</strong> 돌아갑니다. 공개된 사이트에는 포함되지 않습니다.
              </p>
              <p>저장하면 글이 파일로 쓰이고, git 이 이력을 관리합니다.</p>
            </>
          )}
        </footer>
      </aside>

      <main className="main">
        {view === 'comments' && <CommentQueue onCountChange={setPendingCount} />}
        {view === 'trash' && (
          <Trash
            onRestored={(s) => {
              refresh();
              setView('write');
              open(s);
            }}
          />
        )}

        {/* 글쓰기 화면은 감추기만 한다 — 떼어내면 쓰던 내용이 날아간다 */}
        <div hidden={view !== 'write'}>
        <div className="bar">
          <div className="bar-title">
            {slug ? (
              <>
                <code>{ONLINE ? slug : `content/posts/${slug}.md`}</code>
                {existing ? <span className="tag">{ONLINE ? (live ? '사이트에 공개 중' : '나만 보는 초고') : '기존 글'}</span> : <span className="tag new">새 글</span>}
                {dirty && <span className="tag dirty">저장 안 됨</span>}
              </>
            ) : (
              <span className="muted">새 글 — 아래에서 제목과 파일 이름을 정하세요</span>
            )}
          </div>
          {/* 초고 ↔ 공개. 글 정보를 펼치지 않아도 여기서 바로 바꾼다. */}
          <button
            type="button"
            className={`toggle ${fm.draft ? 'draft' : 'live'}`}
            onClick={() => {
              setFm((f) => ({ ...f, draft: !f.draft }));
              setDirty(true);
            }}
            title={fm.draft ? '누르면 공개 글이 됩니다' : '누르면 초고로 돌아갑니다'}
          >
            <Fa name={fm.draft ? 'pen' : 'eye'} />
            {fm.draft ? '초고' : '공개'}
          </button>

          {existing && (
            <button type="button" className="danger" onClick={() => remove(slug)}>
              <Fa name="trash-can" /> 내리기
            </button>
          )}
          <button type="button" className="primary" onClick={save} disabled={busy}>
            <Fa name="floppy-disk" /> {busy ? '저장 중…' : ONLINE && !fm.draft ? (live ? '고쳐서 올리기' : '공개하기') : '저장'} <small>⌘S</small>
          </button>
        </div>

        {status && <pre className={`status ${status.type}`}>{status.msg}</pre>}

        <Editor
          key={key}
          slug={slug}
          title={fm.title}
          onTitleChange={changeTitle}
          initialHtml={initialHtml}
          onChange={setHtml}
          onDirty={setDirty}
        />

        <div className="info">
          <button type="button" className="info-toggle" onClick={() => setInfoOpen((v) => !v)}>
            <span className={`chev ${infoOpen ? 'open' : ''}`}>
              <Fa name="chevron-right" />
            </span>
            글 정보
            <small>
              분류 · 유산/전시 · 위치 · 가는 방법
              {!infoOpen && fm.kind ? ` — ${fm.kind}` : ''}
            </small>
          </button>

          {infoOpen && (
            <Frontmatter
              value={fm}
              onChange={(v) => {
                setFm(v);
                setDirty(true);
              }}
              slug={slug}
              slugLocked={existing}
              onSlugChange={(s) => {
                setSlug(s);
                setSlugTouched(true);
                setDirty(true);
              }}
            />
          )}
        </div>
        </div>
      </main>
    </div>
  );
}
