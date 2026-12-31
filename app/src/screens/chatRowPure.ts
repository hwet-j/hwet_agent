/** 대화 목록은 기록이 바뀔 때마다 새 객체로 만들어지므로 내용으로 견준다 (링크는 여는 주소까지 같아야 같은 줄이다) */
export function sameRow(a: object, b: object): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
