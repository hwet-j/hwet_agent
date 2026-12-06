---
name: assistant-workflow
description: 개인 AI 비서 앱(com.hwetj.assistant, Expo)을 수정·빌드할 때 읽는 작업 규칙. API 키, 연결 방식, 캐싱, 다른 앱 연동(LeaseLog 등), 전체 앱 빌드 전에 사용.
---

# 비서 앱 작업 규칙
앱은 `app/` (Expo SDK 58, Anthropic SDK). 문서는 `docs/`.

## 지켜야 할 것
- API 키·토큰은 앱 설정 화면에서만 입력. 채팅·코드·로그·커밋에 넣지 않는다 (SecureStore 에 저장).
- 연결 방식은 두 가지: 직접 API 키 / Databricks AI Gateway(`https://<워크스페이스>/ai-gateway/anthropic`, Bearer 토큰, 모델명 `databricks-claude-sonnet-5-5`).
- 비용 절감 유지: 안정 시스템 블록·마지막 도구·마지막 메시지에 `cache_control`, 대화는 최근 10턴만 전송. 캐시가 거부되면 끄고 재시도하는 폴백을 깨지 않는다.
- 사용량은 kv `usage_stats` 에 저장하고 설정 화면에 표시한다.
- 다른 앱 연동(LeaseLog `rentmanager://assistant[-bg]`, 스냅샷 ContentProvider 등)은 상대 앱의 CLAUDE.md 와 버전 호환(구버전 폴백)을 확인하고 바꾼다.
- 테스트의 순수 로직은 `agent/*Pure.ts`·`history.ts` 처럼 import 없이 돌아가게 분리 (`tests/*.test.mts`).

## 확인
- `app/` 에서 `package.json` 의 test / typecheck / lint 스크립트를 실행한 뒤 PR.
- 머지 후에는 `hwet_agent` 의 `all-apps.yml` 을 `ref=main` 으로 실행해 completed/success 를 **실제로 확인한 다음** 한 줄로 보고한다. 이 워크플로가 모든 앱의 최신 APK 를 만든다.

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
