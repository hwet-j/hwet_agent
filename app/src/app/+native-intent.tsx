import { isShareUrl } from '@/core/sharePure';
import { isResultUrl } from '@/integrations/bridgePure';

/**
 * 연동 앱이 돌려주는 조회 결과(hwetassistant://result?...)는 화면 이동이 아니므로 라우터가 무시하게 한다
 * (결과는 루트 레이아웃의 Linking 리스너가 받는다). 다른 앱에서 "공유"로 들어온 주소(expo-sharing)는 채팅 화면으로 보낸다.
 * 그 밖의 주소는 그대로 통과.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  if (isResultUrl(path)) return null;
  return isShareUrl(path) ? '/' : path;
}
