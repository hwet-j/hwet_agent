/** 호출 테스트 단계 판정: 시작 시각 이후의 감지·인식만 센다 */
export type TestStep = 'waiting' | 'detected' | 'recognized' | 'missed';

export function testStep(startedAt: number, p: { lastHeard: number; testAt: number; testText: string }): TestStep {
  if (p.lastHeard < startedAt) return 'waiting';
  if (p.testAt < startedAt) return 'detected';
  return p.testText.trim() ? 'recognized' : 'missed';
}

/** 마이크 크기(0~1)를 막대 길이(0~1)로: 작은 소리도 보이게 제곱근으로 키운다 */
export const levelBar = (level: number): number => Math.min(1, Math.sqrt(Math.max(0, level)));
