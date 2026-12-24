/** 다른 앱에서 "공유"로 받은 내용 정리 (RN import 없음) */
export const isShareUrl = (u: string) => /^[a-z][\w+.-]*:\/\/expo-sharing([/?#]|$)/i.test(u);

export const SHARE_TEXT_MAX = 4000;
export const SHARE_IMAGE_MAX = 3;

export interface SharedItem { value: string; shareType: string; contentUri?: string | null }

/** 글·링크는 입력창에 넣을 한 덩어리로, 이미지는 주소 목록으로. 그 밖의 형식은 버린다 */
export function sharedDraft(items: readonly SharedItem[]): { text: string; images: string[] } {
  const texts: string[] = [];
  const images: string[] = [];
  for (const it of items) {
    if (it.shareType === 'image') {
      const uri = it.contentUri || it.value;
      if (uri) images.push(uri);
    } else if (it.shareType === 'text' || it.shareType === 'url') {
      const v = it.value.trim();
      if (v) texts.push(v);
    }
  }
  return { text: texts.join('\n').slice(0, SHARE_TEXT_MAX), images: images.slice(0, SHARE_IMAGE_MAX) };
}
