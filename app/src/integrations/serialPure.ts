/**
 * 다른 앱에 요청을 보내고 회신을 기다리는 작업(월세 저장·캘린더 등록 등)을 한 번에 하나씩, 앞 작업이 끝난 뒤
 * 잠깐 쉬었다가 실행한다. 여러 건을 한꺼번에 요청하면 앞 요청의 투명 화면이 아직 떠 있는 동안 다음 앱 실행이
 * 겹쳐서 안드로이드가 막거나(백그라운드에서 화면 실행 제한) 앱이 앞으로 튀어나오는 문제가 생길 수 있다.
 * RN import 없음 — 대기 조건(beforeRun)과 시계(sleep)는 바깥에서 주입한다.
 */
export function createSerial(opts: { gapMs: number; beforeRun?: () => Promise<void>; sleep?: (ms: number) => Promise<void> }) {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let tail: Promise<unknown> = Promise.resolve();
  let first = true;
  return function run<T>(fn: () => Promise<T>): Promise<T> {
    const job = tail.then(async () => {
      if (!first) await sleep(opts.gapMs); // 앞 작업의 화면이 닫힐 시간
      first = false;
      if (opts.beforeRun) await opts.beforeRun();
      return fn();
    });
    tail = job.catch(() => {});
    return job;
  };
}
