/** 경로 조작 방지 + 파일명으로 쓸 수 있는 형태로 정리. 로컬 편집기와 온라인 admin 이 함께 쓴다. */
export function safeSlug(slug) {
  const s = String(slug ?? '')
    .normalize('NFC') // 한글 자모 정규화를 통일한다
    .trim()
    .replace(/[/\\]/g, '-')
    .replace(/\.\./g, '')
    .replace(/[<>:"|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, '-') // 공백 → 하이픈
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, ''); // 앞뒤 하이픈·점 정리
  if (!s) throw new Error('slug 가 비어 있습니다.');
  return s;
}
