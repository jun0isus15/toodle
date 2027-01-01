/**
 * 사진 검사. 변환은 브라우저가 하고, 여기서는
 *  - 정말 사진인지 (WebP / JPEG)
 *  - 촬영 위치(GPS)가 남아 있지 않은지
 * 를 확인한다. 브라우저 쪽이 잘못돼도 위치가 공개되지 않게 하는 마지막 문이다.
 */
export class BadPhoto extends Error {}

const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));

/** @returns {{ bytes: Uint8Array, type: string, ext: string }} */
export function cleanPhoto(b) {
  if (b.length > 16 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return cleanWebp(b);
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) return cleanJpeg(b);
  throw new BadPhoto('WebP 나 JPEG 사진만 올릴 수 있습니다.');
}

function cleanWebp(b) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 12; at + 8 <= b.length; ) {
    const id = ascii(b, at, 4);
    if (id === 'EXIF' || id === 'XMP ') throw new BadPhoto('사진에 촬영 정보가 남아 있어 올리지 않았습니다.');
    const size = view.getUint32(at + 4, true);
    at += 8 + size + (size % 2);
  }
  return { bytes: b, type: 'image/webp', ext: 'webp' };
}

/** JPEG 는 사파리가 크기 정보만 담은 EXIF 를 붙이므로, 거절하지 않고 메타데이터 칸을 떼어낸다. */
function cleanJpeg(b) {
  const keep = [b.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) throw new BadPhoto('사진 파일이 깨졌습니다.');
    const marker = b[at + 1];
    if (marker === 0xff) { at += 1; continue; } // 채움 바이트
    if (marker === 0xda) { keep.push(b.subarray(at)); break; } // 여기부터 그림 데이터
    const size = (b[at + 2] << 8) | b[at + 3];
    if (size < 2 || at + 2 + size > b.length) throw new BadPhoto('사진 파일이 깨졌습니다.');
    // APP0(JFIF)·APP2(색상)·APP14(Adobe) 만 남기고 나머지 APP 과 주석은 버린다
    const isMeta = (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee) || marker === 0xfe;
    if (!isMeta) keep.push(b.subarray(at, at + 2 + size));
    at += 2 + size;
  }
  const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const p of keep) { out.set(p, pos); pos += p.length; }
  return { bytes: out, type: 'image/jpeg', ext: 'jpg' };
}
