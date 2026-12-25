import * as Notifications from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { getConnection } from '@/core/settings';
import { CATALOG } from '@/integrations/catalog';
import { probeApp } from '@/integrations/status';
import { openFullScreenSettings, openOverlaySettings, wakeDiag } from '@/wakeword/control';
import { ThemedText } from './themed-text';
import { Button, Section } from './ui';

type Item = { key: string; label: string; ok: boolean; note?: string; fix?: { title: string; run: () => void } };

const APPS = ['flowledger', 'calendar', 'routinelog', 'leaselog'] as const;
const openAppSettings = () => { void Linking.openSettings(); };

async function check(): Promise<Item[]> {
  const items: Item[] = [];
  items.push({ key: 'api', label: 'AI 연결', ok: !!(await getConnection()), note: '아래 「Claude API 키」 또는 「연결 방식」에서 입력해 주세요.' });
  const noti = await Notifications.getPermissionsAsync();
  items.push({
    key: 'noti', label: '알림 권한', ok: noti.granted, note: '요약·알림을 받으려면 필요해요.',
    fix: { title: '알림 켜기', run: () => { void (noti.canAskAgain ? Notifications.requestPermissionsAsync() : Linking.openSettings()); } },
  });
  if (Platform.OS === 'android') {
    const mic = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    items.push({
      key: 'mic', label: '마이크 권한', ok: mic, note: '말로 입력하려면 필요해요.',
      fix: { title: '마이크 켜기', run: () => { void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO).then((r) => { if (r === 'never_ask_again') openAppSettings(); }); } },
    });
  }
  // 호출어는 켜서 서비스가 도는 경우에만 점검한다
  const wake = wakeDiag();
  if (wake?.running) {
    items.push({ key: 'overlay', label: '다른 앱 위에 표시 (호출어)', ok: wake.overlay, fix: { title: '설정 열기', run: openOverlaySettings } });
    items.push({ key: 'full', label: '전체 화면 알림 (호출어)', ok: wake.fullScreen, fix: { title: '설정 열기', run: openFullScreenSettings } });
  }
  const apps = await Promise.all(APPS.map(async (id) => ({ app: CATALOG.find((a) => a.id === id)!, st: await probeApp(id) })));
  for (const { app, st } of apps) {
    // 설치하지 않은 앱은 쓰지 않는 것으로 보고 빼 둔다
    if (st.state === 'missing') continue;
    items.push({
      key: app.id, label: `${app.name} 연결`, ok: st.state === 'ready', note: app.needs,
      fix: app.openUrl ? { title: `${app.name} 열기`, run: () => { void Linking.openURL(app.openUrl!); } } : undefined,
    });
  }
  return items;
}

/** 처음 쓰거나 무언가 안 될 때, 빠진 설정을 한눈에 보고 바로 고친다 */
export function SetupCheck() {
  const [items, setItems] = useState<Item[] | null>(null);
  const refresh = useCallback(() => { check().then(setItems).catch(() => setItems(null)); }, []);
  useFocusEffect(refresh);
  // 시스템 설정이나 다른 앱에 다녀오면 다시 확인한다
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);

  if (!items) return null;
  const todo = items.filter((i) => !i.ok);
  return (
    <Section key={todo.length ? 'todo' : 'done'} collapsible defaultOpen={todo.length > 0} title={todo.length ? `설정 점검 · ${todo.length}개 남음` : '설정 점검 · 모두 완료'}>
      {items.map((i) => (
        <View key={i.key} style={{ gap: Spacing.one }}>
          <ThemedText type="small">{`${i.ok ? '✅' : '⚠️'} ${i.label}`}</ThemedText>
          {!i.ok && i.note ? <ThemedText type="small" themeColor="textSecondary">{i.note}</ThemedText> : null}
          {!i.ok && i.fix ? <Button title={i.fix.title} kind="soft" onPress={i.fix.run} /> : null}
        </View>
      ))}
      {Platform.OS === 'android' ? (
        <View style={{ gap: Spacing.one }}>
          <ThemedText type="small" themeColor="textSecondary">알림이 늦거나 안 오면 배터리 사용을 「제한 없음」으로 바꿔 주세요. (앱에서 상태를 확인할 수는 없어요)</ThemedText>
          <Button title="앱 설정 열기" kind="soft" onPress={openAppSettings} />
        </View>
      ) : null}
    </Section>
  );
}
