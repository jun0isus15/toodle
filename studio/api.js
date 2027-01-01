/** 온라인 admin 으로 지었으면 true, 이 컴퓨터의 로컬 편집기면 false. 각 vite.config.mjs 가 정한다. */
export const ONLINE = __ONLINE__;

const LOGIN =
  '로그인이 끝났거나 인터넷이 끊겼습니다.\n이 탭은 닫지 마세요. 새 탭에서 admin 을 열어 다시 로그인한 뒤, 여기로 돌아와 다시 시도하면 됩니다.';

/** 편집 API 호출. 실패하면 언제나 { error } 를 돌려준다 — 쓰던 글이 조용히 사라지는 일이 없게. */
export async function api(path, body) {
  try {
    const res = await fetch(
      path,
      body === undefined
        ? undefined
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    );
    if (ONLINE && (res.status === 401 || !res.headers.get('content-type')?.includes('json'))) return { error: LOGIN };
    return await res.json();
  } catch {
    return { error: ONLINE ? LOGIN : '편집기 서버에 연결하지 못했습니다.' };
  }
}

/** 글에 들어간 사진 경로 (본문 + 대표 사진 + 전시 사진). */
export function photosIn(html, fm) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const shows = Array.isArray(fm.exhibition) ? fm.exhibition : [];
  const all = [...[...doc.images].map((i) => i.getAttribute('src')), fm.cover, ...shows.map((e) => e?.photo)];
  return [...new Set(all.filter((s) => s?.startsWith?.('/images/')))];
}
