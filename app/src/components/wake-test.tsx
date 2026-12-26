import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setWakeTest, wakeDiag, wakeProbe, WAKE_PHRASE, type WakeProbe } from '@/wakeword/control';
import { levelBar, testStep } from '@/wakeword/testPure';

const TEST_MS = 180_000; // 네이티브의 테스트 제한 시간과 같다

/** 호출 테스트: 마이크 입력 → 호출어 감지 → 뒤이어 한 말의 인식 결과를 단계별로 보여 준다 (앱은 열지 않는다) */
export function WakeTest({ enabled }: { enabled: boolean }) {
  const theme = useTheme();
  const [on, setOn] = useState(false);
  const [probe, setProbe] = useState<WakeProbe | null>(null);
  const [listening, setListening] = useState(true);
  const [running, setRunning] = useState(true);
  const [startedAt, setStartedAt] = useState(0);
  const [peak, setPeak] = useState(0);

  useEffect(() => {
    if (!on) return;
    setWakeTest(true);
    const id = setInterval(() => {
      if (Date.now() - startedAt > TEST_MS) { setOn(false); return; }
      const p = wakeProbe();
      if (p) {
        setPeak((v) => Math.max(v * 0.9, p.level));
        setProbe(p);
      }
      const d = wakeDiag();
      setListening(d?.listening ?? false);
      setRunning(d?.running ?? false);
    }, 300);
    return () => {
      clearInterval(id);
      setWakeTest(false);
    };
  }, [on, startedAt]);

  // 다른 탭으로 가면 테스트를 끝낸다: 켜 둔 채로 두면 진짜 호출에도 비서가 열리지 않는다
  useFocusEffect(useCallback(() => () => setOn(false), []));

  const start = () => {
    setStartedAt(Date.now());
    setPeak(0);
    setProbe(null);
    setOn(true);
  };

  if (!enabled) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        호출 테스트는 위의 호출어 스위치를 켠 뒤에 할 수 있어요.
      </ThemedText>
    );
  }
  if (!on) return <Button title="호출 테스트 시작" onPress={start} />;

  const step = probe ? testStep(startedAt, probe) : 'waiting';
  const mark = (done: boolean) => (done ? '✓' : '·');
  return (
    <View style={styles.box}>
      <ThemedText type="smallBold">{`"${WAKE_PHRASE}"이라고 말한 뒤, 이어서 한국어로 아무 말이나 해 보세요`}</ThemedText>
      {!running ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          호출어 서비스가 꺼져 있어요. 위의 호출어 스위치를 껐다가 다시 켜 보세요.
        </ThemedText>
      ) : !listening ? (
        <ThemedText type="small" style={{ color: theme.warn }}>
          지금은 쉬는 중이라 들을 수 없어요. 충전 중에만 듣기·쉬는 시간 설정을 확인해 주세요.
        </ThemedText>
      ) : null}
      <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
        <View style={[styles.bar, { width: `${Math.round(levelBar(probe?.level ?? 0) * 100)}%`, backgroundColor: theme.accent }]} />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {peak > 0.02 ? '① 마이크가 소리를 받고 있어요' : '① 마이크 소리가 거의 안 들려요 (말하면 막대가 움직여야 해요)'}
      </ThemedText>
      <ThemedText type="small">{`${mark(step !== 'waiting')} ② 호출어 감지 ${step === 'waiting' ? '(대기 중…)' : '됨'}`}</ThemedText>
      <ThemedText type="small">
        {step === 'recognized'
          ? `✓ ③ 인식된 말: "${probe?.testText}"`
          : step === 'missed'
            ? '✗ ③ 말을 못 알아들었어요 (호출어 직후 바로 말해 보세요)'
            : step === 'detected'
              ? '· ③ 이어서 말씀하세요…'
              : '· ③ 인식된 말 (호출어 뒤에 표시)'}
      </ThemedText>
      {probe?.error ? (
        <ThemedText type="small" style={{ color: theme.danger }}>{`오류: ${probe.error}`}</ThemedText>
      ) : null}
      <View style={styles.row}>
        <Button title="다시 하기" onPress={start} />
        <Button title="테스트 끝내기" onPress={() => setOn(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: Spacing.two },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5 },
  row: { flexDirection: 'row', gap: Spacing.two },
});
