import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

import type { WidgetRow } from './todayPure';

type Hex = `#${string}`;
type Pal = Record<'bg' | 'item' | 'text' | 'sub' | 'accent' | 'soft' | 'warn', Hex>;
const PAL: Record<'light' | 'dark', Pal> = {
  light: { bg: '#FFFFFF', item: '#F4F5F9', text: '#14161F', sub: '#60646C', accent: '#4F46E5', soft: '#E9E8FD', warn: '#D93025' },
  dark: { bg: '#1A1C25', item: '#262936', text: '#F2F3F7', sub: '#B0B4BA', accent: '#8B93FF', soft: '#26275A', warn: '#FF8A8A' },
};
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

interface Props { rows: WidgetRow[]; now: Date; mode: 'light' | 'dark' }

/** 위젯은 화면이 아니라 함수로 한 번 실행되므로 React 훅(컴파일러가 넣는 것 포함)을 쓸 수 없다 */
export function TodayWidget({ rows, now, mode }: Props) {
  'use no memo';
  const c = PAL[mode];
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', backgroundColor: c.bg, borderRadius: 24, padding: 12, flexDirection: 'column' }}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget text={`${now.getMonth() + 1}월 ${now.getDate()}일 ${DOW[now.getDay()]}요일`} style={{ fontSize: 16, fontWeight: 'bold', color: c.text }} maxLines={1} truncate="END" />
        </FlexWidget>
        <FlexWidget clickAction="REFRESH" accessibilityLabel="새로 고침" style={{ height: 32, paddingHorizontal: 10, borderRadius: 16, backgroundColor: c.item, alignItems: 'center', justifyContent: 'center', marginRight: 6 }}>
          <TextWidget text={`↻ ${hm}`} style={{ fontSize: 11, color: c.sub }} />
        </FlexWidget>
        <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: 'hwetassistant:///?listen=1' }} accessibilityLabel="비서에게 말하기" style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
          <TextWidget text="말하기" style={{ fontSize: 12, fontWeight: 'bold', color: c.accent }} />
        </FlexWidget>
      </FlexWidget>
      {rows.length === 0 ? (
        <FlexWidget style={{ width: 'match_parent', flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <TextWidget text="읽을 수 있는 앱이 없어요" style={{ fontSize: 14, fontWeight: 'bold', color: c.text }} />
          <TextWidget text="비서의 연동 앱 탭에서 상태를 확인해 주세요" style={{ fontSize: 12, color: c.sub }} />
        </FlexWidget>
      ) : (
        rows.map((r) => (
          <FlexWidget key={r.key} clickAction="OPEN_URI" clickActionData={{ uri: r.uri }} accessibilityLabel={`${r.title} ${r.detail}`}
            style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', backgroundColor: c.item, borderRadius: 12, paddingVertical: 4, paddingHorizontal: 10, marginBottom: 4 }}>
            <TextWidget text={r.icon} style={{ fontSize: 15, marginRight: 8, color: c.text }} />
            <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
              <TextWidget text={r.title} style={{ fontSize: 13, fontWeight: 'bold', color: r.tone === 'warn' ? c.warn : r.tone === 'done' ? c.sub : c.text }} maxLines={1} truncate="END" />
              {r.detail ? <TextWidget text={r.detail} style={{ fontSize: 11, color: c.sub }} maxLines={1} truncate="END" /> : null}
            </FlexWidget>
          </FlexWidget>
        ))
      )}
    </FlexWidget>
  );
}

export function buildToday(rows: WidgetRow[], now: Date) {
  'use no memo';
  return { light: <TodayWidget rows={rows} now={now} mode="light" />, dark: <TodayWidget rows={rows} now={now} mode="dark" /> };
}
