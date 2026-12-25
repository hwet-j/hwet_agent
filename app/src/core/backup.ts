import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { loadMemories, rememberText } from '@/agent/memory';

import { makeBackup, memoriesToAdd, missingRows, parseBackup, type NoteRow, type TaskRow } from './backupPure';
import { getDb } from './db';

async function rows() {
  const db = await getDb();
  return {
    tasks: await db.getAllAsync<TaskRow>('SELECT title, due, done, created_at FROM tasks ORDER BY id'),
    notes: await db.getAllAsync<NoteRow>('SELECT title, body, created_at FROM notes ORDER BY id'),
  };
}

export async function exportBackup(now = new Date()): Promise<void> {
  const { tasks, notes } = await rows();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const f = new File(Paths.cache, `assistant-backup-${day}.json`);
  f.create({ overwrite: true });
  await f.write(JSON.stringify(makeBackup(tasks, notes, await loadMemories(), now)));
  await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: '비서 백업 저장' });
}

/** 파일을 골라 없는 항목만 더한다. 취소하면 null */
export async function importBackup(): Promise<{ tasks: number; notes: number; memories: number } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (r.canceled || !r.assets[0]) return null;
  const backup = parseBackup(await new File(r.assets[0].uri).text());
  const cur = await rows();
  const add = missingRows(backup, cur.tasks, cur.notes);
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const t of add.tasks) await db.runAsync('INSERT INTO tasks (title, due, done, created_at) VALUES (?, ?, ?, ?)', t.title, t.due ?? null, t.done, t.created_at);
    for (const n of add.notes) await db.runAsync('INSERT INTO notes (title, body, created_at) VALUES (?, ?, ?)', n.title, n.body, n.created_at);
  });
  // 기억은 개수 제한이 있어, 남는 자리만큼만 넣는다 (넘치게 넣으면 기존 기억이 밀려난다)
  const fresh = memoriesToAdd(await loadMemories(), backup.memories);
  for (const m of fresh) await rememberText(m.text);
  const memories = fresh.length;
  return { tasks: add.tasks.length, notes: add.notes.length, memories };
}
