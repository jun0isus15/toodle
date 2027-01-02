import { getCollection, type CollectionEntry } from 'astro:content';
import type { MapPin } from './types';

export type Post = CollectionEntry<'posts'>;
export type { MapPin };

/**
 * 전시 상태.
 * 상설전은 유산 답사와 같은 '장기 자산'으로 취급하고,
 * 특별전은 종료일이 지나면 자동으로 ended 가 된다.
 */
export type ExhibitionStatus = 'permanent' | 'ongoing' | 'upcoming' | 'ended';

/** 종료일은 그날 자정까지 유효하다고 본다. */
function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

/** 한 글에 적힌 전시들. 하나만 적었어도 목록으로 돌려준다. */
export type Exhibition = NonNullable<Post['data']['exhibition']>[number];

export function exhibitions(post: Post): Exhibition[] {
  return post.data.exhibition ?? [];
}

function statusOf(ex: Exhibition, now: Date): ExhibitionStatus {
  if (ex.permanent) return 'permanent';
  if (ex.end && endOfDay(ex.end) < now) return 'ended';
  if (ex.start && ex.start > now) return 'upcoming';
  return 'ongoing';
}

/**
 * 글 전체를 대표하는 상태.
 *
 * 상설전과 특별전을 같이 본 글이라면 '진행 중'을 앞세운다 —
 * 상설전은 언제 가도 되지만 특별전은 곧 끝나므로, 그쪽이 급한 정보다.
 */
export function exhibitionStatus(post: Post, now: Date = new Date()): ExhibitionStatus | null {
  const all = exhibitions(post).map((e) => statusOf(e, now));
  if (!all.length) return null;
  for (const s of ['ongoing', 'upcoming', 'permanent'] as const) {
    if (all.includes(s)) return s;
  }
  return 'ended';
}

/** 적힌 전시가 모두 끝났을 때만 '끝난 글'로 본다. */
export function isEnded(post: Post, now: Date = new Date()) {
  return exhibitionStatus(post, now) === 'ended';
}

/** 가장 먼저 끝나는 전시. 남은 날짜와 안내 문구의 기준이 된다. */
export function closingSoonest(post: Post, now: Date = new Date()): Exhibition | null {
  const open = exhibitions(post).filter(
    (e) => !e.permanent && e.end && statusOf(e, now) === 'ongoing',
  );
  if (!open.length) return null;
  return open.reduce((a, b) => (a.end!.getTime() <= b.end!.getTime() ? a : b));
}

/** 남은 기간(일). 진행 중인 특별전에만 의미가 있다. */
export function daysLeft(post: Post, now: Date = new Date()): number | null {
  const ex = closingSoonest(post, now);
  if (!ex?.end) return null;
  const diff = endOfDay(ex.end).getTime() - now.getTime();
  return diff < 0 ? null : Math.ceil(diff / 86_400_000);
}

/**
 * 목록 정렬.
 * 종료된 전시는 날짜와 무관하게 아래로 내린다 —
 * 끝난 전시를 상단에 두면 독자가 헛걸음을 하게 된다.
 */
export function sortForListing(posts: Post[], now: Date = new Date()): Post[] {
  return [...posts].sort((a, b) => {
    const ae = isEnded(a, now) ? 1 : 0;
    const be = isEnded(b, now) ? 1 : 0;
    if (ae !== be) return ae - be;
    return b.data.date.getTime() - a.data.date.getTime();
  });
}

/** 발행된 글. 초고는 개발 중에만 보인다. */
export async function getPosts(): Promise<Post[]> {
  const all = await getCollection('posts', ({ data }) => import.meta.env.DEV || !data.draft);
  return sortForListing(all);
}

export async function getPostsByCategory(category: string) {
  return (await getPosts()).filter((p) => p.data.category === category);
}

/**
 * 글 하나를 지도 핀으로 바꾼다.
 *
 * 위치를 적은 유산은 그 자리에 핀이 찍히고, 같은 자리의 유물은 핀 하나에 모인다.
 * 위치를 안 적은 유산은 글의 위치에 묶인다. 모든 유산에 위치가 있으면 글의 핀은 따로 찍지 않는다.
 */
export function toPins(post: Post, now: Date = new Date()): MapPin[] {
  const d = post.data;
  const spots = new Map<string, MapPin>();
  const add = (coords: [number, number], region: string, museum?: string) => {
    const key = coords.join();
    let pin = spots.get(key);
    if (!pin) {
      pin = {
        slug: post.id,
        title: d.title,
        items: [],
        kind: d.kind,
        category: d.category,
        lat: coords[0],
        lng: coords[1],
        region,
        museum,
        transit: d.access?.transit?.available ?? false,
        parking: d.access?.car?.parking ?? false,
        primary: d.access?.primary ?? 'transit',
        fee: d.access?.fee,
        cover: d.cover,
        ended: isEnded(post, now),
      };
      spots.set(key, pin);
    }
    return pin;
  };

  const home = d.location?.coords;
  const heritage = d.heritage ?? [];
  if (home && (!heritage.length || heritage.some((h) => !h.coords))) {
    // 전시가 여러 곳이면 모아서 한 줄로 — 지도 풍선은 좁다
    add(home, d.location!.region.do, [...new Set(d.exhibition?.map((e) => e.museum))].join(' · ') || undefined);
  }
  for (const h of heritage) {
    const at = h.coords ?? home;
    if (!at) continue;
    const pin = add(at, h.region ?? d.location?.region.do ?? '', h.outside ? undefined : h.museum);
    pin.items.push({ name: h.name.trim(), type: h.type, era: h.era });
  }
  return [...spots.values()];
}

/** 두 편 이상에 붙은 태그. 태그 모음 페이지는 이것만 만든다. */
export async function sharedTags(): Promise<{ tag: string; posts: Post[] }[]> {
  const map = new Map<string, Post[]>();
  for (const p of await getPosts()) for (const tag of new Set(p.data.tags)) map.set(tag, [...(map.get(tag) ?? []), p]);
  return [...map].filter(([, posts]) => posts.length > 1).map(([tag, posts]) => ({ tag, posts })).sort((a, b) => b.posts.length - a.posts.length);
}
