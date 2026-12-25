import type Anthropic from '@anthropic-ai/sdk';

export type History = Anthropic.MessageParam[];

const isThinking = (b: { type: string }) => b.type === 'thinking' || b.type === 'redacted_thinking';
/** 인터넷 검색(서버 도구)의 호출·결과 블록: 결과에 암호화된 본문이 길게 들어 있어 저장·재전송하지 않는다 */
const isServerTool = (b: { type: string }) => b.type === 'server_tool_use' || b.type === 'web_search_tool_result';

/**
 * 끝난 턴의 thinking 블록을 모두 제거한다.
 *
 * Claude 는 thinking 블록을 "만들 때의 system·tools·이전 메시지"에 묶어 서명한다.
 * 이후 요청에서 그 앞부분이 달라지면(예: 시스템 프롬프트의 현재 시각, 연결한 도구 목록 변경) 400 으로 거부한다.
 * 이전 턴의 thinking 은 전부 빼는 것이 허용되므로(중간 것만 빼면 안 됨), 완료된 턴에서는 모두 제거해 보관한다.
 * 인터넷 검색(server_tool_use·web_search_tool_result)과 인용도 같은 이유로(용량·재전송 호환) 함께 정리한다.
 * 같은 턴 안의 도구 호출 반복에서는 이 함수를 쓰지 않고 응답을 그대로 되돌려 보낸다.
 * 입력은 바꾸지 않는다.
 */
export function stripThinking(history: History): History {
  const out: History = [];
  for (const m of history) {
    if (m.role !== 'assistant' || typeof m.content === 'string') {
      out.push(m);
      continue;
    }
    // 검색 결과를 뺐으므로 그 결과를 가리키는 인용(citations)도 함께 뺀다 (본문 글자는 그대로)
    const kept = m.content
      .filter((b) => !isThinking(b) && !isServerTool(b))
      .map((b) => (b.type === 'text' && 'citations' in b && b.citations ? { type: 'text' as const, text: b.text } : b));
    if (kept.length === m.content.length && kept.every((b, i) => b === m.content[i])) out.push(m);
    else if (kept.length > 0) out.push({ ...m, content: kept });
    // thinking 만 있던 메시지는 통째로 버린다 (빈 content 는 API 가 거부)
  }
  return out;
}

/**
 * 도구 호출 없이 끝난 응답을 저장할 모양으로. 길이 제한(max_tokens) 등으로 끊기면 실행되지 않은 tool_use 가 남을 수 있는데,
 * 결과(tool_result)가 없는 tool_use 가 기록에 있으면 그 뒤 모든 요청이 400 으로 거부되므로 뺀다.
 */
export function closeTurn(history: History): History {
  const last = history[history.length - 1];
  if (last?.role !== 'assistant' || typeof last.content === 'string') return stripThinking(history);
  const cut = last.content.some((b) => b.type === 'tool_use');
  const content = last.content.filter((b) => b.type !== 'tool_use' && !isThinking(b) && !isServerTool(b));
  if (cut || !content.length) content.push({ type: 'text', text: '답변이 중간에 끊겼어요. 마지막 작업은 실행하지 않았으니 다시 말씀해 주세요.' });
  return stripThinking([...history.slice(0, -1), { role: 'assistant', content }]);
}

/**
 * 기록·수정 도구를 이미 실행한 뒤 연결이 끊긴 턴을 저장할 모양으로. 통째로 되돌리면 비서가 한 일을 잊어
 * "다시 해줘"에 같은 내용을 두 번 기록한다. 마지막 도구 결과까지 남기고 안내를 붙인다.
 */
export function closeBrokenTurn(history: History, stopped: boolean): History {
  let end = history.length;
  const isResult = (m: History[number]) => m.role === 'user' && Array.isArray(m.content) && m.content.some((b) => b.type === 'tool_result');
  while (end > 0 && !isResult(history[end - 1])) end--;
  return stripThinking([...history.slice(0, end), {
    role: 'assistant',
    content: `${stopped ? '중단했어요.' : '연결이 끊겨 답변을 마치지 못했어요.'} 그 전에 실행한 작업은 이미 반영됐어요. 기록 탭에서 확인할 수 있어요.`,
  }]);
}

/** 대화의 마지막 블록에 캐시 표시를 붙인 복사본 (도구 호출이 이어질 때 앞 내용을 다시 계산하지 않도록). 원본은 바꾸지 않는다 */
export function withCacheMark(h: History): History {
  if (!h.length) return h;
  const last = h[h.length - 1];
  const blocks = typeof last.content === 'string' ? [{ type: 'text' as const, text: last.content }] : [...last.content];
  const tail = blocks[blocks.length - 1] as unknown as Record<string, unknown> | undefined;
  if (!tail || tail.type === 'thinking' || tail.type === 'redacted_thinking' || (tail.type === 'text' && !tail.text)) return h;
  blocks[blocks.length - 1] = { ...tail, cache_control: { type: 'ephemeral' } } as never;
  return [...h.slice(0, -1), { ...last, content: blocks } as never];
}

/** 같은 날(기기 시간대 기준)이고 마지막 대화 후 IDLE_HOURS 시간이 안 지났을 때만 대화를 이어 간다.
 *  날짜가 바뀌었거나 오래 지난 뒤의 요청은 이전 요청과 상관없는 새 요청이므로, 지난 대화를 보내지 않는다 (토큰 낭비와 엉뚱한 수정 방지).
 *  마지막 시각을 모르는 옛 저장 데이터도 이어 가지 않는다. */
export const CHAT_IDLE_HOURS = 6;
export function isChatStale(lastAt: number | null | undefined, now: number = Date.now(), idleHours = CHAT_IDLE_HOURS): boolean {
  if (!lastAt || !Number.isFinite(lastAt) || lastAt > now + 60_000) return true;
  if (now - lastAt >= idleHours * 3_600_000) return true;
  const a = new Date(lastAt), b = new Date(now);
  return a.getFullYear() !== b.getFullYear() || a.getMonth() !== b.getMonth() || a.getDate() !== b.getDate();
}

/** 대화가 길어질 때 오래된 "턴" 단위로 잘라낸다. tool_use/tool_result 쌍이 깨지지 않도록 사용자 텍스트 메시지에서 시작한다. */
export function trimHistory(history: History, maxTurns = 10): History {
  const starts = history.flatMap((m, i) => (m.role === 'user' && typeof m.content === 'string' ? [i] : []));
  if (starts.length <= maxTurns) return history;
  return history.slice(starts[starts.length - maxTurns]);
}
