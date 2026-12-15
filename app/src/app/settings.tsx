import { useEffect, useState } from 'react';
import { Alert, AppState, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { saveHistory } from '@/agent/chatStore';
import { createClient } from '@/agent/agent';
import { dbBaseUrl, isDatabricksHost, scrub, type Provider } from '@/agent/connPure';
import { inTokens, line as usageLine, type UsageStats } from '@/agent/usagePure';
import { clearUsage, loadUsage, subscribeUsage, todayKey } from '@/core/usage';
import { Button, Field, Section } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { clearMemories, forgetMemories, loadMemories } from '@/agent/memory';
import type { Memory } from '@/agent/memoryPure';
import { applyBriefing } from '@/core/briefing';
import { getPolicy, getSensitivity, openFullScreenSettings, savePolicy, setSensitivity, type Sensitivity, openOverlaySettings, isWakeEnabled, setWakeEnabled, wakeDiag, wakeSupported, WAKE_PHRASE, type WakeDiag } from '@/wakeword/control';
import { WakeTest } from '@/components/wake-test';
import { ago } from '@/integrations/statusPure';
import { DEFAULT_POLICY, hourLabel, type WakePolicy } from '@/wakeword/policyPure';
import { getVoiceSettings, setVoiceSetting, type VoiceSettings } from '@/voice/settings';
import { GOOGLE_CLIENT_ID, clearGoogle, getGoogleEmail, isGoogleConnected } from '@/integrations/google/auth';
import { useGoogleLogin } from '@/integrations/google/useGoogleLogin';
import {
  DEFAULT_MODEL,
  clearApiKey,
  clearDbToken,
  getApiKey,
  getConnection,
  getDbHost,
  getDbToken,
  getProvider,
  setDbHost,
  setDbToken,
  setProvider,
  getBriefing,
  getModel,
  setApiKey,
  setBriefing,
  setModel,
  getLightModel,
  setLightModel,
  getBriefReply,
  setBriefReply,
  getWebSearch,
  setWebSearch,
} from '@/core/settings';

const clamp = (v: string, max: number) => Math.min(max, Math.max(0, parseInt(v, 10) || 0));

export default function SettingsScreen() {
  const [hasKey, setHasKey] = useState(false);
  const [key, setKey] = useState('');
  const [model, setModelText] = useState(DEFAULT_MODEL);
  const [lightModel, setLightModelText] = useState('');
  const [brEnabled, setBrEnabled] = useState(false);
  const [hour, setHour] = useState('8');
  const [minute, setMinute] = useState('0');
  const [gConnected, setGConnected] = useState(false);
  const [gEmail, setGEmail] = useState<string | null>(null);
  const [brief, setBrief] = useState(true);
  const [web, setWeb] = useState(true);
  const [voice, setVoice] = useState<VoiceSettings>({ tts: true, relisten: false, openListen: false });
  const [mems, setMems] = useState<Memory[]>([]);
  const [wake, setWake] = useState(false);
  const [policy, setPolicy] = useState<WakePolicy>(DEFAULT_POLICY);
  const [sens, setSens] = useState<Sensitivity>('mid');
  const changePolicy = (patch: Partial<WakePolicy>) => {
    const next = { ...policy, ...patch };
    setPolicy(next);
    savePolicy(next).then(() => setDiag(wakeDiag()));
  };
  const stepHour = (key: 'quietStart' | 'quietEnd', d: number) => changePolicy({ [key]: (((policy[key] / 60 + d + 24) % 24) * 60) });
  const [diag, setDiag] = useState<WakeDiag | null>(() => wakeDiag());
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [provider, setProviderState] = useState<Provider>('anthropic');
  const [dbHost, setDbHostText] = useState('');
  const [dbTok, setDbTok] = useState('');
  const [hasDbTok, setHasDbTok] = useState(false);
  const [testMsg, setTestMsg] = useState('');
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    (async () => {
      setProviderState(await getProvider());
      setDbHostText(await getDbHost());
      setHasDbTok(!!(await getDbToken()));
    })();
  }, []);
  const pickProvider = async (p: Provider) => { setProviderState(p); await setProvider(p); setTestMsg(''); };
  const saveDb = async () => {
    if (!dbBaseUrl(dbHost)) { Alert.alert('주소를 확인해 주세요', '예: adb-1234567890123456.7.azuredatabricks.net'); return; }
    const commit = async () => {
      await setDbHost(dbHost);
      if (dbTok.trim()) { await setDbToken(dbTok); setDbTok(''); setHasDbTok(true); }
      Alert.alert('저장됨', '주소는 앱 설정에, 토큰은 기기 보안 저장소에 저장했어요.');
    };
    // 주소를 잘못 입력하면 토큰이 엉뚱한 곳으로 가므로, 알려진 Databricks 도메인이 아니면 확인을 받는다
    if (!isDatabricksHost(dbHost)) {
      Alert.alert(
        'Databricks 주소가 아니에요',
        `${dbBaseUrl(dbHost) ? new URL(dbBaseUrl(dbHost) as string).host : dbHost} 로 요청과 토큰이 전송돼요. 주소가 맞는지 확인해 주세요.`,
        [{ text: '취소', style: 'cancel' }, { text: '그래도 저장', style: 'destructive', onPress: () => { void commit(); } }],
      );
      return;
    }
    await commit();
  };
  const testConn = async () => {
    setTesting(true); setTestMsg('');
    try {
      const conn = await getConnection();
      if (!conn) { setTestMsg('먼저 연결 정보를 저장해 주세요.'); return; }
      const m = await createClient(conn).messages.create({ model: await getModel(), max_tokens: 16, messages: [{ role: 'user', content: '안녕' }] });
      setTestMsg(`✅ 연결됐어요. 모델 응답을 받았어요 (입력 ${m.usage.input_tokens} · 출력 ${m.usage.output_tokens} 토큰).`);
    } catch (e) {
      setTestMsg(`❌ ${scrub(e instanceof Error ? e.message : String(e))}`);
    } finally { setTesting(false); }
  };
  useEffect(() => {
    void loadUsage().then(setUsage);
    return subscribeUsage(setUsage);
  }, []);
  useEffect(() => {
    isWakeEnabled().then(setWake);
    loadMemories().then(setMems);
    getWebSearch().then(setWeb);
    getPolicy().then(setPolicy);
    getSensitivity().then(setSens);
    // 권한 설정 화면에서 돌아오면 상태를 다시 읽는다
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setDiag(wakeDiag());
    });
    return () => sub.remove();
  }, []);
  const googleLogin = useGoogleLogin();

  useEffect(() => {
    getBriefReply().then(setBrief);
    getVoiceSettings().then(setVoice);
  }, []);

  useEffect(() => {
    (async () => {
      setHasKey(!!(await getApiKey()));
      setModelText(await getModel());
      setLightModelText(await getLightModel());
      const b = await getBriefing();
      setBrEnabled(b.enabled);
      setHour(String(b.hour));
      setMinute(String(b.minute));
      setGConnected(await isGoogleConnected());
      setGEmail(await getGoogleEmail());
    })();
  }, []);

  const saveKey = async () => {
    if (!key.trim()) return;
    await setApiKey(key);
    setKey('');
    setHasKey(true);
    Alert.alert('저장됨', 'API 키를 기기 보안 저장소에 저장했어요.');
  };

  const connectGoogle = async () => {
    try {
      const r = await googleLogin();
      if (r) {
        setGConnected(true);
        setGEmail(r.email ?? null);
      }
    } catch (e) {
      Alert.alert('구글 연결 실패', e instanceof Error ? e.message : String(e));
    }
  };

  const saveBriefing = async (enabled: boolean) => {
    const b = { enabled, hour: clamp(hour, 23), minute: clamp(minute, 59) };
    const r = await applyBriefing(b);
    if (!r.ok) {
      setBrEnabled(false);
      await setBriefing({ ...b, enabled: false });
      Alert.alert('브리핑을 켤 수 없어요', r.reason);
      return;
    }
    setBrEnabled(enabled);
    setHour(String(b.hour));
    setMinute(String(b.minute));
    await setBriefing(b);
  };

  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle" style={styles.title}>설정</ThemedText>

          <Section collapsible defaultOpen={false}
            title="연결 방식 (Anthropic / Databricks)"
            hint="기본은 아래 Claude API 키예요. 회사 Databricks AI Gateway 를 쓰려면 Databricks 를 고르고 작업공간 주소와 토큰을 입력하세요. 토큰은 기기 보안 저장소에만 저장돼요."
          >
            <View style={{ gap: Spacing.two }}>
              <Button title={`${provider === 'anthropic' ? '✔ ' : ''}Anthropic API 키`} kind={provider === 'anthropic' ? 'primary' : 'soft'} onPress={() => { void pickProvider('anthropic'); }} />
              <Button title={`${provider === 'databricks' ? '✔ ' : ''}Databricks AI Gateway`} kind={provider === 'databricks' ? 'primary' : 'soft'} onPress={() => { void pickProvider('databricks'); }} />
              {provider === 'databricks' ? (
                <View style={{ gap: Spacing.two }}>
                  <ThemedText type="smallBold">작업공간 주소</ThemedText>
                  <Field placeholder="adb-…azuredatabricks.net 또는 …cloud.databricks.com" value={dbHost} onChangeText={setDbHostText} autoCapitalize="none" />
                  <ThemedText type="smallBold">{`토큰${hasDbTok ? ' (저장됨 — 새로 입력하면 교체)' : ''}`}</ThemedText>
                  <Field placeholder="dapi…" value={dbTok} onChangeText={setDbTok} secureTextEntry autoCapitalize="none" />
                  <ThemedText type="small" themeColor="textSecondary">모델 칸(아래)에는 Databricks 의 모델 이름을 넣어요. 예: system.ai.claude-sonnet-5-5 (작업공간에서 쓰는 정확한 이름은 Databricks 에서 확인). 호출 경로: 주소/ai-gateway/anthropic</ThemedText>
                  <Button title="저장" disabled={!dbHost.trim()} onPress={() => { void saveDb(); }} />
                  {hasDbTok ? <Button title="토큰 삭제" kind="danger" onPress={async () => { await clearDbToken(); setHasDbTok(false); }} /> : null}
                  <Button title={testing ? '확인 중…' : '연결 테스트'} kind="soft" disabled={testing} onPress={() => { void testConn(); }} />
                  {testMsg ? <ThemedText type="small">{testMsg}</ThemedText> : null}
                </View>
              ) : null}
            </View>
          </Section>

          <Section title="Claude API 키" hint={`${hasKey ? '저장되어 있어요. 새 키를 입력하면 교체됩니다.' : '아직 없어요.'} 키는 이 기기의 보안 저장소에만 보관됩니다.`}>
            <Field placeholder="sk-ant-…" value={key} onChangeText={setKey} secureTextEntry />
            <Button title="키 저장" disabled={!key.trim()} onPress={saveKey} />
            {hasKey && (
              <Button
                title="키 삭제"
                kind="danger"
                onPress={async () => {
                  await clearApiKey();
                  setHasKey(false);
                }}
              />
            )}
            <ThemedText type="smallBold">모델</ThemedText>
            <Field value={model} onChangeText={setModelText} onEndEditing={() => setModel(model)} />
            <ThemedText type="smallBold">가벼운 모델 (선택)</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">비워 두면 쓰지 않아요. 모델 이름을 적으면 새 대화의 짧은 한 앱 요청(예: 점심 9천원, 오늘 일정)만 이 모델로 처리해 토큰을 아껴요. 이어지는 대화·사진·긴 요청은 위 모델을 그대로 써요.</ThemedText>
            <Field value={lightModel} onChangeText={setLightModelText} onEndEditing={() => setLightModel(lightModel)} placeholder="예: claude-haiku-5-5" />
          </Section>

          <Section collapsible defaultOpen={false}
            title="사용량 (토큰)"
            hint="비서와 대화할 때 모델이 읽고 쓴 양이에요. 요금은 모델과 계정 요금제에 따라 달라서 정확한 금액은 Anthropic 콘솔에서 확인해 주세요."
          >
            {usage && usage.total.calls > 0 ? (
              <View style={{ gap: Spacing.one }}>
                <ThemedText type="small">{`이번 대화: ${usageLine(usage.chat)}`}</ThemedText>
                <ThemedText type="small">{`오늘: ${usage.days[todayKey()] ? usageLine(usage.days[todayKey()]) : '아직 없어요'}`}</ThemedText>
                <ThemedText type="small">{`${usage.since} 이후 전체: ${usageLine(usage.total)} (${usage.total.calls}회 호출)`}</ThemedText>
                {usage.total.cacheRead > 0 ? <ThemedText type="small" themeColor="textSecondary">{`입력 중 ${Math.round((usage.total.cacheRead / Math.max(1, inTokens(usage.total))) * 100)}%는 캐시로 읽어 싸게 처리됐어요.`}</ThemedText> : null}
                <Button title="사용량 기록 지우기" onPress={() => Alert.alert('사용량 기록을 지울까요?', '대화 내용은 지워지지 않아요.', [{ text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: () => { void clearUsage(); } }])} />
              </View>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">아직 기록이 없어요. 대화하면 쌓여요.</ThemedText>
            )}
          </Section>

          <Section collapsible defaultOpen={false}
            title="연동 앱 정보 읽기"
            hint={`'이번 달 미납', '이번 주 일정'처럼 물으면 LeaseLog·캘린더 앱의 정보를 읽어 와요. 읽은 내용은 답변을 만들기 위해 Claude(Anthropic)로 전송돼요. LeaseLog 는 전화번호·주민번호·계좌·메모를 보내지 않고, 캘린더 앱은 일정 메모·참석자를 보내지 않아요. 읽기만 하며 데이터를 바꾸지 않아요. (LeaseLog 1.7.0 이상 필요)`}
          >
            <ThemedText type="small" themeColor="textSecondary">
              비서가 한 일은 「기록」 탭에서 확인할 수 있어요.
            </ThemedText>
          </Section>

          <Section collapsible defaultOpen={false}
            title="구글 캘린더 (선택)"
            hint={
              gConnected
                ? `연결됨${gEmail ? ` · ${gEmail}` : ''}. 계약 만기를 구글 캘린더에 자동 등록할 때만 쓰여요. (일정 추가·수정·삭제는 연결 없이 캘린더 앱에 바로 반영돼요.)`
                : GOOGLE_CLIENT_ID
                  ? '꼭 필요하지 않아요. 일정 추가·수정·삭제는 캘린더 앱(이미 구글과 연결됨)에 바로 반영돼요. 계약 만기를 구글 캘린더에 자동 등록하려는 경우에만 연결하세요.'
                  : '구글 클라이언트 ID가 설정되지 않았어요. docs/google-calendar-setup.md 를 참고하세요.'
            }
          >
            {gConnected ? (
              <Button
                title="연결 해제"
                kind="soft"
                onPress={async () => {
                  await clearGoogle();
                  setGConnected(false);
                  setGEmail(null);
                }}
              />
            ) : (
              <Button title="구글 계정 연결" disabled={!GOOGLE_CLIENT_ID} onPress={connectGoogle} />
            )}
          </Section>

          <Section collapsible defaultOpen={false} title="기억" hint={'"기억해 줘"라고 말하면 비서가 알아 두고 다음 대화부터 반영해요. 비밀번호·카드번호 같은 민감한 정보는 저장하지 않아요. 여기서 보고 지울 수 있어요.'}>
            {mems.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">{'아직 기억하는 게 없어요. 예: "내 차는 아반떼야, 기억해 줘"'}</ThemedText>
            ) : (
              mems.map((m) => (
                <View key={m.id} style={styles.row}>
                  <ThemedText style={styles.flex}>{m.text}</ThemedText>
                  <Button
                    title="지우기"
                    onPress={async () => {
                      await forgetMemories({ id: m.id });
                      setMems(await loadMemories());
                    }}
                  />
                </View>
              ))
            )}
            {mems.length > 0 ? (
              <Button
                title="모두 지우기"
                onPress={() =>
                  Alert.alert('기억을 모두 지울까요?', `${mems.length}개를 지워요.`, [
                    { text: '취소', style: 'cancel' },
                    {
                      text: '지우기',
                      style: 'destructive',
                      onPress: async () => {
                        await clearMemories();
                        setMems([]);
                      },
                    },
                  ])
                }
              />
            ) : null}
          </Section>

          <Section collapsible defaultOpen={false}
            title="인터넷 검색"
            hint="날씨·뉴스·환율·영업시간처럼 최신 정보가 필요한 질문에만 검색해서 답해요. 검색 1회당 약 14원(Claude API 요금)이 들고, 검색어에는 일정·가계부 같은 개인 내용을 넣지 않아요. 계정에서 검색이 꺼져 있으면 자동으로 검색 없이 답해요."
          >
            <View style={styles.row}>
              <ThemedText style={styles.flex}>최신 정보는 인터넷에서 찾기</ThemedText>
              <Switch
                value={web}
                onValueChange={async (v) => {
                  setWeb(v);
                  await setWebSearch(v);
                }}
              />
            </View>
          </Section>

          <Section collapsible defaultOpen={false} title="답변 길이" hint={`켜면 핵심만 한두 문장으로 짧게 답하고, 더 필요하면 자세히 알려 달라고 말하면 길게 답해요.`}>
            <View style={styles.row}>
              <ThemedText style={styles.flex}>간략하게 답하기</ThemedText>
              <Switch
                value={brief}
                onValueChange={async (v) => {
                  setBrief(v);
                  await setBriefReply(v);
                }}
              />
            </View>
          </Section>

          <Section
            title="음성 호출"
            hint={`채팅의 마이크 버튼, 빠른 설정 타일, 기본 어시스턴트 호출로 말하면 비서가 듣고 답해요. 음성 인식은 기기의 구글 음성 서비스를 써서 API 비용이 들지 않아요.`}
          >
            {([
              ['tts', '답변을 음성으로 읽어 주기'],
              ['relisten', '답변 후 이어서 듣기 (대화 모드)'],
              ['openListen', '앱을 열면 바로 듣기'],
            ] as const).map(([key, label]) => (
              <View key={key} style={styles.row}>
                <ThemedText style={styles.flex}>{label}</ThemedText>
                <Switch
                  value={voice[key]}
                  onValueChange={async (v) => {
                    setVoice((cur) => ({ ...cur, [key]: v }));
                    await setVoiceSetting(key, v);
                  }}
                />
              </View>
            ))}
            <ThemedText type="small" themeColor="textSecondary">
              {`• 홈/전원 버튼을 길게 눌러 부르기: 휴대폰 설정 → 앱 → 기본 앱 선택 → 디지털 어시스턴트 앱에서 "hwet-assistant"를 고르세요 (기종마다 메뉴 이름이 조금 달라요).\n• 알림창을 내려 편집(연필) → "비서에게 말하기" 타일을 끌어 넣으면 한 번에 들어요.\n• 빅스비·구글 어시스턴트로 "비서 열어줘"라고 하면 앱이 열리는데, 위의 "앱을 열면 바로 듣기"를 켜 두면 바로 듣기 시작해요.`}
            </ThemedText>
          </Section>

          <Section collapsible
            title={`호출어 (${WAKE_PHRASE})`}
            hint={`켜 두면 "${WAKE_PHRASE}"라고 부를 때 비서가 열리고 바로 듣기 시작해요. 그다음 요청은 한국어로 말하면 돼요. 호출어는 기기 안의 작은 모델이 듣기만 하고 소리를 저장하거나 보내지 않아요.`}
          >
            <View style={styles.row}>
              <ThemedText style={styles.flex}>{`"${WAKE_PHRASE}"로 부르기`}</ThemedText>
              <Switch
                value={wake}
                disabled={!wakeSupported()}
                onValueChange={async (v) => {
                  const ok = await setWakeEnabled(v);
                  if (!ok) {
                    Alert.alert('호출어를 켜지 못했어요', '마이크 권한을 허용했는지 확인해 주세요.');
                    return;
                  }
                  setWake(v);
                  setDiag(wakeDiag());
                }}
              />
            </View>
            {wake && diag && (!diag.overlay || !diag.fullScreen) ? (
              <View style={{ gap: Spacing.two }}>
                <ThemedText type="small" themeColor="textSecondary">
                  {'잠금화면이나 꺼진 화면에서 부르면 화면이 켜지고 비서가 바로 뜨게 하려면 아래 두 가지를 허용해 주세요. 허용하지 않으면 답이 준비된 알림만 떠요.'}
                </ThemedText>
                {!diag.overlay ? <Button title={'"다른 앱 위에 표시" 허용하러 가기'} onPress={openOverlaySettings} /> : null}
                {!diag.fullScreen ? <Button title={'"전체 화면 알림" 허용하러 가기'} onPress={openFullScreenSettings} /> : null}
              </View>
            ) : null}
            <ThemedText type="small" themeColor="textSecondary">
              {'호출 민감도: 잘 안 깨어나면 "높음", 엉뚱할 때 켜지면 "낮음"으로 바꿔 보세요.'}
            </ThemedText>
            <View style={styles.row}>
              {([['low', '낮음'], ['mid', '보통'], ['high', '높음']] as const).map(([k, label]) => (
                <Button
                  key={k}
                  title={sens === k ? `● ${label}` : label}
                  disabled={!wakeSupported()}
                  onPress={() => {
                    setSens(k);
                    setSensitivity(k);
                  }}
                />
              ))}
            </View>
            <View style={styles.row}>
              <ThemedText style={styles.flex}>충전 중에만 듣기 (배터리 절약)</ThemedText>
              <Switch value={policy.chargingOnly} disabled={!wakeSupported()} onValueChange={(v) => changePolicy({ chargingOnly: v })} />
            </View>
            <View style={styles.row}>
              <ThemedText style={styles.flex}>쉬는 시간 두기</ThemedText>
              <Switch value={policy.quiet} disabled={!wakeSupported()} onValueChange={(v) => changePolicy({ quiet: v })} />
            </View>
            {policy.quiet ? (
              <View style={{ gap: Spacing.two }}>
                {(['quietStart', 'quietEnd'] as const).map((k) => (
                  <View key={k} style={styles.row}>
                    <ThemedText style={styles.flex}>{`${k === 'quietStart' ? '쉬기 시작' : '다시 듣기'}: ${hourLabel(policy[k])}`}</ThemedText>
                    <Button title="−1시간" onPress={() => stepHour(k, -1)} />
                    <Button title="+1시간" onPress={() => stepHour(k, 1)} />
                  </View>
                ))}
              </View>
            ) : null}
            {wakeSupported() ? <WakeTest enabled={wake} /> : null}
            {wake && diag ? (
              <ThemedText type="small" themeColor="textSecondary">
                {`상태: ${diag.running ? (diag.listening ? '듣는 중' : '쉬는 중') : '꺼져 있음 (앱을 한 번 열면 다시 켜져요)'} · 마지막 감지: ${diag.lastHeard ? ago(diag.lastHeard) : '아직 없음'}`}
              </ThemedText>
            ) : null}
            <ThemedText type="small" themeColor="textSecondary">
              {wakeSupported()
                ? '• 켜 두는 동안 상태바에 "대기 중" 알림이 떠요 (안드로이드 규칙). 배터리를 더 쓸 수 있어요.\n• 화면이 꺼져 있거나 다른 앱을 쓰는 중이면 화면이 바로 안 뜰 수 있어요. 그땐 "듣고 있어요" 알림을 눌러 주세요.\n• 잘 못 알아듣거나 엉뚱할 때 켜지면 알려 주세요.'
                : '• 이 빌드에서는 호출어를 쓸 수 없어요 (네이티브 라이브러리 없음).'}
            </ThemedText>
          </Section>

          <Section collapsible defaultOpen={false} title="자동화" hint="요약 알림·놓친 복약·만기 일정·새 버전 알림은 아래쪽 '자동화' 탭으로 옮겼어요.">
            <ThemedText type="small" themeColor="textSecondary">하단 탭의 「자동화」에서 켜고 끌 수 있어요.</ThemedText>
          </Section>

          <Section collapsible defaultOpen={false} title="아침 브리핑 (선택)" hint="켜면 매일 정한 시각에 알림이 오고, 알림을 누르면 비서가 오늘 할 일과 메모를 정리해 줘요.">
            <View style={styles.row}>
              <ThemedText style={styles.flex}>브리핑 알림 받기</ThemedText>
              <Switch value={brEnabled} onValueChange={saveBriefing} />
            </View>
            <View style={styles.row}>
              <Field style={styles.time} value={hour} onChangeText={setHour} keyboardType="number-pad" maxLength={2} />
              <ThemedText>시</ThemedText>
              <Field style={styles.time} value={minute} onChangeText={setMinute} keyboardType="number-pad" maxLength={2} />
              <ThemedText>분</ThemedText>
              <View style={styles.flex} />
              {brEnabled && <Button title="시각 적용" kind="soft" onPress={() => saveBriefing(true)} />}
            </View>
          </Section>

          <Section title="대화">
            <Button
              title="대화 기록 지우기"
              kind="danger"
              onPress={() =>
                Alert.alert('대화 기록을 지울까요?', '할 일·메모와 활동 기록 탭의 기록은 지워지지 않아요.', [
                  { text: '취소', style: 'cancel' },
                  { text: '지우기', style: 'destructive', onPress: () => saveHistory([]) },
                ])
              }
            />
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
