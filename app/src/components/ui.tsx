import React from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ThemedText } from './themed-text';

export function Field(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textSecondary}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      style={[styles.field, { color: theme.text, backgroundColor: theme.backgroundElement }, props.style]}
    />
  );
}

export type ButtonKind = 'primary' | 'soft' | 'danger';

export function Button({ title, onPress, disabled, kind = 'primary' }: { title: string; onPress: () => void; disabled?: boolean; kind?: ButtonKind }) {
  const theme = useTheme();
  const bg = kind === 'primary' ? theme.accent : kind === 'danger' ? 'transparent' : theme.accentSoft;
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? theme.danger : theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, { backgroundColor: bg, opacity: disabled ? 0.4 : 1 }]}>
      <ThemedText type="smallBold" style={{ color: fg, fontSize: 16 }}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

/** 설정 화면의 묶음 카드 */
export function Section({ title, hint, children, collapsible = false, defaultOpen = true }: { title: string; hint?: string; children: React.ReactNode; collapsible?: boolean; defaultOpen?: boolean }) {
  const theme = useTheme();
  const [open, setOpen] = React.useState(defaultOpen);
  const shown = !collapsible || open;
  const head = (
    <View style={styles.sectionHead}>
      <ThemedText type="smallBold" style={styles.flexFill}>
        {title}
      </ThemedText>
      {collapsible ? <ThemedText type="small" themeColor="textSecondary">{open ? '접기 ▲' : '펼치기 ▼'}</ThemedText> : null}
    </View>
  );
  return (
    <View style={[styles.section, { backgroundColor: theme.backgroundElement }]}>
      {collapsible ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${title} ${open ? '접기' : '펼치기'}`} onPress={() => setOpen((v) => !v)}>
          {head}
        </Pressable>
      ) : (
        head
      )}
      {shown && hint ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
      {shown ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: '#8884', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: 16 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flexFill: { flex: 1 },
  section: { borderRadius: 16, padding: Spacing.three, gap: Spacing.two + 2 },
  button: { borderRadius: 12, paddingVertical: Spacing.two + 2, alignItems: 'center' },
});
