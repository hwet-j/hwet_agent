import * as Notifications from 'expo-notifications';

import { getDigestSettings, setDigestSettings } from '@/automation/digest';
import { syncAutoTask } from '@/automation/background';

import { kvGet, kvSet } from './db';
import { getBriefing, setBriefing } from './settings';

export const BRIEFING_PROMPT =
  '아침 브리핑을 해 주세요. 오늘 날짜, 남은 할 일(마감 임박 순), 최근 메모 중 중요한 것을 짧게 정리해 주세요.';

/**
 * 예전의 별도 "아침 브리핑" 알림을 "오늘의 요약" 하나로 옮긴다. 켜 두었던 사람은 요약이 켜지고,
 * 알림을 누르면 비서가 브리핑하는 설정이 함께 켜진다. 한 번 옮기면 다시 하지 않는다.
 */
export async function migrateBriefing(): Promise<void> {
  const old = await getBriefing();
  if (!old.enabled) return;
  const d = await getDigestSettings();
  await setDigestSettings({ ...d, enabled: true, brief: true, ...(d.enabled ? {} : { hour: old.hour, minute: old.minute }) });
  await syncAutoTask(true);
  const prevId = await kvGet('briefing_notification_id');
  if (prevId) {
    await Notifications.cancelScheduledNotificationAsync(prevId).catch(() => {});
    await kvSet('briefing_notification_id', '');
  }
  await setBriefing({ ...old, enabled: false });
}
