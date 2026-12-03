import { emptyStats, fromApi, parseStats, record, resetChat, type UsageStats } from '../agent/usagePure';
import { kvGet, kvSet } from './db';

const KEY = 'usage_stats';
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<(s: UsageStats) => void>();

export const loadUsage = async (): Promise<UsageStats> => parseStats(await kvGet(KEY).catch(() => null), dayKey());
const emit = (s: UsageStats) => listeners.forEach((f) => f(s));
const update = (fn: (s: UsageStats) => UsageStats) => {
  queue = queue.then(async () => { const s = fn(await loadUsage()); await kvSet(KEY, JSON.stringify(s)); emit(s); }).catch(() => undefined);
  return queue;
};

/** 모델 응답 1회의 usage 를 누적한다 */
export const recordUsage = (apiUsage: unknown) => update((s) => record(s, dayKey(), fromApi(apiUsage)));
/** 새 대화 시작: 이번 대화 사용량만 0 으로 */
export const resetChatUsage = () => update(resetChat);
export const clearUsage = () => update(() => emptyStats(dayKey()));
export const todayKey = dayKey;
export function subscribeUsage(f: (s: UsageStats) => void) { listeners.add(f); return () => { listeners.delete(f); }; }
