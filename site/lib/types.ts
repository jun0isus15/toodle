/**
 * 클라이언트 컴포넌트가 쓰는 타입.
 * astro:content 를 끌어오지 않도록 posts.ts 에서 분리해 둔다.
 */
export interface MapPin {
  slug: string;
  title: string;
  /** 이 자리에서 본 유산·유물. 한 박물관에서 여럿을 보면 핀 하나에 모인다. */
  items: { name: string; type?: string; era?: string }[];
  kind: '유산' | '전시';
  category: string;
  lat: number;
  lng: number;
  region: string;
  museum?: string;
  transit: boolean;
  parking: boolean;
  primary: 'transit' | 'car';
  fee?: string;
  cover?: string;
  ended: boolean;
}
