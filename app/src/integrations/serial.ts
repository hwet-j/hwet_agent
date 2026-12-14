import { AppState } from 'react-native';

import { createSerial } from './serialPure';

/** 비서 화면이 다시 앞으로 올 때까지(최대 3초) 기다린다. 앞 요청의 투명 화면이 닫히고 비서가 돌아와야 다음 앱 실행이 막히지 않는다 */
function waitActive(maxMs = 3000): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        clearTimeout(t);
        sub.remove();
        resolve();
      }
    });
    const t = setTimeout(() => {
      sub.remove();
      resolve();
    }, maxMs);
  });
}

/** 다른 앱으로 보내는 쓰기 요청(회신 대기 포함)은 전부 이 줄을 거친다 */
export const serialApp = createSerial({ gapMs: 500, beforeRun: () => waitActive() });
