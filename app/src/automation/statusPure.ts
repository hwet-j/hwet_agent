/** 자동화 "마지막 실행" 표기 */
export type RunKey = 'task' | 'digest' | 'missed' | 'leaseCal' | 'update' | 'expiry';
export type Runs = Partial<Record<RunKey, number>>;

export function formatAgo(ts: number | undefined, now: number): string {
  if (!ts) return '아직 실행 기록이 없어요';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return '방금';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.round(h / 24)}일 전`;
}

export function parseRuns(raw: string | null | undefined): Runs {
  try {
    const v = JSON.parse(raw ?? '{}');
    const out: Runs = {};
    for (const k of ['task', 'digest', 'missed', 'leaseCal', 'update', 'expiry'] as const) if (typeof v?.[k] === 'number') out[k] = v[k];
    return out;
  } catch { return {}; }
}
