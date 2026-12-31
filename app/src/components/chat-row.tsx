import * as Clipboard from 'expo-clipboard';
import { memo } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { RichText } from '@/components/rich-text';
import { needsWide } from '@/components/richTextPure';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { sameRow } from '@/screens/chatRowPure';
import { openAppLink, type Item } from '@/screens/chatSupport';

/**
 * 대화 한 줄. 내용이 그대로면 다시 그리지 않는다.
 * (입력창에 글자를 치거나 새 답이 붙을 때 지난 줄까지 다시 그리는 비용을 줄이기 위함)
 */
export const ChatRow = memo(function ChatRow({ item }: { item: Item }) {
  const theme = useTheme();
  if (item.kind === 'tool') {
    return (
      <View style={[styles.toolChip, { backgroundColor: item.failed ? theme.danger + '22' : theme.backgroundElement }]}>
        <ThemedText type="small" style={{ color: item.failed ? theme.danger : theme.textSecondary }} numberOfLines={2}>
          {item.icon} {item.text}
          {item.failed ? ' · 실패' : ''}
        </ThemedText>
      </View>
    );
  }
  if (item.kind === 'link') {
    return (
      <Pressable accessibilityRole="button" onPress={() => openAppLink(item.link)}
        style={[styles.linkBtn, { borderColor: theme.accent }]}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          ↗ {item.link.label}
        </ThemedText>
      </Pressable>
    );
  }
  const mine = item.kind === 'user';
  const wide = !mine && needsWide(item.text);
  return (
    <Pressable
      onLongPress={async () => {
        await Clipboard.setStringAsync(item.text);
        Alert.alert('복사했어요');
      }}
      delayLongPress={350}
      style={[styles.bubble, wide && styles.wideBubble, mine ? [styles.mine, { backgroundColor: theme.accent }] : [styles.theirs, { backgroundColor: theme.backgroundElement }]]}>
      {mine ? <ThemedText selectable style={{ color: '#fff' }}>{item.text}</ThemedText> : <RichText text={item.text} color={theme.text} />}
    </Pressable>
  );
}, (a, b) => sameRow(a.item, b.item));

const styles = StyleSheet.create({
  bubble: { maxWidth: '86%', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, borderRadius: 18 },
  wideBubble: { width: '92%', maxWidth: '92%' },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 6 },
  toolChip: { alignSelf: 'flex-start', maxWidth: '92%', borderRadius: 12, paddingHorizontal: Spacing.two + 2, paddingVertical: Spacing.one + 1 },
  linkBtn: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 16, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});
