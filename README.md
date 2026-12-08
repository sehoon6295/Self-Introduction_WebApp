# Self-Introduction WebApp

강원대학교 클라우드 데이터베이스 과목 과제 - 외주 문의로 이어지는 자기소개 웹앱.
기획서: `9095920263_이세훈_웹앱_개발_기획서.docx` 참고.

## 구조

정적 5페이지 멀티페이지 사이트입니다.

| 파일 | 화면 ID | 내용 |
|---|---|---|
| `index.html` | S01 Home | 프로필, 한 줄 소개, 바로가기 버튼 |
| `about.html` | S02 소개 | 자기소개, 보유 기술, 외주 절차 |
| `projects.html` | S03 프로젝트 | 프로젝트 카드 목록 + 상세 모달 |
| `contact.html` | S04 연락처 | 외주 문의 폼 |
| `reviews.html` | S05 후기 | 초대 코드 기반 후기 작성 + 목록 |

`css/style.css` 공통 스타일, `js/` 페이지별 동작(JS). 후기(S05)는 AppSync GraphQL + DynamoDB로 실제 연동되어 있고,
`js/data.js`의 프로젝트 목록은 아직 더미 데이터로 추후 ProjectsTable 연동 예정입니다.

## 이번 주 과제: AWS 환경 구성

1. S3 버킷 생성 (퍼블릭 액세스 차단 유지) → 이 폴더의 정적 파일 업로드
2. CloudFront 배포 생성, Origin Access Control(OAC)로 S3 원본 연결
3. S3 버킷 정책에 CloudFront 서비스 프린시펄만 허용하도록 설정
4. CloudFront 도메인으로 접속 성공 / S3 버킷 URL 직접 접속 시 거부(Access Denied) 확인

### 배포 정보

- S3 버킷: `sehoon-self-intro-webapp-kr-124355660486` (서울, `ap-northeast-2` / 퍼블릭 액세스 차단 전체 활성화)
- CloudFront 배포 ID: `E14KGKRIGSE1L3`
- CloudFront 도메인(접속 URL): https://d2z7qcabbgi9on.cloudfront.net
- Origin Access Control: `sehoon-self-intro-webapp-oac` (`E3KPB3CVJQOM8X`)
- S3 버킷 정책: `cloudfront.amazonaws.com` 서비스 프린시펄 + `AWS:SourceArn`이 위 CloudFront 배포 ARN과 일치할 때만 `s3:GetObject` 허용

## 3주차 과제: MVP 구현 및 디버깅

1. DynamoDB `ReviewTable`(PK `board` / SK `createdAt`) · `InviteTable`(PK `code`) 생성
2. AppSync GraphQL API 생성, API 키 발급
3. AppSync → DynamoDB용 IAM 역할 생성, 테이블·동작 단위 최소 권한 정책 부여
4. GraphQL 스키마 작성, `listReviews`/`createReview` 리졸버(JS) 구현 - 초대 코드 검증은 파이프라인 리졸버(InviteTable 조건부 UpdateItem → ReviewTable PutItem)로 처리
5. `curl`로 저장·조회·중복 코드·잘못된 코드 케이스를 테스트 후 프론트엔드(`js/reviews.js`) 연동

디버깅 기록: [`docs/debug-log-week3.md`](docs/debug-log-week3.md)

### AppSync 리소스

- GraphQL API: `SelfIntroWebAppAPI` (`kwqcbufi7ve47bnwyju6acz4hq`), 인증: API Key
- 엔드포인트: `https://yrah5oprrbcghnr32e4dpryxpq.appsync-api.ap-northeast-2.amazonaws.com/graphql`
- 데이터소스: `ReviewTableDS`(ReviewTable), `InviteTableDS`(InviteTable)
- IAM 역할: `AppSyncSelfIntroDynamoDBRole` - ReviewTable에 PutItem/Query, InviteTable에 GetItem/UpdateItem만 허용
- 리졸버: `Query.listReviews`(단일, ReviewTableDS), `Mutation.createReview`(파이프라인: `consumeInviteCode` → `putReviewItem`)

## 4주차 과제: 운영 및 모니터링

1. 프론트엔드는 이미 AppSync 주소·공개 API 키로 방명록(후기) 연동 완료 (3주차), 로그인 없이 조회·등록되는 것 재확인
2. AppSync API에 CloudWatch Logs 활성화 (`fieldLogLevel=ALL`), 전용 IAM 로깅 역할(`AppSyncSelfIntroLoggingRole`) 구성
3. 정상/오류 요청을 섞어 트래픽을 발생시키고 CloudWatch Logs Insights·지표로 확인
4. 관찰 결과를 바탕으로 인사이트 보고서 작성

서비스 인사이트 보고서: [`docs/monitoring-insights-week4.md`](docs/monitoring-insights-week4.md)

### 모니터링 리소스

- CloudWatch 대시보드: `SelfIntroWebApp-Monitoring` (요청 수/지연 시간, 4XX·5XX, GraphQL 필드 오류 로그)
- 로그 그룹: `/aws/appsync/apis/kwqcbufi7ve47bnwyju6acz4hq`
- IAM 역할: `AppSyncSelfIntroLoggingRole` - 이 API의 로그 그룹에만 CreateLogGroup/CreateLogStream/PutLogEvents 허용

> 실습에 쓴 백엔드 AWS 리소스(API 키, AppSync API, DynamoDB 테이블, 관련 IAM 역할, CloudWatch 로그 그룹/대시보드)는 과제 제출 후 전부 삭제 완료. (S3/CloudFront는 웹앱 호스팅용으로 계속 운영)

## TODO

- 추후 주차: AppSync + DynamoDB 연동 (listProjects, createContact)
