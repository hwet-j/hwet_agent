import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { getDb, kvGet, kvSet } from '@/core/db';
import { readSnapshot } from '@/integrations/snapshot';
import { pickLeaselog } from '@/integrations/snapshotPure';
import { alertBody, daysLeft, expiryAlerts, nextDue, toItem, validDate, type ExpiryItem, type ExpiryRow, type Seen } from './expiryPure';
import { occupiedRooms, roomKey, whereOf } from './leasePure';
import { markRun } from './status';

const ON_KEY = 'expiry_notify';
const SEEN_KEY = 'expiry_seen';
const CHANNEL = 'expiry';
const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const getExpiryNotify = async () => (await kvGet(ON_KEY)) === '1';
export const setExpiryNotify = (v: boolean) => kvSet(ON_KEY, v ? '1' : '0');

export async function listExpiries(): Promise<ExpiryRow[]> {
  return (await getDb()).getAllAsync<ExpiryRow>('SELECT id, title, due, repeat_months FROM expiries ORDER BY due, id');
}

const checked = (title: unknown, due: unknown, months: unknown) => {
  if (typeof title !== 'string' || !title.trim() || title.length > 100) throw new Error('이름을 100자 안으로 적어 주세요');
  if (!validDate(due)) throw new Error('날짜는 2027-03-15 처럼 적어 주세요');
  const m = months === undefined || months === null ? 0 : months;
  if (typeof m !== 'number' || !Number.isInteger(m) || m < 0 || m > 120) throw new Error('갱신 주기는 0~120개월이어야 해요');
  return { title: title.trim(), due, months: m };
};

export async function addExpiry(title: unknown, due: unknown, months?: unknown): Promise<number> {
  const v = checked(title, due, months);
  const r = await (await getDb()).runAsync('INSERT INTO expiries (title, due, repeat_months, created_at) VALUES (?, ?, ?, ?)', v.title, v.due, v.months, new Date().toISOString());
  return r.lastInsertRowId;
}

export async function updateExpiry(id: number, patch: { title?: unknown; due?: unknown; months?: unknown }): Promise<ExpiryRow> {
  const db = await getDb();
  const cur = await db.getFirstAsync<ExpiryRow>('SELECT id, title, due, repeat_months FROM expiries WHERE id = ?', id);
  if (!cur) throw new Error('그 만료일을 찾지 못했어요');
  const v = checked(patch.title ?? cur.title, patch.due ?? cur.due, patch.months ?? cur.repeat_months);
  await db.runAsync('UPDATE expiries SET title = ?, due = ?, repeat_months = ? WHERE id = ?', v.title, v.due, v.months, id);
  return { id, title: v.title, due: v.due, repeat_months: v.months };
}

/** 갱신 주기가 있는 항목을 갱신했다고 표시: 다음 만료일로 넘긴다 */
export const renewExpiry = async (r: ExpiryRow) => updateExpiry(r.id, { due: nextDue(r.due, r.repeat_months, ymd(new Date())) });
export const removeExpiry = async (id: number) => (await (await getDb()).runAsync('DELETE FROM expiries WHERE id = ?', id)).changes;

/** LeaseLog 계약 만기 (앞으로 남은 것만). 앱이 없으면 빈 목록 */
async function leaseItems(today: string): Promise<ExpiryItem[]> {
  try {
    const s = await readSnapshot('leaselog');
    const p = s.ok ? pickLeaselog(s.snapshot, { what: 'rooms' }) : null;
    if (!p?.ok) return [];
    return occupiedRooms(p.data).map((r) => ({ key: `l|${roomKey(r)}`, title: `월세 ${whereOf(r)} 계약`, due: r.end, left: daysLeft(today, r.end) })).filter((i) => i.left >= 0);
  } catch { return []; }
}

/** 직접 등록한 만료일 + 월세 계약 만기 */
export async function expiryItems(now = new Date(), withLease = true): Promise<ExpiryItem[]> {
  const today = ymd(now);
  const own = (await listExpiries()).map((r) => toItem(r, today));
  return [...own, ...(withLease ? await leaseItems(today) : [])].sort((a, b) => a.left - b.left);
}

/** 만료가 다가온 항목을 단계마다 한 번 알린다. 밤에는 보내지 않는다. 보냈으면 true */
export async function sendExpiryIfDue(now = new Date()): Promise<boolean> {
  if (now.getHours() < 9 || now.getHours() >= 21 || !(await getExpiryNotify())) return false;
  if (!(await Notifications.getPermissionsAsync()).granted) return false;
  let seen: Seen = {};
  try { seen = JSON.parse((await kvGet(SEEN_KEY)) ?? '{}') as Seen; } catch { /* 처음 */ }
  // 월세 계약은 요약 알림이 켜져 있으면 거기서 알리므로 두 번 알리지 않는다
  let digestOn = false;
  try { digestOn = !!JSON.parse((await kvGet('auto_digest')) ?? '{}').enabled; } catch { /* 꺼짐 */ }
  const r = expiryAlerts(await expiryItems(now, !digestOn), seen);
  if (!r.due.length) return false;
  // 먼저 기록해 두어 동시에 두 번 실행돼도 한 번만 보낸다
  await kvSet(SEEN_KEY, JSON.stringify(r.seen));
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: '만료일 알림', importance: AndroidImportance.DEFAULT });
  await Notifications.scheduleNotificationAsync({ content: { title: '곧 만료돼요', body: alertBody(r.due), data: { type: 'expiry' } }, trigger: { channelId: CHANNEL } });
  await markRun('expiry');
  return true;
}
