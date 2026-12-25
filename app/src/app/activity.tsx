import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { AutomationScreen } from '@/screens/AutomationScreen';
import { HistoryScreen } from '@/screens/HistoryScreen';

const VIEWS = [
  { key: 'history', label: '기록' },
  { key: 'automation', label: '자동화' },
] as const;

/** 비서가 한 일(기록)과 백그라운드 자동화를 한 탭에서 상단 전환으로 본다. */
export default function ActivityScreen() {
  const theme = useTheme();
  const [view, setView] = useState<(typeof VIEWS)[number]['key']>('history');
  const { view: want } = useLocalSearchParams<{ view?: string }>();
  useEffect(() => {
    if (want !== 'automation') return;
    queueMicrotask(() => setView('automation'));
    router.setParams({ view: '' });
  }, [want]);
  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <View style={[styles.switcher, { backgroundColor: theme.backgroundElement }]}>
          {VIEWS.map((v) => {
            const on = v.key === view;
            return (
              <Pressable
                key={v.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setView(v.key)}
                style={[styles.seg, on && { backgroundColor: theme.accent }]}>
                <ThemedText type="small" style={{ color: on ? '#fff' : theme.text, fontWeight: on ? '700' : '500' }}>
                  {v.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        {view === 'history' ? <HistoryScreen embedded /> : <AutomationScreen embedded />}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  switcher: { flexDirection: 'row', margin: Spacing.three, marginBottom: 0, padding: 3, borderRadius: 999, gap: 3 },
  seg: { flex: 1, alignItems: 'center', paddingVertical: Spacing.two, borderRadius: 999 },
});
