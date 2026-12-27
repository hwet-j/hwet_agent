/**
 * 요청마다 연동 앱 도구를 모두 보내면 입력 토큰이 크게 늘어난다. 이 파일은 질문·대화 내용에 맞는 연동 앱(그룹)만 골라
 * 도구와 시스템 프롬프트 규칙을 줄이는 순수 로직이다 (RN·Expo import 없음).
 *
 * 원칙: 놓치는 것보다 더 보내는 쪽이 안전하다. 그래서 키워드는 확실한 것만 두고(점심·커피·얼마 같은 흔한 말은 일정 얘기에도 섞이므로 뺀다),
 *  애매하면 단서 없음 → 전부 보낸다.
 *  - 아무 그룹도 못 고르면 null(= 전부 보냄), 지금까지의 동작과 같다.
 *  - 대화 중 어느 말이든 주제를 알 수 없으면 전부 보낸다. 앞 주제의 도구만 보내면, 주제가 바뀐 질문("내일 뭐 있어?")에
 *    비서가 그 앱을 읽을 수 없다고 잘못 답한다. 짧은 맞장구("응", "그걸로 해줘")만 앞 주제를 이어받는다.
 *  - 이번 질문뿐 아니라 이 대화에서 이미 쓴 도구·말한 내용의 그룹도 계속 포함한다(대화 중에는 도구 목록이 늘기만 해서 캐시가 덜 깨진다).
 *  - 그룹에 속하지 않는 도구(할 일·메모·알림·기억·오늘 한눈에·HTTP 연동 앱 등)는 항상 보낸다.
 */
export type ToolGroup = 'calendar' | 'flowledger' | 'leaselog' | 'routinelog' | 'launcher' | 'worldbrief';

export const ALL_GROUPS: readonly ToolGroup[] = ['calendar', 'flowledger', 'leaselog', 'routinelog', 'launcher', 'worldbrief'];

const KEYWORDS: Record<ToolGroup, RegExp> = {
  calendar: /일정|약속|캘린더|달력|모임|회의|미팅|스케줄|예약|생일|기념일|음력|구글|매월|매주|매년|옮겨|미뤄|당겨|calendar/i,
  flowledger: /가계부|지출|수입|소비|결제|영수증|식비|카테고리|예산|월급|급여|이체|통장|\d\s*(?:원|만\s*원|천\s*원|만)|[만천백]\s*원|썼|샀|구독|쓴\s*(?:돈|금액|거|것|내역)|돈|카드|거래|내역|자산|플로우\s*레[저져]|flow\s*led?ger/i,
  leaselog: /월세|세입자|호실|\d+\s*호|미납|공실|수리|하자(?:가|를|도|\s*(?:등록|접수|처리|보수))|보증금|만기|임대|임차|입주|입실|퇴실|퇴거|이사\s*(?:들어|나가|나갔|왔|온)|방\s*(?:뺐|빼|뺀)|관리비|납부|계약|건물|leaselog/i,
  routinelog: /약\s*(?:먹|복용|시간|챙|알림)|먹었|복용|복약|영양제|비타민|루틴|습관|운동|러닝|헬스|스트레칭|연속|routinelog/i,
  launcher: /열어|틀어|켜|음악|노래|재생|볼륨|소리|길\s*안내|가는\s*길|내비|타이머|알람|전화|문자|유튜브|다음\s*곡|멈춰|일시정지|앱/i,
  worldbrief: /뉴스|세계|세상|이슈|브리프|브리핑|국제/i,
};

/**
 * 어느 앱인지 말하지 않고 연동·읽기 자체를 묻는 말. 일부 도구만 보내면 비서가 나머지 앱은 읽을 수 없다고 잘못 답한다.
 * (launcher 의 '앱' 에만 걸리는 경우가 대표적)
 */
const ABOUT_APPS = /연동|권한|(?:다른|내|모든|전체|어떤|무슨)\s*앱|앱(?:들)?\s*(?:을|를|은|에서|의)?\s*(?:다\s*)?(?:읽|조회|정보|데이터|내용)/;

/**
 * 함께 필요할 수 있는 앱을 더하기만 하는 말. 이것만으로는 주제를 정하지 않는다("집세 언제 들어와"는 일정이 아니다).
 * 예: "내일 운동 있어?"는 루틴이면서 일정일 수 있고, "어제 뭐 먹었지"는 지출일 수 있다.
 */
const ALSO: Partial<Record<ToolGroup, RegExp>> = {
  calendar: /내일|모레|글피|(?:이번|다음)\s*주|주말|[월화수목금토일]요일|몇\s*시|언제/,
  flowledger: /먹었|얼마|비싼|비싸|시켰|비용|회비/,
};

/** 새 주제가 아닌 짧은 대답: 확인·거절·감사. 이때는 앞 대화의 도구만으로 충분하다 */
const ACK = /^(?:응+|어+|네+|넵|넹|예|웅|그래|좋아|맞아|맞네|아니|아니야|아니요|오케이|오키|ㅇㅇ|ㅇㅋ|ㄴㄴ|ok|okay|yes|no|고마워|감사|감사합니다|알겠어|됐어|취소|취소해줘|계속|계속해줘|진행해줘|저장해줘|등록해줘|(?:그거|그걸|그걸로|그렇게)\s*(?:해줘|해|할게)?|해줘)(?:요)?$/i;
const isAck = (text: string) => ACK.test(text.trim()) || ACK.test(text.replace(/[\s.!?~,ㅋㅎ]+$/, '').trim());

/** 도구 이름 → 그룹(들). 그룹이 없으면 항상 보내는 도구. rent_sync 는 월세·가계부 둘 중 하나라도 있으면 보낸다. */
export function groupsOfTool(name: string): ToolGroup[] {
  if (name.startsWith('calendar_') || name.startsWith('gcal_')) return ['calendar'];
  if (name.startsWith('flowledger_')) return ['flowledger'];
  if (name.startsWith('leaselog_')) return ['leaselog'];
  if (name.startsWith('rent_sync_')) return ['leaselog', 'flowledger'];
  if (name.startsWith('routinelog_')) return ['routinelog'];
  if (name.startsWith('launcher_')) return ['launcher'];
  if (name === 'world_brief') return ['worldbrief'];
  return [];
}

type Msg = { role: string; content: unknown };

function textsOf(m: Msg): string[] {
  if (typeof m.content === 'string') return [m.content];
  if (!Array.isArray(m.content)) return [];
  return m.content.flatMap((b: { type?: string; text?: unknown }) => (b && b.type === 'text' && typeof b.text === 'string' ? [b.text] : []));
}

/** 이번 요청에 필요한 그룹. null 이면 전부(고르지 못했거나 대화에 단서가 없음). */
export function selectGroups(input: { userText: string; history: readonly Msg[]; hasImages?: boolean }): Set<ToolGroup> | null {
  if (ABOUT_APPS.test(input.userText)) return null;
  const picked = new Set<ToolGroup>();
  let unknown = false;
  const scan = (text: string) => {
    const hits = ALL_GROUPS.filter((g) => KEYWORDS[g].test(text));
    hits.forEach((g) => picked.add(g));
    if (hits.length > 0) for (const g of ALL_GROUPS) if (ALSO[g]?.test(text)) picked.add(g);
    if (hits.length === 0 && text.trim() && !isAck(text)) unknown = true;
  };
  scan(input.userText);
  if (input.hasImages) picked.add('flowledger'); // 영수증 사진
  for (const m of input.history) {
    if (m.role === 'user') textsOf(m).forEach(scan);
    if (m.role === 'assistant' && Array.isArray(m.content)) {
      for (const b of m.content as { type?: string; name?: unknown }[]) {
        if (b && b.type === 'tool_use' && typeof b.name === 'string') groupsOfTool(b.name).forEach((g) => picked.add(g));
      }
    }
  }
  return unknown || picked.size === 0 ? null : picked;
}

/** 선택된 그룹의 도구와 그룹 없는 도구만, 원래 순서대로 돌려준다 (순서가 같아야 캐시가 유지된다). */
export function selectTools<T extends { name: string }>(tools: readonly T[], groups: ReadonlySet<ToolGroup> | null): T[] {
  if (groups === null) return [...tools];
  return tools.filter((t) => {
    const gs = groupsOfTool(t.name);
    return gs.length === 0 || gs.some((g) => groups.has(g));
  });
}
