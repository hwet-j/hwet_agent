/** 대화 사용량(토큰) 집계. API 응답의 usage 를 모아 오늘·이번 대화·전체로 보여 준다. 금액은 모델·요금제마다 달라 토큰으로만 센다 */
export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; searches: number; calls: number };
export type UsageStats = { total: Usage; days: Record<string, Usage>; chat: Usage; since: string };

export const emptyUsage = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, searches: 0, calls: 0 });
export const emptyStats = (today: string): UsageStats => ({ total: emptyUsage(), days: {}, chat: emptyUsage(), since: today });

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** API 응답 usage 한 건 → Usage */
export function fromApi(u: unknown): Usage {
  const r = (u ?? {}) as Record<string, unknown>;
  const st = (r.server_tool_use ?? {}) as Record<string, unknown>;
  return { input: n(r.input_tokens), output: n(r.output_tokens), cacheRead: n(r.cache_read_input_tokens), cacheWrite: n(r.cache_creation_input_tokens), searches: n(st.web_search_requests), calls: 1 };
}

const add = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite, searches: a.searches + b.searches, calls: a.calls + b.calls });

/** 최근 60일치만 남긴다 */
export function record(s: UsageStats, day: string, u: Usage): UsageStats {
  const days = { ...s.days, [day]: add(s.days[day] ?? emptyUsage(), u) };
  const keep = Object.keys(days).sort().slice(-60);
  return { total: add(s.total, u), days: Object.fromEntries(keep.map((k) => [k, days[k]])), chat: add(s.chat, u), since: s.since };
}

export const resetChat = (s: UsageStats): UsageStats => ({ ...s, chat: emptyUsage() });

export function parseStats(raw: string | null, today: string): UsageStats {
  try {
    const r = JSON.parse(raw ?? 'null') as UsageStats | null;
    if (r && r.total && r.days && r.chat) return r;
  } catch { /* 손상: 새로 시작 */ }
  return emptyStats(today);
}

/** 입력 쪽(캐시 포함) 총 토큰 */
export const inTokens = (u: Usage) => u.input + u.cacheRead + u.cacheWrite;
export const fmtTok = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(2)}M` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));
export const line = (u: Usage) => `입력 ${fmtTok(inTokens(u))} · 출력 ${fmtTok(u.output)}${u.searches ? ` · 검색 ${u.searches}회` : ''}`;
