import { kvGet, kvSet } from '@/core/db';
import { parseRuns, type RunKey, type Runs } from './statusPure';

const KEY = 'auto_runs';

export const getRuns = async (): Promise<Runs> => parseRuns(await kvGet(KEY));

/** 자동화가 실제로 일을 했을 때(또는 백그라운드 작업이 깨어났을 때) 시각을 남긴다 */
export async function markRun(key: RunKey, now = Date.now()): Promise<void> {
  try {
    const runs = await getRuns();
    await kvSet(KEY, JSON.stringify({ ...runs, [key]: now }));
  } catch { /* 기록 실패가 자동화를 막지 않게 */ }
}
