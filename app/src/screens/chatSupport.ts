import type Anthropic from '@anthropic-ai/sdk';
import { Alert, Linking } from 'react-native';

import { LauncherNative } from '../../modules/launcher';
import type { History } from '@/agent/agent';
import { summarize } from '@/agent/activityPure';
import type { AgentTool, OpenLink } from '@/agent/tool';
import { builtinTools } from '@/builtin/tools';
import { allIntegrationTools } from '@/integrations';
import { buildCalendarShowLink } from '@/integrations/calendar/pure';
import { buildLeaselogLink } from '@/integrations/leaselog/pure';

/** 채팅 화면이 쓰는 목록 변환·앱 열기·승인 창 (화면 파일에서 분리) */
export type Item =
  | { key: string; kind: 'user' | 'assistant'; text: string }
  | { key: string; kind: 'tool'; tool: string; text: string; icon: string; failed: boolean }
  | { key: string; kind: 'link'; link: OpenLink };

export const META = new Map<string, AgentTool>([...builtinTools, ...allIntegrationTools()].map((t) => [t.name, t]));
export const QUICK = ['오늘 일정', '이번 달 지출', '오늘 약 먹었나?', '이번 달 미납', '남은 할 일', '오늘 한눈에'];
export const SUGGESTIONS = [
  '이번 주 일정 알려줘',
  '저번 달 월 수입 알려줘',
  '이번 달 미납 있어?',
  '내일 오후 3시 치과 약속 잡아줘',
  '남은 할 일 정리해줘',
  '점심 9천원 먹었어',
  '이번 달 어디에 돈 많이 썼어?',
];

/** 저장된 API 히스토리를 화면용 목록으로 바꾼다. tool_result 는 숨기되 실패 여부만 도구 칩에 반영한다. */
export function toItems(history: History): Item[] {
  const failed = new Set<string>();
  for (const m of history) {
    if (m.role !== 'user' || typeof m.content === 'string') continue;
    for (const b of m.content as Anthropic.ContentBlockParam[]) if (b.type === 'tool_result' && b.is_error) failed.add(b.tool_use_id);
  }
  const items: Item[] = [];
  history.forEach((m, i) => {
    if (typeof m.content === 'string') {
      items.push({ key: `${i}`, kind: m.role === 'user' ? 'user' : 'assistant', text: m.content });
      return;
    }
    if (m.role !== 'assistant') return;
    (m.content as Anthropic.ContentBlockParam[]).forEach((b, j) => {
      if (b.type === 'text' && b.text.trim()) items.push({ key: `${i}-${j}`, kind: 'assistant', text: b.text });
      if (b.type === 'server_tool_use') {
        const q = String(((b.input ?? {}) as { query?: unknown }).query ?? '').slice(0, 60);
        items.push({ key: `${i}-${j}`, kind: 'tool', tool: 'web_search', failed: false, text: `인터넷 검색: ${q}`, icon: '🌐' });
      }
      if (b.type === 'tool_use') {
        const t = META.get(b.name);
        const input = (b.input ?? {}) as Record<string, unknown>;
        const ok = !failed.has(b.id);
        items.push({
          key: `${i}-${j}`, kind: 'tool', tool: b.name, failed: !ok,
          text: t ? summarize(t, input) : b.name,
          icon: !t ? '•' : t.handoff ? '↗' : t.readOnly ? '🔎' : '✏️',
        });
        // 조회·화면 열기 도구는 해당 앱 화면을 여는 버튼을 붙인다 (성공했을 때만)
        const link = ok ? t?.openLink?.(input) : null;
        if (link) items.push({ key: `${i}-${j}-l`, kind: 'link', link });
      }
    });
  });
  return items;
}

export async function openAppLink(link: OpenLink) {
  const url =
    link.app === 'leaselog' ? buildLeaselogLink('show', link.input) : link.app === 'calendar' ? buildCalendarShowLink(link.date) : `${link.app}://${link.path}`;
  try {
    await Linking.openURL(url);
    return;
  } catch {
    /* 아래에서 앱 자체를 실행해 본다 */
  }
  // 화면 연결이 안 되는 경우(앱이 구버전이거나 해당 화면 주소를 모를 때)라도 앱은 열어 준다
  const pkg = { leaselog: 'com.rentmanager.app', calendar: 'com.hwetj.calendar', routinelog: 'com.hwetj.routinelog', flowledger: 'com.hwetj.flowledger' }[link.app];
  try {
    if (LauncherNative?.launchApp(pkg)) return;
  } catch {
    /* 아래 안내 */
  }
  Alert.alert('앱을 열 수 없어요', `${link.app === 'leaselog' ? 'LeaseLog' : link.app === 'calendar' ? '캘린더' : link.app === 'routinelog' ? 'RoutineLog' : 'FlowLedger'} 앱이 설치되어 있는지 확인해 주세요.`);
}

export async function askConfirm(tool: AgentTool, input: Record<string, unknown>): Promise<boolean> {
  // 도구가 사람이 읽는 설명(예: 삭제할 일정의 제목·시간)을 줄 수 있으면 그걸 보여 준다. 실패하면 입력 JSON.
  let detail: string | null = null;
  if (tool.preview) {
    try {
      detail = await tool.preview(input);
    } catch {
      detail = null;
    }
  }
  return new Promise((resolve) => {
    Alert.alert(
      `${tool.label} 실행할까요?`,
      `${(detail ?? JSON.stringify(input, null, 2)).slice(0, 760)}\n\n※ 이번 요청에서 같은 종류의 작업이 더 있으면 이 승인으로 모두 진행해요.`,
      [
        { text: '거부', style: 'cancel', onPress: () => resolve(false) },
        { text: '실행', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
