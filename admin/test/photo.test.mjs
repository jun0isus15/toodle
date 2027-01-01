import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { cleanPhoto } from '../worker/photo.mjs';

const GPS = { IFD0: { Make: 'SECRETCAM' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 32/1 0/1' } };
const pic = () => sharp({ create: { width: 64, height: 48, channels: 3, background: '#2f5e9e' } });

test('JPEG 에서 촬영 정보를 떼어내고 그림은 그대로 둔다', async () => {
  const dirty = await pic().jpeg().withExif(GPS).toBuffer();
  assert.ok(dirty.includes('SECRETCAM'));
  const { bytes, ext } = cleanPhoto(new Uint8Array(dirty));
  assert.equal(ext, 'jpg'); assert.ok(!Buffer.from(bytes).includes('SECRETCAM'));
  assert.equal((await sharp(bytes).metadata()).exif, undefined);
  assert.deepEqual(await sharp(bytes).raw().toBuffer(), await sharp(dirty).raw().toBuffer());
});

test('촬영 정보가 든 WebP 는 거절하고, 깨끗한 것은 받는다', async () => {
  const dirty = await pic().webp().withExif(GPS).toBuffer();
  assert.throws(() => cleanPhoto(new Uint8Array(dirty)), /촬영 정보/);
  assert.equal(cleanPhoto(new Uint8Array(await pic().webp().toBuffer())).ext, 'webp');
});

test('사진이 아니면 거절한다', async () => {
  for (const b of ['', 'GIF89a', '<svg onload=alert(1)>', '\xff\xd8\xff\xe1\xff\xff']) assert.throws(() => cleanPhoto(new Uint8Array(Buffer.from(b, 'latin1'))));
  assert.throws(() => cleanPhoto(new Uint8Array(0)));
});
