/** LeaseLog 입금 내역 → FlowLedger 수입 기록. 건마다 고정된 req_id 를 만들어 여러 번 실행해도 중복되지 않게 한다 */
export interface RentPayment {
  date: string;
  building: string;
  room: string;
  amount: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** payments 조회 결과(배열 또는 {items, truncated})에서 유효한 입금만 뽑는다. 연락처·세입자 이름은 쓰지 않는다 */
export function paymentRows(data: unknown): RentPayment[] {
  const list = Array.isArray(data) ? data : Array.isArray((data as { items?: unknown })?.items) ? (data as { items: unknown[] }).items : [];
  const out: RentPayment[] = [];
  for (const r of list) {
    const o = r as Record<string, unknown>;
    const amount = o?.amount;
    if (typeof o?.date !== 'string' || !DATE.test(o.date)) continue;
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) continue;
    out.push({ date: o.date, building: typeof o.building === 'string' ? o.building : '', room: typeof o.room === 'string' ? o.room : '', amount });
  }
  return out;
}

/** FNV-1a 32bit → base36. 한글 이름이 들어가도 req_id 허용 문자([A-Za-z0-9_.:-])만 쓰도록 해시한다 */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

export interface RentAdd {
  req_id: string;
  amount: number;
  date: string;
  merchant: string;
  label: string;
}

/** 가계부에 이미 들어간 월세 입금 (가계부 앱의 자동 반영 포함). 메모로 알아본다 */
export const RENT_MEMO = 'LeaseLog 입금';
type LedgerTx = { type?: string; amount: number; date: string; memo?: string | null };

/**
 * 날짜·금액별로 가계부에 더 넣어야 할 건수. 호실이나 건물 이름을 바꾸면 req_id 가 달라져 같은 입금이 새 건처럼 보이므로,
 * 이미 들어간 건수를 세어 그만큼은 넣지 않는다.
 */
export function missingCounts(adds: { date: string; amount: number }[], existing: LedgerTx[]): Map<string, number> {
  const left = new Map<string, number>();
  for (const a of adds) left.set(`${a.date}|${a.amount}`, (left.get(`${a.date}|${a.amount}`) ?? 0) + 1);
  for (const t of existing) {
    const k = `${t.date}|${t.amount}`;
    if (t.type === 'income' && t.memo === RENT_MEMO && left.has(k)) left.set(k, left.get(k)! - 1);
  }
  return left;
}

/** 같은 날 같은 호실·금액이 두 번 입금돼도 별개 건으로 반영되도록 순번을 붙인다 */
export function buildRentAdds(rows: RentPayment[]): RentAdd[] {
  const seen = new Map<string, number>();
  return rows.map((p) => {
    const base = `${p.date}|${p.building}|${p.room}|${p.amount}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const where = [p.building, p.room].filter(Boolean).join(' ');
    return {
      req_id: `rent:${p.date.replace(/-/g, '')}:${hash(base)}:${n}`,
      amount: p.amount,
      date: p.date,
      merchant: `${where || '월세'} 월세`.trim(),
      label: `${p.date} ${where || '(호실 없음)'} ${p.amount.toLocaleString('ko-KR')}원`,
    };
  });
}
