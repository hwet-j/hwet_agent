/** 만료일(보험·자동차 검사·여권 등) 계산. RN·Expo import 없음 */
export interface ExpiryRow { id: number; title: string; due: string; repeat_months: number }
export interface ExpiryItem { key: string; title: string; due: string; left: number }

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** 실제로 있는 날짜인지 (2026-02-30 은 거절) */
export function validDate(v: unknown): v is string {
  const m = typeof v === 'string' ? DATE.exec(v) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] >= 2000 && +m[1] <= 2100;
}

const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const daysLeft = (today: string, due: string) => Math.round((utc(due) - utc(today)) / 86_400_000);

/** n 개월 뒤 같은 날. 그 달에 없으면 말일 (1/31 + 1개월 = 2/28) */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** 갱신했을 때의 다음 만료일: 오늘보다 뒤가 될 때까지 주기를 더한다 */
export function nextDue(due: string, months: number, today: string): string {
  if (months <= 0) return due;
  let k = 1;
  while (addMonths(due, months * k) <= today && k < 1200) k++;
  return addMonths(due, months * k);
}

export const dday = (left: number) => (left === 0 ? '오늘' : left > 0 ? `D-${left}` : `${-left}일 지남`);
export const toItem = (r: ExpiryRow, today: string): ExpiryItem => ({ key: `e|${r.id}|${r.due}`, title: r.title, due: r.due, left: daysLeft(today, r.due) });
/** 화면·요약에 보일 것: 기간 안이거나 이미 지난 것(등록해 둔 것은 갱신·삭제할 때까지) */
export const within = (items: ExpiryItem[], days: number) => items.filter((i) => i.left <= days).sort((a, b) => a.left - b.left);

export const STAGES = [60, 30, 14, 7, 1, 0] as const;
export type Seen = Record<string, number>;

/**
 * 알림 단계(60·30·14·7·1·0일 전)에 새로 들어선 항목. 며칠 앱이 꺼져 있었어도 다음 실행에서 한 번만 알린다.
 * seen 은 지금 있는 항목 것만 남긴다 (지우거나 갱신한 항목의 기록이 쌓이지 않게).
 */
export function expiryAlerts(items: ExpiryItem[], seen: Seen): { due: ExpiryItem[]; seen: Seen } {
  const next: Seen = {};
  const due: ExpiryItem[] = [];
  for (const i of items) {
    const was = seen[i.key];
    if (was !== undefined) next[i.key] = was;
    if (i.left > STAGES[0]) continue;
    const stage = i.left < 0 ? 0 : ([...STAGES].reverse().find((s) => i.left <= s) as number);
    if (was !== undefined && was <= stage) continue;
    next[i.key] = stage;
    due.push(i);
  }
  return { due: due.sort((a, b) => a.left - b.left), seen: next };
}

export const alertBody = (items: ExpiryItem[]) => items.slice(0, 5).map((i) => `${i.title} · ${dday(i.left)} (${Number(i.due.slice(5, 7))}/${Number(i.due.slice(8))})`).join('\n') + (items.length > 5 ? `\n외 ${items.length - 5}건` : '');
