import { kvGet, kvSet } from '@/core/db';

import { addMemory, parseMemories, removeMemories, type Memory } from './memoryPure';

const KEY = 'memories';

export async function loadMemories(): Promise<Memory[]> {
  return parseMemories(await kvGet(KEY));
}

async function save(list: Memory[]): Promise<void> {
  await kvSet(KEY, JSON.stringify(list));
}

export async function rememberText(text: string): Promise<Memory[]> {
  const next = addMemory(await loadMemories(), text);
  await save(next);
  return next;
}

export async function forgetMemories(by: { id?: string; query?: string }): Promise<Memory[]> {
  const { list, removed } = removeMemories(await loadMemories(), by);
  if (removed.length) await save(list);
  return removed;
}

export async function clearMemories(): Promise<void> {
  await save([]);
}
