import type { MapPin } from './types';
import { headOf, i18n } from './i18n';
import { toPins, type Post } from './posts';

/** 지도 핀의 이름과 제목을 지금 언어로 바꾼다. 거르는 데 쓰는 종목·시대·지역은 한국어로 두고 보여줄 때 바꾼다. */
export async function localPins(posts: Post[], url: URL): Promise<MapPin[]> {
  const { lang, t } = i18n(url);
  return (
    await Promise.all(
      posts.map(async (p) => {
        const { title } = await headOf(p, lang);
        return toPins(p).map((pin) => ({
          ...pin,
          title,
          museum: pin.museum?.split(' · ').map((m) => t(m)).join(' · '),
          items: pin.items.map((i) => ({ ...i, name: t(i.name) })),
        }));
      }),
    )
  ).flat();
}
