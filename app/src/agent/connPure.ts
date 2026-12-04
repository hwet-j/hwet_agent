/** 모델 연결 방식: Anthropic 키 또는 Databricks AI Gateway(네이티브 Anthropic Messages 경로) */
export type Provider = 'anthropic' | 'databricks';
export type Connection = { apiKey?: string; baseURL?: string; authToken?: string };

/** 작업공간 주소 → AI Gateway Anthropic 기본 주소. https 가 아니거나 형식이 이상하면 null */
export function dbBaseUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null;
  return `https://${u.host}/ai-gateway/anthropic`;
}

/** 오류 메시지에서 토큰처럼 보이는 긴 문자열을 가린다 */
export const scrub = (m: string) => m.replace(/(dapi|sk-ant-)[A-Za-z0-9_-]{6,}/g, '$1…').slice(0, 600);
