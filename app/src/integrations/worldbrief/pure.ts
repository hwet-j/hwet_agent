/** 월드 브리프(내 세계 뉴스 앱)의 공개 데이터를 비서가 읽어 요약하는 순수 로직 */
export const WB_BASE = 'https://raw.githubusercontent.com/hwet-j/world-brief/main';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

export type BriefIndexEntry = { id: string; date: string; slot: string; path: string };

/** index.json 에서 가져올 회차를 고른다: 날짜(YYYY-MM-DD)를 주면 그날의 가장 최근 회차, 없으면 latest */
export function pickEntry(index: unknown, date?: string): BriefIndexEntry | null {
  if (!isObj(index)) return null;
  const entries = arr(index.editions).filter(isObj).map((e) => ({ id: str(e.id, 40), date: str(e.date, 10), slot: str(e.slot, 2), path: str(e.path, 120) })).filter((e) => e.id && e.path);
  // 경로는 이 저장소의 data/ 아래 json 만 허용 (다른 주소로 새지 않게)
  const safe = entries.filter((e) => /^data\/editions\/[0-9a-z-]+\.json$/.test(e.path));
  if (date) return safe.filter((e) => e.date === date).sort((a, b) => b.id.localeCompare(a.id))[0] ?? null;
  const latest = str(index.latest, 40);
  return safe.find((e) => e.id === latest) ?? [...safe].sort((a, b) => b.id.localeCompare(a.id))[0] ?? null;
}

export type BriefSummary = {
  id: string; title: string; generatedAt: string; headline: string[]; recap?: string;
  themes: { title: string; summary: string }[];
  worldFlow: { title: string; stage: string; summary: string; today: string }[];
  items: { region: string; topic: string; title: string; summary: string; importance: number }[];
};

/** 회차 JSON 을 비서가 읽기 좋은 크기로 줄인다. region/topic 으로 항목을 좁히고, 중요도 순으로 maxItems 개까지 */
export function summarizeEdition(ed: unknown, opts: { region?: string; topic?: string; maxItems?: number } = {}): BriefSummary | null {
  if (!isObj(ed)) return null;
  const max = Math.min(Math.max(opts.maxItems ?? 10, 1), 20);
  const items: BriefSummary['items'] = [];
  for (const r of arr(ed.regions).filter(isObj)) {
    const code = str(r.code, 8);
    if (opts.region && code !== opts.region.toUpperCase()) continue;
    for (const it of arr(r.items).filter(isObj)) {
      const topic = str(it.topic, 20);
      if (opts.topic && topic !== opts.topic) continue;
      items.push({ region: code, topic, title: str(it.title, 120), summary: str(it.summary, 260), importance: typeof it.importance === 'number' ? it.importance : 1 });
    }
  }
  items.sort((a, b) => b.importance - a.importance);
  return {
    id: str(ed.id, 40), title: str(ed.title, 80), generatedAt: str(ed.generatedAt, 40),
    headline: arr(ed.headline).map((h) => str(h, 140)).filter(Boolean).slice(0, 6),
    recap: str(ed.recap, 400) || undefined,
    themes: arr(ed.themes).filter(isObj).map((t) => ({ title: str(t.title, 60), summary: str(t.summary, 260) })).filter((t) => t.title).slice(0, 6),
    worldFlow: arr(ed.worldFlow).filter(isObj).map((w) => ({ title: str(w.title, 60), stage: str(w.stage, 10), summary: str(w.summary, 260), today: str(w.today, 200) })).filter((w) => w.title).slice(0, 8),
    items: items.slice(0, max),
  };
}
