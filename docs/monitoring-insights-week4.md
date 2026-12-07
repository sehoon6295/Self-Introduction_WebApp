# 4주차 서비스 인사이트 보고서 - 운영 및 모니터링 (후기 기능: AppSync + DynamoDB)

대상: `SelfIntroWebAppAPI` (AppSync, API Key 인증) - `Query.listReviews`, `Mutation.createReview`
모니터링 설정: API에 CloudWatch Logs(필드 단위, `fieldLogLevel=ALL`) 활성화, CloudWatch 대시보드
`SelfIntroWebApp-Monitoring` 구성 (요청 수/지연 시간, 4XX·5XX 오류, GraphQL 필드 오류 로그 테이블).

## 1. 사용 패턴

실제 프론트엔드 트래픽(이전 주차 과제 캡처 시 작성된 후기 2건)에 더해, 모니터링 확인을 위해 정상·오류 요청을 섞어
약 15건을 직접 발생시켜 관찰했다.

| 지표 | 값 |
|---|---|
| 요청 수 (5분 구간, `Latency` 지표의 SampleCount) | 15건 |
| 평균 지연 시간 | 71.2 ms |
| 최소/최대 지연 시간 | 27 ms / 109 ms |
| 읽기(`listReviews`) : 쓰기(`createReview`) 비율 | 이번 관찰 구간 기준 약 8 : 7 (실사용에서는 방명록 특성상 조회가 더 많을 것으로 예상) |

지연 시간은 전부 100ms 이내로, 단일 리전(서울) 내 AppSync→DynamoDB 단순 조회/쓰기 수준에서는 충분히 빠르다.
`listReviews`(단일 리졸버, DynamoDB Query 1회)와 `createReview`(파이프라인 리졸버, DynamoDB 쓰기 2회: 초대 코드
UpdateItem → 리뷰 PutItem)의 지연 차이가 뚜렷하게 크지는 않았다.

## 2. 오류 빈도와 분류

**HTTP 레벨(CloudWatch `4XXError`/`5XXError` 지표): 0건.**
같은 구간에 아래와 같은 "업무상 오류"를 의도적으로 발생시켰음에도 AppSync의 HTTP 상태 코드는 전부 200이었다.

| 오류 유형 | 발생 건수 | 원인 | 로그 식별 방법 |
|---|---|---|---|
| 잘못되었거나 이미 사용된 초대 코드 | 3건 | 존재하지 않는 코드 2건 + 임의 문자열 1건으로 `createReview` 호출 | `logType: GraphQLFieldRuntimeError`, `errors: ["Invalid or already used invite code"]` |
| 입력 타입 검증 오류 | 2건 | `listReviews`의 `limit` 인자에 문자열을 넣어 스키마 타입(`Int`) 위반 유도 | `logType: GraphQLFieldValidationError`, `"Validation error of type WrongType..."` |

**핵심 인사이트**: GraphQL은 비즈니스 오류·입력 검증 오류도 **HTTP 200 OK**로 응답하고, 오류 내용은 응답 바디의
`errors` 배열에만 담는다. 따라서 `4XXError`/`5XXError` 같은 **전송 계층 지표만으로 알람을 걸면 실제 오류를
전혀 포착하지 못한다.** 오류를 모니터링하려면 CloudWatch Logs(필드 단위 로그)에서 `GraphQLFieldRuntimeError` /
`GraphQLFieldValidationError` 를 직접 필터링해야 한다 (대시보드에 이 로그를 테이블 위젯으로 추가해 둔 이유).

## 3. 개선점

1. **오류 알람 기준 재설계**: 현재 구조로는 "초대 코드 오남용 시도가 급증"하거나 "입력값이 깨진 요청이 늘어나는"
   상황을 HTTP 오류율 알람으로는 감지할 수 없다. CloudWatch Logs 메트릭 필터(또는 Logs Insights 쿼리 기반
   알람)로 `GraphQLFieldRuntimeError` 발생 횟수를 집계해 임계치 알람을 추가하는 것이 필요하다.
2. **초대 코드는 유한 자원**: 현재 `InviteTable`에 코드 3개만 있고, 전부 소진되면 정상 사용자도 후기를 남길 수
   없다. 코드 발급·재고 현황을 주기적으로 확인하거나(DynamoDB에서 `used=false` 개수 스캔), 코드 발급 자체를
   API로 추가하는 것을 고려할 수 있다.
3. **공개 API 키의 노출 범위**: `js/aws-config.js`에 API 키가 그대로 들어있어 누구나 `listReviews`/`createReview`를
   직접 호출할 수 있다. 현재는 리졸버가 조회·제한된 쓰기만 허용하도록 범위를 좁혀 뒀지만, 트래픽이 늘어나면
   AppSync 요청 제한(Throttling) 또는 WAF 연동을 검토할 필요가 있다.
4. **시간대 표시**: 저장은 UTC(`AWSDateTime`)로 하지만 프론트엔드는 뷰어의 로컬 시간대로 날짜를 표시한다
   (3주차 디버깅 이력서에서도 확인). 운영 단계에서 문의가 들어올 경우 "언제 작성된 글이냐"는 질문에 답하려면
   로그·DB의 UTC 시각과 화면에 보이는 로컬 날짜가 다를 수 있음을 감안해야 한다.

## 4. 참고

- CloudWatch 대시보드: `SelfIntroWebApp-Monitoring` (AppSync 콘솔 또는 CloudWatch 콘솔에서 확인)
- 로그 그룹: `/aws/appsync/apis/kwqcbufi7ve47bnwyju6acz4hq`
- 모니터링 확인에 사용한 테스트 트래픽(더미 후기 1건, 잘못된 초대 코드 호출)은 전부 삭제·초기화해 실제 방명록
  데이터에는 남기지 않았다.
