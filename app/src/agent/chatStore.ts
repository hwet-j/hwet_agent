import { kvGet, kvSet } from '@/core/db';
import type { History } from './agent';
import { isChatStale } from './history';

/** 저장된 대화. 날짜가 바뀌었거나 오래 지난 대화는 지우고 빈 대화로 시작한다 */
export async function loadHistory(now: number = Date.now()): Promise<History> {
  const raw = await kvGet('chat_history');
  if (!raw) return [];
  let h: History;
  try {
    h = JSON.parse(raw) as History;
  } catch {
    return [];
  }
  if (!h.length) return [];
  const at = Number(await kvGet('chat_history_at'));
  if (isChatStale(at, now)) {
    await saveHistory([]);
    return [];
  }
  return h;
}
export async function saveHistory(h: History): Promise<void> {
  await kvSet('chat_history', JSON.stringify(h));
  await kvSet('chat_history_at', h.length ? String(Date.now()) : '');
}
