---
name: assistant-workflow
description: 개인 AI 비서 앱(com.hwetj.assistant, Expo SDK 58, 저장소 hwet_agent의 app/)을 수정할 때 읽는 작업 규칙. API 키·연결 방식, 캐싱·대화 기록, 다른 앱 연동(월세·캘린더·가계부·루틴), 구글 캘린더, 전체 앱 빌드 전에 사용.
---

# 비서 앱 작업 규칙
앱은 `app/` (Expo SDK 58, Anthropic SDK 도구 호출 루프). `app/AGENTS.md` 의 Expo 규칙(API 는 기억 말고 현재 SDK 문서 확인)과 `docs/`(`connector-spec.md`, `google-calendar-setup.md`)를 먼저 본다.

## 구조 (`app/src/`)
- `agent/` 대화 루프 `agent.ts`, `history.ts`(대화 10턴 제한·캐시 마크), `chatStore.ts`, `tool.ts`, `connPure.ts`·`usagePure.ts`(순수 로직).
- `core/` 설정(`settings.ts`, 연결 방식)·사용량(`usage.ts`)·활동 기록. `builtin/tools.ts` 할 일·메모(로컬 SQLite).
- `integrations/` 앱별 연동: `leaselog`, `calendar`, `flowledger`, `routinelog`(각각 `tools.ts`+`pure.ts`), `google/`(캘린더 API·로그인), 공통 `bridge`/`snapshot`/`status`(+`*Pure.ts`), `catalog.ts`.
- `connectors/` 매니페스트(JSON)로 등록하는 사용자 앱 연동. `app/` 라우트: 대화(`index`), `settings`, `connectors`, `history`. `modules/assistant-bridge/` 네이티브 모듈.
- 새 로직은 `*Pure.ts` 처럼 RN·Expo import 없이 분리해 `tests/*.test.mts`(Node `--test`)에서 돌게 한다. 테스트가 `agent.ts` 를 직접 import 하면 확장자 없는 import 때문에 깨진다.

## 지켜야 할 것
- API 키·토큰은 앱 설정 화면에서만 입력, 저장은 SecureStore. 채팅·코드·로그·커밋에 넣지 않는다.
- 연결 방식 2가지(`Connection`): 직접 API 키 / Databricks AI Gateway(`https://<워크스페이스>/ai-gateway/anthropic`, Bearer 토큰, 모델명 `databricks-claude-sonnet-5-5`). 한쪽을 바꿀 때 다른 쪽이 깨지지 않게 한다.
- 비용 절감 유지: 안정 시스템 블록·마지막 도구·마지막 메시지에 `cache_control`, 최근 10턴만 전송, 캐시가 거부되면 끄고 재시도하는 폴백. 사용량은 kv `usage_stats` 에 쌓아 설정 화면에 표시.
- 다른 앱 연동은 상대 앱 규칙을 따른다: LeaseLog `rentmanager://assistant[-bg]`(구버전은 폴백, 저장 명령은 먼저 제공자 `approve` 로 맡기고 링크에는 id 만)·스냅샷 ContentProvider, 가계부·루틴 ContentProvider(`com.hwetj.assistant` 만 허용), 캘린더 `calendarapp://assistant`. 연락처·계좌·메모는 응답으로 받지도, 모델에 보내지도 않는다. 쓰기는 폼 우선, `auto:true` 는 입금·수리처럼 명시된 경우만.
- 구글 클라이언트 ID 는 코드에 박지 않고 빌드 변수로 주입한다 (`docs/google-calendar-setup.md`).

## 확인
- `app/` 에서 `npm test`, `npm run typecheck`, `npm run lint`(= `expo lint`). 패키지는 `npx expo install`.
- 빌드: `.github/workflows/build-apk.yml`. 머지 후 `all-apps.yml`(ref main, 모든 앱 APK 빌드)을 실행해 completed/success 를 **실제로 확인한 뒤** 한 줄로 보고. 실행은 `head_sha` 로 구분.
- 새 연동 앱을 추가하면 `integrations/catalog.ts`·`status` 와 `all-apps.yml` 대상도 함께 갱신한다.

## 커밋 / PR (반드시)
- 작성자는 정회창 / hwet-j (`81364742+hwet-j@users.noreply.github.com`). 로컬 git 설정이 다르면 `-c user.name=정회창 -c user.email=81364742+hwet-j@users.noreply.github.com` 로 지정.
- Claude 표기 금지: Co-Authored-By, 세션 링크, "Generated with" 문구, 모델 이름을 커밋·PR·코드 주석에 넣지 않는다.
- 브랜치 이름에 "claude" 금지. main 에 직접 푸시하지 않고 브랜치 → PR.
- GitHub 는 `gh api` REST 만 사용(GraphQL·`gh pr` 불가). 원격 브랜치 삭제 금지.
- PR 생성: `gh api repos/hwet-j/hwet_agent/pulls -f title=… -f head=… -f base=main -f body=…`
- CI 실패는 원인 분석 후 수정. 재실행은 1회까지. 테스트를 끄거나 건너뛰지 않는다.
- 사용자가 "머지해줘"라고 할 때만 머지: `gh api -X PUT repos/hwet-j/hwet_agent/pulls/N/merge -f merge_method=squash -f commit_title=…`
- 머지 후 main 빌드는 머지 커밋의 `head_sha` 로 찾아서 기다린다.

## 응답 방식
- 짧게. 시간은 KST. 확인한 것과 못 한 것을 구분하고, 실기기 확인이 없으면 한 줄로 밝힌다.
- 공식 문서 기준으로 답한다. 개인정보를 외부 서비스로 보내지 않는다.
- 다른 앱에 쓰기+회신 대기를 하는 도구(월세 저장·캘린더 앱 등록)는 `integrations/serial.ts` 의 `serialApp` 으로 한 번에 하나씩 실행한다(여러 건 요청 시 앱 실행이 겹치지 않게). 가벼운 모델은 설정에서 이름을 적었을 때만, 새 대화의 짧은 한 앱 요청에만 쓴다(`agent/modelPickPure.ts`).
