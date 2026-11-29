/** 알림 반복 설정 변환 (expo-notifications 의 DAILY/WEEKLY 트리거 값). 요일은 일요일=1 */
export type Repeat = 'none' | 'daily' | 'weekly';

export const parseRepeat = (v: unknown): Repeat => (v === 'daily' || v === 'weekly' ? v : 'none');

export type RepeatTrigger = { kind: 'daily'; hour: number; minute: number } | { kind: 'weekly'; weekday: number; hour: number; minute: number };

/** at(첫 알림 시각)의 시·분(·요일)으로 반복 트리거 값을 만든다. 반복이 아니면 null */
export function repeatTrigger(at: Date, repeat: Repeat): RepeatTrigger | null {
  if (repeat === 'daily') return { kind: 'daily', hour: at.getHours(), minute: at.getMinutes() };
  if (repeat === 'weekly') return { kind: 'weekly', weekday: at.getDay() + 1, hour: at.getHours(), minute: at.getMinutes() };
  return null;
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/** 예약된 알림의 트리거를 사람이 읽는 말로 ("매일 09:00", "매주 월 09:00"). 반복이 아니면 null */
export function describeRepeat(trigger: unknown): string | null {
  const t = trigger as { type?: string; hour?: number; minute?: number; weekday?: number } | null;
  if (!t || typeof t.hour !== 'number' || typeof t.minute !== 'number') return null;
  const hm = `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
  if (t.type === 'weekly' && typeof t.weekday === 'number') return `매주 ${WEEKDAY[(t.weekday + 6) % 7]} ${hm}`;
  if (t.type === 'daily') return `매일 ${hm}`;
  return null;
}
