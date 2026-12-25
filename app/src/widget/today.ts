import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget';

import { gatherDigestInput } from '@/automation/digest';
import { expiryItems } from '@/automation/expiry';
import { dday, within } from '@/automation/expiryPure';
import { buildToday } from './TodayWidget';
import { fitRows, maxRows, todayRows, type WidgetRow } from './todayPure';

const NAME = 'TodayWidget';

/** 각 앱의 읽기 전용 정보와 비서의 할 일·만료일을 모은다 (AI 호출 없음, 비용 없음) */
async function collect(now: Date): Promise<WidgetRow[]> {
  const [input, exp] = await Promise.all([gatherDigestInput(now), expiryItems(now).catch(() => [])]);
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return todayRows(input, within(exp, 30).map((e) => ({ title: e.title, left: e.left, label: dday(e.left) })), hm);
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  if (props.widgetInfo.widgetName !== NAME || props.widgetAction === 'WIDGET_DELETED') return;
  const now = new Date();
  props.renderWidget(buildToday(fitRows(await collect(now), maxRows(props.widgetInfo.height)), now));
}

/** 앱을 쓰거나 백그라운드 작업이 깨어났을 때 위젯을 새로 그린다. 위젯이 없거나 실패해도 넘어간다 */
export async function refreshTodayWidget(): Promise<void> {
  try {
    const now = new Date();
    let rows: Promise<WidgetRow[]> | null = null; // 놓인 위젯이 있을 때만 읽는다
    await requestWidgetUpdate({ widgetName: NAME, renderWidget: async (info) => buildToday(fitRows(await (rows ??= collect(now)), maxRows(info.height)), now) });
  } catch { /* 위젯은 부가 기능 */ }
}
