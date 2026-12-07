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

/** Databricks 작업공간 도메인(Azure·AWS·GCP·정부/중국 클라우드). 이 밖의 주소로는 토큰을 보내기 전에 사용자 확인을 받는다 */
const DB_DOMAINS = ['azuredatabricks.net', 'cloud.databricks.com', 'gcp.databricks.com', 'databricks.azure.us', 'databricks.azure.cn'];

/** 입력한 주소가 알려진 Databricks 도메인인지 (dbBaseUrl 이 null 이면 false) */
export function isDatabricksHost(input: string): boolean {
  const base = dbBaseUrl(input);
  if (!base) return false;
  const host = new URL(base).hostname.toLowerCase();
  return DB_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

/** 오류 메시지에서 토큰처럼 보이는 문자열(dapi…, sk-ant-…, Bearer …)을 가린다 */
export const scrub = (m: string) =>
  m
    .replace(/(dapi|sk-ant-)[A-Za-z0-9_-]{6,}/g, '$1…')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1…')
    .slice(0, 600);
