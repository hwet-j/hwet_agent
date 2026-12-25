import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { addExpiry, listExpiries, removeExpiry, renewExpiry, ymd } from '@/automation/expiry';
import { daysLeft, dday, type ExpiryRow } from '@/automation/expiryPure';
import { Button, Field } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { refreshTodayWidget } from '@/widget/today';

/** 만료일 목록과 추가 칸 */
export function ExpiryBox({ onAdded }: { onAdded(): void }) {
  const [rows, setRows] = useState<ExpiryRow[]>([]);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [months, setMonths] = useState('');
  const load = useCallback(() => listExpiries().then(setRows).catch(() => {}), []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); await load(); void refreshTodayWidget(); return true; } catch (e) { Alert.alert('저장하지 못했어요', e instanceof Error ? e.message : String(e)); return false; }
  };
  const add = async () => {
    if (!(await run(() => addExpiry(title, due.trim(), months.trim() ? Number(months) : 0)))) return;
    setTitle(''); setDue(''); setMonths('');
    onAdded();
  };
  const today = ymd(new Date());
  return (
    <View style={styles.box}>
      {rows.map((r) => {
        const left = daysLeft(today, r.due);
        return (
          <View key={r.id} style={styles.row}>
            <View style={styles.flex}>
              <ThemedText>{r.title}</ThemedText>
              <ThemedText type="small" themeColor={left <= 7 ? 'danger' : 'textSecondary'}>{`${r.due} · ${dday(left)}${r.repeat_months ? ` · ${r.repeat_months}개월마다` : ''}`}</ThemedText>
            </View>
            {r.repeat_months > 0 && left <= 60 ? <Button title="갱신했어요" kind="soft" onPress={() => { void run(() => renewExpiry(r)); }} /> : null}
            <Button title="삭제" kind="soft" onPress={() => Alert.alert('만료일을 지울까요?', r.title, [{ text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: () => { void run(() => removeExpiry(r.id)); } }])} />
          </View>
        );
      })}
      <Field value={title} onChangeText={setTitle} placeholder="이름 (예: 자동차 보험)" maxLength={100} />
      <View style={styles.row}>
        <Field style={styles.flex} value={due} onChangeText={setDue} placeholder="만료일 2027-03-15" keyboardType="numbers-and-punctuation" maxLength={10} />
        <Field style={styles.flex} value={months} onChangeText={setMonths} placeholder="갱신 주기(개월, 선택)" keyboardType="number-pad" maxLength={3} />
      </View>
      <Button title="만료일 추가" disabled={!title.trim() || !due.trim()} onPress={() => { void add(); }} />
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: Spacing.two }, row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two }, flex: { flex: 1 } });
