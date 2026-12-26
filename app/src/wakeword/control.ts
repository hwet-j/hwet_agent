import { PermissionsAndroid, Platform } from 'react-native';

import { WakeWordNative } from '../../modules/wakeword';
import { kvGet, kvSet } from '@/core/db';
import { parsePolicy, type WakePolicy } from './policyPure';

const KEY = 'wakeword_on';
const POLICY_KEY = 'wakeword_policy';
export const WAKE_PHRASE = 'Hey Puppet';

/** 이 기기·빌드에서 호출어를 쓸 수 있는지 (네이티브 라이브러리가 들어 있어야 한다) */
export const wakeSupported = (): boolean => Platform.OS === 'android' && !!WakeWordNative && WakeWordNative.isSupported();

export async function isWakeEnabled(): Promise<boolean> {
  return (await kvGet(KEY)) === '1';
}

async function ensurePermissions(): Promise<boolean> {
  const mic = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  if (mic !== PermissionsAndroid.RESULTS.GRANTED) return false;
  // 알림 권한이 없으면 foreground 서비스 알림이 안 보일 수 있어 함께 요청한다 (거부해도 대기는 동작)
  if (Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
  }
  return true;
}

export async function getPolicy(): Promise<WakePolicy> {
  return parsePolicy(await kvGet(POLICY_KEY));
}

/** 쉬는 조건을 저장하고 서비스에 알린다 (서비스는 5초마다 이 값을 읽어 듣기/쉬기를 바꾼다) */
export async function savePolicy(p: WakePolicy): Promise<void> {
  await kvSet(POLICY_KEY, JSON.stringify(p));
  applyPolicy(p);
}

function applyPolicy(p: WakePolicy): void {
  try {
    WakeWordNative?.setPolicy(p.chargingOnly, p.quiet, p.quietStart, p.quietEnd);
  } catch {
    /* 구버전 네이티브면 무시 */
  }
}

/** 켜기/끄기. 켜는 데 실패하면(권한 거부·미지원) false 를 돌려주고 저장하지 않는다 */
export async function setWakeEnabled(on: boolean): Promise<boolean> {
  if (!wakeSupported()) return false;
  try {
    if (!on) {
      await kvSet(KEY, '0'); // 먼저 저장해야 민감도 변경 뒤의 재시작이 끈 호출어를 다시 켜지 않는다
      WakeWordNative!.stop();
      return true;
    }
    if (!(await ensurePermissions())) return false;
    applyPolicy(await getPolicy());
    WakeWordNative!.start(await getThreshold());
    await kvSet(KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** 앱을 열 때: 켜 둔 상태인데 서비스가 꺼져 있으면(재부팅·강제 종료 뒤) 다시 시작한다 */
export async function resumeWakeWord(): Promise<void> {
  try {
    if (!wakeSupported() || !(await isWakeEnabled()) || WakeWordNative!.isRunning()) return;
    const mic = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (mic) {
      applyPolicy(await getPolicy());
      WakeWordNative!.start(await getThreshold());
    }
  } catch {
    /* 호출어는 부가 기능이라 실패해도 앱은 계속 쓴다 */
  }
}

export type WakeDiag = { running: boolean; listening: boolean; overlay: boolean; fullScreen: boolean; lastHeard: number; lastStart: number };

/** 설정 화면 진단용: 서비스가 도는지, 화면 띄우기 권한이 있는지, 마지막 감지·시작 시각 */
export function wakeDiag(): WakeDiag | null {
  if (!wakeSupported()) return null;
  try {
    return { running: WakeWordNative!.isRunning(), listening: WakeWordNative!.isListening(), overlay: WakeWordNative!.canOverlay(), fullScreen: WakeWordNative!.canFullScreen(), lastHeard: WakeWordNative!.lastHeard(), lastStart: WakeWordNative!.lastStart() };
  } catch {
    return null;
  }
}

export const openOverlaySettings = () => {
  try {
    WakeWordNative?.openOverlaySettings();
  } catch {
    /* 설정 화면을 못 열면 사용자가 직접 찾아야 한다 */
  }
};

export const openFullScreenSettings = () => {
  try {
    WakeWordNative?.openFullScreenSettings();
  } catch {
    /* 설정 화면을 못 열면 사용자가 직접 찾아야 한다 */
  }
};

/** 호출어 뒤에 들은 말을 한 번 꺼낸다. 주소(say=)만으로는 말을 넘길 수 없다 */
export function takeSaid(): string {
  try {
    return WakeWordNative?.takeSaid().trim() ?? '';
  } catch {
    return '';
  }
}

export type WakeProbe = { level: number; lastHeard: number; testText: string; testAt: number; error: string };

/** 호출 테스트 화면이 0.3초마다 읽는 값 */
export function wakeProbe(): WakeProbe | null {
  if (!wakeSupported()) return null;
  try {
    const r = WakeWordNative!.testResult();
    return { level: WakeWordNative!.level(), lastHeard: WakeWordNative!.lastHeard(), testText: r.text, testAt: r.at, error: WakeWordNative!.lastError() };
  } catch {
    return null;
  }
}

export const setWakeTest = (on: boolean) => {
  try {
    WakeWordNative?.setTest(on);
  } catch {
    /* 구버전 네이티브면 무시 */
  }
};

const SENS_KEY = 'wakeword_sens';
export type Sensitivity = 'low' | 'mid' | 'high';
/** 낮을수록 잘 깨어나요(오탐도 늘어요) */
const THRESHOLD: Record<Sensitivity, number> = { low: 0.3, mid: 0.15, high: 0.08 };

export async function getSensitivity(): Promise<Sensitivity> {
  const v = await kvGet(SENS_KEY);
  return v === 'low' || v === 'high' ? v : 'mid';
}

async function getThreshold(): Promise<number> {
  return THRESHOLD[await getSensitivity()];
}

/** 민감도를 바꾸고, 켜져 있으면 서비스를 새 값으로 다시 시작한다 */
export async function setSensitivity(v: Sensitivity): Promise<void> {
  await kvSet(SENS_KEY, v);
  if (wakeSupported() && WakeWordNative!.isRunning()) {
    WakeWordNative!.stop();
    // 기다리는 사이에 껐으면 다시 켜지 않는다. 연달아 바꿨으면 마지막 값으로 시작한다
    setTimeout(() => { void resumeWakeWord(); }, 600);
  }
}
