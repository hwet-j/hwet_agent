/** 비서 데이터 백업(할 일·메모·기억). API 키·대화 기록·설정은 담지 않는다. RN import 없음 */
export interface TaskRow { title: string; due: string | null; done: number; created_at: string }
export interface NoteRow { title: string; body: string; created_at: string }
export interface MemoryRow { id: string; text: string; at: string }
export interface ExpiryBackupRow { title: string; due: string; repeat_months: number }
export interface Backup { app: 'hwet-assistant'; version: 1; exportedAt: string; tasks: TaskRow[]; notes: NoteRow[]; memories: MemoryRow[]; /** 이 항목이 없던 예전 백업도 읽는다 */ expiries: ExpiryBackupRow[] }

const MAX_ROWS = 20000;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const s = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

export function makeBackup(tasks: TaskRow[], notes: NoteRow[], memories: MemoryRow[], now = new Date(), expiries: ExpiryBackupRow[] = []): Backup {
  return { app: 'hwet-assistant', version: 1, exportedAt: now.toISOString(), tasks, notes, memories, expiries };
}

/** 하나라도 어긋나면 예외 (복원은 전부 아니면 전무) */
export function parseBackup(text: string): Backup {
  let j: unknown;
  try { j = JSON.parse(text); } catch { throw new Error('백업 파일을 읽을 수 없어요 (JSON 형식이 아니에요)'); }
  if (!isObj(j) || j.app !== 'hwet-assistant') throw new Error('비서 백업 파일이 아니에요');
  if (j.version !== 1) throw new Error('더 새로운 버전의 백업이에요. 앱을 업데이트해 주세요');
  const list = <T>(v: unknown, ok: (r: Record<string, unknown>) => boolean): T[] => {
    if (!Array.isArray(v) || v.length > MAX_ROWS || !v.every((r) => isObj(r) && ok(r))) throw new Error('백업 내용이 올바르지 않아요');
    return v as T[];
  };
  return {
    app: 'hwet-assistant', version: 1, exportedAt: String(j.exportedAt ?? ''),
    tasks: list<TaskRow>(j.tasks, (r) => s(r.title, 2000) && (r.due == null || s(r.due, 40)) && (r.done === 0 || r.done === 1) && s(r.created_at, 40)),
    notes: list<NoteRow>(j.notes, (r) => s(r.title, 2000) && s(r.body, 100000) && s(r.created_at, 40)),
    memories: list<MemoryRow>(j.memories, (r) => s(r.id, 40) && s(r.text, 2000) && s(r.at, 40)),
    expiries: j.expiries === undefined ? [] : list<ExpiryBackupRow>(j.expiries, (r) => s(r.title, 200) && typeof r.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.due) && Number.isInteger(r.repeat_months) && (r.repeat_months as number) >= 0),
  };
}

const taskKey = (t: TaskRow) => JSON.stringify([t.title, t.due ?? null, t.created_at]);
const noteKey = (n: NoteRow) => JSON.stringify([n.title, n.body, n.created_at]);

/** 없는 기억을 남는 자리만큼만 고른다 (최근 것 우선) */
export function memoriesToAdd(current: { text: string }[], incoming: MemoryRow[], max = 50): MemoryRow[] {
  const have = new Set(current.map((m) => m.text));
  const fresh = incoming.filter((m) => !have.has(m.text));
  const room = Math.max(0, max - current.length);
  return room ? fresh.slice(-room) : [];
}

/** 지금 없는 만료일만 (이름·날짜가 같으면 있는 것) */
export const missingExpiries = (incoming: ExpiryBackupRow[], current: ExpiryBackupRow[]) => {
  const have = new Set(current.map((e) => `${e.title}|${e.due}`));
  return incoming.filter((e) => !have.has(`${e.title}|${e.due}`));
};

/** 지금 데이터에 없는 것만 고른다 (기존 데이터는 지우거나 바꾸지 않는다) */
export function missingRows(backup: Backup, tasks: TaskRow[], notes: NoteRow[]): { tasks: TaskRow[]; notes: NoteRow[] } {
  const haveT = new Set(tasks.map(taskKey));
  const haveN = new Set(notes.map(noteKey));
  return { tasks: backup.tasks.filter((t) => !haveT.has(taskKey(t))), notes: backup.notes.filter((n) => !haveN.has(noteKey(n))) };
}
