/**
 * 블로그의 언어판.
 *
 * 화면 글자와 유산·박물관 이름은 content/blog-words.json 에서 한국어를 열쇠로 찾는다.
 * 글은 content/post-translations/언어/글이름.md 에 있다.
 * 번역이 없으면 한국어를 그대로 보여주고 빌드할 때 알려준다. 관리 화면에서 새 글을 올려도 배포가 멈추지 않게 하기 위해서다.
 */
import { createHash } from 'node:crypto';
import { getCollection, type CollectionEntry } from 'astro:content';
import words from '../../content/blog-words.json';
import { SITE } from '../consts';
import type { Post } from './posts';

export const LANGS = ['ko', 'en', 'ja', 'de'] as const;
export type Lang = (typeof LANGS)[number];
export const NAMES: Record<Lang, string> = { ko: '한국어', en: 'English', ja: '日本語', de: 'Deutsch' };
export const LOCALES: Record<Lang, string> = { ko: 'ko_KR', en: 'en_US', ja: 'ja_JP', de: 'de_DE' };
const DATES: Record<Lang, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', de: 'de-DE' };

/** getStaticPaths 에 쓰는 언어별 주소. 한국어는 언어 표시가 없다. */
export const langPaths = () => LANGS.map((l) => ({ params: { lang: l === 'ko' ? undefined : l } }));

/**
 * 공개한 사이트의 주소는 /en/history-blog/… 이다.
 * Astro 는 /history-blog/ 아래에만 지을 수 있어서 /history-blog/en/… 에 짓고, scripts/add-home.mjs 가 옮긴다.
 */
export const addressIn = (lang: Lang, path: string) =>
  lang === 'ko' ? SITE.base + path : import.meta.env.DEV ? `${SITE.base}/${lang}${path}` : `/${lang}${SITE.base}${path}`;

export type Vars = Record<string, string | number>;
const fill = (s: string, vars: Vars) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
const warned = new Set<string>();

/** 지금 짓는 페이지의 언어에 맞춘 도구들 */
export function i18n(url: URL) {
  const inside = decodeURIComponent(url.pathname).slice(SITE.base.length);
  const lang = (inside.match(/^\/(en|ja|de)(?=\/)/)?.[1] ?? 'ko') as Lang;
  /** 언어와 상관없이 같은 주소. 예: /map/ */
  const page = lang === 'ko' ? inside : inside.slice(lang.length + 1);

  const t = (korean: string, vars: Vars = {}) => {
    const found = (words as Record<string, Partial<Record<Lang, string>>>)[korean]?.[lang];
    if (lang !== 'ko' && !found && /[가-힣]/.test(korean) && !warned.has(korean)) {
      warned.add(korean);
      console.warn(`⚠️ 번역 없음 (content/blog-words.json): ${korean}`);
    }
    return fill(found ?? korean, vars);
  };
  const date = (d: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(DATES[lang], options).format(d);

  return {
    lang,
    page,
    t,
    href: (path: string) => addressIn(lang, path),
    formatDate: (d: Date) => date(d, { year: 'numeric', month: 'long', day: 'numeric' }),
    formatShort: (d: Date) => date(d, lang === 'en' ? { year: 'numeric', month: 'short', day: 'numeric' } : { year: 'numeric', month: '2-digit', day: '2-digit' }),
  };
}

export type Translation = CollectionEntry<'translations'>;

/** 글의 번역. 한국어 본문이 번역한 뒤에 바뀌었으면 알려준다. */
export async function translationOf(post: Post, lang: Lang): Promise<Translation | undefined> {
  if (lang === 'ko') return undefined;
  const found = (await getCollection('translations')).find((x) => x.id === `${lang}/${post.id}`);
  const now = createHash('sha256').update((post.body ?? '').trim()).digest('hex').slice(0, 12);
  const key = `${lang}/${post.id}`;
  if (!warned.has(key)) {
    warned.add(key);
    if (!found) console.warn(`⚠️ 글 번역 없음: content/post-translations/${key}.md`);
    else if (found.data.source !== now) console.warn(`⚠️ 한국어 글이 번역한 뒤에 바뀜: ${key} (다시 맞췄으면 source 를 ${now} 로)`);
  }
  return found;
}

/** 목록과 지도에 쓸 제목과 소개 */
export async function headOf(post: Post, lang: Lang) {
  const tr = await translationOf(post, lang);
  return { title: tr?.data.title ?? post.data.title, description: tr?.data.description ?? post.data.description };
}

/** 지도(브라우저에서 그린다)에 넘겨줄 낱말. 한국어판은 비어 있다. */
export function mapWords(lang: Lang): Record<string, string> {
  if (lang === 'ko') return {};
  const keys = [
    '유산', '전시', '국보', '보물', '사적', '명승', '천연기념물', '국가민속문화유산', '국가등록문화유산', '기타',
    '선사', '삼국', '통일신라', '발해', '고려', '조선', '대한제국', '근대',
    '종류', '종목', '시대', '지역', '접근', '{name} 필터', '{name} 전체', '지하철로 갈 수 있는 곳', '주차 가능한 곳', '초기화',
    '{n}곳 / 전체 {m}곳', '답사한 곳 지도', '종료된 전시',
    '스크롤 확대는 페이지 스크롤과 겹쳐 꺼 두었습니다. +/− 버튼이나 두 손가락으로 확대하세요.',
    '서울', '경기', '인천', '강원', '충북', '충남', '대전', '세종', '전북', '전남', '광주', '경북', '경남', '대구', '부산', '울산', '제주',
  ];
  return Object.fromEntries(keys.map((k) => [k, (words as Record<string, Record<string, string>>)[k]?.[lang] ?? k]));
}
