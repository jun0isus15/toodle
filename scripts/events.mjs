/**
 * 궁궐·국립박물관·지역 국가유산 행사 일정을 공식 사이트에서 모아 content/events.json 에 적는다.
 * 매일 새벽 배포 작업이 빌드하기 전에 돌린다. 손으로는 `npm run events`.
 *
 * - 한 곳이 응답하지 않거나 화면이 바뀌어 읽지 못하면 그곳은 지난번 것을 그대로 두고, 확인한 날짜도 그대로 둔다.
 *   GitHub 가 모은 일정은 저장소에 남지 않으므로, 공개된 사이트의 것(LIVE)과 저장소의 것 중 나중에 확인한 것을 쓴다.
 * - 혜택(content/benefits.json)은 공식 안내에 그 문구가 아직 있는지 확인한다. 문구가 사라졌으면 페이지에서 내린다.
 * - 담당자 연락처에는 개인 휴대전화가 섞여 있어 가져오지 않는다.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const FILE = path.join(ROOT, 'content/events.json');
const LIVE = process.env.EVENTS_LIVE ?? 'https://toodle.page/history-blog/events.json';
const DAY = 86400000;
export const today = (now = new Date()) => new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);

const text = (s = '') =>
  s
    .replace(/<!--[\s\S]*?-->|<[^>]+>/g, ' ')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&middot;/g, '·').replace(/&amp;/g, '&')
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** '2026-12-18~2027-03-31', "'26.11.3.~'27.3.28.", '2026-10-30 ~ 11-01' → [시작, 끝] */
export function range(s) {
  const found = [...s.matchAll(/(?:'?((?:20)?\d{2})[.\-]\s*)?(\d{1,2})[.\-]\s*(\d{1,2})(?!\d)/g)];
  if (!found.length || !found[0][1]) return null;
  let year = '';
  const days = found.slice(0, 2).map(([, y, m, d]) => {
    if (y) year = y.length === 2 ? `20${y}` : y;
    return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  });
  const [start, end = start] = days;
  return [start, end].every((d) => !Number.isNaN(Date.parse(d))) && start <= end ? [start, end] : null;
}

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; toodle.page event list; +https://toodle.page/history-blog/events/)' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

const field = (html, label) => text(html.match(new RegExp(`<strong>\\s*${label}\\s*</strong>\\s*<p>([\\s\\S]*?)</p>`))?.[1]);
/** 화면이 바뀌어 일부만 읽힌 것을 정상으로 여기지 않도록 사이트가 알려준 건수와 비교한다 */
function sure(items, total, what) {
  if (!Number.isInteger(total) || items.length < total) throw new Error(`${what}: ${total}건 중 ${items.length}건만 읽음`);
  return items;
}
const total = (html, re) => (html.match(re) ? Number(html.match(re)[1].replace(/,/g, '')) : NaN);
const months = (n) => {
  const [y, m] = today().split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7));
};

const MUSEUM = 'https://www.museum.go.kr/MUSEUM/contents/';

async function nationalMuseum() {
  const out = [];
  for (const [page, menu] of [['M0202010000.do', 'current'], ['M0202020000.do', 'upcomming']]) {
    const found = [];
    let n;
    for (let cp = 1; cp <= 5 && !(found.length >= n); cp++) {
      const html = await get(`${MUSEUM}${page}?menuId=${menu}&cp=${cp}`);
      n = total(html, /총\s*<span[^>]*>(\d+)<\/span>\s*건/);
      for (const li of html.split('<div class="info">').slice(1)) {
        const id = li.match(/exhiSpThemId=(\d+)/)?.[1];
        const days = range(field(li, '기간'));
        if (!id || !days || found.some((f) => f.url.includes(id))) continue;
        found.push({ title: text(li.match(/<strong>([\s\S]*?)<\/strong>/)?.[1]), venue: '국립중앙박물관', place: field(li, '장소').replace(/^국립중앙박물관\s*/, ''), region: '서울', start: days[0], end: days[1], url: `${MUSEUM}${page}?schM=view&menuId=${menu}&exhiSpThemId=${id}` });
      }
      if (!n) break;
    }
    out.push(...sure(found, n, `국립중앙박물관 ${menu}`));
  }
  return out;
}

/** 국립박물관이 외국에서 여는 전시도 같은 목록에 올라온다 */
const ABROAD = /(^|\s)(중국|일본|미국|영국|프랑스|독일|이탈리아|스페인|캐나다|호주|대만|홍콩|싱가포르|태국|베트남|러시아)(\s|$)/;

const PROVINCES = { 경주: '경북', 광주: '광주', 전주: '전북', 대구: '대구', 부여: '충남', 공주: '충남', 진주: '경남', 청주: '충북', 김해: '경남', 제주: '제주', 춘천: '강원', 나주: '전남', 익산: '전북' };

async function localMuseums() {
  const found = [];
  let n;
  for (let cp = 1; cp <= 12 && !(found.length >= n); cp++) {
    const html = await get(`${MUSEUM}M0207000000.do?cp=${cp}&pageSize=9`);
    n = total(html, /총\s*<span[^>]*>(\d+)<\/span>\s*건/);
    for (const li of html.split(/<span class="label-type[^"]*">\s*(?=[가-힣]+\s*전시\s*<)/).slice(1)) {
      const city = Object.keys(PROVINCES).find((c) => text(li.slice(0, li.indexOf('<strong>'))).includes(c));
      const days = range(field(li, '기간'));
      const url = li.match(/<a href="(https?:[^"]+)"/)?.[1]?.replace(/&amp;/g, '&');
      if (!city || !days || !url) continue;
      const venue = `국립${city}박물관`;
      found.push({ title: text(li.match(/<strong>([\s\S]*?)<\/strong>/)?.[1]), venue, place: field(li, '장소').replace(venue, '').replace(`${city}박물관`, '').trim(), region: PROVINCES[city], start: days[0], end: days[1], url });
    }
  }
  return sure(found, n, '소속 국립박물관');
}

async function palaceMuseum() {
  const html = await get('https://www.gogung.go.kr/gogung/bbs/BMSR00002/list.do?menuNo=800040');
  const all = html.split('<li>').filter((li) => li.includes('class="category')).map((li) => {
    const t = [...li.matchAll(/<span class="text[^"]*">([\s\S]*?)<\/span>/g)].map((m) => text(m[1]));
    const days = range(t[0] ?? '');
    const id = li.match(/boardId=(\d+)/)?.[1];
    return days && id ? { title: text(li.match(/<p class="subject[^"]*">([\s\S]*?)<\/p>/)?.[1]), venue: '국립고궁박물관', place: t[1] ?? '', region: '서울', start: days[0], end: days[1], url: `https://www.gogung.go.kr/gogung/bbs/BMSR00002/view.do?boardId=${id}&menuNo=800040` } : null;
  }).filter(Boolean);
  if (!all.length) throw new Error('국립고궁박물관: 읽은 전시가 없음');
  return all;
}

const PALACE = /경복궁|창덕궁|창경궁|덕수궁|경희궁|종묘|[가-힣]+릉(?=\s|$|,)|왕릉/;

async function royal() {
  const url = 'https://royal.khs.go.kr/ROYAL/contents/R201000000.do';
  const html = await get(url);
  if (!html.includes('event_con_list')) throw new Error('궁능유적본부: 행사 목록을 찾지 못함');
  return html.split('<li class="event_con_item">').slice(1).map((li) => {
    const part = (c) => text(li.match(new RegExp(`class="${c} wrap">[\\s\\S]*?</span>\\s*<span>([\\s\\S]*?)</span>`))?.[1]);
    const days = range(part('date'));
    const place = part('loca');
    return days && { title: text(li.match(/class="tit_wrap[^"]*">([\s\S]*?)<\/div>/)?.[1]).replace(/^\[[^\]]+\]\s*/, ''), venue: place.match(PALACE)?.[0] ?? '', place, region: '', start: days[0], end: days[1], url };
  }).filter(Boolean);
}

async function palaceEvents() {
  const base = 'https://www.kh.or.kr/cont/calendar/fest/month/menu/210';
  const out = new Map();
  for (const month of months(3)) {
    let n = NaN;
    let read = 0;
    for (let p = 1; p <= 8; p++) {
      const html = await get(`${base}?searchCategory1=600&searchField=all&searchDate=${month.replace('-', '')}&thisPage=${p}`);
      n = total(html, /Total : <em class="num">([\d,]+)/);
      const blocks = html.split('<div class="thumb_cont').slice(1);
      read += blocks.length;
      for (const b of blocks) {
        const [when, place] = [...b.matchAll(/class="thumb_date">([\s\S]*?)<\/span>/g)].map((m) => text(m[1]));
        const id = b.match(/goView\('(\d+)'\)/)?.[1];
        const days = range(when ?? '');
        // 공항 공연과 학술대회도 섞여 있어 궁궐·종묘·왕릉에서 하는 것만 고른다
        if (!id || !days || !PALACE.test(place ?? '')) continue;
        out.set(id, { title: text(b.match(/goView\([^)]*\);?">([\s\S]*?)<\/a>/)?.[1]), venue: place.match(PALACE)[0], place, region: '', start: days[0], end: days[1], url: `https://www.kh.or.kr/cont/view/fest/month/menu/210?idx=${id}` });
      }
      if (!blocks.length || read >= n) break;
    }
    if (!(read >= n)) throw new Error(`국가유산진흥원 ${month}: ${n}건 중 ${read}건만 읽음`);
  }
  return [...out.values()];
}

const SIDO = { 서울: '서울', 부산: '부산', 대구: '대구', 인천: '인천', 전남광주: '전남·광주', 광주: '광주', 대전: '대전', 울산: '울산', 세종: '세종', 경기: '경기', 강원: '강원', 충청북: '충북', 충청남: '충남', 전북: '전북', 전라북: '전북', 전라남: '전남', 경상북: '경북', 경상남: '경남', 제주: '제주' };

async function localHeritage() {
  const out = [];
  for (const month of months(3)) {
    const [y, m] = month.split('-').map(Number);
    const xml = await get(`https://www.khs.go.kr/cha/openapi/selectEventListOpenapi.do?searchYear=${y}&searchMonth=${m}`);
    if (!/<\?xml|<result|<item/.test(xml)) throw new Error('국가유산청: 응답 모양이 다름');
    for (const [item] of xml.matchAll(/<item>[\s\S]*?<\/item>/g)) {
      const v = (k) => text((item.match(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`))?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, ''));
      const day = (s) => (/^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : '');
      const [start, end] = [day(v('sDate')), day(v('eDate'))];
      // 끝나는 날을 2029년처럼 잘못 적은 자료가 있어 1년이 넘는 것은 뺀다
      if (!start || !end || end < start || Date.parse(end) - Date.parse(start) > 366 * DAY) continue;
      const url = v('subPath');
      const sido = Object.keys(SIDO).find((k) => v('sido').startsWith(k));
      out.push({ title: v('subTitle'), venue: '', place: v('subDesc'), region: sido ? SIDO[sido] : '', city: /[가-힣]/.test(v('gugun')) ? v('gugun') : '', area: v('sido'), start, end, ...(v('subDesc_3').startsWith('무료') ? { free: true } : {}), url: /^https?:\/\/[^\s"<>]+$/.test(url) ? url : 'https://www.khs.go.kr/' });
    }
  }
  return out;
}

export const SOURCES = [
  { id: 'royal', kind: 'palace', name: '국가유산청 궁능유적본부', page: 'https://royal.khs.go.kr/ROYAL/contents/R201000000.do', read: royal },
  { id: 'kh', kind: 'palace', name: '국가유산진흥원', page: 'https://www.kh.or.kr/cont/calendar/fest/month/menu/210', read: palaceEvents },
  { id: 'nmk', kind: 'museum', name: '국립중앙박물관', page: 'https://www.museum.go.kr/', read: nationalMuseum },
  { id: 'gogung', kind: 'museum', name: '국립고궁박물관', page: 'https://www.gogung.go.kr/', read: palaceMuseum },
  { id: 'local-museums', kind: 'museum', name: '소속 국립박물관 13곳', page: `${MUSEUM}M0207000000.do`, read: localMuseums },
  { id: 'khs', kind: 'local', name: '국가유산청 행사 정보', page: 'https://www.khs.go.kr/', read: localHeritage },
];

/** GitHub 에서 돌 때는 작업 화면 맨 위의 Annotations 에도 보인다 */
const warn = (m) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=행사 일정::${m}` : `⚠️ ${m}`);

/** 두 자료를 항목마다 견줘 나중에 확인한 쪽을 고른다 */
export function newer(a = {}, b = {}) {
  const out = { ...a };
  for (const [id, v] of Object.entries(b)) if ((v?.asOf ?? '') > (out[id]?.asOf ?? '')) out[id] = v;
  return out;
}

export const placeKey = (e) => [e.area, e.city, e.place.split(/[,(/·]/)[0].trim()].filter(Boolean).join(' ');

/** OpenStreetMap 에서 좌표를 찾는다. 규칙에 맞춰 1초에 한 번만 묻고, 찾은 것은 기억해 다시 묻지 않는다. */
export async function locate(items, known) {
  const VENUES = JSON.parse(await readFile(path.join(ROOT, 'content/venues.json'), 'utf8'));
  const out = {};
  let asked = 0;
  const ask = async (q, fits) => {
    if (asked++) await new Promise((r) => setTimeout(r, 1100));
    const [hit] = JSON.parse(await get(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: 'json', limit: '1', countrycodes: 'kr', 'accept-language': 'ko' })}`));
    return hit && fits(hit) ? [Number(Number(hit.lat).toFixed(5)), Number(Number(hit.lon).toFixed(5))] : null;
  };
  for (const e of items) {
    const key = placeKey(e);
    if (!key || VENUES[e.venue] || key in out) continue;
    if (known[key]) out[key] = known[key];
    // shortcut: 하루에 40번까지만 묻는다. 행사가 몰리는 달에는 며칠에 걸쳐 채워진다.
    else if (asked < 40) {
      try {
        const name = e.place.split(/[,(/·]/)[0].trim();
        // 이름이 같은 다른 지역의 장소와 정류장·역은 받지 않는다
        const at = name ? await ask([e.city, name].filter(Boolean).join(' '), (h) => h.display_name.includes(e.city || e.area || name) && !['bus_stop', 'station', 'stop', 'administrative', 'bicycle_rental'].includes(h.type)) : null;
        const center = at || !e.area ? null : await ask([e.area, e.city].filter(Boolean).join(' '), (h) => h.display_name.includes(e.city || e.area));
        out[key] = at ? { at } : center ? { at: center, rough: true } : { at: null };
      } catch (err) {
        warn(`행사 위치를 찾지 못함: ${key} (${err.message})`);
        break;
      }
    }
  }
  return out;
}

async function main() {
  const repo = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{}'));
  const live = await get(LIVE).then(JSON.parse).catch((e) => (warn(`공개된 일정을 읽지 못해 저장소의 일정만 씁니다: ${e.message}`), {}));
  const old = { sources: newer(repo.sources, live.sources), benefits: newer(repo.benefits, live.benefits) };
  const now = today();
  const next = { sources: {}, benefits: {} };
  const failed = new Set();
  await Promise.all(
    SOURCES.map(async ({ id, name, read }) => {
      try {
        const seen = new Set();
        const items = (await read())
          .filter((e) => e.title && e.end >= now)
          .filter((e) => !ABROAD.test(e.place))
          .filter((e) => !seen.has(`${e.title}|${e.place}`) && seen.add(`${e.title}|${e.place}`))
          .sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
        next.sources[id] = { asOf: now, items };
        console.log(`✅ ${name}: ${items.length}건`);
      } catch (e) {
        failed.add(id);
        next.sources[id] = old.sources[id] ?? { asOf: null, items: [] };
        warn(`${name}을(를) 읽지 못해 ${next.sources[id].asOf ?? '빈'} 자료를 그대로 둡니다: ${e.cause?.code ?? e.message}`);
      }
    }),
  );
  const benefits = JSON.parse(await readFile(path.join(ROOT, 'content/benefits.json'), 'utf8'));
  await Promise.all(
    benefits.map(async ({ id, url, phrase }) => {
      try {
        const ok = text((await get(url)).replace(/<(script|style)[\s\S]*?<\/\1>/g, '')).includes(phrase);
        next.benefits[id] = { asOf: now, ok };
        ok ? console.log(`✅ 혜택 확인: ${id}`) : warn(`혜택 문구가 공식 안내에서 사라져 페이지에서 내립니다: ${id}`);
      } catch (e) {
        next.benefits[id] = old.benefits[id] ?? { asOf: null, ok: false };
        warn(`혜택을 다시 확인하지 못함: ${id} (${e.cause?.code ?? e.message})`);
      }
    }),
  );
  const fresh = SOURCES.filter((x) => !failed.has(x.id)).length;
  const sum = `일정 ${fresh}/${SOURCES.length}곳을 새로 읽음`;
  console.log(process.env.GITHUB_ACTIONS ? `::notice title=행사 일정::${sum}` : sum);
  const places = await locate(Object.values(next.sources).flatMap((s) => s.items), { ...repo.places, ...live.places });
  const sorted = (o, ids) => Object.fromEntries(ids.map((i) => [i, o[i]]));
  await writeFile(FILE, JSON.stringify({ sources: sorted(next.sources, SOURCES.map((s) => s.id)), benefits: sorted(next.benefits, benefits.map((b) => b.id)), places }, null, 1) + '\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
