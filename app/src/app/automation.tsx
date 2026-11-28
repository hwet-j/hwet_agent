import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Field, Section } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { AUTO_TASK } from '@/automation/background';
import { loadAutomationState, setDigest, setLeaseCal, setMissed, setUpdate, type AutomationState, type Result } from '@/automation/controls';
import { getRuns } from '@/automation/status';
import { formatAgo, type Runs } from '@/automation/statusPure';
import * as TaskManager from 'expo-task-manager';

const EMPTY: AutomationState = { digest: { enabled: false, hour: 8, minute: 0 }, missed: false, leaseCal: false, update: false };

/** 켜 둔 자동화와 마지막 실행 시각을 한곳에서 보고 켜고 끄는 화면 */
export default function AutomationScreen() {
  const [s, setS] = useState<AutomationState>(EMPTY);
  const [runs, setRuns] = useState<Runs>({});
  const [registered, setRegistered] = useState(false);
  const [hour, setHour] = useState('8');
  const [minute, setMinute] = useState('0');
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    const st = await loadAutomationState();
    setS(st);
    setHour(String(st.digest.hour));
    setMinute(String(st.digest.minute));
    setRuns(await getRuns());
    setNow(Date.now());
    setRegistered(await TaskManager.isTaskRegisteredAsync(AUTO_TASK).catch(() => false));
  }, []);
  useFocusEffect(useCallback(() => { load().catch(() => {}); }, [load]));

  const apply = async (r: Result) => {
    if (!r.ok) Alert.alert('켤 수 없어요', r.reason);
    else if (r.note) Alert.alert('자동화', r.note);
    await load();
  };

  const onCount = [s.digest.enabled, s.missed, s.leaseCal, s.update].filter(Boolean).length;

  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle" style={styles.title}>자동화</ThemedText>

          <Section
            title={`지금 ${onCount}개 켜져 있어요`}
            hint={`백그라운드 작업: ${registered ? '등록됨' : '꺼짐'} · 시스템이 마지막으로 깨운 시각: ${formatAgo(runs.task, now)}. 안드로이드가 절전 상태에서 작업을 미룰 수 있어서 알림이 몇 분~수십 분 늦을 수 있어요. 배터리 설정에서 이 앱을 "제한 없음"으로 두면 더 잘 동작해요.`}>
            <ThemedText type="small" themeColor="textSecondary">
              {registered || onCount === 0 ? '아래에서 필요한 자동화를 켜 보세요. 모두 AI를 쓰지 않아 비용이 들지 않아요.' : '켜진 자동화가 있는데 백그라운드 작업이 꺼져 있어요. 아래 스위치를 껐다 켜 주세요.'}
            </ThemedText>
          </Section>

          <Section title="오늘의 요약 알림" hint={`정한 시각 이후 하루 한 번, 오늘 일정·남은 복약과 루틴·월세 미납·납부일·계약 만기 임박을 알려요. 마지막 알림: ${formatAgo(runs.digest, now)}`}>
            <View style={styles.row}>
              <ThemedText style={styles.flex}>요약 알림 받기</ThemedText>
              <Switch value={s.digest.enabled} onValueChange={(on) => setDigest(on, Number(hour), Number(minute)).then(apply)} />
            </View>
            <View style={styles.row}>
              <Field style={styles.time} value={hour} onChangeText={setHour} keyboardType="number-pad" maxLength={2} />
              <ThemedText>시</ThemedText>
              <Field style={styles.time} value={minute} onChangeText={setMinute} keyboardType="number-pad" maxLength={2} />
              <ThemedText>분</ThemedText>
              <View style={styles.flex} />
              {s.digest.enabled && <Button title="시각 적용" kind="soft" onPress={() => setDigest(true, Number(hour), Number(minute)).then(apply)} />}
            </View>
          </Section>

          <Section title="놓친 복약 재알림" hint={`RoutineLog 의 약·영양제를 정한 시각에서 30분이 지나도 체크하지 않았다면 항목마다 한 번 더 알려요. 마지막 알림: ${formatAgo(runs.missed, now)}`}>
            <View style={styles.row}>
              <ThemedText style={styles.flex}>놓친 복약 알림 받기</ThemedText>
              <Switch value={s.missed} onValueChange={(on) => setMissed(on).then(apply)} />
            </View>
          </Section>

          <Section title="월세 계약 만기를 구글 캘린더에" hint={`LeaseLog 계약 만기일(1년 안)을 구글 캘린더에 종일 일정으로 한 번씩 등록해요. 세입자 이름은 넣지 않아요. 마지막 등록: ${formatAgo(runs.leaseCal, now)}`}>
            <View style={styles.row}>
              <ThemedText style={styles.flex}>만기 일정 자동 등록</ThemedText>
              <Switch value={s.leaseCal} onValueChange={(on) => setLeaseCal(on).then(apply)} />
            </View>
          </Section>

          <Section title="새 버전 알림" hint={`새 비서 APK 가 올라오면 한 번 알려요. 알림을 누르면 받는 곳이 열리고, 설치하면 데이터는 그대로예요. 마지막 알림: ${formatAgo(runs.update, now)}`}>
            <View style={styles.row}>
              <ThemedText style={styles.flex}>새 버전 알림 받기</ThemedText>
              <Switch value={s.update} onValueChange={(on) => setUpdate(on).then(apply)} />
            </View>
          </Section>

          <Section title="다른 앱의 자동화" hint="월세 입금 자동 반영, 카드·입출금 알림 읽기, 반복 결제 등록 제안은 가계부 앱의 설정·정기 거래 화면에서 켜요. 카드 알림은 가계부에서 알림 접근을 허용해야 해요.">
            <ThemedText type="small" themeColor="textSecondary">비서 앱은 그 앱들의 개인 정보(연락처·메모 등)를 읽지 않아요.</ThemedText>
          </Section>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  title: { fontSize: 28, lineHeight: 36 },
  body: { padding: Spacing.three, gap: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  time: { width: 64, textAlign: 'center' },
});
