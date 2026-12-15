/**
 * 가벼운 모델(설정에서 이름을 적었을 때만) 고르기. 새 대화에서 짧고 한 앱만 건드리는 요청("점심 9천원", "오늘 일정")은
 * 가벼운 모델로 충분하다. 대화 중간에 모델을 바꾸면 프롬프트 캐시가 깨지므로, 이미 이어지는 대화·사진·길거나
 * 여러 앱에 걸친 요청·단서가 없는 요청은 항상 기본 모델을 쓴다. 이름이 비어 있으면(기본값) 아무것도 바뀌지 않는다.
 */
export const LIGHT_MAX_CHARS = 40;

export function pickModel(input: { main: string; light: string | null | undefined; userText: string; historyLen: number; hasImages: boolean; groupCount: number | null }): string {
  const light = (input.light ?? '').trim();
  if (!light || light === input.main) return input.main;
  if (input.historyLen > 0 || input.hasImages) return input.main;
  if (input.userText.trim().length > LIGHT_MAX_CHARS) return input.main;
  if (input.groupCount !== 1) return input.main; // 단서 없음(null)·여러 앱(2개 이상)·앱 없음(0)
  return light;
}
