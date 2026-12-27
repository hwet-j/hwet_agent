/** 비서가 연동하는 내 앱 목록 (연동 앱 탭에 보여줄 설명) */
export type CatalogApp = {
  id: 'leaselog' | 'calendar' | 'flowledger' | 'routinelog' | 'worldbrief' | 'google';
  name: string;
  tagline: string;
  emoji: string;
  /** 안드로이드 패키지 (버전 확인용) */
  pkg?: string;
  /** 비서 연동에 필요한 최소 버전 */
  minVersion?: string;
  /** 앱 열기 주소 (구글은 없음) */
  openUrl?: string;
  needs: string;
  read: string[];
  write: string[];
  examples: string[];
};

export const CATALOG: CatalogApp[] = [
  {
    id: 'flowledger', pkg: 'com.hwetj.flowledger', name: 'FlowLedger', tagline: '가계부 · 자산 기록', emoji: '💰', openUrl: 'flowledger://', needs: '최신 버전, 한 번 실행',
    read: ['기간별 수입·지출 통계(분류 비율, 전월 비교)', '거래 내역·구매 품목 검색'],
    write: ['수입·지출 기록 (앱을 열지 않고 바로)', '거래 수정·삭제'],
    examples: ['점심 9천원 먹었어', '이번 달 어디에 돈 많이 썼어?', '국민카드로 3만원 옷 샀어'],
  },
  {
    id: 'routinelog', pkg: 'com.hwetj.routinelog', name: 'RoutineLog', tagline: '복약·영양제 알림 · 습관 기록', emoji: '💊', openUrl: 'routinelog://today', needs: '최신 버전, 한 번 실행',
    read: ['오늘 먹을 약·영양제와 해야 할 습관(완료/놓침)', '연속 일수·달성률·복약 순응도·기록한 값 합계'],
    write: ['"먹었어요", "운동했어" 체크·기록 (앱을 열지 않고 바로)', '새 루틴 화면 열기 (저장·알림 예약은 앱에서)'],
    examples: ['오늘 약 먹었나?', '비타민D 먹었어', '오늘 러닝 5km 뛰었어'],
  },
  {
    id: 'leaselog', pkg: 'com.rentmanager.app', minVersion: '1.18.0', name: 'LeaseLog', tagline: '월세 · 세입자 관리', emoji: '🏠', openUrl: 'rentmanager://assistant', needs: '1.18.0 이상, 한 번 실행',
    read: ['월별 수입, 미납, 납부 내역', '호실·공실·세입자 현황', '만기 임박 계약, 못 받은 잔금·돌려주지 않은 보증금'],
    write: ['납부·수리 기록 (바로 저장)', '입주·퇴실·재계약, 계약·월세·세입자 수정, 호실 추가', '계약서 작성(기록용)'],
    examples: ['저번 달 월 수입 알려줘', '이번 달 미납 있어?', '101호 45만원 입금했어'],
  },
  {
    id: 'calendar', pkg: 'com.hwetj.calendar', name: '캘린더', tagline: '내가 만든 일정 앱', emoji: '📅', openUrl: 'calendarapp://', needs: '최신 버전, 한 번 실행',
    read: ['기간별 일정 (반복 일정 포함)'],
    write: ['일정 등록·수정·삭제 (바로 저장)', '반복 일정 전체 수정'],
    examples: ['이번 주 일정 알려줘', '내일 오후 3시 치과 약속 잡아줘'],
  },
  {
    id: 'worldbrief', pkg: 'com.hwetj.worldbrief', name: '월드 브리프', tagline: '한국·미국 뉴스를 쉬운 말로', emoji: '🌏', openUrl: 'worldbrief://', needs: '인터넷 (앱 설치는 선택)',
    read: ['오늘의 핵심·세계 흐름·중요한 소식 (월드 브리프가 올려 둔 공개 데이터)'],
    write: [],
    examples: ['오늘 세계 뉴스 알려줘', '요즘 큰 이슈가 뭐야?', '미국 경제 소식만 알려줘'],
  },
  {
    id: 'google', name: '구글 캘린더', tagline: '일정 조회 · 추가 · 수정 · 삭제', emoji: '🗓️', needs: '구글 계정 연결',
    read: ['내 구글 캘린더 일정 조회'],
    write: ['일정 추가·수정·삭제 (실행 전 확인)'],
    examples: ['내일 일정 겹치는 거 있어?', '치과 약속 4시로 옮겨줘'],
  },
];
