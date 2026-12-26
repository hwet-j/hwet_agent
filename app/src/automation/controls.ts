import * as Notifications from 'expo-notifications';

import { parseAuto } from '@/core/autoBackup';
import { autoStore } from '@/core/autoBackupRun';
import { isGoogleConnected } from '@/integrations/google/auth';
import { syncAutoTask } from './background';
import { getDigestSettings, setDigestSettings } from './digest';
import { getExpiryNotify, setExpiryNotify } from './expiry';
import { getLeaseCalendar, setLeaseCalendar, syncLeaseCalendar } from './leaseCalendar';
import { getMissedReminder, setMissedReminder } from './missed';
import { getUpdateNotify, setUpdateNotify } from './update';

export interface AutomationState {
  digest: { enabled: boolean; hour: number; minute: number; brief?: boolean };
  missed: boolean;
  leaseCal: boolean;
  update: boolean;
  expiry: boolean;
  /** 자동 백업 폴더를 골랐는지 (주기 작업에서도 저장한다) */
  backup: boolean;
}

export async function loadAutomationState(): Promise<AutomationState> {
  const d = await getDigestSettings();
  return {
    digest: { enabled: d.enabled, hour: d.hour, minute: d.minute, brief: !!d.brief },
    missed: await getMissedReminder(),
    leaseCal: await getLeaseCalendar(),
    update: await getUpdateNotify(),
    expiry: await getExpiryNotify(),
    backup: !!parseAuto(await autoStore.get()),
  };
}

export type Result = { ok: true; note?: string } | { ok: false; reason: string };

/** 주기 작업은 하나라도 켜져 있으면 등록하고, 모두 꺼지면 해제한다 */
export const anyOn = (s: AutomationState) => s.digest.enabled || s.missed || s.leaseCal || s.update || s.expiry || s.backup;
const resync = async (s: AutomationState) => { await syncAutoTask(anyOn(s)).catch(() => {}); };

async function needNotifications(): Promise<Result | null> {
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? null : { ok: false, reason: '알림 권한이 꺼져 있어요. 휴대폰 설정에서 알림을 허용해 주세요.' };
}

const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.trunc(v) || 0));

export async function setDigest(on: boolean, hour: number, minute: number): Promise<Result> {
  if (on) { const e = await needNotifications(); if (e) return e; }
  const prev = await getDigestSettings();
  await setDigestSettings({ ...prev, enabled: on, hour: clamp(hour, 23), minute: clamp(minute, 59) });
  await resync(await loadAutomationState());
  return { ok: true };
}

/** 요약 알림을 눌렀을 때 비서(AI)가 브리핑할지 */
export async function setDigestBrief(on: boolean): Promise<Result> {
  await setDigestSettings({ ...(await getDigestSettings()), brief: on });
  return { ok: true };
}

export async function setMissed(on: boolean): Promise<Result> {
  if (on) { const e = await needNotifications(); if (e) return e; }
  await setMissedReminder(on);
  await resync(await loadAutomationState());
  return { ok: true };
}

export async function setUpdate(on: boolean): Promise<Result> {
  if (on) { const e = await needNotifications(); if (e) return e; }
  await setUpdateNotify(on);
  await resync(await loadAutomationState());
  return { ok: true };
}

export async function setExpiry(on: boolean): Promise<Result> {
  if (on) { const e = await needNotifications(); if (e) return e; }
  await setExpiryNotify(on);
  await resync(await loadAutomationState());
  return { ok: true };
}

/** 자동 백업을 켜거나 끈 뒤 주기 작업 등록을 맞춘다 */
export const syncTasks = async () => resync(await loadAutomationState());

export async function setLeaseCal(on: boolean): Promise<Result> {
  if (on && !(await isGoogleConnected())) return { ok: false, reason: '구글 계정이 필요해요. 설정 탭의 "구글 캘린더 연결"에서 먼저 연결해 주세요.' };
  await setLeaseCalendar(on);
  await resync(await loadAutomationState());
  if (!on) return { ok: true };
  const n = await syncLeaseCalendar().catch(() => 0);
  return { ok: true, note: n > 0 ? `계약 만기 ${n}건을 구글 캘린더에 등록했어요.` : '새로 등록할 만기 일정이 없어요. (LeaseLog 를 한 번 열어 두면 읽어 와요)' };
}
