import 'expo-router/entry';
import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { widgetTaskHandler } from './src/widget/today';

// 홈 위젯이 추가·갱신될 때 앱 화면 없이 실행된다
registerWidgetTaskHandler(widgetTaskHandler);
