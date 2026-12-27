/** 기록 탭에 남기기 전에 연락처를 가린다 (RN import 없음). 예전에 쌓인 기록도 보여 줄 때 한 번 더 거친다 */

// 휴대폰(01x)과 지역·인터넷 전화(0xx). 앞뒤가 숫자면 계좌·주문 번호의 일부일 수 있어 건드리지 않는다
const PHONE = /(?<!\d)(\+82[-.\s]?1\d|0\d{1,2})[-.\s]?\d{3,4}[-.\s]?(\d{4})(?!\d)/g;

/** 전화번호의 가운데를 가린다: 010-1234-5678 → 010-****-5678 */
export const maskPhones = (s: string): string => s.replace(PHONE, '$1-****-$2');

/** 입력 JSON 을 기록용 문자열로. 비밀번호·토큰은 가리고, 연락처·보호자는 입력했다는 사실만 남긴다 */
export function redactInput(input: unknown): string {
  return JSON.stringify(input ?? {}, (k, v) => {
    if (/pass|token|secret|key/i.test(k)) return '***';
    if (/phone|guardian/i.test(k) && v != null && v !== '') return '(입력함)';
    return typeof v === 'string' ? maskPhones(v) : v;
  });
}
