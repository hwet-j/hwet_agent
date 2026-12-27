/**
 * LeaseLog(월세 관리 앱, com.rentmanager.app) 연동 요청 생성. 네트워크·RN 의존성이 없는 순수 함수.
 *
 * 프로토콜(상세는 LeaseLog 의 CLAUDE.md "AI 비서 연동"):
 *   rentmanager://assistant?cmd=<URL인코딩된 JSON {v:1,id,ts,op,...}>
 * 쓰기는 먼저 LeaseLog 제공자(approve)에 명령을 맡기고(LeaseLog 1.19.0~, 보낸 앱을 확인해 준다) 내용 없는 링크로 앱을 깨운다.
 * auto:true 로 보내 LeaseLog 가 바로 저장하고 결과(이름·호실·날짜·금액만)를 돌려준다. LEASE_OPS 는 LeaseLog 1.18.0 이상.
 * 주민등록번호·계좌·차량번호는 이 경로로 보내지 않는다 (필드 허용 목록에 없음).
 */

/** 입주·퇴실·계약 등 LeaseLog 1.18.0 부터 바로 저장할 수 있는 작업 */
export const LEASE_OPS = ['move_in', 'move_out', 'reopen', 'edit_contract', 'change_terms', 'renew', 'tenant_info', 'add_room', 'repair_status', 'delete_payment', 'contract_doc', 'cancel_renew'] as const;
export type LeaseOp = (typeof LEASE_OPS)[number];
export type LeaselogAutoOp = 'record_payment' | 'register_repair' | LeaseOp;

export const SHOW_SCREENS = ['income', 'payments', 'home', 'rooms', 'tenants', 'utilities', 'repairs'] as const;
export const REPAIR_KINDS = ['누수', '전기', '보일러·난방', '수도·배관', '도배·장판', '창호·문', '가전·시설', '기타'] as const;
export const REPAIR_STATUS = ['open', 'done', 'all'] as const;
const SHOW_FILTERS = ['all', 'unpaid', 'paid'] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;

const str = (v: unknown, field: string, max: number, required = false): string | undefined => {
  if (v == null || v === '') {
    if (required) throw new Error(`${field} 가 필요해요`);
    return undefined;
  }
  if (typeof v !== 'string') throw new Error(`${field} 는 문자열이어야 해요`);
  const s = v.trim();
  if (!s) {
    if (required) throw new Error(`${field} 가 필요해요`);
    return undefined;
  }
  return s.slice(0, max);
};

const money = (v: unknown, field: string, required = false): number | undefined => {
  if (v == null) {
    if (required) throw new Error(`${field} 가 필요해요`);
    return undefined;
  }
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1e10) {
    throw new Error(`${field} 는 0 이상의 정수(원 단위)여야 해요. 예: 45만원 → 450000`);
  }
  if (required && v === 0) throw new Error(`${field} 는 0보다 커야 해요`);
  return v;
};

const date = (v: unknown, field: string): string | undefined => {
  if (v == null || v === '') return undefined;
  if (typeof v !== 'string' || !DATE.test(v)) throw new Error(`${field} 는 YYYY-MM-DD 형식이어야 해요`);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new Error(`${field} 가 존재하지 않는 날짜예요: ${v}`);
  return v;
};

const compact = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export function buildPaymentRequest(i: Record<string, unknown>) {
  return compact({
    room: str(i.room, 'room', 30, true),
    building: str(i.building, 'building', 40),
    amount: money(i.amount, 'amount', true),
    paidOn: date(i.paid_on, 'paid_on'),
    period: i.period == null ? undefined : (typeof i.period === 'string' && YM.test(i.period) ? i.period : (() => { throw new Error('period 는 YYYY-MM 형식이어야 해요'); })()),
    memo: str(i.memo, 'memo', 100),
    tenant: str(i.tenant, 'tenant', 40),
    again: i.again === true ? true : undefined,
  });
}

const bool = (v: unknown, field: string): boolean | undefined => {
  if (v == null) return undefined;
  if (typeof v !== 'boolean') throw new Error(`${field} 는 true/false 여야 해요`);
  return v;
};
const day = (v: unknown): number | undefined => {
  if (v == null) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 31) throw new Error('pay_day 는 1~31 사이 정수여야 해요');
  return v;
};
const month = (v: unknown, field: string): string | undefined => {
  if (v == null || v === '') return undefined;
  if (typeof v !== 'string' || !YM.test(v)) throw new Error(`${field} 는 YYYY-MM 형식이어야 해요`);
  return v;
};

/** 도구 입력 이름 → [LeaseLog 요청 이름, 검증]. 작업마다 LEASE_FIELDS 에 적힌 항목만 보낸다 */
const FIELD: Record<string, [string, (v: unknown, k: string) => unknown]> = {
  room: ['room', (v, k) => str(v, k, 30)],
  building: ['building', (v, k) => str(v, k, 40)],
  tenant: ['tenant', (v, k) => str(v, k, 40)],
  name: ['name', (v, k) => str(v, k, 40)],
  new_name: ['newName', (v, k) => str(v, k, 40)],
  phone: ['phone', (v, k) => str(v, k, 20)],
  guardian: ['guardian', (v, k) => str(v, k, 40)],
  guardian_phone: ['guardianPhone', (v, k) => str(v, k, 20)],
  deposit: ['deposit', money],
  down_pay: ['downPay', money],
  rent: ['rent', money],
  fee: ['fee', money],
  cost: ['cost', money],
  amount: ['amount', money],
  start: ['start', date],
  end: ['end', date],
  ended_on: ['endedOn', date],
  down_paid_on: ['downPaidOn', date],
  balance_paid_on: ['balPaidOn', date],
  paid_on: ['paidOn', date],
  date: ['date', date],
  pay_day: ['payDay', day],
  from_month: ['from', month],
  period: ['period', month],
  deposit_returned: ['depositReturned', bool],
  new_building: ['newBuilding', bool],
  rent_free: ['rentFree', bool],
  memo: ['memo', (v, k) => str(v, k, 500)],
  note: ['note', (v, k) => str(v, k, 500)],
  terms: ['terms', (v, k) => str(v, k, 1500)],
  landlord: ['landlord', (v, k) => str(v, k, 40)],
  kind: ['kind', (v, k) => str(v, k, 40)],
  title: ['title', (v, k) => str(v, k, 60)],
  status: ['status', (v) => { if (v != null && !['req', 'sched', 'done', 'cancel'].includes(v as string)) throw new Error('status 는 req, sched, done, cancel 중 하나여야 해요'); return v ?? undefined; }],
  payer: ['payer', (v) => { if (v != null && !['none', 'owner', 'tenant'].includes(v as string)) throw new Error('payer 는 none, owner, tenant 중 하나여야 해요'); return v ?? undefined; }],
};
const LEASE = ['room', 'building', 'tenant'];
export const LEASE_FIELDS: Record<LeaseOp, { fields: string[]; required?: string[] }> = {
  move_in: { fields: ['name', 'phone', 'guardian', 'guardian_phone', 'room', 'building', 'deposit', 'down_pay', 'down_paid_on', 'balance_paid_on', 'rent', 'fee', 'start', 'end', 'pay_day', 'memo', 'rent_free'], required: ['name'] },
  move_out: { fields: [...LEASE, 'ended_on', 'deposit_returned'] },
  reopen: { fields: LEASE },
  edit_contract: { fields: [...LEASE, 'start', 'end', 'ended_on', 'pay_day', 'deposit', 'down_pay', 'down_paid_on', 'balance_paid_on', 'deposit_returned'] },
  change_terms: { fields: [...LEASE, 'rent', 'fee', 'from_month', 'rent_free'] },
  renew: { fields: [...LEASE, 'start', 'end', 'deposit', 'balance_paid_on', 'rent', 'fee', 'rent_free'] },
  tenant_info: { fields: [...LEASE, 'new_name', 'phone', 'guardian', 'guardian_phone', 'note'] },
  add_room: { fields: ['room', 'building', 'kind', 'new_building'], required: ['room'] },
  repair_status: { fields: ['room', 'building', 'title', 'status', 'date', 'cost', 'payer'], required: ['status'] },
  delete_payment: { fields: ['room', 'building', 'paid_on', 'amount', 'period'], required: ['room'] },
  contract_doc: { fields: [...LEASE, 'date', 'landlord', 'terms'] },
  cancel_renew: { fields: LEASE },
};

export function buildLeaseRequest(op: LeaseOp, i: Record<string, unknown>) {
  const { fields, required = [] } = LEASE_FIELDS[op];
  const out: Record<string, unknown> = {};
  for (const k of fields) {
    const [to, check] = FIELD[k];
    const v = check(i[k], k);
    if (v !== undefined) out[to] = v;
    else if (required.includes(k)) throw new Error(`${k} 가 필요해요`);
  }
  if (op === 'add_room') out.room = str(i.room, 'room', 200); // "103, 104" 처럼 여러 호실을 한 번에 보낼 수 있다
  if (fields.includes('tenant') && !out.room && !out.tenant) throw new Error('room(호실)이나 tenant(세입자 이름)가 필요해요');
  if (out.start && out.end && String(out.end) < String(out.start)) throw new Error('end 는 start 보다 앞설 수 없어요');
  if (op === 'move_in') {
    if (out.room && out.rent === undefined) throw new Error('입주 계약에는 rent(월세)가 필요해요');
    // 호실 없이 계약 정보만 주면 어느 호실인지 알 수 없다
    if (!out.room && ['deposit', 'downPay', 'rent', 'fee', 'start', 'end', 'payDay'].some((k) => k in out)) throw new Error('보증금·월세·계약일 등을 등록하려면 room(호실)이 필요해요');
  }
  if (op === 'change_terms' && out.rent === undefined && out.fee === undefined) throw new Error('새 rent(월세)나 fee(관리비)가 필요해요');
  if (op === 'delete_payment' && !out.paidOn && out.amount === undefined && !out.period) throw new Error('지울 입금의 paid_on, amount, period 중 하나는 필요해요');
  if (op === 'repair_status' && out.status === 'sched' && !out.date) throw new Error('수리 예정일(date)이 필요해요');
  if ((op === 'edit_contract' || op === 'tenant_info') && !Object.keys(out).some((k) => !LEASE.includes(k))) throw new Error('바꿀 항목이 없어요');
  return out;
}

/** 수리·하자 등록 요청: LeaseLog 가 값이 채워진 등록 폼을 열고, 저장은 사용자가 한다 */
export function buildRepairRequest(i: Record<string, unknown>) {
  const kind = str(i.kind, 'kind', 20);
  if (kind && !(REPAIR_KINDS as readonly string[]).includes(kind)) throw new Error(`kind 는 ${REPAIR_KINDS.join(', ')} 중 하나여야 해요`);
  if (i.urgent != null && typeof i.urgent !== 'boolean') throw new Error('urgent 는 true/false 여야 해요');
  return compact({
    title: str(i.title, 'title', 60, true),
    room: str(i.room, 'room', 30),
    building: str(i.building, 'building', 40),
    kind,
    memo: str(i.memo, 'memo', 300),
    urgent: i.urgent === true ? true : undefined,
  });
}

function repairStatus(v: unknown): string | undefined {
  if (v == null) return undefined;
  if (typeof v !== 'string' || !(REPAIR_STATUS as readonly string[]).includes(v)) throw new Error(`status 는 ${REPAIR_STATUS.join(', ')} 중 하나여야 해요`);
  return v;
}

/** 조회용 화면 열기 요청. 데이터를 바꾸지 않고, LeaseLog 도 값을 돌려주지 않는다. */
export function buildShowRequest(i: Record<string, unknown>) {
  const screen = i.screen;
  if (typeof screen !== 'string' || !(SHOW_SCREENS as readonly string[]).includes(screen)) {
    throw new Error(`screen 은 ${SHOW_SCREENS.join(', ')} 중 하나여야 해요`);
  }
  const out: Record<string, unknown> = { screen };
  if (i.month != null) {
    if (typeof i.month !== 'string' || !YM.test(i.month)) throw new Error('month 는 YYYY-MM 형식이어야 해요');
    out.ym = i.month;
  }
  if (i.year != null) {
    if (typeof i.year !== 'number' || !Number.isInteger(i.year) || i.year < 2000 || i.year > 2100) throw new Error('year 는 2000~2100 사이 정수여야 해요');
    out.year = i.year;
  }
  if (screen === 'repairs' && i.status != null) out.status = repairStatus(i.status);
  if (i.filter != null) {
    if (typeof i.filter !== 'string' || !(SHOW_FILTERS as readonly string[]).includes(i.filter)) throw new Error(`filter 는 ${SHOW_FILTERS.join(', ')} 중 하나여야 해요`);
    out.filter = i.filter;
  }
  return out;
}

const newId = (now: number, rnd: () => number) => `${now.toString(36)}${rnd().toString(36).slice(2, 8)}`;

/** 화면 열기 링크. now/rnd 는 테스트에서 주입. */
export function buildLeaselogLink(op: 'show', input: Record<string, unknown>, now: number = Date.now(), rnd: () => number = Math.random): string {
  const cmd = { v: 1, id: newId(now, rnd), ts: now, op, ...buildShowRequest(input) };
  return `rentmanager://assistant?cmd=${encodeURIComponent(JSON.stringify(cmd))}`;
}

/** 폼 없이 바로 저장하라는 요청(auto). LeaseLog 가 저장한 뒤 결과를 비서로 돌려보낸다 */
export function buildLeaselogAutoLink(
  op: LeaselogAutoOp,
  input: Record<string, unknown>,
  now: number = Date.now(),
  rnd: () => number = Math.random,
): { id: string; cmd: Record<string, unknown>; url: string; bgUrl: string } {
  const body = op === 'record_payment' ? buildPaymentRequest(input) : op === 'register_repair' ? buildRepairRequest(input) : buildLeaseRequest(op, input);
  const id = newId(now, rnd);
  const cmd = { v: 1, id, ts: now, op, auto: true, ...body };
  return { id, cmd, ...autoUrls(cmd) };
}

// url: 앱을 잠깐 여는 기존 방식(구버전 LeaseLog). bgUrl: 화면 없이 처리하는 투명 화면(LeaseLog 1.14.0~)
const autoUrls = (cmd: Record<string, unknown>) => ({
  url: `rentmanager://assistant?cmd=${encodeURIComponent(JSON.stringify(cmd))}`,
  bgUrl: `rentmanager://assistant-bg?cmd=${encodeURIComponent(JSON.stringify({ ...cmd, bg: true }))}`,
});

/** 명령을 이미 맡겼을 때 LeaseLog 를 깨우는 링크. 이름·연락처·금액은 넣지 않는다 (링크는 다른 앱이 볼 수도 있다) */
export const wakeUrls = (cmd: Record<string, unknown>) => autoUrls({ v: cmd.v, id: cmd.id, ts: cmd.ts, auto: true });

// ---- 읽기(query): LeaseLog 가 요약을 비서 앱으로 돌려준다 (연락처·주민번호·계좌·메모는 LeaseLog 쪽에서 아예 보내지 않음)
export const QUERY_WHATS = ['overview', 'income', 'unpaid', 'payments', 'rooms', 'tenants', 'repairs'] as const;
export type QueryWhat = (typeof QUERY_WHATS)[number];

export function buildQueryRequest(i: Record<string, unknown>): { what: QueryWhat; year?: number; ym?: string; status?: string } {
  if (typeof i.what !== 'string' || !(QUERY_WHATS as readonly string[]).includes(i.what)) {
    throw new Error(`what 은 ${QUERY_WHATS.join(', ')} 중 하나여야 해요`);
  }
  const out: { what: QueryWhat; year?: number; ym?: string; status?: string } = { what: i.what as QueryWhat };
  if (i.what === 'repairs' && i.status != null) out.status = repairStatus(i.status);
  if (i.year != null) {
    if (typeof i.year !== 'number' || !Number.isInteger(i.year) || i.year < 2000 || i.year > 2100) throw new Error('year 는 2000~2100 사이 정수여야 해요');
    out.year = i.year;
  }
  if (i.month != null) {
    if (typeof i.month !== 'string' || !YM.test(i.month)) throw new Error('month 는 YYYY-MM 형식이어야 해요');
    out.ym = i.month;
  }
  return out;
}

/** 조회 요청 링크와 요청 id (결과를 기다릴 때 id 로 맞춰 본다) */
export function buildLeaselogQueryLink(
  input: Record<string, unknown>,
  now: number = Date.now(),
  rnd: () => number = Math.random,
): { id: string; url: string } {
  const id = newId(now, rnd);
  const cmd = { v: 1, id, ts: now, op: 'query', ...buildQueryRequest(input) };
  return { id, url: `rentmanager://assistant?cmd=${encodeURIComponent(JSON.stringify(cmd))}` };
}

/** 조회 종류 → 같은 내용을 LeaseLog 에서 직접 볼 수 있는 화면 */
export function screenForQuery(i: Record<string, unknown>): Record<string, unknown> | null {
  const what = i.what;
  const month = typeof i.month === 'string' && YM.test(i.month) ? i.month : undefined;
  const year = typeof i.year === 'number' ? i.year : undefined;
  if (what === 'income') return { screen: 'income', ...(month ? { month } : year ? { year } : {}) };
  if (what === 'unpaid') return { screen: 'payments', filter: 'unpaid', ...(month ? { month } : {}) };
  if (what === 'payments') return { screen: 'payments', ...(month ? { month } : {}) };
  if (what === 'rooms') return { screen: 'rooms' };
  if (what === 'tenants') return { screen: 'tenants' };
  if (what === 'repairs') return { screen: 'repairs', ...(typeof i.status === 'string' && (REPAIR_STATUS as readonly string[]).includes(i.status) ? { status: i.status } : {}) };
  if (what === 'overview') return { screen: 'home' };
  return null;
}
