import { loadMemories } from '@/agent/memory';
import { runAutoBackup, type AutoResult, type AutoStore } from './autoBackup';
import { backupRows } from './backup';
import { makeBackup } from './backupPure';
import { kvGet, kvSet } from './db';

export const autoStore: AutoStore = { get: () => kvGet('auto_backup'), set: (v) => kvSet('auto_backup', v) };

export async function autoBackup(force = false): Promise<AutoResult> {
  const n = new Date();
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  return runAutoBackup(autoStore, async () => {
    const r = await backupRows();
    const mem = await loadMemories();
    if (!r.tasks.length && !r.notes.length && !r.expiries.length && !mem.length) return null;
    const make = (at: Date) => JSON.stringify(makeBackup(r.tasks, r.notes, mem, at, r.expiries));
    return { sig: make(new Date(0)), text: () => make(new Date()) };
  }, { name: `assistant-auto-${today}.json`, mime: 'application/json' }, today, force);
}
