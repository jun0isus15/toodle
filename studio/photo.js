/**
 * 브라우저에서 사진을 줄이고 다시 그린다. (온라인 admin 전용)
 *
 * 그림만 새로 그려 저장하므로 촬영 위치(GPS) 같은 정보는 따라오지 않는다.
 * 원본은 이 기기를 떠나지 않는다.
 */
const MAX_WIDTH = 1600;
const MAX_BYTES = 1_400_000;

const toBlob = (canvas, type, quality) => new Promise((done) => canvas.toBlob(done, type, quality));

export async function shrinkPhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('이 브라우저가 읽지 못하는 사진입니다. JPG 나 PNG 로 바꿔서 올려 주세요.');
  }

  try {
    for (const [scale, quality] of [[1, 0.82], [1, 0.7], [0.8, 0.7], [0.6, 0.65], [0.45, 0.6]]) {
      const width = Math.max(1, Math.round(Math.min(MAX_WIDTH, bitmap.width) * scale));
      const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const g = canvas.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bitmap, 0, 0, width, height);

      let blob = await toBlob(canvas, 'image/webp', quality);
      if (blob?.type !== 'image/webp') {
        // 사파리는 WebP 로 저장하지 못한다. JPEG 로 바꾸되 투명한 곳은 흰색으로 채운다.
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = '#fff';
        g.fillRect(0, 0, width, height);
        blob = await toBlob(canvas, 'image/jpeg', quality);
      }
      if (blob && blob.size <= MAX_BYTES) return { blob, width, height };
    }
  } finally {
    bitmap.close();
  }
  throw new Error('사진을 충분히 줄이지 못했습니다.');
}
