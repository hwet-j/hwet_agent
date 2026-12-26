import { requireOptionalNativeModule } from 'expo';

type Native = {
  isSupported(): boolean;
  isRunning(): boolean;
  setTest(on: boolean): void;
  takeSaid(): string;
  level(): number;
  testResult(): { text: string; at: number };
  lastError(): string;
  isListening(): boolean;
  setPolicy(chargingOnly: boolean, quiet: boolean, quietStart: number, quietEnd: number): void;
  start(threshold: number): void;
  stop(): void;
  canOverlay(): boolean;
  canFullScreen(): boolean;
  openFullScreenSettings(): void;
  openOverlaySettings(): void;
  lastHeard(): number;
  lastStart(): number;
};

/** 네이티브 모듈이 없는 환경(웹, 테스트)에서는 null */
export const WakeWordNative = requireOptionalNativeModule<Native>('WakeWord');
