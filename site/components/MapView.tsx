import { useEffect, useMemo, useRef, useState } from 'react';
import type * as LeafletTypes from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MapPin } from '../lib/types';
import { withBase } from '../consts';

interface Props {
  pins: MapPin[];
  /** 글 상세의 지도. 거르는 칸 없이 그 글의 핀만 보여준다. */
  single?: boolean;
  height?: number;
  /** 한국어 낱말 → 지금 언어 */
  words: Record<string, string>;
  /** 글 주소의 앞부분 */
  postBase: string;
}

type FilterKey = 'kind' | 'heritageType' | 'era' | 'region' | 'access';
type Say = (korean: string, vars?: Record<string, string | number>) => string;
type L = typeof LeafletTypes;

const ACCENT = '#9E3A2F';
const MUSEUM = '#2F5E9E';
const FAINT = '#9A938C';

/** 기본 마커 이미지는 번들러에서 깨지므로 원형 마커를 쓴다. */
function markerFor(L: L, pin: MapPin) {
  const color = pin.ended ? FAINT : pin.kind === '전시' ? MUSEUM : ACCENT;
  return L.circleMarker([pin.lat, pin.lng], {
    radius: 7,
    weight: 2,
    color: '#fff',
    fillColor: color,
    fillOpacity: 1,
  });
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function popupHtml(pin: MapPin, t: Say, postBase: string) {
  const meta = ([pin.museum, pin.region && t(pin.region)].filter(Boolean) as string[]).map(escapeHtml).join(' · ');
  const items = pin.items
    .map((i) => {
      const tag = [i.type && i.type !== '기타' && t(i.type), i.era && i.era !== '기타' && t(i.era)].filter(Boolean).join(' · ');
      return `<li style="margin:0 0 3px;padding:0;list-style:none"><b>${escapeHtml(i.name)}</b>${
        tag ? ` <span style="font-size:11px;opacity:.7">${escapeHtml(tag)}</span>` : ''
      }</li>`;
    })
    .join('');
  const img = pin.cover
    ? `<img src="${escapeHtml(withBase(pin.cover))}" alt="" style="width:100%;height:92px;object-fit:cover;border-radius:3px;margin-bottom:6px" loading="lazy">`
    : '';
  const ended = pin.ended ? `<span style="color:#9a938c">· ${escapeHtml(t('종료된 전시'))}</span>` : '';
  return `<div style="width:190px;line-height:1.5">
    ${img}
    ${items ? `<ul style="margin:0 0 6px;padding:0;max-height:150px;overflow-y:auto">${items}</ul>` : ''}
    <a href="${postBase}${encodeURIComponent(pin.slug)}/" style="text-decoration:none;display:block">${escapeHtml(pin.title)}</a>
    <div style="font-size:11px;opacity:.7;margin-top:3px">${meta} ${ended}</div>
  </div>`;
}

export default function MapView({ pins, single = false, height = 420, words, postBase }: Props) {
  const t: Say = (korean, vars = {}) => (words[korean] ?? korean).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletTypes.Map | null>(null);
  const layer = useRef<LeafletTypes.LayerGroup | null>(null);
  const lib = useRef<L | null>(null);
  const [ready, setReady] = useState(false);

  const [filters, setFilters] = useState<Record<FilterKey, string>>({
    kind: '',
    heritageType: '',
    era: '',
    region: '',
    access: '',
  });

  const options = useMemo(() => {
    const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter(Boolean) as string[])].sort();
    return {
      kind: uniq(pins.map((p) => p.kind)),
      heritageType: uniq(pins.flatMap((p) => p.items.map((i) => i.type))),
      era: uniq(pins.flatMap((p) => p.items.map((i) => i.era))),
      region: uniq(pins.map((p) => p.region)),
    };
  }, [pins]);

  const shown = useMemo(
    () =>
      pins.filter((p) => {
        if (filters.kind && p.kind !== filters.kind) return false;
        // 종목과 시대는 같은 유물 하나가 둘 다 맞아야 한다
        if (
          (filters.heritageType || filters.era) &&
          !p.items.some(
            (i) => (!filters.heritageType || i.type === filters.heritageType) && (!filters.era || i.era === filters.era),
          )
        )
          return false;
        if (filters.region && p.region !== filters.region) return false;
        if (filters.access === 'transit' && !p.transit) return false;
        if (filters.access === 'car' && !p.parking) return false;
        return true;
      }),
    [pins, filters],
  );

  // Leaflet 은 모듈 로드 시점에 window 를 참조하므로 반드시 동적으로 불러온다.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const mod = await import('leaflet');
      const L = (mod.default ?? mod) as L;
      if (cancelled || !el.current || map.current) return;

      lib.current = L;
      const m = L.map(el.current, {
        scrollWheelZoom: false,
        zoomControl: !single || pins.length > 1,
      });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(m);
      layer.current = L.layerGroup().addTo(m);
      map.current = m;
      setReady(true);
    })();

    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
      setReady(false);
    };
  }, [single]);

  // 핀 갱신
  useEffect(() => {
    const L = lib.current;
    const m = map.current;
    const lg = layer.current;
    if (!ready || !L || !m || !lg) return;

    lg.clearLayers();

    if (shown.length === 0) {
      m.setView([36.5, 127.8], 7);
      return;
    }

    for (const pin of shown) markerFor(L, pin).bindPopup(popupHtml(pin, t, postBase)).addTo(lg);

    if (single && shown.length === 1) {
      m.setView([shown[0]!.lat, shown[0]!.lng], 15);
    } else {
      m.fitBounds(L.latLngBounds(shown.map((p) => [p.lat, p.lng] as [number, number])), {
        padding: [40, 40],
        maxZoom: single ? 15 : 12,
      });
    }
  }, [shown, single, ready]);

  const reset = () => setFilters({ kind: '', heritageType: '', era: '', region: '', access: '' });
  const active = Object.values(filters).some(Boolean);

  const select = (key: FilterKey, label: string, opts: string[]) =>
    opts.length > 1 ? (
      <select
        key={key}
        aria-label={t('{name} 필터', { name: t(label) })}
        value={filters[key]}
        onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}
        className="border border-rule rounded bg-paper-raised text-ink px-2 py-1 text-xs"
      >
        <option value="">{t('{name} 전체', { name: t(label) })}</option>
        {opts.map((o) => (
          <option key={o} value={o}>
            {t(o)}
          </option>
        ))}
      </select>
    ) : null;

  return (
    <div className="not-prose">
      {!single && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {select('kind', '종류', options.kind)}
          {select('heritageType', '종목', options.heritageType)}
          {select('era', '시대', options.era)}
          {select('region', '지역', options.region)}
          <select
            aria-label={t('{name} 필터', { name: t('접근') })}
            value={filters.access}
            onChange={(e) => setFilters((f) => ({ ...f, access: e.target.value }))}
            className="border border-rule rounded bg-paper-raised text-ink px-2 py-1 text-xs"
          >
            <option value="">{t('{name} 전체', { name: t('접근') })}</option>
            <option value="transit">{t('지하철로 갈 수 있는 곳')}</option>
            <option value="car">{t('주차 가능한 곳')}</option>
          </select>
          {active && (
            <button type="button" onClick={reset} className="text-xs text-accent underline underline-offset-2 px-1">
              {t('초기화')}
            </button>
          )}
          <span className="text-xs text-ink-faint ml-auto">
            {t('{n}곳 / 전체 {m}곳', { n: shown.length, m: pins.length })}
          </span>
        </div>
      )}

      <div
        ref={el}
        style={{ height }}
        className="w-full rounded border border-rule bg-paper-raised z-0"
        role="application"
        aria-label={t('답사한 곳 지도')}
      />

      {!single && (
        <p className="mt-2 text-xs text-ink-faint">
          {t('스크롤 확대는 페이지 스크롤과 겹쳐 꺼 두었습니다. +/− 버튼이나 두 손가락으로 확대하세요.')}
        </p>
      )}
    </div>
  );
}
