/** 스트리밍으로 들어오는 글자에서 "한 문장"이 끝난 것만 잘라 낸다. 첫 소리를 빨리 내기 위한 용도 */
const END = /[.!?。！？…]/;
/** 이보다 짧은 문장은 다음 문장과 붙여서 읽는다 ("네." 같은 것) */
export const MIN_SENTENCE = 8;

export function takeSentences(buffer: string, final = false): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i];
    const next = buffer[i + 1];
    const boundary = c === '\n' || (END.test(c) && next !== undefined && /\s/.test(next));
    if (!boundary) continue;
    const s = buffer.slice(start, i + 1).trim();
    // 너무 짧으면 다음 문장과 이어 붙인다
    if (s.length < MIN_SENTENCE && !final) continue;
    if (s) sentences.push(s);
    start = i + 1;
  }
  let rest = buffer.slice(start);
  if (final && rest.trim()) {
    sentences.push(rest.trim());
    rest = '';
  }
  return { sentences, rest };
}
