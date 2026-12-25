import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';
import { useEffect } from 'react';
import { AppState, useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import '@/automation/background'; // 백그라운드 작업 정의 (앱 시작 시 한 번 실행되어야 함)
import { sendDigestIfDue } from '@/automation/digest';
import { sendExpiryIfDue } from '@/automation/expiry';
import { autoBackup } from '@/core/autoBackupRun';
import { refreshTodayWidget } from '@/widget/today';
import { migrateBriefing } from '@/core/briefing';
import { bridge } from '@/integrations/bridge';
import { resumeWakeWord } from '@/wakeword/control';

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const colorScheme = useColorScheme();
  // 앱을 열 때도 알림 시각이 지났는데 아직 안 보냈다면 보낸다
  useEffect(() => {
    migrateBriefing().catch(() => {}).then(() => sendDigestIfDue()).catch(() => {});
  }, []);
  // 켤 때와 앱을 벗어날 때 홈 위젯을 새로 그리고, 만료 알림·자동 백업을 살핀다 (화면이 뜬 뒤 여유를 두고)
  useEffect(() => {
    const timer = setTimeout(() => {
      sendExpiryIfDue().catch(() => {}).then(() => autoBackup()).catch(() => {}).then(refreshTodayWidget);
    }, 4000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'background') void refreshTodayWidget(); });
    return () => { clearTimeout(timer); sub.remove(); };
  }, []);
  useEffect(() => {
    resumeWakeWord();
  }, []);
  // 연동 앱(LeaseLog·캘린더)이 조회 결과를 돌려보내는 hwetassistant://result 주소를 받는다
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      bridge.handle(url);
    });
    return () => sub.remove();
  }, []);
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      <AppTabs />
    </ThemeProvider>
  );
}
