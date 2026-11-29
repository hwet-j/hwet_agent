/** 호출어를 쉬게 하는 조건: 충전 중에만 듣기, 쉬는 시간(예: 밤 11시~아침 7시) */
export type WakePolicy = { chargingOnly: boolean; quiet: boolean; quietStart: number; quietEnd: number };

export const DEFAULT_POLICY: WakePolicy = { chargingOnly: false, quiet: false, quietStart: 23 * 60, quietEnd: 7 * 60 };

const clampMin = (n: unknown, fallback: number): number => {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.min(Math.max(v, 0), 24 * 60 - 1);
};

/** 저장된 JSON 을 정책으로 (깨진 값은 기본값) */
export function parsePolicy(raw: string | null | undefined): WakePolicy {
  try {
    const j = JSON.parse(raw ?? '{}') as Partial<WakePolicy>;
    return {
      chargingOnly: j.chargingOnly === true,
      quiet: j.quiet === true,
      quietStart: clampMin(j.quietStart, DEFAULT_POLICY.quietStart),
      quietEnd: clampMin(j.quietEnd, DEFAULT_POLICY.quietEnd),
    };
  } catch {
    return { ...DEFAULT_POLICY };
  }
}

/** minutes(0시부터 분)가 쉬는 시간 안인지. 자정을 넘는 구간(23시~7시)도 처리. 시작=끝이면 쉬지 않음 */
export function isQuietAt(minutes: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export const hourLabel = (minutes: number): string => `${Math.floor(minutes / 60)}시`;
