# 3주차 디버깅 이력서 - MVP 구현 (후기 기능: AppSync + DynamoDB)

작업 범위: DynamoDB(`ReviewTable`, `InviteTable`) 생성 → IAM 최소 권한 역할 → AppSync GraphQL API
(`listReviews`, `createReview`) → 프론트엔드(`js/reviews.js`) 연동.

## 오류 1: AWS CLI가 한글이 포함된 리졸버 코드 파일을 읽지 못함

**발생 상황**

```
aws appsync create-function --code "file://invite-consume.js" ...
```

```
Error parsing parameter '--code': Unable to load paramfile (invite-consume.js),
text contents could not be decoded. If this is a binary file, please use the
fileb:// prefix instead of the file:// prefix.
```

같은 디렉터리의 다른 JS 파일(`review-put.js`, 영문만 포함)은 동일한 방식으로 정상 업로드됐다.

**원인 분석**

- `invite-consume.js`에는 에러 메시지로 쓰려던 한글 문자열(`'유효하지 않은 초대 코드입니다.'`)이 들어 있었음
- 파일 자체는 UTF-8로 정상 저장되어 있었음 (`file` 명령으로 확인: `UTF-8 text`)
- Windows 환경의 AWS CLI(`aws-cli/2.33.5`, Python 3.13)가 `--code file://` paramfile을 읽을 때 시스템 기본 코드페이지로 디코딩을 시도하면서, 멀티바이트 UTF-8(한글) 문자를 만나 디코딩에 실패하는 것으로 보임
- `PYTHONUTF8=1`, `PYTHONIOENCODING=utf-8` 환경 변수를 둘 다 지정해도 동일하게 실패 → AWS CLI 내부 파라미터 로더가 이 환경 변수를 따르지 않음

**해결 과정**

1. 리졸버 안의 에러 메시지를 한글 대신 영문(`'Invalid or already used invite code'`)과 에러 코드(`'InvalidInviteCode'`)로 변경
2. 한글 안내 문구("유효하지 않은 초대 코드입니다.")는 서버가 아니라 **프론트엔드(`js/reviews.js`)에서 `errorType === 'InvalidInviteCode'`를 보고 매핑**하도록 역할을 분리
3. 수정한 파일로 `create-function` 재시도 → 성공

**교훈**: AppSync JS 리졸버 소스에 다국어 문자열을 직접 넣지 않고, 에러 코드만 리졸버에서 내려주고 문구는 클라이언트에서 다국어 처리하는 편이 이식성이 좋다 (이번 환경의 AWS CLI 인코딩 이슈와 무관하게도 일반적으로 더 나은 패턴).

## 오류 2: curl로 보낸 GraphQL 요청이 "Invalid JSON payload"로 거부됨

**발생 상황**

```bash
curl -s -X POST "$GQL_URL" -H "x-api-key: $API_KEY" \
  -d '{"query":"mutation($code:String!,...){ ... }","variables":{"code":"DEMO-0001", ...}}'
```

```json
{"errors":[{"message":"Invalid JSON payload in GraphQLAuth POST request.","errorType":"MalformedHttpRequestException"}]}
```

**원인 분석**

- Git Bash에서 작은따옴표로 감싼 긴 JSON 문자열 안에 큰따옴표·`$code`류 변수 표기·한글이 섞여 있어, 쉘이 일부를 치환하거나 따옴표 처리 과정에서 실제 전송되는 바이트열이 원래 JSON과 달라진 것으로 추정
- `listReviews` 조회(단순 query, 변수 없음)는 같은 방식으로 보냈을 때 문제없이 동작했음 → 변수/이스케이프가 많은 요청에서만 재현되는 것으로 보아 payload 생성 단계(쉘 인자 처리)의 문제로 판단

**해결 과정**

1. GraphQL 요청 본문(JSON)을 쉘 인자로 넘기지 않고 **파일로 작성** (`create-review-valid.json` 등)
2. `curl --data-binary "@파일경로"`로 전송 → 정상 동작 확인

**교훈**: 변수가 있는 GraphQL mutation을 커맨드라인에서 테스트할 때는 inline `-d '...'` 대신 JSON 파일 + `--data-binary @file`을 기본으로 쓴다.

## 테스트 결과 (정상 동작 확인)

| 케이스 | 입력 | 결과 |
|---|---|---|
| 목록 조회 | `listReviews(limit: 10)` | 시드 데이터 2건을 `createdAt` 내림차순으로 정상 반환 |
| 정상 작성 | 유효한 초대 코드(`DEMO-0001`) + 이름/메시지 | 리뷰 저장 성공, 목록 최상단에 반영됨 |
| 코드 재사용 | 방금 사용한 `DEMO-0001`로 재시도 | `errorType: InvalidInviteCode`로 거부 (DynamoDB `ConditionalCheckFailedException`을 파이프라인 함수에서 가로채서 변환) |
| 잘못된 코드 | 존재하지 않는 코드(`NOPE-9999`) | 동일하게 `InvalidInviteCode`로 거부 |
| 브라우저 E2E | `reviews.html`에서 실제 폼 제출 | fetch로 AppSync 호출 → 성공 메시지 표시 → 목록에 즉시 반영 (CORS 문제 없음) |

테스트에 사용한 더미 리뷰/초대 코드 소비 내역은 검증 후 모두 삭제·초기화해, 실제 과제 제출용 데이터에는 남기지 않았다.

## 비고: 기능상 버그는 아니지만 확인한 동작

- 후기 작성 시각(`createdAt`)은 UTC(`AWSDateTime`)로 저장되고, 화면에는 `new Date(iso)`의 **로컬 시간대 기준** 날짜로 표시된다. 예: `2026-09-02T15:30:00Z`로 저장된 시드 데이터가 KST(UTC+9) 브라우저에서는 `2026.09.03`으로 보임. 오류는 아니며 저장 포맷과 표시 방식의 차이로, 필요하면 UTC 기준으로 통일해 표시할 수 있다.
