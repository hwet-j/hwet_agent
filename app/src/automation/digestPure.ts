/** 자동 요약 알림(AI 호출 없음): 앱들의 읽기 전용 데이터를 한 줄씩 요약한다 */
export interface DigestInput {
  today: string; // YYYY-MM-DD
  /** LeaseLog 미납·일부납 (null 이면 앱이 없거나 못 읽음) */
  unpaid: { room: string; building?: string; remaining: number; overdue?: boolean }[] | null;
  /** 오늘 일정 */
  events: { title: string; start: string; allDay?: boolean }[] | null;
  /** RoutineLog 오늘 남은(아직·놓친) 약·루틴 */
  routinesLeft: { routine: string; slot?: string; status: 'pending' | 'overdue' }[] | null;
  /** 계약 만기 임박(단계에 새로 들어선 호실) */
  expiring?: { where: string; daysLeft: number }[] | null;
  /** 오늘이 납부일인 호실 */
  payToday?: string[] | null;
  /** 마감이 오늘이거나 지난 할 일 */
  tasks?: { title: string; due: string }[] | null;
  /** 이번 달 예산의 80% 이상 쓴 항목 */
  budgets?: BudgetAlert[] | null;
  /** 이번 달 지출 합계 (FlowLedger 를 못 읽으면 없음) */
  spent?: number;
  /** 비서에 등록한 만료일 중 7일 안이거나 지난 것 */
  expiries?: { title: string; left: number }[] | null;
}

export type BudgetAlert = { category: string; pct: number; over: number };

/** 이번 달 지출로 예산 대비 80% 이상인 항목 (전체 예산은 category=null) */
export function budgetAlerts(
  budgets: { category: string | null; amount: number }[],
  tx: { type: string; amount: number; date: string; category?: string | null }[],
  today: string,
): BudgetAlert[] {
  const month = today.slice(0, 7);
  const spent = tx.filter((t) => t.type === 'expense' && t.date.startsWith(month) && t.date <= today);
  return budgets
    .filter((b) => b.amount > 0)
    .map((b) => {
      const sum = spent.filter((t) => b.category == null || t.category === b.category || !!t.category?.startsWith(`${b.category}>`)).reduce((s, t) => s + t.amount, 0);
      return { category: b.category ?? '전체', pct: Math.floor((sum / b.amount) * 100), over: sum - b.amount };
    })
    .filter((a) => a.pct >= 80)
    .sort((a, b) => b.pct - a.pct);
}

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const hm = (iso: string) => (iso.length > 10 ? iso.slice(11, 16) : '');

/** 이번 달 지출 합계 */
export const monthSpent = (tx: { type: string; amount: number; date: string }[], today: string) =>
  tx.filter((t) => t.type === 'expense' && t.date.startsWith(today.slice(0, 7)) && t.date <= today).reduce((s, t) => s + t.amount, 0);

export function buildDigest(i: DigestInput): { title: string; body: string; empty: boolean } {
  const lines: string[] = [];

  if (i.events?.length) {
    const sorted = [...i.events].sort((a, b) => a.start.localeCompare(b.start));
    const shown = sorted.slice(0, 3).map((e) => `${e.allDay ? '종일' : hm(e.start)} ${e.title}`.trim());
    lines.push(`일정 ${i.events.length}건: ${shown.join(' · ')}${i.events.length > 3 ? ` 외 ${i.events.length - 3}건` : ''}`);
  }

  if (i.routinesLeft?.length) {
    const late = i.routinesLeft.filter((r) => r.status === 'overdue').length;
    const shown = i.routinesLeft.slice(0, 3).map((r) => `${r.slot ?? ''} ${r.routine}`.trim());
    lines.push(`복약·루틴 ${i.routinesLeft.length}건 남음${late ? `(놓친 ${late})` : ''}: ${shown.join(' · ')}${i.routinesLeft.length > 3 ? ' …' : ''}`);
  }

  if (i.tasks?.length) {
    const late = i.tasks.filter((t) => t.due.slice(0, 10) < i.today).length;
    lines.push(`마감 할 일 ${i.tasks.length}건${late ? `(지남 ${late})` : ''}: ${i.tasks.slice(0, 3).map((t) => t.title).join(' · ')}${i.tasks.length > 3 ? ' …' : ''}`);
  }

  if (i.budgets?.length) {
    lines.push(`예산: ${i.budgets.slice(0, 3).map((b) => `${b.category} ${b.over > 0 ? `${won(b.over)} 초과` : `${b.pct}% 사용`}`).join(' · ')}${i.budgets.length > 3 ? ' …' : ''}`);
  }

  if (i.unpaid?.length) {
    const total = i.unpaid.reduce((s, u) => s + (u.remaining || 0), 0);
    const over = i.unpaid.filter((u) => u.overdue).length;
    const shown = i.unpaid.slice(0, 3).map((u) => [u.building, u.room].filter(Boolean).join(' '));
    lines.push(`월세 미납 ${i.unpaid.length}건${over ? `(연체 ${over})` : ''} · ${won(total)}: ${shown.join(', ')}${i.unpaid.length > 3 ? ' …' : ''}`);
  }

  if (i.payToday?.length) {
    lines.push(`오늘 월세 납부일: ${i.payToday.slice(0, 4).join(', ')}${i.payToday.length > 4 ? ` 외 ${i.payToday.length - 4}호` : ''}`);
  }

  if (i.expiring?.length) {
    const shown = i.expiring.slice(0, 3).map((e) => `${e.where} ${e.daysLeft === 0 ? '오늘 만기' : `D-${e.daysLeft}`}`);
    lines.push(`계약 만기 임박: ${shown.join(' · ')}${i.expiring.length > 3 ? ` 외 ${i.expiring.length - 3}건` : ''}`);
  }

  if (i.expiries?.length) {
    const label = (n: number) => (n === 0 ? '오늘' : n > 0 ? `D-${n}` : `${-n}일 지남`);
    lines.push(`만료일: ${i.expiries.slice(0, 3).map((e) => `${e.title} ${label(e.left)}`).join(' · ')}${i.expiries.length > 3 ? ` 외 ${i.expiries.length - 3}건` : ''}`);
  }

  if (!lines.length) return { title: '오늘의 요약', body: '오늘은 챙길 일정·복약·할 일·미납이 없어요.', empty: true };
  return { title: '오늘의 요약', body: lines.join('\n'), empty: false };
}

/** 지금이 알림 시각 이후이고 오늘 아직 안 보냈는지 */
export function isDue(now: { date: string; hour: number; minute: number }, s: { enabled: boolean; hour: number; minute: number; lastSent?: string }): boolean {
  if (!s.enabled || s.lastSent === now.date) return false;
  return now.hour * 60 + now.minute >= s.hour * 60 + s.minute;
}
