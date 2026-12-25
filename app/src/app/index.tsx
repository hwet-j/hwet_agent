import type Anthropic from '@anthropic-ai/sdk';
import * as Notifications from 'expo-notifications';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useIncomingShare } from 'expo-sharing';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { runTurn, trimHistory, type History } from '@/agent/agent';
import { scrub } from '@/agent/connPure';
import { loadHistory, saveHistory } from '@/agent/chatStore';
import { line as usageLine } from '@/agent/usagePure';
import { loadUsage, recordUsage, resetChatUsage, subscribeUsage } from '@/core/usage';
import { builtinTools } from '@/builtin/tools';
import { RichText } from '@/components/rich-text';
import { needsWide } from '@/components/richTextPure';
import { VoiceOverlay } from '@/components/voice-overlay';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { logActivity } from '@/core/activity';
import { attachFromUri, pickPhoto, takePhoto, type Attachment } from '@/core/image';
import { sharedDraft } from '@/core/sharePure';
import { takeSaid } from '@/wakeword/control';
import { getVoiceSettings, type VoiceSettings } from '@/voice/settings';
import { BRIEFING_PROMPT } from '@/core/briefing';
import { RELEASES_PAGE } from '@/automation/update';
import { getConnection, getBriefReply, getModel, getLightModel, getWebSearch } from '@/core/settings';
import { loadConnectorTools } from '@/connectors/registry';
import { integrationTools } from '@/integrations';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { askConfirm, openAppLink, QUICK, SUGGESTIONS, toItems, type Item } from '@/screens/chatSupport';

export default function ChatScreen() {
  const theme = useTheme();
  const [history, setHistory] = useState<History>([]);
  const [chatUsage, setChatUsage] = useState('');
  useEffect(() => {
    const show = (s: { chat: Parameters<typeof usageLine>[0] }) => setChatUsage(s.chat.calls > 0 ? usageLine(s.chat) : '');
    void loadUsage().then(show);
    return subscribeUsage(show);
  }, []);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const [lastText, setLastText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const attachRef = useRef<Attachment[]>([]);
  // 다른 앱에서 공유한 글·사진은 입력창에 올리기만 하고 보내지 않는다(내용 확인 후 사용자가 보냄)
  const { resolvedSharedPayloads, clearSharedPayloads } = useIncomingShare();
  useEffect(() => {
    if (resolvedSharedPayloads.length === 0) return;
    const d = sharedDraft(resolvedSharedPayloads);
    clearSharedPayloads();
    (async () => {
      await Promise.resolve(); // 입력창 갱신은 effect 본문 밖에서
      if (d.text) setInput((prev) => (prev ? `${prev}\n${d.text}` : d.text));
      for (const uri of d.images) {
        try {
          const a = await attachFromUri(uri);
          attachRef.current = [...attachRef.current, a].slice(0, 3);
          setAttachments(attachRef.current);
        } catch {
          Alert.alert('공유한 사진을 읽지 못했어요');
        }
      }
    })();
  }, [resolvedSharedPayloads, clearSharedPayloads]);
  const { q, listen, say } = useLocalSearchParams<{ q?: string; listen?: string; say?: string }>();
  const [voiceOpen, setVoiceOpen] = useState(false);
  /** 호출어로 받은 답을 읽은 뒤 이어서 듣는 중 (조용하면 자동으로 닫힘) */
  const [followUp, setFollowUp] = useState(false);
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>({ tts: true, relisten: false, openListen: false });
  const historyRef = useRef<History>([]);
  const busyRef = useRef(false);
  const handledNotification = useRef<string | null>(null);
  const lastResponse = Notifications.useLastNotificationResponse();

  // 탭으로 돌아올 때마다 저장된 대화를 다시 읽는다 (설정에서 기록을 지운 경우 반영). 진행 중에는 건드리지 않는다.
  useFocusEffect(
    useCallback(() => {
      getConnection().then((c) => setHasKey(!!c));
      getVoiceSettings().then(setVoiceSettings).catch(() => {}); // 설정 탭에서 바꾼 음성 설정을 바로 반영
      if (busyRef.current) return;
      loadHistory().then((h) => {
        historyRef.current = h;
        setHistory(h);
      });
    }, []),
  );

  // 연동 앱 탭의 예시 문구를 누르면 입력창에 채워 준다
  useEffect(() => {
    if (typeof q === 'string' && q) {
      queueMicrotask(() => setInput(q));
      router.setParams({ q: '' });
    }
  }, [q]);

  // 음성 호출: 링크(hwetassistant://?listen=1, 어시스턴트 호출·빠른 설정 타일)나 "앱을 열면 바로 듣기" 설정이면 음성 화면을 연다
  useEffect(() => {
    if (listen === '1') {
      queueMicrotask(() => setVoiceOpen(true));
      router.setParams({ listen: '' });
    }
  }, [listen]);
  useEffect(() => {
    getVoiceSettings().then((v) => { if (v.openListen) setVoiceOpen(true); }).catch(() => {});
  }, []);

  const attach = () =>
    Alert.alert('사진 첨부', '영수증 같은 사진을 보내면 비서가 읽어서 처리해요.', [
      { text: '촬영', onPress: () => add(takePhoto) },
      { text: '앨범에서 선택', onPress: () => add(pickPhoto) },
      { text: '취소', style: 'cancel' },
    ]);
  const add = async (fn: () => Promise<Attachment | null>) => {
    try {
      const a = await fn();
      if (a) {
        attachRef.current = [...attachRef.current, a].slice(0, 3);
        setAttachments(attachRef.current);
      }
    } catch (e) {
      Alert.alert('사진을 가져오지 못했어요', e instanceof Error ? e.message : String(e));
    }
  };

  const send = useCallback(async (text: string, onText?: (delta: string) => void): Promise<string | null> => {
    let answer: string | null = null;
    const imgs = attachRef.current;
    const userText = text.trim() || (imgs.length ? '이 영수증 읽어서 기록해줘' : '');
    if (!userText || busyRef.current) return null;
    busyRef.current = true; // 연결 확인을 기다리는 사이 두 번 눌러도 한 번만 보낸다
    setError(null);
    const conn = await getConnection().catch(() => null);
    if (!conn) {
      busyRef.current = false;
      setError('설정 탭에서 연결(Claude API 키 또는 Databricks)을 먼저 입력해 주세요.');
      return null;
    }
    // 날짜가 바뀌었거나 오래 지난 대화는 이어 가지 않는다 (이전 요청과 상관없는 새 요청)
    if ((await loadHistory().catch(() => historyRef.current)).length === 0 && historyRef.current.length > 0) {
      historyRef.current = [];
      setHistory([]);
    }
    setLastText(userText);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setInput('');
    attachRef.current = [];
    setAttachments([]);
    try {
      const tools = [...builtinTools, ...(await integrationTools()), ...(await loadConnectorTools())];
      const final = await runTurn({
        conn,
        model: await getModel(),
        lightModel: await getLightModel(),
        brief: await getBriefReply(),
        history: trimHistory(historyRef.current),
        userText,
        images: imgs,
        signal: ctrl.signal,
        onText,
        webSearch: await getWebSearch(),
        tools,
        confirm: askConfirm,
        onActivity: (a) => {
          void logActivity({
            tool: a.tool, label: a.label, summary: a.summary, kind: a.kind, status: a.status,
            user_text: a.userText, input: a.input, result: a.result,
          });
        },
        onUsage: (u) => { void recordUsage(u); },
        onUpdate: (h) => {
          historyRef.current = h;
          setHistory(h);
        },
      });
      await saveHistory(final);
      // 음성 모드에서 읽어 줄 최종 답변: 마지막 비서 메시지의 텍스트
      const lastA = [...final].reverse().find((m) => m.role === 'assistant');
      if (lastA) {
        answer = typeof lastA.content === 'string' ? lastA.content : (lastA.content as Anthropic.ContentBlockParam[]).filter((b): b is Anthropic.TextBlockParam => b.type === 'text').map((b) => b.text).join('\n');
      }
    } catch (e) {
      // 실패해도 지금까지의 대화는 보존하되, 끝이 tool_use 로 끊긴 불완전 상태는 저장하지 않는다.
      const msg = e instanceof Error ? e.message : String(e);
      if (ctrl.signal.aborted) {
        // 사용자가 중단: 진행 중이던 대화는 저장된 상태로 되돌린다
        historyRef.current = trimHistory(await loadHistory());
        setHistory(historyRef.current);
        setError('중단했어요.');
      } else if (/thinking/i.test(msg) && /signature|different conversation/i.test(msg)) {
        // 예전 버전이 저장한 대화 기록과 맞지 않는 경우: 기록을 비우고 다시 시도하도록 안내
        await saveHistory([]);
        historyRef.current = [];
        setHistory([]);
        setError('이전 대화 기록과 호환되지 않아 기록을 정리했어요. 같은 말을 한 번 더 보내 주세요.');
      } else {
        setError(scrub(msg));
        historyRef.current = trimHistory(await loadHistory());
        setHistory(historyRef.current);
      }
    } finally {
      abortRef.current = null;
      busyRef.current = false;
      setBusy(false);
    }
    return answer;
  }, []);

  // 아침 브리핑 알림을 눌러 앱을 연 경우 브리핑을 생성한다.
  useEffect(() => {
    if (!lastResponse) return;
    const id = lastResponse.notification.request.identifier + lastResponse.notification.date;
    if (handledNotification.current === id) return;
    if (lastResponse.notification.request.content.data?.type === 'briefing') {
      handledNotification.current = id;
      queueMicrotask(() => send(BRIEFING_PROMPT));
    }
    // 새 버전 알림을 누르면 받는 곳(릴리스 페이지)을 연다. 주소는 코드에 고정된 값만 허용한다.
    if (lastResponse.notification.request.content.data?.type === 'update') {
      handledNotification.current = id;
      Linking.openURL(RELEASES_PAGE).catch(() => {});
    }
  }, [lastResponse, send]);

  // 음성으로 말한 것: 앞 요청이 아직 처리 중이면 끝날 때까지 기다렸다가 보낸다 (중간에 끊으면 저장이 반만 될 수 있다)
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });
  const submitVoice = useCallback(async (t: string, onText?: (delta: string) => void) => {
    for (let i = 0; i < 300 && busyRef.current; i++) await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 0)); // 끝난 상태가 화면에 반영된 뒤의 send 를 쓴다
    return sendRef.current(t, onText);
  }, []);

  // 호출어("Hey Puppet")로 듣고 온 말: 채팅이 아니라 음성 화면을 열어 바로 답하고 목소리로 읽어 준다
  const [wakeSay, setWakeSay] = useState('');
  const [wakeSeq, setWakeSeq] = useState(0);
  useEffect(() => {
    if (typeof say !== 'string' || !say) return;
    router.setParams({ say: '' });
    const text = takeSaid(); // 말은 앱 안에서만 꺼낸다. 이미 꺼냈거나 외부 링크로 열렸으면 빈 글자
    if (!text) return;
    queueMicrotask(() => {
      setWakeSay(text);
      setWakeSeq((n) => n + 1);
      setFollowUp(true);
      setVoiceOpen(true);
    });
  }, [say]);

  const items = useMemo(() => toItems(history), [history]);
  const listRef = useRef<FlatList<Item>>(null);
  const last = items[items.length - 1];
  // 비서가 일하는 중(마지막이 내 말이거나 도구 호출)이면 "생각 중" 표시
  const thinking = busy && (!last || last.kind === 'user' || last.kind === 'tool' || last.kind === 'link');

  const newChat = () =>
    Alert.alert('새 대화를 시작할까요?', '지금까지의 대화 내용이 지워져요. (활동 기록 탭의 기록은 남아요)', [
      { text: '취소', style: 'cancel' },
      {
        text: '새 대화',
        style: 'destructive',
        onPress: async () => {
          await saveHistory([]);
          void resetChatUsage();
          historyRef.current = [];
          setHistory([]);
          setError(null);
        },
      },
    ]);

  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <ThemedText type="subtitle" style={styles.title}>
              비서
            </ThemedText>
            {chatUsage ? <ThemedText type="small" themeColor="textSecondary">{`이번 대화 ${chatUsage}`}</ThemedText> : null}
          </View>
          {items.length > 0 && !busy && (
            <Pressable accessibilityRole="button" accessibilityLabel="새 대화" onPress={newChat} hitSlop={8}
              style={[styles.newChat, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="small">새 대화</ThemedText>
            </Pressable>
          )}
        </View>
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          <FlatList
            ref={listRef}
            style={styles.flex}
            data={items}
            keyExtractor={(i) => i.key}
            contentContainerStyle={styles.list}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                {!hasKey && (
                  <Pressable accessibilityRole="button" onPress={() => router.push('/settings')} style={[styles.onboard, { backgroundColor: theme.accentSoft }]}>
                    <ThemedText type="smallBold" style={{ color: theme.accent }}>
                      먼저 Claude API 키를 등록해 주세요 →
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      설정 탭에서 키를 저장하면 바로 대화할 수 있어요.
                    </ThemedText>
                  </Pressable>
                )}
                <ThemedText type="subtitle" style={styles.emptyTitle}>
                  무엇을 도와드릴까요?
                </ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.emptySub}>
                  일정·할 일·메모, 가계부(FlowLedger)·월세(LeaseLog)·캘린더 앱까지 말로 처리해요.
                </ThemedText>
                <View style={styles.chips}>
                  {SUGGESTIONS.map((q) => (
                    <Pressable key={q} accessibilityRole="button" onPress={() => send(q)} disabled={busy}
                      style={[styles.chip, { backgroundColor: theme.accentSoft }]}>
                      <ThemedText type="small" style={{ color: theme.accent }}>
                        {q}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              </View>
            }
            ListFooterComponent={
              thinking ? (
                <View style={[styles.bubble, styles.thinking, { backgroundColor: theme.backgroundElement }]}>
                  <ActivityIndicator size="small" color={theme.accent} />
                  <ThemedText type="small" themeColor="textSecondary">
                    생각 중…
                  </ThemedText>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => {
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
            }}
          />
          {error && (
            <View style={[styles.errorBar, { backgroundColor: theme.danger + '1A' }]}>
              <ThemedText type="small" style={[styles.flex, { color: theme.danger }]}>
                {error}
              </ThemedText>
              {lastText && !busy ? (
                <Pressable accessibilityRole="button" onPress={() => send(lastText)} hitSlop={8}>
                  <ThemedText type="smallBold" style={{ color: theme.danger }}>
                    다시 시도
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          )}
          {!busy && !input && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.quickScroll} contentContainerStyle={styles.quick}>
              {QUICK.map((qq) => (
                <Pressable key={qq} accessibilityRole="button" onPress={() => send(qq)} style={[styles.quickChip, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText type="small">{qq}</ThemedText>
                </Pressable>
              ))}
            </ScrollView>
          )}
          {attachments.length > 0 && (
            <View style={styles.thumbs}>
              {attachments.map((a, i) => (
                <Pressable key={a.uri} accessibilityLabel="첨부 사진 제거" onPress={() => { attachRef.current = attachRef.current.filter((_, j) => j !== i); setAttachments(attachRef.current); }}>
                  <Image source={{ uri: a.uri }} style={styles.thumb} />
                  <View style={[styles.thumbX, { backgroundColor: theme.text }]}>
                    <ThemedText style={{ color: theme.background, fontSize: 11, lineHeight: 14 }}>✕</ThemedText>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
          <View style={[styles.inputRow, { borderTopColor: theme.backgroundSelected }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="음성으로 말하기" disabled={busy} onPress={() => setVoiceOpen(true)} style={[styles.attach, { backgroundColor: theme.backgroundElement, opacity: busy ? 0.4 : 1 }]}>
              <ThemedText style={styles.attachIcon}>🎙</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="사진 첨부" disabled={busy} onPress={attach} style={[styles.attach, { backgroundColor: theme.backgroundElement, opacity: busy ? 0.4 : 1 }]}>
              <ThemedText style={styles.attachIcon}>📎</ThemedText>
            </Pressable>
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              placeholder="비서에게 말하기"
              placeholderTextColor={theme.textSecondary}
              value={input}
              onChangeText={setInput}
              multiline
              editable={!busy}
            />
            {busy ? (
              <Pressable accessibilityRole="button" accessibilityLabel="중단" onPress={() => abortRef.current?.abort()} style={[styles.send, { backgroundColor: theme.danger }]}>
                <View style={styles.stopIcon} />
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="보내기"
                disabled={!input.trim() && attachments.length === 0}
                onPress={() => send(input)}
                style={[styles.send, { backgroundColor: theme.accent, opacity: !input.trim() && attachments.length === 0 ? 0.4 : 1 }]}>
                <ThemedText style={styles.sendIcon}>↑</ThemedText>
              </Pressable>
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <VoiceOverlay visible={voiceOpen} closeOnSilence={followUp} autoText={wakeSay} autoSeq={wakeSeq} onClose={() => { setVoiceOpen(false); setFollowUp(false); setWakeSay(''); }} onSubmit={submitVoice} settings={wakeSay ? { ...voiceSettings, tts: true } : voiceSettings} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.one },
  title: { fontSize: 28, lineHeight: 36 },
  newChat: { borderRadius: 16, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 2 },
  list: { padding: Spacing.three, gap: Spacing.two, flexGrow: 1 },
  emptyBox: { marginTop: Spacing.five, gap: Spacing.two, alignItems: 'center' },
  emptyTitle: { textAlign: 'center' },
  emptySub: { textAlign: 'center', marginBottom: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.two },
  chip: { borderRadius: 18, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  bubble: { maxWidth: '86%', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, borderRadius: 18 },
  wideBubble: { width: '92%', maxWidth: '92%' },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 6 },
  thinking: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  toolChip: { alignSelf: 'flex-start', maxWidth: '92%', borderRadius: 12, paddingHorizontal: Spacing.two + 2, paddingVertical: Spacing.one + 1 },
  linkBtn: { alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 16, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  errorBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginHorizontal: Spacing.two, marginBottom: Spacing.one, padding: Spacing.two + 2, borderRadius: 12 },
  onboard: { alignSelf: 'stretch', borderRadius: 16, padding: Spacing.three, gap: 2, marginBottom: Spacing.three },
  // 가로 ScrollView 는 기본이 flexGrow:1 이라 그대로 두면 채팅 목록과 세로 공간을 나눠 가져 화면이 깨진다
  quickScroll: { flexGrow: 0, flexShrink: 0 },
  quick: { gap: Spacing.two, paddingHorizontal: Spacing.two, paddingBottom: Spacing.two },
  quickChip: { borderRadius: 16, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 3 },
  thumbs: { flexDirection: 'row', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  thumb: { width: 56, height: 56, borderRadius: 10 },
  thumbX: { position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  attach: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  attachIcon: { fontSize: 20, lineHeight: 24 },
  stopIcon: { width: 14, height: 14, borderRadius: 3, backgroundColor: '#fff' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two, padding: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, maxHeight: 120, borderRadius: 22, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, fontSize: 16 },
  send: { borderRadius: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sendIcon: { color: '#fff', fontSize: 22, lineHeight: 26, fontWeight: '700' },
});
