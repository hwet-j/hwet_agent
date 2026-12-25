/** "오늘" 홈 위젯에 보일 줄을 만든다. RN·Expo import 없음 */
import type { DigestInput } from '../automation/digestPure';

export type Tone = 'normal' | 'warn' | 'done';
export interface WidgetRow { key: 'events' | 'routines' | 'tasks' | 'rent' | 'expiry' | 'spent'; icon: string; title: string; detail: string; tone: Tone; uri: string }

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const more = (list: string[], n: number) => list.slice(0, n).join(' · ') + (list.length > n ? ` 외 ${list.length - n}` : '');

/** nowHm 이전에 시작한 일정은 뒤로 보내지 않고 뺀다(종일은 남긴다). 읽지 못한 앱(null)은 줄 자체를 만들지 않는다 */
export function todayRows(i: DigestInput, expiries: { title: string; left: number; label: string }[], nowHm: string): WidgetRow[] {
  const rows: WidgetRow[] = [];
  if (i.events) {
    const left = i.events.filter((e) => e.allDay || e.start.length <= 10 || e.start.slice(0, 10) < i.today || e.start.slice(11, 16) >= nowHm).sort((a, b) => a.start.localeCompare(b.start));
    rows.push({
      key: 'events', icon: '📅', uri: 'calendarapp://', tone: left.length ? 'normal' : 'done',
      title: left.length ? `남은 일정 ${left.length}건` : '남은 일정 없음',
      detail: more(left.map((e) => (e.allDay || e.start.length <= 10 || e.start.slice(0, 10) < i.today ? e.title : `${e.start.slice(11, 16)} ${e.title}`)), 2),
    });
  }
  if (i.routinesLeft) {
    const late = i.routinesLeft.filter((r) => r.status === 'overdue').length;
    rows.push({
      key: 'routines', icon: '💊', uri: 'routinelog://today', tone: late ? 'warn' : i.routinesLeft.length ? 'normal' : 'done',
      title: i.routinesLeft.length ? `약·루틴 ${i.routinesLeft.length}개 남음${late ? ` · 놓침 ${late}` : ''}` : '약·루틴 다 했어요',
      detail: more(i.routinesLeft.map((r) => [r.slot, r.routine].filter(Boolean).join(' ')), 2),
    });
  }
  if (i.tasks?.length) {
    const late = i.tasks.filter((t) => t.due.slice(0, 10) < i.today).length;
    rows.push({ key: 'tasks', icon: '✅', uri: 'hwetassistant:///', tone: late ? 'warn' : 'normal', title: `할 일 ${i.tasks.length}건${late ? ` · 지남 ${late}` : ''}`, detail: more(i.tasks.map((t) => t.title), 2) });
  }
  if (i.unpaid?.length || i.payToday?.length) {
    const un = i.unpaid ?? [];
    rows.push({
      key: 'rent', icon: '🏠', uri: 'rentmanager://assistant', tone: un.some((u) => u.overdue) ? 'warn' : 'normal',
      title: un.length ? `월세 미납 ${un.length}건 · ${won(un.reduce((s, u) => s + (u.remaining || 0), 0))}` : `오늘 월세 납부일 ${i.payToday?.length}건`,
      detail: more(un.length ? un.map((u) => [u.building, u.room].filter(Boolean).join(' ')) : (i.payToday ?? []), 3),
    });
  }
  if (expiries.length) {
    rows.push({ key: 'expiry', icon: '⏰', uri: 'hwetassistant:///activity?view=automation', tone: expiries[0].left <= 7 ? 'warn' : 'normal', title: `만료 ${expiries.length}건`, detail: more(expiries.map((e) => `${e.title} ${e.label}`), 2) });
  }
  if (typeof i.spent === 'number') {
    const over = (i.budgets ?? []).find((b) => b.over > 0);
    rows.push({ key: 'spent', icon: '💰', uri: 'flowledger://', tone: over ? 'warn' : 'normal', title: `이번 달 지출 ${won(i.spent)}`, detail: over ? `${over.category} 예산 ${won(over.over)} 초과` : '' });
  }
  return rows;
}

/** 칸이 모자라면 급한 것부터 남기되 보이는 순서는 그대로 둔다 */
export function fitRows(rows: WidgetRow[], max: number): WidgetRow[] {
  if (rows.length <= max) return rows;
  const rank = { warn: 0, normal: 1, done: 2 } as const;
  const keep = new Set([...rows].sort((a, b) => rank[a.tone] - rank[b.tone]).slice(0, max));
  return rows.filter((r) => keep.has(r));
}

const HEADER = 46;
const ROW = 42;
export const maxRows = (heightDp: number) => Math.max(1, Math.min(6, Math.floor((heightDp - HEADER - 16) / ROW)));
