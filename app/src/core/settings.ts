import { dbBaseUrl, type Connection, type Provider } from '../agent/connPure';
import * as SecureStore from 'expo-secure-store';

import { kvGet, kvSet } from './db';

const API_KEY = 'anthropic_api_key';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';

/** API 키는 기기 보안 저장소(Android Keystore 기반)에만 저장한다. DB·로그·코드에 남기지 않는다. */
export const getApiKey = () => SecureStore.getItemAsync(API_KEY);
export const setApiKey = (key: string) => SecureStore.setItemAsync(API_KEY, key.trim());
export const clearApiKey = () => SecureStore.deleteItemAsync(API_KEY);

/** 연결 방식: 기본은 Anthropic 키. Databricks 를 고르면 작업공간 주소 + 토큰(보안 저장소)을 쓴다 */
export const getProvider = async (): Promise<Provider> => ((await kvGet('provider')) === 'databricks' ? 'databricks' : 'anthropic');
export const setProvider = (p: Provider) => kvSet('provider', p);
export const getDbHost = async () => (await kvGet('db_host')) ?? '';
export const setDbHost = (h: string) => kvSet('db_host', h.trim());
export const getDbToken = () => SecureStore.getItemAsync('databricks_token');
export const setDbToken = (t: string) => SecureStore.setItemAsync('databricks_token', t.trim());
export const clearDbToken = () => SecureStore.deleteItemAsync('databricks_token');

/** 지금 설정으로 쓸 연결 정보. 없으면 null */
export async function getConnection(): Promise<Connection | null> {
  if ((await getProvider()) === 'databricks') {
    const baseURL = dbBaseUrl(await getDbHost());
    const authToken = await getDbToken();
    return baseURL && authToken ? { baseURL, authToken } : null;
  }
  const apiKey = await getApiKey();
  return apiKey ? { apiKey } : null;
}

/** 연동 앱 토큰도 보안 저장소에 둔다 (매니페스트/DB에는 저장하지 않음). */
export const getConnectorToken = (id: string) => SecureStore.getItemAsync(`connector_token_${id}`);
export const setConnectorToken = (id: string, token: string) =>
  SecureStore.setItemAsync(`connector_token_${id}`, token);
export const clearConnectorToken = (id: string) =>
  SecureStore.deleteItemAsync(`connector_token_${id}`);

export async function getModel(): Promise<string> {
  return (await kvGet('model')) ?? DEFAULT_MODEL;
}
export const setModel = (m: string) => kvSet('model', m.trim() || DEFAULT_MODEL);

/** 가벼운 모델 이름. 비어 있으면(기본) 쓰지 않는다 */
export async function getLightModel(): Promise<string> {
  return (await kvGet('model_light')) ?? '';
}
export const setLightModel = (m: string) => kvSet('model_light', m.trim());

export type BriefingSettings = { enabled: boolean; hour: number; minute: number };
const BRIEFING_DEFAULT: BriefingSettings = { enabled: false, hour: 8, minute: 0 };

export async function getBriefing(): Promise<BriefingSettings> {
  const raw = await kvGet('briefing');
  if (!raw) return BRIEFING_DEFAULT;
  try {
    return { ...BRIEFING_DEFAULT, ...JSON.parse(raw) };
  } catch {
    return BRIEFING_DEFAULT;
  }
}
export const setBriefing = (b: BriefingSettings) => kvSet('briefing', JSON.stringify(b));

/** 답변을 핵심만 간략하게 (기본 켜짐) */
export async function getBriefReply(): Promise<boolean> {
  return (await kvGet('reply_brief')) !== '0';
}
export const setBriefReply = (v: boolean) => kvSet('reply_brief', v ? '1' : '0');

/** 인터넷 검색(최신 정보 질문에만 사용, 검색 1회당 약 14원). 기본 켜짐 */
export async function getWebSearch(): Promise<boolean> {
  return (await kvGet('web_search')) !== '0';
}
export const setWebSearch = (v: boolean) => kvSet('web_search', v ? '1' : '0');
