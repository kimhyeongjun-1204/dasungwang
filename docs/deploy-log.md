# 배포 작업 기록

실제로 실행한 명령과 출력만 적어요. 추정한 값은 넣지 않았어요. 날짜: 2026-10-19, Windows 11, Node v22.14.0.

## 1. 구현 전: 새 테스트가 실패하는지 확인
```
$ node deploy.test.js
remote.js
app.js
build
  FAIL publicState: settings.pin·rev·savedAt을 빼고 원본은 그대로
       remote.js 없음
  FAIL fromRow: DB 행을 앱 state로 (rev, savedAt 채우고 pin 제거)
       remote.js 없음
  FAIL errorCode: 서버 에러를 구분
       remote.js 없음
  FAIL 토큰: 30일 보관, 만료되면 없음, 지우기
       remote.js 없음
  FAIL 토큰: 저장소가 깨져 있어도 예외 없이 null
       remote.js 없음
  FAIL app.js: 아티팩트 자기 재게시·브라우저 PIN 해시·내장 state를 쓰지 않음
       publish/buildDoc 남아 있음
  ok  app.js: 기존 충돌 UI·저장 실패 배너·임시저장 유지
  FAIL build.js: dist/index.html 완전한 문서 + PWA 파일
       ENOENT: no such file or directory, open 'C:\dev\badmintion\dist\index.html'
  FAIL service worker: index.html network-first, supabase는 캐시 안 함
       ENOENT: no such file or directory, open 'C:\dev\badmintion\dist\sw.js'
  FAIL api.load: app_state 1행을 읽어 앱 state로
       remote.js 없음
  FAIL api.save: pin 뺀 state와 expected_rev를 보내고 새 rev를 돌려받음
       remote.js 없음
  FAIL api.save: stale_rev는 code로 구분돼 reject
       remote.js 없음
  FAIL api.login: 맞으면 토큰, 틀리면 null, 잠금이면 locked
       remote.js 없음
  FAIL api.check / changePin / logout: RPC 이름과 인자
       remote.js 없음

1 passed
exit=1
```
(통과한 1개는 기존 기능이 남아 있는지 보는 회귀 테스트예요.)

## 2. 구현 후 테스트·빌드
```
$ node logic.test.js (마지막 3줄)
  ok  balanceOf: 팀 실력 차이 등급

43 passed
exit=0

$ node deploy.test.js
remote.js
app.js
build
  ok  publicState: settings.pin·rev·savedAt을 빼고 원본은 그대로
  ok  fromRow: DB 행을 앱 state로 (rev, savedAt 채우고 pin 제거)
  ok  errorCode: 서버 에러를 구분
  ok  토큰: 30일 보관, 만료되면 없음, 지우기
  ok  토큰: 저장소가 깨져 있어도 예외 없이 null
  ok  app.js: 아티팩트 자기 재게시·브라우저 PIN 해시·내장 state를 쓰지 않음
  ok  app.js: 기존 충돌 UI·저장 실패 배너·임시저장 유지
  ok  build.js: dist/index.html 완전한 문서 + PWA 파일
  ok  api.save: pin 뺀 state와 expected_rev를 보내고 새 rev를 돌려받음
  ok  api.load: app_state 1행을 읽어 앱 state로
  ok  api.save: stale_rev는 code로 구분돼 reject
  ok  service worker: index.html network-first, supabase는 캐시 안 함
  ok  api.check / changePin / logout: RPC 이름과 인자
  ok  api.login: 맞으면 토큰, 틀리면 null, 잠금이면 locked

14 passed
exit=0

$ node build.js
built dist/index.html 207.6KB

$ node seed_db.js
seed.local.sql 생성: rev 7, 선수 46명, 주차 2개, PIN 제외

$ node verify_db.js  (config.js가 아직 예시 값일 때)
config.js에 Supabase URL과 anon key를 먼저 넣어 주세요.
exit=1
```

## 3. 외부 버전 확인
```
$ curl -sI https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.0/dist/umd/supabase.js | head -1
HTTP/1.1 200 OK
$ (같은 파일) | openssl dgst -sha384 -binary | openssl base64 -A
xPW3QHswsICVC2mW6BFNwMbhpLkbZ133fKOhxNx3QGGgAOJfL3O9t8r2aWn1aez6
$ npm registry 게시일: 2.117.0 2026-09-22T12:57:17.653Z  (latest는 2.118.0, 2026-10-15: 2주가 안 돼서 안 씀)

$ gh api repos/actions/<name>/git/ref/tags/<tag> --jq .ref
checkout@v7: refs/tags/v7
setup-node@v7: refs/tags/v7
configure-pages@v6: refs/tags/v6
upload-pages-artifact@v5: refs/tags/v5
deploy-pages@v5: refs/tags/v5
```

## 4. 아이콘 생성
```
$ py tools/make_icons.py
apple-touch-icon.png 180
icon-192.png 192
icon-512.png 512
```

## 5. 브라우저 확인: 로컬 가짜 Supabase (`node tools/mock_supabase.js`, 앱 내장 브라우저)
**주의: 진짜 Supabase가 아니라 같은 API 모양을 흉내 낸 로컬 서버에서 확인한 결과예요.** 실제 DB 확인은 6번에서 해요.

| 확인 | 실행한 것 | 결과 (페이지에서 읽은 값) |
|---|---|---|
| 360px 이번 주 | 폭 360×780, 첫 화면 | 화면 정상, `scrollWidth 360 / clientWidth 360` (가로 스크롤 없음), 콘솔 오류 없음 |
| 360px 순위·내 기록·관리 | 각 탭 클릭 | 세 화면 모두 `scrollWidth 360 / innerWidth 360` |
| 틀린 PIN | `0000` 입력 | `PIN이 맞지 않아요.` |
| 맞는 PIN | `1234` 입력 | 관리 화면 열림, localStorage `ddw-admin-token` = `{"token":"6149c795-…","until":1794971023947}` |
| 저장 | 10/7 m0012 경기 A팀 승리 → 저장 | 토스트 `저장했어요.`, 저장 바 사라짐, draft `null` |
| 새로고침 후 유지 | 페이지 다시 열기 | m0012 A팀 `win` 유지, 결과 입력 `13/13`, 관리자 상태 유지(PIN 표시 없음) |
| 두 탭 동시 저장 | 탭1, 탭2를 연 뒤 탭1 저장 → 탭2 저장 | 탭1 `저장했어요.` / 탭2 토스트 `다른 곳에서 먼저 저장됐어요. 새 버전으로 다시 불러와요.` + 배너 `이 기기에 저장 못 한 변경이 있는데, 그사이 다른 곳에서 새로 저장됐어요. [내 변경 불러오기] [버리기]`, 탭1의 변경(m0012 B팀 승) 반영됨 |
| 충돌 후 내 변경 저장 | 탭2 `내 변경 불러오기` → 저장 | `저장했어요.`, 배너 0개 |
| PIN 변경 | 지금 PIN `9999`(틀림) → `1234`(맞음), 새 PIN `5678` | `지금 PIN이 맞지 않아요.` → `PIN을 바꿨어요. 다른 기기에서는 새 PIN을 다시 입력해야 해요.` |
| 무효 토큰 | localStorage 토큰을 임의 uuid로 바꾸고 새로고침 | PIN 표시 다시 나타남, 토큰 삭제됨(`null`), 관리 버튼 0개 |
| 서버 꺼진 상태에서 저장 | 서버 종료 후 변경 → 저장 | 배너 `인터넷에 연결되지 않아 저장하지 못했어요. 연결을 확인하고 다시 저장해 주세요. [다시 저장] [닫기]`, draft 남음 |
| 서버 꺼진 상태에서 새로고침 | 서버 종료 확인(`Failed to fetch`) 후 새로고침 | 처음 `불러오는 중…` → 약 16.7초 뒤 `데이터를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요. [다시 시도]` (supabase-js가 몇 번 재시도한 뒤 실패) |
| service worker 캐시 | 수정 후 캐시 목록 | `/`, `/config.js` (+ 확인용으로 받은 `/sw.js`)만 있고 `/rest/v1/…` 없음 |

## 6. GitHub 저장소·Pages
```
$ gh repo create dasungwang --public --description "라켓뚱보단 수요 다승왕전 웹앱" --source . --remote origin
https://github.com/kimhyeongjun-1204/dasungwang

$ gh api -X POST repos/kimhyeongjun-1204/dasungwang/pages -f build_type=workflow --jq '{build_type, html_url, source}'
{"build_type":"workflow","html_url":"https://kimhyeongjun-1204.github.io/dasungwang/","source":{"branch":"main","path":"/"}}

$ git push -u origin main
 * [new branch]      main -> main

$ gh run watch 39194051201 --exit-status
✓ build in 7s   (로직 테스트 ✓, 배포 테스트 ✓, 빌드 ✓, configure-pages ✓, upload-pages-artifact ✓)
✓ deploy in 9s  (deploy-pages ✓)

$ curl -s -o /dev/null -w '%{http_code} %{content_type}' https://kimhyeongjun-1204.github.io/dasungwang/<파일>
(index): 200 text/html; charset=utf-8
manifest.webmanifest: 200 application/manifest+json; charset=utf-8
sw.js: 200 application/javascript; charset=utf-8
config.js: 200 application/javascript; charset=utf-8
icons/icon-512.png: 200 image/png
```
이 시점의 config.js는 아직 예시 값이라 배포 화면은 'config.js에 Supabase 주소와 키를 넣어 주세요.'가 정상.

## 7. 실제 Supabase 연결
```
$ curl -s "$U/rest/v1/app_state?select=rev" -H "apikey: sb_publishable_…"      (schema.sql 실행 전)
{"code":"PGRST205","details":null,"hint":null,"message":"Could not find the table 'public.app_state' in the schema cache"}
HTTP 404
(apikey + Authorization: Bearer 같은 publishable 키로 보내도 같은 응답 → 키는 받아들여짐)

$ (schema.sql 실행 후) 각 테이블 GET, admin_login(pin=null)
[app_state] [] HTTP 200
[admin_secret] {"code":"42501",…,"message":"permission denied for table admin_secret"} HTTP 401
[admin_session] {"code":"42501",…,"message":"permission denied for table admin_session"} HTTP 401
[admin_login_guard] {"code":"42501",…,"message":"permission denied for table admin_login_guard"} HTTP 401
[admin_login 함수] {"code":"P0001","details":null,"hint":null,"message":"no_pin"} HTTP 400

$ (seed.local.sql 실행 후) app_state 읽기
rev 7 saved_at 2026-10-17T16:34:24.102+00:00 players 46 weeks 2 has settings.pin false club 라켓뚱보단
```

config.js 커밋 1ce3d23 푸시 → Actions run 39195088550: `{"conclusion":"success","jobs":[{"conclusion":"success","name":"build"},{"conclusion":"success","name":"deploy"}]}`

배포 주소(https://kimhyeongjun-1204.github.io/dasungwang/)를 앱 내장 브라우저 360×780으로 열어 확인:
```
{ "loaded": true, "facts": "참석\n24명\n경기\n13\n결과 입력\n12/13", "sw": 360, "iw": 360,
  "manifest": "https://kimhyeongjun-1204.github.io/dasungwang/manifest.webmanifest", "swReg": true }
콘솔 오류: 없음
페이지 안에서 supabase-js로: rpc('admin_check', 임의 uuid) → data false, error null
                            from('app_state').update({rev:999}) → "42501 permission denied for table app_state"
```

## 8. `node verify_db.js` (1차, 사용자가 터미널에서 PIN 입력)
```
대상: https://ovnagheqsygclposiemh.supabase.co

읽기·권한
  ok  anon이 app_state를 읽을 수 있음  (rev 7, 선수 46명)
  ok  공개 state에 settings.pin이 없음
  ok  anon이 app_state를 직접 UPDATE하면 거부  (401 42501 permission denied for table app_state)
  ok  anon이 app_state에 직접 INSERT하면 거부  (401 42501 permission denied for table app_state)
  ok  anon이 app_state를 DELETE하면 거부  (401 42501 permission denied for table app_state)
  ok  anon이 admin_secret를 읽으면 거부  (401 42501 permission denied for table admin_secret)
  ok  anon이 admin_session를 읽으면 거부  (401 42501 permission denied for table admin_session)
  ok  anon이 admin_login_guard를 읽으면 거부  (401 42501 permission denied for table admin_login_guard)
  ok  anon이 set_admin_pin을 호출하면 거부  (401 42501 permission denied for function set_admin_pin)

로그인·저장
  ok  맞는 PIN으로 로그인하면 토큰 발급
  ok  admin_check: 발급 토큰은 유효, 임의 토큰은 무효
  ok  틀린 PIN 로그인은 실패 (토큰 없음)  (실패 1회 기록됨)
  ok  무효 토큰으로 저장하면 unauthorized  (400 P0001 unauthorized)
  ok  오래된 rev로 저장하면 stale_rev  (400 P0001 stale_rev)
  FAIL 유효한 토큰 + 최신 rev로 저장하면 성공하고 rev +1 (보낸 settings.pin은 서버가 버림)
       400 42725 operator is not unique: unknown - unknown
  ok  change_pin: 지금 PIN이 틀리면 bad_pin  (400 P0001 bad_pin)
  ok  로그아웃하면 토큰 무효

무차별 대입 잠금 (위의 틀린 PIN 1회 + 아래 4회 = 연속 5회)
  ok  틀린 PIN을 연속 5회 넣으면 잠금, 잠긴 동안은 맞는 PIN 도 거부  (잠금 남은 시간 600초)
```
→ 정상 저장 실패: `save_state`의 연산자 우선순위 버그 (docs/wrong-answers.md 7번). schema.sql을 고쳐서 다시 실행하기로 함.

## 9. 운영 결정: 로그인 실패 잠금 제거
사용자 요청으로 연속 5회 실패 잠금을 없앰(4자리 PIN이라 무차별 대입에 약하다는 점은 안내함). `schema.sql`에서 `admin_login_guard` 테이블과 잠금 로직을 지우고 `drop table if exists public.admin_login_guard;` 추가, `verify_db.js` 잠금 시험은 "틀린 PIN 5번 뒤에도 맞는 PIN으로 로그인됨"으로 바꿈. 같은 수정본에 `save_state` 괄호 수정도 들어 있음.
```
$ node deploy.test.js | tail -1
14 passed
$ node logic.test.js | tail -1
43 passed
$ node --check verify_db.js
(출력 없음, 통과)
```

## 10. `node verify_db.js` (2차, 수정한 schema.sql 실행 후, 사용자가 터미널에서 PIN 입력)
```
$ (schema.sql 재실행 후) admin_login_guard GET, app_state rev
[admin_login_guard] {"code":"PGRST205",…,"message":"Could not find the table 'public.admin_login_guard' in the schema cache"} HTTP 404
[app_state rev] [{"rev":7}]

$ node verify_db.js
대상: https://ovnagheqsygclposiemh.supabase.co

읽기·권한
  ok  anon이 app_state를 읽을 수 있음  (rev 7, 선수 46명)
  ok  공개 state에 settings.pin이 없음
  ok  anon이 app_state를 직접 UPDATE하면 거부  (401 42501 permission denied for table app_state)
  ok  anon이 app_state에 직접 INSERT하면 거부  (401 42501 permission denied for table app_state)
  ok  anon이 app_state를 DELETE하면 거부  (401 42501 permission denied for table app_state)
  ok  anon이 admin_secret를 읽으면 거부  (401 42501 permission denied for table admin_secret)
  ok  anon이 admin_session를 읽으면 거부  (401 42501 permission denied for table admin_session)
  ok  anon이 set_admin_pin을 호출하면 거부  (401 42501 permission denied for function set_admin_pin)

로그인·저장
  ok  맞는 PIN으로 로그인하면 토큰 발급
  ok  admin_check: 발급 토큰은 유효, 임의 토큰은 무효
  ok  틀린 PIN 로그인은 실패 (토큰 없음)  (실패 1회 기록됨)
  ok  무효 토큰으로 저장하면 unauthorized  (400 P0001 unauthorized)
  ok  오래된 rev로 저장하면 stale_rev  (400 P0001 stale_rev)
  ok  유효한 토큰 + 최신 rev로 저장하면 성공하고 rev +1 (보 낸 settings.pin은 서버가 버림)  (rev 7 → 8)
  ok  change_pin: 지금 PIN이 틀리면 bad_pin  (400 P0001 bad_pin)
  ok  로그아웃하면 토큰 무효

잠금 없음 (운영 판단)
  ok  틀린 PIN을 5번 넣은 뒤에도 맞는 PIN으로 로그인됨

17 passed, 0 failed
```
("실패 1회 기록됨" 문구는 잠금을 없앤 뒤 맞지 않아 이 실행 뒤에 "null 반환"으로 고침.)

아직 안 한 것: 배포 주소에서 실제 PIN으로 잠금 해제 → 저장 → 새로고침, 두 기기 동시 저장. (같은 흐름은 로컬 가짜 서버에서만 확인함, 5번 참고)

## 11. 돼장 요청(Claude) 기능: 테스트 먼저
```
$ node logic.test.js   (조건·applyPlan 테스트 21개를 먼저 추가한 상태)
  FAIL 8명: 같은 팀 금지(no_partner) 조건이면 두 사람은 절대 한 팀이 안 됨
  FAIL 10명: 같은 팀 금지(no_partner) 조건이면 두 사람은 절대 한 팀이 안 됨
  FAIL 12명: 같은 팀 금지(no_partner) 조건이면 두 사람은 절대 한 팀이 안 됨
  FAIL 같은 경기 금지(no_same_game): 두 사람이 한 경기에 같이 안 들어감
  FAIL 같은 팀 희망(want_partner): 두 사람이 한 번은 파트너가 됨
  FAIL 추가출전 지정(extra_prefer): 홀수 인원이면 지정한 사람이 추가출전
  FAIL 추가출전 제외(extra_avoid): 지정한 사람은 추가출전이 안 됨
  FAIL applyPlan: … (13개)
  FAIL validateWeek: 저장된 조건을 어기면 rule 경고
  FAIL ruleText: 조건을 사람이 읽는 문장으로
44 passed        (기존 43개 + "조건이 있어도 전원 공식 2경기" 1개는 처음부터 통과)

$ node deploy.test.js  (rematch 클라이언트 테스트 2개 추가 직후)
  FAIL api.rematch: 토큰과 요청을 rematch 함수로 보내고 plan·설명을 돌려받음
  FAIL api.rematch: 함수가 ok:false면 code로 reject (unauthorized, ai_limit …)
14 passed
```
구현 후:
```
$ node logic.test.js | tail -1
64 passed
$ node deploy.test.js | tail -1
17 passed
$ (23명 자동 편성 시간, 같은 무작위 입력)
수정 전 코드: 1126ms / 수정 후 조건 없음: 1296ms / 수정 후 조건 4개: 1440ms
```

## 12. 돼장 요청 화면 확인 (로컬 가짜 서버, 가짜 Claude는 낱말로 흉내)
360×780, 10/7 주, PIN 1234로 관리 화면에서 확인. 페이지에서 읽은 값:
| 확인 | 결과 |
|---|---|
| 카드 표시 | "돼장 요청" 카드, 보내기 활성, scrollWidth 360 |
| "조영재랑 김성곤 같은 팀 금지" | 보내는 동안 "고치는 중" 표시 → 미리보기: 조건 추가, 캐비어·랍스터만 "다시 짬", 3경기 모두 "바뀜", "캐비어·랍스터조에 입력된 결과 3경기가 새 편성으로 바뀌면서 지워져요.", "점검 통과: 전원 공식 2경기, 파트너 중복 없음, 조건 지킴" |
| 적용 | 토스트 "요청을 반영했어요. 점검 결과를 확인하고 저장해 주세요.", 저장 바 나타남, 조건 목록 "조영재·김성곤 같은 팀 금지 [지우기]", 입력칸 비워짐 |
| "돼지갈비·닭갈비 2경기 서민희랑 이선미 바꿔줘" | 2경기만 "바뀜"(이선미·이태훈 vs 서민희·육민주), 나머지 그대로, 점검 통과 |
| 미리보기 중 편성을 바꾸고 적용 | "그사이 편성이 바뀌었어요. 요청을 다시 보내 주세요.", 미리보기 닫힘 |
| 조건 있는 상태에서 A조 자동 편성 5번 | 조영재·김성곤 한 팀 0번 |
| 저장 → 새로고침 | 조건 유지 |
| 조건 지우기 → 되돌리기 | 0개 → 1개 |
| 빈 요청 | "요청을 먼저 적어 주세요." |
| 알 수 없는 요청 | "바뀌는 경기가 없어요." + (수정 후) 닫기 버튼만 |

아직 안 한 것: 실제 Claude 호출(`supabase/functions/rematch`) — API 키와 함수 배포 뒤 `node verify_ai.js`로 확인 예정.

## 13. Edge Function rematch 실제 배포 확인
```
$ curl -X OPTIONS .../functions/v1/rematch (Origin: github.io)      → HTTP 200
$ curl -X POST .../functions/v1/rematch (apikey만, 가짜 토큰)        → {"ok":false,"code":"unauthorized"} HTTP 200
$ curl -X POST .../functions/v1/rematch (apikey+Bearer, 가짜 토큰)   → {"ok":false,"code":"unauthorized"} HTTP 200
```

## 14. `node verify_ai.js @req1.txt 2026-10-28` (사용자가 PIN 입력, 저장 안 함)
요청 파일 내용: "김성곤이랑 유성준은 같은 팀 하지 말아 줘"
```
주: 2026-10-28, 참석 26명, 경기 15개
요청: 김성곤이랑 유성준은 같은 팀 하지 말아 줘

Claude 설명: 김성곤·유성준 같은 팀 금지 조건을 걸었어요. 지금 캐비어·랍스터(A조) 1경기와 3경기에서 두 분이 같은 팀이라 A조만 다시 짜요. 결과가 입력된 경기는 없어서 기록에는 영향이 없 어요.
계획: {"rules_add":[{"type":"no_partner","players":["p005","p001"]}],"rules_remove":[],"pool_moves":[],"regenerate":[],"edits":[]}
다시 짠 조: A
반영 못 한 것: 없음
점검: 이영승·육민주 파트너가 12경기와 14경기에서 겹쳐요 / 박 희수: 공식 0경기 (2경기여야 해요) / 이태훈: 공식 1경기 (2경기여야 해요)
시간 7.5초, 모델 claude-opus-5-5, 입력 4866 / 출력 332 토큰, 약 $0.0261
```
점검 경고 원인 확인 (지금 저장된 10/28 편성, 위 계획 적용 전):
```
지금 편성 점검: 유성준·김성곤 파트너가 1경기와 3경기에서 겹쳐요 / 유성준·주성모 파트너가 2경기와 4경기에서 겹쳐요 / 이영승·육민주 파트너가 13경기와 15경기에서 겹쳐요
박희수 등록조 B 이번주 편성조 B 출전 경기 조 A,A,B(추가)
이태훈 등록조 B 이번주 편성조 B 출전 경기 조 A,B
```
→ 이영승·육민주 겹침은 원래 C조 편성에 있던 것. 박희수·이태훈은 편성 조는 B인데 A조 경기에 직접 넣어 둔 상태라, A조를 참석자 편성 조 기준으로 다시 짜면서 A조에서 빠짐(앱의 regenPool이 "빌려 온 사람"을 모름).

## 15. 지옥도↑·천국도↓ 조 옮기기 + 다른 조 경기에 직접 넣어 둔 사람 처리
돼장 요청(밴드 대화): 지옥도를 다음 주에 한 조 위(예: 소갈비 → 랍스터)에서 경기하게. 사용자 결정: 천국도도 한 조 아래로, 버튼 방식.
```
$ node logic.test.js   (tierShift·borrowed 테스트 6개 먼저 추가)
  FAIL tierShift: 지옥도는 한 조 위로, 천국도는 한 조 아래로   — L.tierShift is not a function
  FAIL tierShift: … (2개 더)
  FAIL regenPool: 편성 조는 B인데 공식 경기가 전부 A조에 있는 사람은 A조를 다시 짤 때 함께 짬 — b3가 빠짐
  FAIL regenPool: 두 조에 나눠 들어간 사람은 split으로 알려 줌
  FAIL applyPlan: 다시 짠 조에 나눠 들어간 사람이 있으면 warnings
64 passed
```
첫 구현에서 "공식 경기가 한 조에만 있으면 그 조 사람"으로 보게 했더니 기존 테스트 `applyPlan pool_moves`가 깨짐(조를 옮긴 사람을 옛 경기 위치로 되돌림) → 편성 조를 따로 옮긴 사람(편성 조 ≠ 등록 조)과 이번에 옮긴 사람은 편성 조를 그대로 믿도록 고침. "원래 조로 되돌리기" 테스트 추가.
```
$ node logic.test.js | tail -1
71 passed
$ node deploy.test.js | tail -1
17 passed
```
실제 데이터(rev 56)로 14번의 Claude 계획을 다시 적용 (읽기만):
```
rev 56 | 다시 짠 조: A | 경고: 이태훈: 두 조 경기에 나눠 들어가 있어서 A조를 다시 짜면 경기 수가 맞지 않아요. 한 조로 옮겨 주세요.
점검: 이영승·육민주 파트너가 12경기와 14경기에서 겹쳐요 / 이태훈: 공식 1경기 (2경기여야 해요)
10/28 지옥도·천국도 이동 후보: 김성곤 A→B(heaven), 양회욱 B→A(hell), 김예슬 B→C(heaven), 용현정 B→C(heaven), 이정찬 B→A(hell), 육민주 C→B(hell), 이영승 C→B(hell)
```
(박희수 "공식 0경기" 경고는 사라짐. 이태훈은 이름을 짚어 경고.)

화면 확인: 로컬 가짜 서버에 실제 데이터 사본(rev 56)을 넣고 360×780, 10/28 주:
| 확인 | 결과 |
|---|---|
| 버튼 | "지옥도↑ · 천국도↓ 조 옮기기" |
| 누름 | "이렇게 옮길까요?" + 위 7명 목록(조 → 조, 등급) + 옮기기/취소 |
| 옮기기 | "지옥도 4명은 한 조 위로, 천국도 3명은 한 조 아래로 옮겼어요. 자동 편성을 다시 눌러 주세요.", 칩에 ↑/↓ 표시와 "○○조에서 경기" 설명 |
| 전체 자동 편성 | 캐비어·랍스터 7명·4경기 / 소갈비·양갈비 10명·5경기 / 돼지갈비·닭갈비 9명·5경기, 점검 "참석자 전원 공식 2경기, 파트너 중복 없음", scrollWidth 360 |

## 16. rematch 함수 다시 배포 후 `node verify_ai.js @req2.txt 2026-10-28` (사용자가 PIN 입력, 저장 안 함)
요청 파일 내용: "지옥도는 다 한 조 위에서, 천국도는 한 조 아래에서 뛰게 해 줘"
```
주: 2026-10-28, 참석 26명, 경기 15개
요청: 지옥도는 다 한 조 위에서, 천국도는 한 조 아래에서 뛰게 해 줘

Claude 설명: 천국도 김성곤(A→B), 김예슬·용현정(B→C)은 한 조  아래로, 지옥도 양회욱·이정찬(B→A), 육민주·이영승(C→B)은 한 조 위로 옮겼어요. 김형준·조영재는 이미 맨 위 조(캐비어·랍스터) 의 지옥도이고, 김용숙·조인규는 이미 맨 아래 조(돼지갈비·닭갈 비)의 천국도라서 그대로 두었어요. 세 조 모두 다시 짜지지만,  결과가 입력된 경기는 없어서 기록에는 영향이 없어요.
계획: {"rules_add":[],"rules_remove":[],"pool_moves":[{"player":"p005","pool":"B"},{"player":"p011","pool":"A"},{"player":"p028","pool":"A"},{"player":"p012","pool":"C"},{"player":"p025","pool":"C"},{"player":"p041","pool":"B"},{"player":"p043","pool":"B"}],"regenerate":[],"edits":[]}
다시 짠 조: A, B, C
반영 못 한 것: 없음
점검: 통과
시간 11.3초, 모델 claude-opus-5-5, 입력 5235 / 출력 619 토큰, 약 $0.0333
```
→ 버튼(tierShift)이 고른 7명과 같음.

## 17. 지옥도·천국도: "전부 옮길까요?" 대신 후보 이름 버튼으로 한 명씩
사용자 요청: 후보를 지옥도(…)/천국도(…)로 나눠 보여 주고, 누른 사람만 옮기기.
```
$ node logic.test.js   (tierCandidates 테스트 2개 먼저 추가)
  FAIL tierCandidates: 지옥도·천국도 후보 전부 (이미 옮긴 사람은 moved:true, 위·아래 조 없으면 빠짐) — L.tierCandidates is not a function
  FAIL tierCandidates: 참석 안 한 사람은 후보 아님 — L.tierCandidates is not a function
71 passed
(구현 후)
73 passed
$ node deploy.test.js | tail -1
17 passed
```
화면 확인 (실제 데이터 사본 rev 56, 360×780, 10/28, 임시저장 지운 뒤):
| 확인 | 결과 |
|---|---|
| 처음 | "지옥도 · 한 조 위에서 0/4명 옮김: 양회욱 ↑랍스터, 이정찬 ↑랍스터, 육민주 ↑양갈비, 이영승 ↑양갈비" / "천국도 · 한 조 아래에서 0/3명 옮김: 김성곤 ↓양갈비, 김예슬 ↓닭갈비, 용현정 ↓닭갈비", 저장 바 없음 |
| 양회욱 누름 → 다시 누름 | "양회욱: 캐비어·랍스터조에서 경기해요. 자동 편성을 다시 눌러 주세요." ↔ "양회욱: 원래 조(소갈비·양갈비)로 돌아왔어요. …" |
| 이정찬·김성곤만 누르고 전체 자동 편성 | 1/4명, 1/3명 옮김 → 캐비어·랍스터 6명·3경기 / 소갈비·양갈비 11명·6경기 / 돼지갈비·닭갈비 9명·5경기, 점검 "참석자 전원 공식 2경기, 파트너 중복 없음", scrollWidth 360 |

## 18. 지옥도·천국도: 참석자·방향 드롭다운 + 확인, 구역 여백 늘림
사용자 요청: 이름 버튼 대신 "내 이름" 드롭다운처럼 참석자와 승급/하향을 골라 확인. 주제가 바뀌는 곳 위아래 여백 늘리기.
```
$ node logic.test.js   (shiftTarget 테스트 먼저 추가)
  FAIL shiftTarget: 등록 조 기준으로 한 조 위(up)/아래(down)/원래 조(back), 없으면 null — L.shiftTarget is not a function
73 passed
(구현 후)
74 passed
$ node deploy.test.js | tail -1
17 passed
```
화면 확인 (실제 데이터 사본 rev 56, 360×780, 10/28):
| 확인 | 결과 |
|---|---|
| 안내 | "지옥도 한 조 위 추천: 양회욱, 이정찬, 육민주, 이영승" / "천국도 한 조 아래 추천: 김성곤, 김예슬, 용현정" |
| 참석자 드롭다운 | 조별 묶음 캐비어·랍스터 5 / 소갈비·양갈비 11 / 돼지갈비·닭갈비 10, 후보에 "· 지옥도"/"· 천국도" 표시 |
| 김성곤 고름 | 방향이 "한 조 아래로 (하향)"으로 자동 선택 → 확인 → "김성곤: 소갈비·양갈비조에서 경기해요. 자동 편성을 다시 눌러 주세요.", "지금 다른 조에서 뛰는 사람 김성곤 (캐비어·랍스터 → 소갈비·양갈비)", 선택 초기화 |
| 김형준(맨 위 조) + 승급 | "김형준: 맨 위 조라 더 올릴 수 없어요." |
| 여백·가로 넘침 | 구역 위아래 구분선과 여백(스크린샷 확인), scrollWidth 360 |

## 19. 지옥도·천국도 추천 문구 두 줄 제거 (사용자 요청)
```
$ node logic.test.js | tail -1
74 passed
$ node deploy.test.js | tail -1
17 passed
```
화면 확인 (실제 데이터 사본, 10/28): 구역 첫 줄 "지옥도·천국도 조 옮기기 고른 사람만 옮겨져요. …" 다음 바로 "참석자" 드롭다운, "추천" 문구 없음, 드롭다운의 지옥도·천국도 표시 7개는 그대로.

## 20. 돼블스플랜(승부 예측) 1단계 — 브랜치 feat/daebles-plan (2026-11-14, Node v22.14.0)
### 로직 테스트 먼저 (구현 전)
```
$ node logic.test.js   (예측 테스트 28개 추가, logic.js는 그대로)
  FAIL predictionDeadline: 그 날 17:30 KST (= 08:30 UTC)
  FAIL isPredictionClosed: 17:29:59는 열림, 17:30:00부터 마감
  FAIL validatePicks: 서로 다른 4경기·a/b면 오류 없음
  FAIL validatePicks: 3개·5개·배열 아님은 count
  FAIL validatePicks: 중복 경기·없는 경기·잘못된 side
  FAIL 하이리스크 4경기 모두 적중 → hit +3
  FAIL 하이리스크 하나 틀림 → miss -1
  FAIL 안전형 적중 +1, 실패 0
  FAIL 결과가 덜 나왔고 틀린 게 없으면 pending, 보너스 0
  FAIL 대기 중이어도 하나 틀리면 즉시 miss
  FAIL 고른 경기가 편성에서 사라지면 check, 보너스 0
  FAIL 사라진 경기가 있으면 다른 경기가 틀려도 check (자동 처리 안 함)
  FAIL 선수 자리가 빈 경기(무효)는 check
  FAIL 주가 없거나 픽이 4개가 아니면 check
  FAIL bonusByPlayer: 주차별 합계, 공개 안 된 주·없는 주는 0
  FAIL standings: 보너스 없으면 기존과 같은 순서·순위
  FAIL standings: 보너스 합산으로 순위, 공식 승은 그대로
  FAIL standings: 합계 동률은 같은 순위, 패 적은 쪽이 위 (기존 동률 규칙)
  FAIL popularPicks: 팀별 인원 순위, 경기 안 비율, 0명·없는 경기 제외
  FAIL popularPicks: 방식 필터
  FAIL pickChanges: 최근 1시간 이벤트의 증감 합 (방식 필터)
  FAIL pickBadges: 상한가는 경기 안 70% 이상, 작전주는 가장 많이 걸린 선수 1명
  FAIL closeFromPredictions: 두 방식 합산 마감 비율 (prediction_close 모양)
  FAIL closingReport: 결과가 다 안 나오면 ready false
  FAIL closingReport: 상한가·폭락주·역배 적중·수익·적중자
  FAIL closingReport: 마감 스냅숏이 있으면 그 비율을 씀 (마감 후 수정과 무관)
  FAIL closingReport: 스냅숏이 없으면 예측으로 계산, 소수 픽 승이 없으면 역배 null
75 passed
```
- 27개 FAIL. 통과 75 = 기존 74 + "지옥도·천국도는 보너스와 무관"(기존 tierOf만 써서 구현 전에도 통과)
```
$ node logic.test.js   (logic.js 구현 후)
102 passed
$ node logic.test.js   (작은 추세선 pickTrend 테스트 1개 먼저 추가)
  FAIL pickTrend: 지금 인원에서 거꾸로 빼 가며 만든 누적 인원 추이 (오래된 것부터, 최대 12점)
       L.pickTrend is not a function
102 passed
$ node logic.test.js   (구현 후)
103 passed
```
### remote.js 테스트 먼저
```
$ node deploy.test.js   (예측 API 테스트 4개 추가, remote.js는 그대로)
  FAIL api.watchPredictions: Realtime이 없거나 꺼져 있으면 구독 안 하고 live=false
  FAIL api 예측: counts·events·close·predictions를 그 주 기준으로 읽음
  FAIL api.submitPrediction: RPC 이름·인자, 마감 후는 closed 코드
  FAIL api 예측 관리: 토큰과 함께 목록·수정·삭제, 마감 스냅숏
17 passed
$ node deploy.test.js   (구현 후)
21 passed
```
### 가짜 서버로 DB 검증 스크립트 미리 돌리기 (실제 DB 아님)
`tools/mock_supabase.js`(PORT 8790, live_state.json)에 대고 실행. 가짜 서버는 schema.sql을 JS로 흉내 낸 것이라 SQL 자체를 검증한 것은 아님.
```
$ VERIFY_URL=http://localhost:8790 ADMIN_PIN=1234 node verify_db.js --predict
대상: http://localhost:8790


돼블스플랜 예측 (테스트 날짜 2000-01-05 · 2099-12-30, app_state 읽기만)
  ok  관리자 로그인 + 명단에서 선수 2명 읽기 (읽기만)  (rev 7)
  ok  이전 시험 찌꺼기 정리 + 테스트 주 만들기 (2000·2099년만)
  ok  테스트 주 함수: 실제 날짜는 test_date_only, 무효 토큰은 unauthorized
  ok  anon이 predictions에 직접 INSERT하면 거부  (401 42501 permission denied for table predictions)
  ok  anon이 prediction_counts에 직접 INSERT하면 거부  (401 42501 permission denied for table prediction_counts)
  ok  anon이 prediction_events에 직접 INSERT하면 거부  (401 42501 permission denied for table prediction_events)
  ok  anon이 prediction_close에 직접 INSERT하면 거부  (401 42501 permission denied for table prediction_close)
  ok  제출 거부: 3개 → bad_count
  ok  제출 거부: 5개 → bad_count
  ok  제출 거부: 중복 경기 → dup_match
  ok  제출 거부: 없는 경기 → bad_match
  ok  제출 거부: 잘못된 side → bad_side
  ok  제출 거부: 명단에 없는 선수 → bad_player
  ok  제출 거부: 없는 방식 → bad_mode
  ok  마감 후 제출 거부 → closed
  ok  정상 제출 → counts +1 (방식별), 이벤트 +4
  ok  마감 전 anon이 predictions를 읽으면 0행
  ok  수정하면 이전 선택은 감소, 새 선택은 증가 (이벤트 -1/+1)
  ok  방식을 바꾸면 하이리스크 counts는 빠지고 안전형으로 들어감
  ok  관리자 목록: 마감 전에도 전체 보임, 무효 토큰은 unauthorized
  ok  관리자 토큰으로는 마감 후에도 수정 가능, 무효 토큰은 거부
  ok  마감 후에는 anon도 predictions를 읽을 수 있음
  ok  close_snapshot: 마감 전 0, 마감 후 한 번만 채움 (두 번째는 0)  (넣은 행 5)
  ok  스냅숏 뒤 관리자 수정은 마감 비율(prediction_close)을 바꾸지 않음
  ok  관리자 삭제 → counts 원래대로
  ok  정리: 테스트 날짜의 행을 모두 지우고 남은 것 없음  (지운 행 {"predictions":2,"prediction_counts":14,"prediction_events":14,"prediction_close":5,"prediction_test_weeks":2})
  ok  app_state는 그대로 (rev 변화 없음)  (rev 7)

27 passed, 0 failed
```
### 화면 확인 (MOCK_DEMO=1, seed.js 명단으로 만든 가짜 주차·예측, 실제 데이터 아님)
| 확인 | 결과 |
|---|---|
| 예측 탭 11/18 (마감 전) | 배너 "11/18(수) · 승리를 예측하라!", "마감까지 3일 22시간", "참여 14명", 실시간 인기 픽 5팀 + "전체 보기 (16팀)", 체결 3줄 |
| 제출 (김형준, 하이리스크, 4경기) | 토스트 "제출했어요. 마감 전까지 고칠 수 있어요.", 내 예측 카드 4칸 ⏳, localStorage `ddw-pred`에 저장. 같은 사람이 이미 낸 예측이 있어 덮어씀 → 참여 14명 그대로, 이벤트 -1 3건·+1 3건 |
| 같은 경기 다른 팀 누르기 | 선택이 바뀜(4/4 유지). 4개 고른 뒤 나머지 13경기 흐림·버튼 26개 disabled |
| 11/11 (마감·결과 완료) | 장 마감 리포트: 참여 18 / 적중 2 / 실패 16, 상한가 83%, 폭락주 82% "9명이 함께 날렸습니다", 역배 18%, 수익 +4승, 적중자 2명. 전원 공개 18명 |
| 리포트 크기 | 390×844에서 카드 위 12px ~ 아래 633px(스크롤 없음), 360×780에서도 12~633px |
| 순위 (소갈비·양갈비) | 보너스 칸 추가, 김혜선 공식 6승 +3 → 1위, 표 아래 "승수 = 공식 경기 + 돼블스플랜 보너스" |
| 관리 › 예측 (PIN 1234, 가짜 서버) | 11/18 14명 전체 보임. 권영순 안전형→하이리스크 고치기 저장 → "예측을 저장했어요." / 1경기 삭제(저장 안 함) → "확인 필요 9명" 경고, 되돌리기 후 0명 |
| 마감 넘어가기 (MOCK_NOW=2026-11-18T17:29:30+09:00, 브라우저 시계도 콘솔에서 같은 시각으로) | "마감까지 0:00:27" → 30초 뒤 "장 마감", 예측하기 화면 닫힘, 전원 공개 0명 → 14명 |
| 브라우저 시계가 늦을 때 마감 후 제출 | 서버가 closed → 토스트 "마감됐어요(수요일 17:30). 이제는 돼장만 고칠 수 있어요.", localStorage 저장 안 함 |
| 가로 넘침 | scrollWidth 360(360px) · 390(390px) · 1009(1024px, 세로 스크롤바 15px) |
| 배너 글자와 캐릭터 (360px) | 글자 오른쪽 끝 213px, 돼지 시작 213px(왼쪽 28%는 투명→불투명 마스크라 259px부터 다 보임), 배너 높이 137px |
### 기존 탭 회귀 비교 (main 빌드 vs 이 브랜치, 같은 MOCK_DEMO 데이터, 360×780, 11/11, 내 이름 김형준)
| 탭 | main | 이 브랜치 |
|---|---|---|
| 이번 주 | main 높이 3209px, 글자 839자 | 3209px, 839자 (같음) |
| 내 기록 | 948px, "조 내 8위" | 948px, "조 내 9위" (보너스 합산 순위. 나머지 글자 같음) |
| 순위 | 2248px | 2272px (보너스 칸, 안내 한 줄 추가) |

### 사용자 SQL Editor 실행 1회차 (사용자가 붙여 준 결과)
```
Failed to run sql query: ERROR:  42601: syntax error at or near "language"
LINE 213: language sql stable security definer set search_path = public as $$
          ^
```
원인 확인 (Windows PowerShell 5.1):
```
기본(ANSI) 읽기 줄 수: 402 / UTF8 읽기 줄 수: 406
기본 읽기 213번째 줄: language sql stable security definer set search_path = public as $$
UTF8 읽기 213번째 줄: -- 그 주 경기 id 목록 (app_state의 공개된 주, 없으면 가짜 주). 읽기만 함
```
→ 복사 명령에 `-Encoding UTF8` 필요. schema.sql 파일은 그대로.

### 사용자 SQL Editor 실행 2회차 (`Get-Content supabase\schema.sql -Raw -Encoding UTF8 | Set-Clipboard` 후 Run) → `node verify_db.js --predict`
사용자가 알려 준 결과(전체 출력은 사용자 터미널에만 있음):
```
27 passed, 0 failed
```
그 뒤 anon 키로 실제 DB를 읽기만 해서 확인 (2026-11-14):
```
predictions        전체 200 */0 | 테스트 날짜 200 */0
prediction_counts  전체 200 */0 | 테스트 날짜 200 */0
prediction_events  전체 200 */0 | 테스트 날짜 200 */0
prediction_close   전체 200 */0 | 테스트 날짜 200 */0
prediction_test_weeks (anon) 401 {"code":"42501", …}
app_state 200 [{"rev":382,"saved_at":"2026-11-12T01:42:17.602166+00:00"}]
```
- 새 표 4개가 있고 행 0개(테스트 날짜 2000·2099년 행도 0개 → 정리됨). prediction_test_weeks는 anon 읽기 거부
- app_state 마지막 저장은 11/12 그대로(검증이 쓰지 않음)
- 확인 못 한 것: 실제 DB에서 브라우저 2개로 Realtime 반영(실제 주에 제출해야 해서 하지 않음)

## 21. 인기 픽 바꾸기 (사용자 요청, 브랜치 feat/daebles-popular-tabs, 2026-11-15)
요청: 하이리스크/안전형 필터 대신 조 탭(전체·캐비어·랍스터·소갈비·양갈비·돼지갈비·닭갈비), 선수별로 몇 명이 골랐는지 순위, 막대를 바탕+색 채움으로, 빨간 추세선 빼기.
```
$ node logic.test.js   (선수별 집계 playerPicks 테스트 2개 먼저 추가, 추세선 pickTrend 테스트 1개 삭제)
  FAIL playerPicks: 선수가 들어간 팀을 고른 수를 합친 순위 (동률은 같은 순위, id 순)
       L.playerPicks is not a function
  FAIL playerPicks: 최근 증감(pickChanges 결과)을 선수별로 합침, 고른 경기만 넘기면 그 경기들만
       L.playerPicks is not a function
102 passed
$ node logic.test.js   (구현 후)
104 passed
$ node deploy.test.js
21 passed
```
화면 확인:
| 확인 | 결과 |
|---|---|
| 실제 데이터 복사본(로컬 가짜 서버 8793, 실제 DB 읽기만 해서 복사) + 가짜 예측 20명, 390px | 조 탭 4개 "전체 / 캐비어·랍스터 / 소갈비·양갈비 / 돼지갈비·닭갈비", 추세선 0개, 가로 넘침 없음(scrollWidth 390) |
| 소갈비·양갈비 탭 + 팀별 | 그 조 경기만: 1위 6명 86%, 2위 5명 83% 두 팀(동률 2위) |
| 전체 + 선수별 | 1위 14명(작전주 배지), "전체 보기 (27명)" |
| 360px | 카드 16~344px, 마지막 조 탭 오른쪽 끝 327px, 조 탭 높이 51px, 막대 높이 10px, scrollWidth 360 |
| PR 스크린숏 | MOCK_DEMO(seed.js 가짜 데이터)로 찍음: docs/screenshots/daebles/390-popular-team.jpg, 390-popular-player.jpg |

## 22. 인기 픽 팀별 카드 개편 + 조별 슈퍼매치 (사용자 요청, 같은 브랜치 feat/daebles-popular-tabs, 2026-11-15)
구조 확인: `prediction_counts`(경기·팀·방식별 인원)만으로 계산 가능해서 DB는 바꾸지 않음. 한 사람은 서로 다른 4경기만 고를 수 있어(서버 `pred_check`) 한 경기 양 팀 인원의 합 = 그 경기를 예측한 서로 다른 회원 수. 마감 후에는 `prediction_close`(마감 시점 스냅숏) 사용.
```
$ node logic.test.js   (matchBoard·superMatches·선수별 비율 테스트 6개 먼저 추가)
  FAIL playerPicks: 선택 비율 = 그 선수 경기를 고른 수 중 그 선수 팀을 고른 수 (상대 팀만 고른 경기도 분모에 포함)
  FAIL matchBoard: 경기별 양 팀 인원·비율(분모는 그 경기를 고른 인원), 0명 경기도 오류 없이 포함
       L.matchBoard is not a function
  FAIL matchBoard 배지: 70% 초과 인기 픽(hot), 30% 미만 역배 후보(under), 고른 사람이 5명 미만이면 배지 없음
       L.matchBoard is not a function
  FAIL superMatches: 조마다 예측 인원이 가장 많은 경기 (양 팀·두 방식 합산), 다른 조와는 비교하지 않음
       L.superMatches is not a function
  FAIL superMatches: 공동 1위는 모두, 예측이 없는 조는 없음, 0명·없는 경기는 무시
       L.superMatches is not a function
  FAIL superMatches: 마감 스냅숏(prediction_close 모양, mode 없음)으로도 같은 결과
       L.superMatches is not a function
104 passed
$ node logic.test.js   (구현 후)
110 passed
$ node deploy.test.js
21 passed
```
화면 확인 A — 실제 데이터 복사본(실제 DB를 읽기만 해서 복사) + 가짜 예측 20명, 로컬 가짜 서버 8793, 390px:
| 확인 | 결과 |
|---|---|
| 팀별 카드 14개를 서버 집계(prediction_counts)에서 직접 계산한 값과 비교(인원·%·총 인원·막대 폭·배지·슈퍼매치) | 불일치 0건. 막대 폭 합 100%(예: 42.86% / 57.14%) |
| 조별 최다 | A 7명, B 7명, C 8명 → 슈퍼매치 4경기(C조는 8명 공동 1위 2경기 모두) |
| 조 탭 소갈비·양갈비 | 그 조 6경기만, 슈퍼매치 1경기(총 7명) |
| 선수별 27명을 서버 집계에서 직접 계산한 값과 비교(인원·%·막대) | 불일치 0건. 1위 14명 70% |
| 이번 주 탭 | 경기 번호 옆 "🔥 슈퍼매치 · 7명 참여" 등 4개, scrollWidth 390 |
| 다른 사람 제출 뒤 자동 갱신(이번 주 탭을 건드리지 않고 대기, 로컬은 Realtime 대신 20초 다시 읽기) | 3명 추가 제출 → B조 2경기 6→9명. 14초 뒤 B조 슈퍼매치가 1경기(7명)→2경기(9명), A조는 1·2경기 공동(각 9명)으로 바뀜 |
화면 확인 B — MOCK_DEMO(seed.js 가짜 데이터), 360px:
| 확인 | 결과 |
|---|---|
| 11/11(마감) | "마감 인기 픽 · 마감 시점 집계". 관리자 RPC로 한 명 예측을 다른 경기로 바꾼 뒤: prediction_counts는 바뀌고 prediction_close 16행은 그대로, 카드 14개·슈퍼매치 동일 |
| 11/18 돼지갈비·닭갈비 탭 | 5경기 중 3경기가 0명 → "– 0명 vs – 0명 / 아직 고른 사람이 없어요", 빈 막대, 오류 없음 |
| 마감 전 `predictions` 읽기(가짜 서버 RLS 흉내) | 0행 |
| 예측하기 화면 | 슈퍼매치 경기 3개에 배지, 제출 → "제출했어요…", 참여 14→15명 |
| 순위·관리 › 예측(가짜 서버 PIN) | 순위표 머리글 그대로, 관리 목록 15명 |
| 가로 넘침 | scrollWidth 360 |
확인 못 한 것: 실제 DB의 Realtime 경로(실제 주에 제출해야 함). 한쪽 100% 카드는 가짜 데이터에 없어서 화면으로는 못 봤고 테스트(matchBoard 배지)로만 확인.

## 23. 인기 픽 색 체계: 네이비 + 뮤트 로즈 (사용자 요청, 2026-11-15)
인기 픽 카드(`.pp`) 안에서만 적용. 다른 화면의 토큰(--bg, --text 등)과 배너·장 마감 리포트의 핑크는 그대로.
```
$ node deploy.test.js | tail -1
21 passed
```
화면 확인(MOCK_DEMO 가짜 데이터, 390px) — 브라우저가 계산한 색:
| 요소 | 값 |
|---|---|
| 1팀 막대·% | rgb(37, 45, 89) = #252D59 |
| 2팀 막대·% | rgb(198, 83, 120) = #C65378 |
| 카드 배경 / 테두리 | #FFFFFF / rgb(220, 226, 239) = #DCE2EF |
| 기본 글자 / 보조 글자 | rgb(36, 40, 58) = #24283A / rgb(115, 123, 144) = #737B90 |
| 인기 픽 배지 | 배경 #FBE8EF, 글자 #A94365 |
| 역배 후보 배지 | 배경 #EAF1FF, 글자 #315CA8 |
| 슈퍼매치 배지 | 배경 #FFF2D5, 글자 #8B6418 |
| 막대 | 그라데이션 없음(background-image none), 두 막대 사이 흰 선 2px, 카드 그림자 없음 |
| 선수별 | 순위 숫자·막대 #252D59, 배지 글자 "인기 선수" |
| 가로 넘침 | scrollWidth 390 |

## 24. 인기 선수 배지: 지금 보는 탭(전체 또는 그 조) 안의 1위 (사용자 요청, 2026-11-15)
화면 확인(MOCK_DEMO 가짜 데이터, 11/18, 선수별):
| 탭 | 1위 (인기 선수) | 배지 수 |
|---|---|---|
| 전체 | 주성모 20명 77% | 1 |
| 캐비어·랍스터 | 주성모 20명 77% | 1 |
| 소갈비·양갈비 | 차승운 9명 75% | 1 |
| 돼지갈비·닭갈비 | 조인규 6명 55% | 1 |

## 25. 이번 주 탭 슈퍼매치 경기 카드: 조 색 테두리 2px + 연한 조 색 배경 (사용자 요청, 2026-11-15)
선정 로직·데이터는 그대로. 기존 조 토큰 `--t-mid`(테두리), `--t-tint`(배경), `--t-line`(선수 칸 테두리) 재사용, 새 색 없음.
```
$ node deploy.test.js | tail -1
21 passed
```
화면 확인(MOCK_DEMO, 11/18, 390px) — 브라우저가 계산한 값(창 배율 0.8이라 2px → 1.6px로 표시):
| 경기 | 테두리 | 배경 |
|---|---|---|
| 캐비어·랍스터 4경기 (슈퍼매치 12명) | 1.6px rgb(184, 64, 58) = --gA | rgb(251, 238, 239) |
| 소갈비·양갈비 1경기 (슈퍼매치 7명) | 1.6px rgb(46, 139, 87) = --gB | rgb(234, 244, 238) |
| 돼지갈비·닭갈비 4경기 (슈퍼매치 6명) | 1.6px rgb(210, 100, 138) = --gC | rgb(253, 238, 243) |
| 일반 경기 (예: 캐비어·랍스터 1경기) | 0.8px rgb(220, 226, 236) (기존) | 흰색 (기존) |
경기 카드 17개 중 슈퍼매치 3개, scrollWidth 390.

## 26. 조별 고정(캐비어·랍스터 1 · 소갈비·양갈비 2 · 돼지갈비·닭갈비 1) · 하이리스크 실패 -2 · 예측하기 조별 배너 (돼장 결정, 브랜치 feat/daebles-quota, 2026-11-16)
시작 전 실제 DB(읽기만): 11/18 prediction_counts 0행(제출 0건), 조 A=캐비어·랍스터 B=소갈비·양갈비 C=돼지갈비·닭갈비, 11/18 경기 A 3 · B 6 · C 5.
```
$ node logic.test.js   (조별 고정·-2 테스트 먼저)
  FAIL PREDICT.quota: 캐비어·랍스터(A) 1 · 소갈비·양갈비(B) 2 · 돼지갈비·닭갈비(C) 1, 합 4
  FAIL validatePicks 조별 고정: A1·B2·C1이면 통과, 아니면 quota
  FAIL validatePicks 조별 고정: 한 조 경기가 모자라 채울 수 없는 주는 예전처럼 아무 4경기
  FAIL quotaStatus: 조별로 몇 개 골랐는지·더 고를 수 있는지
  FAIL 하이리스크 하나 틀림 → miss -2
  FAIL 대기 중이어도 하나 틀리면 즉시 miss
  FAIL bonusByPlayer: 주차별 합계, 공개 안 된 주·없는 주는 0
107 passed
$ node logic.test.js   (구현 후)
114 passed
$ node deploy.test.js   (bad_quota 코드·schema.sql 고정값 = logic.js 테스트 먼저)
  FAIL schema.sql pred_check: 조별 고정(bad_quota)이 logic.js PREDICT.quota와 같음
  FAIL api.submitPrediction: RPC 이름·인자, 마감 후는 closed 코드
20 passed
$ node deploy.test.js   (구현 후)
22 passed
$ VERIFY_URL=http://localhost:8790 ADMIN_PIN=1234 node verify_db.js --predict   (가짜 서버, 실제 DB 아님)
  ok  제출 거부: 조별 고정 어김(A1·B1·C2) → bad_quota
28 passed, 0 failed
```
화면 확인(MOCK_DEMO, 11/18):
| 확인 | 결과 |
|---|---|
| 예측하기 조별 배너 | 캐비어·랍스터조 "1경기 고르기 고름 0/1"(4경기) · 소갈비·양갈비조 "2경기 고르기 고름 0/2"(8경기) · 돼지갈비·닭갈비조 "1경기 고르기 고름 0/1"(5경기) |
| 캐비어·랍스터 1경기 고른 뒤 | 같은 조 4경기 중 3경기 흐림, 다른 경기 버튼 disabled. 같은 경기 다른 팀으로는 바뀜 |
| 소갈비·양갈비 2경기 고른 뒤 | 8경기 중 6경기 흐림 |
| 다 고른 뒤 | 배너 "고름 1/1 ✓ · 2/2 ✓ · 1/1 ✓", 아래 바 "선택 4/4 🔥 하이리스크 +3 / −2" → 제출 성공 |
| 하이리스크 카드 | "하나라도 틀리면 −2승" |
| 서버 규칙(가짜 서버 RPC 직접) | 캐비어·랍스터 2경기 넣으면 bad_quota |
| 내 예측 카드 | 4칸을 조 순서로, 이름 앞에 조 색 점 |
| 데모 예측 32건 | 조별 고정 위반 0건 |
| 가로 넘침(헤드리스 Chrome 390px) | scrollWidth 390 |

### 26-1. 배포·SQL·실제 DB 확인 (2026-11-16)
1. PR #3 머지 → `Deploy to GitHub Pages` (fb978ff) `completed success`
2. 사용자가 SQL Editor에서 `Get-Content supabase\schema.sql -Raw -Encoding UTF8 | Set-Clipboard` 후 Run → 완료
3. 사용자가 `node verify_db.js --predict` 실행 → 사용자 보고: 모두 통과 (가짜 서버 미리 실행 결과는 28 passed, 0 failed. 실제 DB 전체 출력은 사용자 터미널에만 있음)
4. 그 뒤 anon 키로 실제 DB를 읽기만 해서 확인:
```
predictions 테스트 날짜 행 */0
prediction_counts 테스트 날짜 행 */0
prediction_events 테스트 날짜 행 */0
prediction_close 테스트 날짜 행 */0
app_state {"rev":382,"saved_at":"2026-11-12T01:42:17.602166+00:00"}
11/18 집계 행 */0
```
- 검증용 테스트 날짜(2000·2099년) 행은 남지 않았고, app_state는 11/12 저장본 그대로(검증이 쓰지 않음). 11/18 실제 제출은 아직 0건
- 확인 못 한 것: 실제 DB에서 Realtime 반영(회원 제출이 들어온 뒤 휴대폰 2대로)

## 27. 예측 제출 전 이름 확인 창 (사용자 요청, 브랜치 feat/daebles-name-confirm, 2026-11-16)
로그인이 없어서 이름을 잘못 고르면 다른 사람 예측을 덮어쓰므로, 제출하기를 누르면 아래에서 확인 창이 올라옴: "이 이름으로 제출할까요?", 이름(크게)·조, 경고 문구, 방식, 고른 4경기(조 순서). [이름이 달라요] [네, ○○(으)로 제출].
```
$ node logic.test.js | tail -1
114 passed
$ node deploy.test.js | tail -1
22 passed
```
화면 확인(MOCK_DEMO, 11/18):
| 확인 | 결과 |
|---|---|
| 제출하기 누름 | 확인 창 열림, '네' 버튼에 초점, 서버 집계 합 68 그대로(아직 안 보냄) |
| 이름이 달라요 | 창 닫힘, 고른 4경기 유지, 초점이 이름 칸(me-select)으로, 집계 68 그대로 |
| 어두운 바깥 누름 | 창 닫힘 |
| 네, 유성준(으)로 제출 | "제출했어요. 마감 전까지 고칠 수 있어요.", 내 예측 카드 "내 예측 · 유성준" |
| 헤드리스 Chrome 390×844 | 확인 창이 한 화면에 들어감, scrollWidth 390 |

## 28. 주식 용어 빼고 쉬운 말로 (사용자 요청, 브랜치 feat/daebles-plain-words, 2026-11-16)
| 전 | 후 |
|---|---|
| 체결 / 매수(빨강) | 방금 들어온 예측 / 선택(남색) |
| 배너 칩 "장 마감" | "예측 마감" |
| 장 마감 리포트 제목 "돼블스플랜 장 마감" | "돼블스플랜 예측 결과" |
| 📈 오늘의 상한가 "가장 많이 걸렸고 기대대로 승리" | 👍 인기 팀 승리 "가장 많이 골랐고 예상대로 이겼어요" |
| 📉 폭락주 "N명이 함께 날렸습니다" | 😱 인기 팀 패배 "N명이 함께 틀렸어요" |
| 💰 이번 주 수익 | 🏅 이번 주 보너스 |
`역배 적중`·`역배 후보`·`인기 픽`은 주식 용어가 아니라 그대로 둠.
```
$ node deploy.test.js   (app.js 화면 문구 주식 용어 금지 테스트 먼저)
  FAIL app.js 화면 문구에 주식 용어를 쓰지 않음 (사용자 요청 2026-11-16, 주석은 제외)
       남은 주식 용어: 체결, 매수, 장 마감, 상한가, 폭락, 수익
22 passed
$ node deploy.test.js   (바꾼 뒤)
23 passed
$ node logic.test.js | tail -1
114 passed
```
화면 확인(MOCK_DEMO, 헤드리스 Chrome 390px): "방금 들어온 예측", 배너 "예측 마감", 결과 카드 "돼블스플랜 / 예측 결과", scrollWidth 390.

## 29. 내 기록에 돼블스플랜 보너스 표시 (사용자 문의 "적중했는데 반영이 안 된다", 브랜치 fix/me-bonus-display, 2026-11-19)
원인: 보너스는 순위표에만 계산돼 있었고, 내 기록의 승수 칸은 공식 경기만 보여서(라벨 "누적 공식전") 적중이 반영 안 된 것처럼 보였음. 조 내 순위는 이미 보너스를 더한 값이었음. 공식 경기 없이 예측 보너스만 있는 사람은 순위가 "–"로 나오고 조 인원 수에서도 빠졌음.
| 전 | 후 |
|---|---|
| "2승 0패 / 누적 공식전" (보너스 +3 있어도) | "5승 0패 / 공식 2승 · 보너스 +3" |
| 보너스만 있는 사람: 순위 "–", 배너 "기록 대기" | 순위·배너에 조 내 순위 표시, 조 인원에 포함 |
| 보너스 0 | 기존 표시 그대로 ("누적 공식전") |
```
$ node logic.test.js   (meRecord 테스트 5개 먼저)
  FAIL meRecord: 보너스가 없으면 공식전만 (기존 표시 그대로)
  FAIL meRecord: 보너스 +3이면 합계 승수와 내역을 같이
  FAIL meRecord: 하이리스크 실패 -2로 합계가 음수여도 그대로 보여 줌 (순위표와 같은 − 기호)
  FAIL meRecord: 공식 경기 없이 예측 보너스만 있어도 기록 있음
  FAIL meRecord: 행이 없거나 아무 기록도 없으면 has=false
114 passed
$ node logic.test.js | tail -1   (구현 뒤)
119 passed
$ node deploy.test.js | tail -1
23 passed
```
화면 확인(MOCK_DEMO, MOCK_NOW=2026-11-19T09:40+09:00, 헤드리스 Chrome 360·390px):
| 경우 | 순위표 보너스 | 내 기록 |
|---|---|---|
| 김건율 | +1 | "3위 / 조 내 순위 / 10명", "4승 3패 / 공식 3승 · 보너스 +1" |
| 최신웅 (하이리스크 실패) | −2 | "7위", "2승 2패 / 공식 4승 · 보너스 −2 · 결과 미입력 2" |
가로 넘침 없음(360·390). 360px에서 "보너스 −2"가 줄 중간에서 끊기던 것을 조각별 줄바꿈 금지(`.stat span .nw`)로 고침.

## 30. 순위표 열을 총합·승·보너스·패로 (사용자 요청, 같은 브랜치 fix/me-bonus-display, 2026-11-19)
순위는 이미 총합(공식 승 + 보너스) 기준인데 표에는 총합이 없어서, 승 3인 사람이 승 4인 사람과 같은 3위로 보이는 등 순위 근거가 안 보였음.
| 전 | 후 |
|---|---|
| 순위 · 이름 · 승(굵게) · 보너스 · 패 · 승률 | 순위 · 이름 · **총합**(굵게) · 승 · 보너스 · 패 |
| 메달: 승 > 0일 때 | 메달: 총합 > 0일 때 |
| "승수 = 공식 경기 + 돼블스플랜 보너스" | "총합 = 승(공식 경기) + 돼블스플랜 보너스 · 순위는 총합 기준" |
승률은 순위에 쓰이지 않아서 뺌(좁은 화면에서 열 하나를 비우려고).
```
$ node deploy.test.js   (열 순서 테스트 먼저)
  FAIL 순위표 열: 순위·이름·총합·승·보너스·패 (사용자 요청 2026-11-19, 순위 기준인 총합을 맨 앞에)
23 passed
$ node deploy.test.js | tail -1   (바꾼 뒤)
24 passed
$ node logic.test.js | tail -1
119 passed
```
화면 확인(MOCK_DEMO, 360·390px): 머리줄 ["순위","이름","총합","승","보너스","패"], 넘친 칸 0, 가로 넘침 없음. 김건율 "4 | 3 | +1 | 3", 김성곤 "4 | 4 | – | 4"로 같은 3위인 이유가 보임. 처음 열 폭(44/36/44/36px)에서는 "보너스" 머리글이 두 줄로 꺾여서 48px + 줄바꿈 금지로 고침.

## 31. 내 기록 카드: 총합을 크게, 내역을 "공식 승 + 예측 승 | 패"로 나눔 (사용자 요청, 같은 브랜치 fix/me-bonus-display, 2026-11-19)
29번에서는 "4승 3패 / 공식 3승 · 보너스 +1"처럼 한 줄 글로 보여서 예측으로 얻은 승과 패가 눈에 잘 안 들어옴.
| 전 | 후 |
|---|---|
| 큰 숫자 "4승 3패", 아래 작은 글 "공식 3승 · 보너스 +1" | 큰 숫자 "4승 / 총합 · 순위 기준" |
| 예측 적중 횟수 안 보임 | 띠: 공식 승 3 **+** 예측 승 +1(초록, 적중 1 · 실패 0) **│** 패 3 |
| − 보너스도 같은 색 | 예측 승이 −면 빨강, 0이면 기본색 |
- `meRecord`가 문자열 대신 `{ has, total, wins, losses, bonus }`를 돌려줌(화면 문구는 app.js에서 만듦).
- `predictionRecord(state, predictions, pid)` 추가: 공개된 주만 세서 `{ hit, miss, pending, bonus }`. bonus는 `bonusByPlayer`와 같은 값(테스트로 확인).
```
$ node logic.test.js   (테스트 먼저 바꾼 뒤)
  FAIL meRecord ... / FAIL predictionRecord ...   (6 FAIL)
$ node logic.test.js | tail -1   (구현 뒤)
120 passed
$ node deploy.test.js | tail -1
24 passed
```
화면 확인(MOCK_DEMO, MOCK_NOW=2026-11-19T09:40+09:00, 헤드리스 Chrome 360·390px), 가로 넘침 없음, 넘친 칸 0:
| 경우 | 큰 숫자 | 띠 |
|---|---|---|
| 김건율 | 3위 · 4승 | 공식 승 3 + 예측 승 +1(적중 1 · 실패 0) │ 패 3 |
| 최신웅 (하이리스크 실패) | 7위 · 2승 | 공식 승 4 + 예측 승 −2(적중 0 · 실패 1) │ 패 2 |
| 박강호 (예측 안 함) | 1위 · 5승 | 공식 승 5 + 예측 승 0 │ 패 1 (적중 줄 없음) |
사진: docs/screenshots/me-split/after_360.jpg

## 32. 다승왕권 배지: 왕관 빼고 안쪽 여백 넓힘 (사용자 요청, 브랜치 fix/king-chip, 2026-11-19)
순위표 이름 칸이 좁아서(360px에서 약 104px) 배지 안의 왕관(♛)이 글자 위로 꺾여 올라가 이상하게 보였음.
| 전 | 후 |
|---|---|
| `::before`로 왕관 ♛ + 여백 1px 7px | 왕관 없음, 여백 3px 10px |
| 이름 옆에 붙은 채 왕관만 윗줄로 꺾임 (42×36px) | 배지가 통째로 이름 아래 줄로 내려감 (62×25px) |
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 다승왕권 배지: 왕관 없음 + 안쪽 여백 넓힘 (사용자 요청 2026-11-19)
24 passed
$ node deploy.test.js | tail -1   (바꾼 뒤)
25 passed
$ node logic.test.js | tail -1
120 passed
```
화면 확인(MOCK_DEMO, 360px, 돼지갈비·닭갈비조 김진호): 전 `::before` "♛", 후 `none`·padding 3px 10px. 가로 넘침 없음, 넘친 칸 0.
사진: (33번으로 대체되어 삭제)

## 33. 다승왕권·동률 추첨: 글자 배지 빼고 왕관 아이콘만 (사용자 요청, 같은 브랜치 fix/king-chip, 2026-11-20)
32번(여백 넓힘)을 대신함. "다 아니까 글자는 빼고 왕관 하나만" — 순위표 이름 옆과 내 기록 안내 문장의 배지를 금색 왕관 SVG(18px)로 바꿈.
- 왕관에는 `role="img"` + `aria-label`(다승왕권 / 동률 추첨)을 붙여 화면 읽기 프로그램에서는 구분되게 함.
- `.chip.king`·`.chip.lot`은 다른 곳(돼블스플랜 마감 상태, 대진 "바뀜", 결과 "왼쪽/오른쪽 승")에서도 써서 스타일은 main 그대로 둠. 처음엔 지웠다가 grep으로 3곳 더 쓰는 걸 보고 되돌림 → 테스트에 "배지 스타일 유지" 조건 추가.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 다승왕권·동률 추첨: 글자 배지 없이 왕관 아이콘만 (사용자 요청 2026-11-20)
24 passed
$ node deploy.test.js | tail -1   (바꾼 뒤)
25 passed
$ node logic.test.js | tail -1
120 passed
```
화면 확인(MOCK_DEMO, 360·390px, 세 조 모두): 전 배지 글자 2개씩 → 후 배지 0개, 왕관 2개씩(18px, 라벨 다승왕권/동률 추첨). 가로 넘침 없음, 넘친 칸 0.
사진: docs/screenshots/crown/before_after_360.jpg

## 34. "결과 미입력" → 경기날 17:30 이후에만 "결과 대기" (사용자 요청, 같은 브랜치 fix/king-chip, 2026-11-20)
공개된 다음 주 대진도 결과가 없다는 이유로 "결과 미입력 2경기"로 보였음. 아직 안 한 경기를 미입력이라 부르면 안 됨.
| | 그 날 17:30 KST 전 | 17:30 이후 (결과 없음) | 결과 있음 |
|---|---|---|---|
| 순위표 이름 아래 | 표시 없음, 참가 주에도 안 셈 | `· 결과 대기 N경기` | 승/패 |
| 이번 주 경기 카드 | `경기 전` (배너 `경기 전`) | `결과 대기` (배너 `결과 0/N`) | `결과 입력됨` |
- `logic.standings(state, { now })`: 결과 없는 경기 중 시작 전은 `upcoming`, 지난 건 `pending`. now를 안 주면 예전처럼 전부 pending(기존 호출·테스트 호환).
- `logic.matchStarted(date, now)`: 시작 시각은 돼블스플랜 마감과 같은 수요일 17:30 KST(`PREDICT.closeUtc`) 하나만 씀.
- 같이 고침: "결과 대기 N경기"가 "결과 / 대기"로 갈라지던 줄바꿈 → 한 덩어리로 다음 줄에 내려감(`.nw`, `keep-all`).
```
$ node logic.test.js   (테스트 먼저)
  FAIL 결과 대기는 그 경기날 17:30(KST) 이후만, 그 전 경기는 upcoming으로 따로
  FAIL matchStarted: 경기날 17:30 KST 경계
120 passed
$ node deploy.test.js   (테스트 먼저)
  FAIL 화면 문구: "결과 미입력" 대신 "결과 대기", 순위 계산에 now 전달
25 passed
$ node logic.test.js | tail -1; node deploy.test.js | tail -1   (바꾼 뒤)
122 passed
26 passed
```
경계 테스트: 10/14 17:29:59 → 시작 전, 17:30:00 → 결과 대기.
화면 확인(MOCK_DEMO, 브라우저 시계 고정, 360·390px):
| 시각 | 11/18 경기 카드 | 배너 | 순위표 (소갈비·양갈비조) |
|---|---|---|---|
| 11/18 15:00 | 경기 전 | 경기 전 ×3조 | 3주·4주·3주·2주 참가, 결과 대기 없음 |
| 11/19 09:40 | 결과 대기 | 결과 0/4·0/8·0/5 | 차승운 "5주 참가 · 결과 대기 2경기" |
가로 넘침 없음, 넘친 칸 0. 사진: docs/screenshots/result-wait/before_after_1730.jpg

## 35. 이번 주 탭: 내 경기 | 전체 + 내 예측 실시간 (사용자 요청, 브랜치 feat/my-matches, 2026-11-20)
수요일 경기 중 불편했던 두 가지: 내 경기만 볼 수 없음, 내 예측이 지금 맞았는지 볼 곳이 이번 주 탭에 없음(돼블스플랜 탭에만 있었음).
- 맨 위 `내 경기 | 전체` 전환. 기본은 **내 경기**(사용자 선택), 마지막 선택은 이 기기에 기억(`ddw-wview`).
  - 내 경기: 내가 뛰는 경기만, 카드 위에 조 이름. 이번 주 경기가 없으면 안내.
  - 이름을 안 고른 기기: 전환 버튼 대신 "내 기록 탭에서 이름을 고르면…" 안내, 전체만.
  - 관리 모드(돼장): 결과 입력 때문에 항상 전체, 전환 버튼 없음.
- `내 예측` 카드(이번 주 탭 위): 픽 4개 ✓✕⏳, `n/4 적중`, 아래 한 줄 — `남은 N경기 다 맞히면 +3승` / `실패 확정 −2승`(안전형 `실패 확정 · 0승`) / `적중 확정 +N승`. 마감 뒤엔 서버의 전원 공개 예측, 마감 전엔 이 기기에 저장한 예측. 마감 전 미제출이면 "돼블스플랜 하러 가기".
- 전체 보기: 내가 고른 경기 머리에 `내 픽 ✓/✕/⏳`, 고른 팀 칸에 테두리.
- 계산은 `logic.livePrediction(pred, week)`(= `scorePrediction` 위에 숫자만) → 순위표 보너스와 같은 기준. 결과 저장 → Realtime → 다시 그리기는 기존 경로 그대로, DB 변경 없음.
```
$ node logic.test.js   (테스트 먼저)
  FAIL livePrediction: 경기 중 내 예측 상태
122 passed
$ node deploy.test.js   (테스트 먼저)
  FAIL 이번 주 탭: 내 경기 | 전체 전환, 기본은 내 경기
26 passed
$ node logic.test.js | tail -1; node deploy.test.js | tail -1   (바꾼 뒤)
123 passed
27 passed
```
화면 확인(MOCK_DEMO, 브라우저 시계 11/18 19:00, 나=서민희 하이리스크, 결과는 화면 확인용으로만 app_state 응답에 넣음):
| 경우 | 내 예측 카드 | 내 경기 | 전체 |
|---|---|---|---|
| 1경기(A)·1경기(C) 결과 | 2/4 적중 · 남은 2경기 다 맞히면 +3승 | 2경기 (C1 WIN, C4 결과 대기) | 17경기, 내 픽 4개(✓⏳⏳✓) |
| + 소갈비 5경기 반대 결과 | 2/4 적중 · 실패 확정 −2승 (빨간 카드) | 2경기 | 내 픽 ✓✕⏳✓ |
| 이름 안 고름 | 없음 | 전환 없음, 안내 문구 | 17경기 |
| 11/18 15:00, 예측 안 함 | "이번 주 예측을 아직 안 했어요" | 2경기 | — |
360·390px 가로 넘침 없음. 처음 캡처에서 내 경기 카드 머리(조 이름 + 슈퍼매치 + 내 픽 + 상태)가 좁아 "결과 입력 됨"이 세 줄로 꺾임 → 조 이름을 카드 맨 위 줄로 빼고 머리줄은 칸째 줄바꿈(nowrap)으로 고친 뒤 다시 확인.
사진: docs/screenshots/my-matches/mine_live_miss_all_360.jpg

## 36. 내 예측 카드: 픽마다 어느 조 몇 경기인지 (사용자 요청, 같은 브랜치 feat/my-matches, 2026-11-20)
팀 이름(박강호·최신웅)만 있어서 어느 조 몇 경기인지 몰랐음 → `● 캐비어·랍스터 1경기 ……… 박강호·최신웅` 한 줄에 하나씩.
- 내 예측 카드 3곳(이번 주 탭, 돼블스플랜 마감 전·후)만. 전원 공개 목록은 그대로(작은 2칸).
- 처음엔 2칸 그대로 위 줄에 조 이름을 넣었는데 360px에서 "돼지갈비·닭갈비 1경기"가 잘림(넘친 칸 1) → 한 줄에 하나(600px 이상은 2칸)로 바꾼 뒤 넘친 칸 0.
- 정렬: 조 순서 → 그 조 안 경기 순서.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 내 예측 카드: 픽마다 어느 조 몇 경기인지 표시
27 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1   (바꾼 뒤)
28 passed
123 passed
```
화면 확인(MOCK_DEMO, 11/18 19:00, 서민희, 이번 주 탭·돼블스플랜 탭 × 360·390px): 라벨 4개 `캐비어·랍스터 1경기 / 소갈비·양갈비 5경기 / 소갈비·양갈비 7경기 / 돼지갈비·닭갈비 1경기`, 잘린 글자 0, 전원 공개 목록 라벨 0, 가로 넘침 없음.
사진: (37번으로 대체되어 삭제)

## 37. 내 예측 카드: 글자 라벨 대신 조 색 테두리 (사용자 요청, 같은 브랜치 feat/my-matches, 2026-11-20)
36번의 "캐비어·랍스터 1경기" 글자 대신 "문구 말고 테두리로 구분" → 2칸 배치로 되돌리고 칸 테두리를 조 색(2px, `--gc`)으로. 결과는 그대로 배경색·아이콘(✓✕⏳).
- 캐비어·랍스터 `#B8403A`, 소갈비·양갈비 `#2E8B57`, 돼지갈비·닭갈비 `#D2648A` (팀 배너·점과 같은 색)
- 내 예측 카드 3곳만, 전원 공개 목록은 그대로
```
$ node deploy.test.js   (테스트 먼저, 36번 테스트를 바꿈)
  FAIL 내 예측 카드: 글자 대신 조 색 테두리로 구분
27 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1   (바꾼 뒤)
28 passed
123 passed
```
(처음 CSS 검사 정규식이 `var(--gc)`만 찾아서 `var(--gc, var(--line-2))`를 못 잡음 → 정규식을 `var(--gc[,)]`로 고침)
화면 확인(MOCK_DEMO, 11/18 19:00, 서민희, 이번 주·돼블스플랜 탭 × 360·390px): 테두리 rgb(184,64,58)·rgb(46,139,87)·rgb(46,139,87)·rgb(210,100,138) 각 2px, 잘린 글자 0, 전원 공개 목록 2px 테두리 0, 가로 넘침 없음.
사진: docs/screenshots/my-matches/pred_border_360.jpg

## 38. 내 예측 카드: 조 점 → 조 캐릭터 얼굴 아이콘 (사용자 요청, 같은 브랜치 feat/my-matches, 2026-11-20)
이름 옆 점(조 색)이 경기 카드의 점(지옥도·천국도)과 뜻이 달라 헷갈림 → 점 대신 조 캐릭터 얼굴(24px). 테두리 조 색은 그대로.
- 원본 캐릭터는 몸·라켓까지 있어 24px에선 안 보임 → 사용자가 다른 AI로 얼굴만 다시 그린 256px 투명 PNG 6개를 받음(`docs/ref/faces/`, AI 생성물). 내가 한 일은 원본 6개 추출·요청 프롬프트 작성, 넣기.
- `tools/make_faces.py`: 72px WebP base64로 줄여 `images.css`에 `--face-cv/lb/bf/lm/pk/ck` (각 2.9~4.0KB, dist 397KB). 다시 돌려도 중복 없음.
- 조 → 얼굴: `GROUP_FACE = { A: 'lb', B: 'bf', C: 'pk' }` (랍스터·소·돼지, 소/양 중 24px에서 더 잘 구분되는 소). 6개 다 넣어 둬서 표만 바꾸면 됨.
- 얼굴에 `role="img"` + `aria-label`(조 이름).
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 내 예측 카드: 점 대신 조 캐릭터 얼굴 아이콘
28 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1   (바꾼 뒤)
29 passed
123 passed
```
화면 확인에서 잡은 것 2개:
1. 얼굴이 18px로 나옴 → 결과 아이콘용 `.pk i { width: 18px }`이 이김 → `.pk i.face { width: 24px }`.
2. 24px로 고치니 360px에서 이름 4개 다 말줄임 → 칸 안쪽 여백 8→6px, 결과 아이콘 18→14px, 간격 6→4px로 줄인 뒤 잘린 글자 0.
최종(MOCK_DEMO, 11/18 19:00, 서민희, 이번 주·돼블스플랜 탭 × 360·390px): 얼굴 4개 24px·그림 있음, 점 0, 잘린 글자 0, 가로 넘침 없음.
사진: docs/screenshots/my-matches/pred_face_360.jpg

## 39. 경기 진행: 코트 3칸 + 자리 비움(늦음·레슨·오늘 못 함) + 회원 실시간 (사용자 요청, 브랜치 feat/live-courts, 2026-11-20)
요청: 늦게 오거나 레슨(보통 30분)으로 잠시 빠지는 사람, 완료 경기는 아래로, 진행 중인 선수를 고려해 지금 할 수 있는 경기만 → 돼장이 편하게 다음 경기를 고르게.
사용자 결정: 코트 번호 대신 가운데 빈 코트 3칸에 경기를 넣고 → 끝나면 승패 입력 → 아래 남은 경기 / 자리 비움은 **본인도 앱에서** / 회원 화면에도 진행 중·다음 차례 / 바로 가능은 **오래 기다린 사람 우선**.
- **돼장(관리 모드, 이번 주 탭)**: `경기 진행 | 결과 표` (경기날은 경기 진행이 먼저). 코트 3칸 → 지금 못 하는 사람(+ 추가: 늦음 / 레슨 30분 / 오늘 못 함, × 로 해제) → 바로 가능(오래 기다린 순, `코트 N에 넣기`) → 지금 못 함(흐리게, 이유: "OOO 코트 2 경기 중", "OOO 잠시 빠짐 ~19:10") → 완료(접힘).
  - 코트 넣기·이김·빼기는 **누르는 즉시 저장**(저장 중에 또 누르면 끝난 뒤 한 번 더). 결과 고치기는 결과 표에서.
  - 드래그는 안 넣음: 휴대폰에서 끌기가 불편하고 버튼 한 번이 더 빠름. 넣을 코트는 비어 있는 가장 앞 코트.
- **회원**: 오늘 경기날이면 이번 주 탭 위에 지금 코트 3칸, 내 경기 보기에 내 차례 카드(코트 N에서 경기 중 / 곧 내 차례(바로 가능 3번째 안) / 대기 N번째 / 지금은 못 해요 + 이유) + `늦어요` `레슨 30분 빠져요` / `왔어요 · 다시 가능`.
- **logic.js**: `liveBoard(week, avail, now)`(코트·바로 가능·못 함·완료·자리 비움), `startMatch/finishMatch/cancelMatch`, `myLive`. 기다린 시간 = 그날 마지막 경기 끝난 뒤(아직 안 했으면 17:30부터) 분, 정렬은 4명 합, 화면에는 가장 오래 기다린 사람 분. 레슨(away)은 복귀 시각이 지나면 자동으로 풀림, 늦음·오늘 못 함은 해제할 때까지.
- **DB(schema.sql, SQL Editor에서 다시 실행 필요)**: `availability` 테이블(읽기만 공개), `set_availability`(회원: 경기날 당일·그 주 참석자·late/away/here만, 돼장이 넣은 out은 못 바꿈), `admin_set_availability`(토큰), Realtime에 `availability`·**`app_state`** 등록.
  - 이름 확인이 없어서 남의 이름으로 눌러도 막을 수는 없음 → 누가 넣었는지(본인/돼장)와 시각을 남기고 돼장 화면에 "본인" 표시.
- **정정**: 35번에 "결과 저장 → Realtime → 다시 그리기는 기존 경로"라고 썼는데 틀림. app_state 구독이 없었음(오답 노트 21). 이번에 `remote.watchLive`(app_state + availability 구독)와 Realtime이 안 될 때 20초 다시 읽기를 넣음. 돼장 기기에 저장 안 한 변경이 있으면 받아 온 상태로 덮어쓰지 않음.
```
$ node logic.test.js   (테스트 먼저)
  FAIL liveBoard ×4, startMatch/finishMatch/cancelMatch, nextUp(myLive)   (6 FAIL)
123 passed
$ node deploy.test.js   (테스트 먼저)
  FAIL schema.sql 경기 진행 … / FAIL api 경기 진행 …
29 passed
$ node logic.test.js | tail -1; node deploy.test.js | tail -1   (바꾼 뒤)
129 passed
32 passed
```
(화면 연결 테스트 1개와 `longest` 검사는 구현 뒤에 추가함)
화면 확인(MOCK_DEMO, 서버·브라우저 시계 11/18 18:40, 서민희 레슨 30분·임현수 늦음으로 시작, 360·390px):
| 단계 | 결과 |
|---|---|
| 처음 | 코트 3칸 빈, 지금 못 하는 사람 2(본인), 바로 가능 13 (최대 70분 기다림), 못 함 4 |
| 코트 넣기 2번 | 코트1 캐비어·랍스터 1경기, 코트2 소갈비·양갈비 1경기 → 바로 가능 5, 못 함 10 ("이제영 코트 1 경기 중" 등) |
| 15분 뒤 코트1 이김 | 코트1 비움, 완료 1, 바로 가능 8 (최대 85분) |
| + 추가 → 유성준 레슨 30분 | 지금 못 하는 사람 3, 유성준 경기 2개가 못 함으로 |
| 가짜 서버 | rev 4(저장 3번), 코트 `d1118B1@2`, 완료 `d1118A1:a` + endedAt |
| 회원(코트에 있는 사람) | 지금 코트 표시, "코트 2에서 경기 중", 버튼 없음 |
| 회원(서민희, 레슨 중) | "지금은 내 경기를 못 해요 / 내 상태: 잠시 빠짐 ~19:10 / 왔어요" → 왔어요 → "곧 내 차례예요 · 3번째" → 레슨 30분 → 다시 못 함 |
가로 넘침 없음(360·390). 실제 DB의 Realtime·RPC는 SQL 실행 전이라 못 봄.
사진: docs/screenshots/live-courts/admin_member_360.jpg

## 40. 진행 PIN: 경기 진행만 하는 도우미 (사용자 요청, 같은 브랜치 feat/live-courts, 2026-11-20)
돼장 말고 몇 명에게 매칭 관리 권한 → 두 방법(진행 PIN 하나 / 도우미마다 개인 코드) 중 사용자가 **진행 PIN 하나**로 결정.
- 돼장이 설정 > 진행 PIN에서 4자리를 정함(관리 PIN과 같으면 거절, 관리 PIN을 진행 PIN과 같게 바꿔도 거절). `진행 PIN 끄기`·바꾸기 → 도우미 로그인 모두 끊김.
- 도우미는 관리 탭의 같은 PIN 칸에 입력(관리 PIN이 아니면 진행 PIN으로 확인) → 이번 주 탭 **경기 진행만**(결과 표·편성·예측·설정 없음). 로그인은 다음 새벽 4시까지(경기날 하루만으로 정함, 사용자 확인 전 기본값).
- **보안은 서버에서**: `admin_session.role`(admin/operator), `admin_check`는 role='admin'만 → 도우미 토큰으로 `save_state`·예측 관리·PIN 변경 불가. 진행 동작은 새 RPC `live_action(token, week, match, start|finish|cancel, court, side)` 하나로, 서버가 app_state 행을 잠그고 **그 경기 하나만** 바꾼 뒤 rev+1.
- 덤: 돼장 기기도 코트 동작은 live_action을 씀(전체 저장 X) → 돼장·도우미가 동시에 눌러도 서로 덮어쓰지 않고, 같은 코트를 동시에 누르면 늦은 쪽이 "그 코트는 방금 다른 기기에서 찼어요" 후 다시 읽음. 돼장 기기에 저장 안 한 변경이 있으면 받아 온 상태 위에 같은 동작만 다시 적용.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL schema.sql 진행 PIN … / FAIL api 진행 PIN … / FAIL 진행 도우미 … / FAIL 경기 진행 화면(바로 저장을 live_action으로 바꿈)
31 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1   (바꾼 뒤)
35 passed
129 passed
```
(자리 비움 테스트의 "admin_set_availability는 admin_check" 조건을 live_check로 바꿈 — 요구가 바뀌어서)
가짜 서버 흐름(11/18 18:40, 360px):
| 단계 | 결과 |
|---|---|
| 돼장: 진행 PIN을 1234(관리 PIN)로 | "관리 PIN과 다른 번호로 정해 주세요." |
| 돼장: 5678 | "진행 PIN을 정했어요." |
| 도우미: 0000 | "PIN이 맞지 않아요." |
| 도우미: 5678 | 이번 주 탭으로, 결과 표 전환 없음, 코트 3·넣기 버튼 17·결과 표 버튼 0. 토큰 role=operator, 만료 11/19 04:00 KST |
| 서버에 도우미 토큰 | admin_check false, save_state unauthorized, live_check "operator" |
| 돼장이 코트1에 넣은 직후 도우미도 코트1에 다른 경기 | "그 코트는 방금 다른 기기에서 찼어요." → 다시 읽어 코트1에 돼장 경기 |
| 도우미 넣기·이김 | 성공, 서버 rev 4 |
| 돼장이 진행 PIN 끄기 | 도우미 토큰 live_check null, 도우미가 누르면 "로그인이 만료됐어요" |
실제 DB(plpgsql live_action)는 SQL 실행 전이라 못 봄. 가짜 서버는 logic.js 함수로 같은 규칙을 흉내 냄.
사진: docs/screenshots/live-courts/operator_pin_360.jpg

## 41. 진행 도우미 로그인: 새벽 4시 만료 → 계속 유지 (사용자 결정, 같은 브랜치 feat/live-courts, 2026-11-20)
40번에서 기본값으로 둔 "다음 새벽 4시까지"를 사용자가 "계속 유지"로 정함 → 돼장처럼 기기에 남기되 365일(`OP_DAYS`, schema `interval '365 days'`). 끊는 방법은 돼장이 진행 PIN을 바꾸거나 끄기(도우미 세션 전부 삭제)·도우미 기기에서 잠그기.
```
$ node deploy.test.js   (테스트 먼저: 만료를 365일로 바꾸고 새벽 4시 계산 테스트 삭제)
  FAIL schema.sql 진행 PIN … / FAIL api 진행 PIN …
33 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1
35 passed
129 passed
```
가짜 서버: 도우미 로그인 토큰 role=operator, 만료 2027-11-18(1년 뒤), 안내 "이 기기에서 계속 유지돼요". 진행 PIN 끄면 live_check null → 도우미가 누르면 "로그인이 만료됐어요".

## 42. 머지 전 시험용: Windows에서 더블클릭으로 가짜 서버 (사용자 요청, 같은 브랜치 feat/live-courts, 2026-11-22)
- `tools/preview.cmd`: 빌드 → `MOCK_DEMO=1 MOCK_TODAY=1 PORT=8791`로 가짜 서버 → 브라우저 열기. Node.js 없으면 안내 후 멈춤.
- `MOCK_TODAY=1`: 가짜 데이터의 마지막 주(11/18)를 오늘 날짜로 옮김 → 수요일이 아니어도 경기날 화면(경기 진행·자리 비움·내 차례)을 시험.
- `/config.js`가 접속한 주소(Host)를 그대로 씀 → 같은 와이파이 휴대폰에서 `http://PC-IP:8791`로 열어도 가짜 서버로 붙음(전엔 localhost로 고정이라 휴대폰에선 안 됨).
확인(이 컨테이너): `MOCK_TODAY=1`로 띄우면 주 목록 끝이 오늘(2026-11-22), 돼장 로그인 시 `경기 진행*`·코트 3·넣기 버튼 17. `Host: 192.168.0.5:8791`로 config.js 요청 → url이 그 주소.
Windows에서 실제 더블클릭은 못 해 봄(사용자 PC).

## 43. 경기·예측 화면: 이름만(성 빼고)·크게·가운데, 조는 얼굴 아이콘, "N경기" 빼기 (사용자 요청, 같은 브랜치 feat/live-courts, 2026-11-22)
가짜 서버로 직접 본 뒤 요청: 성+이름 대신 "지섭·성준"처럼 이름만, 글씨 키우고 가운데, 순위표의 성+이름은 그대로, 예측도 아이콘+이름, 초록·빨강 점 대신 아이콘, "1경기·5경기" 필요 없음. (38번에서 얼굴 아이콘을 내 예측 카드에만 넣고 나머지는 점·조 이름을 그대로 둔 게 요청과 어긋났음)
- `logic.shortNames(players)`: 첫 글자(성) 빼고, 두 글자 이름은 그대로, 짧은 이름이 겹치면 그 사람들은 성까지(예: 유성준·이성준). 복성은 구분 안 함.
- 이름만: 경기 진행(코트·바로 가능·못 함·완료), 회원 지금 코트, 이번 주 경기 카드, 예측 화면 전부(`teamText`). 순위표·내 기록 제목·관리 명단은 전체 이름 그대로.
- 조 표시: 경기 진행·지금 코트·내 경기 카드·예측 칸(전원 공개 포함)·인기 픽 제목·예측 확인 목록에서 "조 이름 N경기" 대신 얼굴 아이콘(`gface`). 남은 조 라벨(내 기록 "OO조", 관리 화면)도 CSS로 점 → 얼굴. 이번 주 '전체' 보기의 조별 "N경기" 번호는 돼장이 경기를 부를 때 쓰여서 남김.
- 경기 진행 줄: 얼굴 왼쪽 위, 이름 18px 가운데, 넣기 버튼은 아래 넓게. 코트의 팀 버튼도 이름 가운데·18px.
```
$ node logic.test.js / deploy.test.js   (테스트 먼저)
  FAIL shortNames … / FAIL 경기·예측 화면: 이름만…
129 passed / 35 passed
$ (바꾼 뒤)
130 passed
36 passed
```
화면 확인(MOCK_DEMO·MOCK_TODAY, 360·390px): 돼장 경기 진행 얼굴 17·점 0·잘린 글자 0("민희·인규 vs 연욱·영승"), 회원 이번 주 얼굴 9·점 0, 돼블스플랜 탭 얼굴 65·점 0, 가로 넘침 없음.
사진: docs/screenshots/live-courts/short_names_faces_360.jpg

## 44. 내 예측에 진행 코트 · 이름은 내 예측만 짧게 · 가운데 정렬 · 모래시계 빼기 (사용자 요청, 같은 브랜치 feat/live-courts, 2026-11-22)
43번을 보고 다시 정함: (1) 내 예측 칸에 그 경기가 몇 코트에서 진행 중인지 실시간으로, (2) **내 예측 말고는 성까지 다 쓰고 가운데 정렬**, (3) 모래시계(대기 표시) 빼기.
- 내 예측 칸: 경기가 코트에 있으면 오른쪽에 `코트 N`(분홍 배지)·칸 배경 분홍, 화면 읽기는 "코트 N 경기 중". 돼장·도우미가 넣으면 app_state Realtime(가짜 서버는 20초 다시 읽기)으로 바뀜.
- 짧은 이름(`shortNames`)은 내 예측 카드(`pickCells` grp)에서만. 경기 카드·경기 진행·지금 코트·전원 공개 예측·인기 픽은 다시 성까지.
- 경기 카드 팀 칸: 이름 가운데, WIN·패·승리 기록은 오른쪽에 고정(`position: absolute`, 좌우 여백 64px). 전원 공개 예측 칸도 가운데.
- `PK_ICON.pending = ''`: 대기 칸은 아이콘 없이(빈 `<i>`도 안 만듦). `내 픽` 칩도 "내 픽"만.
```
$ node deploy.test.js   (테스트 먼저: 43번 테스트를 새 요구로 바꿈)
  FAIL 이름: 내 예측 카드만 이름만, 나머지는 성까지·가운데 / … / 모래시계 없음 / 내 예측에 진행 코트
35 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1
36 passed
130 passed
```
가짜 서버(MOCK_TODAY, 서민희 하이리스크): 돼장이 픽 2번째 경기를 코트 2, 1번째를 코트 3에 넣고 결과 → 내 예측 `✓ 강호·신웅 | 현수·청섭 코트 2 | 예슬·우성 | 민희·인규`, "남은 3경기 다 맞히면 +3승", 경기 카드 "서민희·조인규 / 양연욱·이영승" 가운데. 360·390px 잘린 글자 0, 가로 넘침 없음. 돼장 경기 진행 "서민희·조인규 vs 양연욱·이영승".
사진: docs/screenshots/live-courts/my_pred_court_360.jpg (45번에서 새 화면으로 바뀜)

## 45. 내 예측: ✓ 오른쪽·코트 배지 빼고 맨 위 코트에 '내 픽'·내 경기 먼저 (사용자 요청, 같은 브랜치 feat/live-courts, 2026-11-22)
44번을 보고: 적중 체크는 오른쪽, 내가 예측한 경기가 진행 중이면 맨 위 '지금 코트'에 표시, 내 예측과 내 경기 순서 바꾸기, 내 예측 칸의 `코트 N` 배지는 빼기.
- 예측 칸: 얼굴 → 이름 → ✓·✕(오른쪽 끝). 코트 배지·분홍 배경 없앰.
- 지금 코트: 내가 예측한 경기면 `내 픽` 칩 + 칸 연분홍 + 내가 고른 팀 이름 분홍 밑줄.
- 내 경기 보기 순서: 지금 코트 → 내 차례 → **내 경기 → 내 예측**. 전체 보기는 내 예측 → 전체 경기 그대로.
```
$ node deploy.test.js   (테스트 먼저: 코트 배지 없음·✓ 오른쪽·지금 코트 내 픽·내 경기 먼저)
  FAIL 이름: …
35 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1
36 passed
130 passed
```
가짜 서버(서민희, 픽 2번째 경기를 코트 2에): 지금 코트 "코트 2 내 픽 김혜선·전철민 vs 임현수·염청섭"(고른 팀 강조), 순서 my-matches → my-pred, 예측 칸 "강호·신웅 ✓ / 현수·청섭 / 예슬·우성 / 민희·인규". 360·390px 잘린 글자 0, 넘침 없음.
사진: docs/screenshots/live-courts/my_pred_court_360.jpg (44번 사진을 바꿈)

## 46. 회원 '내 차례' 문구 빼기, 늦어요·레슨·왔어요 버튼은 그대로 (사용자 요청, 같은 브랜치 feat/live-courts, 2026-11-22)
"곧 내 차례예요는 일단 빼줘" → 내 차례 카드에서 상태 문구(코트 N에서 경기 중·곧 내 차례예요·대기 N번째·지금은 못 해요·남은 경기 없음)를 모두 빼고, 본인 표시만 남김: 평소 "늦거나 레슨으로 잠시 빠지면 눌러 주세요 + [늦어요] [레슨 30분 빠져요]", 표시 중이면 "내 상태: 잠시 빠짐 ~21:07 + [왔어요 · 다시 가능]"(노란 배경). 경기 중에도 버튼이 보임(전엔 숨김). `logic.myLive`는 남겨 둠(테스트 있음, 화면에서는 안 씀).
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 회원 내 차례 문구는 빼고 늦어요·레슨·왔어요 버튼만
36 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1
37 passed
130 passed
```
가짜 서버(서민희, 360·390px): 처음 버튼 2개 → 레슨 → "내 상태: 잠시 빠짐 ~21:07 / 왔어요" → 왔어요 → 버튼 2개 → 늦어요 → "내 상태: 늦음 / 왔어요". 넘침 없음.

## 47. 레슨: "30분" 문구·자동 복귀 없애기 (사용자 요청, 같은 브랜치 feat/live-courts, 2026-11-22)
- 버튼은 회원·돼장 모두 `레슨` 하나(시간 없이). 표시는 "레슨 중", **`왔어요`(회원)나 `×`(돼장)를 누를 때까지** 유지 — 30분 뒤 자동으로 풀리던 것 없앰.
- schema.sql `set_availability`: 레슨(away)을 시간 없이 받게(`p_minutes is not null and …`일 때만 10~90 검사). 가짜 서버도 같게. `liveBoard`의 until 만료 처리는 시간이 있는 예전 행 대비로 남김.
```
$ node deploy.test.js   (테스트 먼저: data-min·"레슨 30분" 없음, SQL이 시간 없는 레슨 허용)
  FAIL 회원 내 차례 문구는 빼고 늦어요·레슨·왔어요 버튼만
36 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1
37 passed
130 passed
```
가짜 서버: 회원 [레슨] → "내 상태: 레슨 중 / 왔어요" → 왔어요 → 버튼. RPC `set_availability(away, 분 없음)` 200·until null, `away 5분` → bad_minutes.
SQL이 또 바뀜 → 머지 전 schema.sql 다시 실행.

## 48. 실제 DB에 schema.sql 실행 + PR #10 머지·배포 (2026-11-23, 사용자 요청 "이거 너가 안돼?")
- 사용자가 PC Chrome에서 Supabase에 로그인한 뒤, Claude in Chrome으로 SQL Editor에 `feat/live-courts`의 schema.sql을 넣고 실행. 넣은 내용은 GitHub raw를 받아 SHA-256 `668fca5a…80b5`가 커밋된 파일과 같은지 확인한 뒤 실행.
- "파괴적 작업" 경고(기존 `drop table if exists admin_login_guard`, 함수 안 delete) 확인 후 실행. 결과 화면은 Chrome 번역 기능 때문에 대시보드가 멈춰서 못 봄 → 아래 두 방법으로 따로 확인.
- 공개 키로 RPC 확인: `live_check` 200 null, `operator_login` → no_op_pin, `availability` 200 [], `set_availability(2000-01-05)` → not_today, `admin_check(가짜)` false, `live_action(가짜)` → unauthorized, `set_operator_pin(가짜)` → unauthorized. app_state rev 453 그대로(데이터 안 바뀜).
- SQL로 확인: 시간 없는 레슨 허용 true, admin_session.role 열 1, admin_check가 role='admin'만 true, Realtime 테이블 `app_state,availability,prediction_counts,prediction_events`, 새 함수 6개.
- PR #10 머지(#8·#9 포함, 셋 다 merged 표시) → GitHub Actions 성공(0ae2828) → 실제 사이트 HTML에 `live_action`·`shortNames`·`--face-lb` 있음.
- 아직 못 본 것: 실제 사이트에서 휴대폰 여러 대로 진행 PIN·코트·Realtime.

## 49. 코트 번호: 고정 5·6번 + 번호 없는 '추가 코트' (사용자 결정, 브랜치 feat/court-numbers, 2026-11-23)
"5·6번 코트는 고정, 한 코트를 더 쓸 수도 안 쓸 수도" → 처음 만든 코트 1·2·3 순번을 실제 번호로. 추가 코트는 고정이 아니라서 번호 없이 "추가 코트".
- 설정 > **고정 코트 번호**(기본 `5, 6`, 1~99 쉼표, 겹치면 거절) → `settings.courts`.
- 경기 진행: `코트 5`·`코트 6` 늘 보임 + `+ 추가 코트 열기` → `추가 코트` 칸(비어 있으면 `닫기`, 경기 중이면 닫기 없음). 넣기 버튼 "코트 5에 넣기"/"추가 코트에 넣기". 못 함 이유 "이제영 코트 5 경기 중". 회원 지금 코트·경기 카드("진행 중 · 코트 5")도 같은 이름.
- 데이터: `m.court` = 실제 번호, 추가 코트는 0. 그 주에 추가 코트를 열었는지 `week.extraCourt`(돼장·도우미 둘 다 `live_action` extra_open/extra_close로).
- logic.js: `courtSlots(settings, week)`, `courtLabel(no)`, `setExtraCourt(week, on)`, `liveBoard`의 `courts`가 `[{no, m}]`로, `startMatch`는 열린 코트(slots)만. 0을 참/거짓으로 보던 곳(`m.court ?`) 고침.
- schema.sql `live_action`: 설정 코트(없으면 5·6) 또는 추가 코트가 열렸을 때 0만 받음, `extra_open`/`extra_close`(경기 있으면 court_busy).
- **같이 고친 버그(오답 노트 22)**: 선수 겹침 검사 SQL의 `->`/`||` 우선순위 — 실제 DB에 오늘 들어간 #10 버전에서 이 검사가 늘 통과였음.
```
$ node logic.test.js   (테스트 먼저: 코트 테스트를 5·6·추가 코트로 다시 씀)
  FAIL courtSlots … / liveBoard 코트 칸 … / startMatch … / setExtraCourt … / myLive …   (5 FAIL)
127 passed
$ node deploy.test.js   (테스트 먼저)
  FAIL 코트: 고정 5·6번(설정) + 번호 없는 추가 코트 …
37 passed
$ node logic.test.js | tail -1; node deploy.test.js | tail -1
132 passed
38 passed
```
(deploy 테스트의 liveBoard 호출 찾는 정규식이 첫 `)`에서 멈춰 처음에 잘못 FAIL → 정규식 고침)
**로컬 Postgres 16에서 SQL 확인**(처음): main의 schema.sql → 새 schema.sql 차례로 적용 오류 없음, Realtime 테이블 4개. `supabase/tests/live_action.sql`:
| 동작 | 결과 |
|---|---|
| k1 코트 1(고정 아님) | bad_court |
| k1 코트 5 | rev 2 |
| k2 코트 5(찼음) | court_busy |
| k3 코트 6(a가 코트 5에서 경기 중) | **고치기 전 rev 3(통과 = 버그)** → 고친 뒤 player_busy |
| k2 추가 코트(안 열림) | bad_court |
| 추가 코트 열기 → k2 추가 코트 | rev → rev |
| 추가 코트 닫기(경기 중) | court_busy |
| k2 결과 → 추가 코트 닫기 | rev → rev |
| k1 빼기 / 코트 없는 k1 결과 / 없는 동작 | rev / not_on_court / bad_action |
| 설정 3·4번에서 코트 5 / 코트 3 | bad_court / rev |
| admin_check(도우미 토큰 / 돼장 토큰) | false / true |
가짜 서버 화면(360px): 처음 `코트 5 비어 있음 · 코트 6 비어 있음 · + 추가 코트 열기`, 넣기 버튼 "코트 5에 넣기" → 둘 넣으면 "빈 코트 없음" → 추가 코트 열기 → "추가 코트에 넣기" → 빈 추가 코트 닫기 → 다시 열고 넣으면 닫기 버튼 0. 설정 칸 "5, 6", "5, 5" 입력 → 거절 안내. 회원 지금 코트 "코트 5 / 코트 6 / 추가 코트". 넘침 없음.
사진: docs/screenshots/live-courts/court_numbers_360.jpg

## 50. 실제 DB에 코트 번호 SQL 실행 + PR #11 머지·배포 (2026-11-23, 사용자 "진행")
- Claude in Chrome으로 SQL Editor에 `feat/court-numbers`의 schema.sql(SHA-256 `7ed0aef7…660e`, 커밋된 파일과 같음 확인) 실행 → "Success. No rows returned". (이번엔 번역 기능을 끄고 실행해서 결과 화면이 보였음)
- 확인 쿼리: live_action에 extra_open·괄호 고친 선수 겹침 검사·추가 코트(0) 규칙 모두 있음 true, app_state rev 453 그대로.
- PR #11 머지 → GitHub Actions 성공(05cebd2) → 실제 사이트 HTML에 `courtSlots`·"추가 코트 열기"·`court-form` 있음.
- 오답 노트 22의 선수 겹침 검사 버그는 이 시점부터 실제 DB에서 고쳐짐(11/23 09:28~10:0x 사이에는 있었음, 그동안 코트 사용 없음 — 실제 경기는 11/25부터).

## 51. 내 경기 보기 순서: 늦어요·레슨을 내 경기 아래로 (사용자 요청, 브랜치 feat/order-avail, 2026-11-23)
- 내 경기 보기: 지금 코트 → **내 경기 → 늦어요·레슨** → 내 예측. 전체 보기는 지금 코트 → 늦어요·레슨 → 내 예측 → 전체 경기 그대로.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 내 경기 보기 순서: 지금 코트 → 내 경기 → 늦어요·레슨 → 내 예측
38 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1
39 passed
132 passed
```
가짜 서버(코트 5에 한 경기, 서민희, 360·390px): 내 경기 보기 `courts.mini → my-matches → my-live → my-pred`, 전체 `courts.mini → my-live → my-pred → group`. 넘침 없음.

## 52. 코트에 진행 시간·남은 시간 짐작 (사용자 요청, 브랜치 feat/court-eta, 2026-11-23)
"13분 진행 중처럼 언제 끝날지 짐작할 수 있게" → 돼장 코트 칸 오른쪽 위·회원 지금 코트 이름 아래에 `13분째 · 약 3분 남음` / 보통 시간을 넘으면 `21분째 · 곧 끝나요`.
- 보통 시간 = **코트에서 끝난 경기들(startedAt·endedAt 둘 다 있는 것)의 걸린 시간 중앙값**, 시즌 전체. 3분 미만·90분 초과(넣고 결과 누르기를 잊은 경우 등)는 버림, 3경기 미만이면 짐작 안 하고 진행 시간만. 평균 대신 중앙값: 한두 경기가 길게 찍혀도 덜 흔들림.
- 돼장 화면 코트 아래 "경기 시간은 보통 16분이에요 (코트에서 끝난 경기 4개 기준)" / 기록이 모자라면 "3개 이상 모이면 짐작해 보여 줘요".
- 코트에 경기가 있으면 1분마다 다시 그림(`live.minute`).
- 지금 데이터에는 startedAt·endedAt이 하나도 없음 → 11/25 첫날은 처음 3경기가 끝날 때까지 "N분째"만 보임.
```
$ node logic.test.js / deploy.test.js   (테스트 먼저)
  FAIL typicalMinutes … / FAIL courtEta …   |   FAIL 코트에 진행 시간·남은 시간 짐작 …
132 passed / 39 passed
$ (바꾼 뒤)
134 passed
40 passed
```
가짜 서버(브라우저 시계 고정, 코트 5 13분 전·코트 6 21분 전 시작, 끝난 경기 14·16·18·15분): 기록 없음 → "13분째"/"21분째" + 안내, 기록 있음 → "13분째 · 약 3분 남음"/"21분째 · 곧 끝나요", "보통 16분 (4개 기준)", 시계 1분 넘기면 "14분째 · 약 2분 남음". 360px 넘침 없음. 안내 문장이 "기 / 준"으로 꺾여 keep-all 추가.
사진: docs/screenshots/live-courts/court_eta_360.jpg

## 53. 경기 진행: 조 탭으로 나누기 (사용자 요청, 브랜치 feat/live-group-tabs, 2026-11-23)
"가능한 경기를 조마다 탭으로 — 밑으로 다 스크롤해서 찾기 힘듦" → 코트·지금 못 하는 사람 아래에 `전체 N | 🦞 n | 🐮 n | 🐷 n`(조 얼굴 + 그 조의 바로 가능 개수) 탭. 고른 조로 바로 가능·지금 못 함·완료를 모두 거름. 화면을 내려도 탭이 위에 붙어 있음(sticky). 순서는 탭 안에서도 오래 기다린 순.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 경기 진행: 바로 가능·못 함·완료를 조 탭 …
40 passed
$ node deploy.test.js | tail -1; node logic.test.js | tail -1
41 passed
134 passed
```
(테스트가 `inGrp(` 호출 모양만 찾아서 `filter(inGrp)`를 못 잡음 → `var inGrp =`로 고침)
가짜 서버(코트 5·6 찬 상태, 360·390px): 전체 바로 가능 8·못 함 7 / 랍스터 0·3 / 소 3·4 / 돼지 5·0, 각 탭에서 다른 조 얼굴 0, 넘침 없음. 360×700에서 800px 내려도 탭이 화면 맨 위(0px)에 붙음.
사진: docs/screenshots/live-courts/group_tabs_360.jpg

## 54. 웹 푸시: 내 경기가 코트에 들어갈 때 · 내 예측 경기가 시작할 때 (사용자 요청, 브랜치 feat/push, 2026-11-23)
"돼장이 새 경기를 채우면 해당하는 사람에게 푸시 알림" → (가) 선택: 그 경기 4명에게 "코트 5에서 내 경기 시작", 그 경기를 예측한 사람(선수 본인 빼고)에게 "내 예측 경기가 코트 5에서 시작". 본문은 "김성곤·유성준 vs 이제영·박강호", 추가 코트는 "추가 코트".
- 흐름: 회원이 내 기록 탭(또는 경기날 내 경기 화면)에서 "알림 받기" → 이 기기를 내 이름으로 구독(`push_subscribe`). 돼장·도우미가 코트에 넣으면(`live_action start` 성공 뒤) 앱이 Edge Function `notify`를 부르고, 함수가 `push_targets`로 받을 기기를 받아 보냄.
- DB: `push_subs`(기기 주소·키, anon 읽기 권한 없음), `push_log`(같은 경기·같은 시작은 한 번만, 30일 지난 기록 지움). `push_targets`/`push_gone`은 돼장·도우미 토큰(`live_check`)만. 푸시 서버가 404·410을 주면 그 기기 구독을 지움.
- Edge Function `supabase/functions/notify/index.ts`: 라이브러리 없이 WebCrypto로 RFC 8291(aes128gcm)·RFC 8292(VAPID ES256). 서비스 키를 쓰지 않고 요청의 공개 키로 RPC만 부름.
- `config.js`에 `vapidKey`(공개 키)가 비어 있으면 알림 카드가 안 보이고 notify도 안 부름 → 키 넣기 전에 머지해도 지금 앱은 그대로.
- 아이폰: 홈 화면에 추가한 앱(iOS 16.4+)에서만. 안 된 상태면 카드에 안내. 차단한 경우도 안내.
```
$ node --experimental-strip-types push.test.mjs
  ok RFC 8291 부록 A 값과 같게 암호화 (http_ece@1.2.0으로도 같은 값 확인)
  ok Node crypto로 풀면 원문 / VAPID JWT 서명 검증 / 알림 문구 / handle(가짜 fetch: sent 1·gone 1, bad_request, no_vapid)
5 passed
$ node deploy.test.js   (테스트 먼저)
  FAIL schema.sql 웹 푸시 … / FAIL 웹 푸시 화면·API …
41 passed
$ (바꾼 뒤) node deploy.test.js | tail -1; node logic.test.js | tail -1
43 passed
134 passed
```
로컬 Postgres 16 (`supabase/tests/push.sql`, begin…rollback): 구독 4 / 없는 선수·쉬는 선수 bad_player / http 주소 bad_endpoint / anon이 push_subs 읽기 → permission denied / 토큰 없이 unauthorized / 코트에 없는 경기 not_on_court / 코트 5 시작 → a·c·d player, e predictor(d는 선수이면서 예측도 했지만 player로 한 번만) / 다시 부르면 0 / 빼고 다른 시각에 다시 넣으면 4 / push_gone 1 / 해제 뒤 남은 c·d. schema.sql 두 번 넣어도 오류 없음, live_action.sql 결과 그대로(rev 9).
가짜 서버 끝까지(진짜 notify 코드 + 로컬 HTTPS 가짜 푸시 서비스가 구독 개인 키로 풀어 봄): d1118A1 코트 5 → 박강호(player) 1건 "코트 5에서 내 경기 시작", 다시 부르면 sent 0, 틀린 토큰 unauthorized / d1118A2 → player 4 + predictor 6, predictor 문구 "내 예측 경기가 코트 5에서 시작", 410 준 9기기는 gone 9로 지워짐.
화면(390px): 내 기록 탭 "🔔 코트 알림 · 알림 받기", 경기날 내 경기 화면 맨 아래 같은 카드(아직 안 켠 사람만), 차단 상태 안내. 헤드리스 Chromium은 권한을 줘도 Notification.permission이 'denied'라서 찍을 때만 'default'로 덮음.
미리보기(preview.cmd): 띄울 때마다 새 VAPID 키를 메모리에 만들고 진짜 notify 코드를 씀 → Node 22 이상이면 PC Chrome에 진짜 알림이 옴. 휴대폰에서 http://PC주소로 열면 보안 연결이 아니라 알림은 안 됨(카드가 "지원 안 함").
사진: docs/screenshots/push/push_card_390.jpg

### 54-1. 실제 Supabase 반영 (2026-11-23, 머지 전)
- 키: 사용자 PC에 Node가 없어 `npx`가 안 됨(오답 노트 23) → 사용자 요청으로 Claude in Chrome이 사이트 탭에서 WebCrypto로 키 한 쌍을 만들어 화면에만 띄움. Claude는 공개 키만 받음(87자, `config.js`에 넣음). 비밀 키는 화면에서 사용자가 복사해 넣음.
- 사용자가 Edge Functions › Secrets에 `VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY`·`VAPID_SUBJECT` 입력. 대시보드의 SHA-256 다이제스트가 공개 키(`b1bb1f3e…cac5`)·사이트 주소(`603ce997…eb24`)를 직접 계산한 값과 같음. 비밀 키는 값을 몰라 확인 못 함.
- `notify` 배포: 대시보드 편집기에 GitHub raw `feat/push`의 index.ts를 넣고 SHA-256(`0f0baa4f…9fdd`)이 커밋된 파일과 같은지 확인한 뒤 배포. 앱과 같은 헤더(apikey + Bearer 공개 키)로 불러 HTTP 200 → JWT 확인 설정이 켜져 있어도 막히지 않음.
- `schema.sql` 실행: 같은 방법으로 SHA-256(`b824e781…a093`) 확인 → "파괴적 작업" 경고(예전 `drop table if exists admin_login_guard`, 함수 안 delete) 확인 후 실행 → "Success. No rows returned". 첫 시도는 확인 버튼을 누르기 전에 탭 묶음이 사라져 실행 안 됨(`push_targets` 404로 확인) → 사용자 "계속" 후 다시 실행.
- 공개 키로 확인:
```
push_targets(가짜 토큰)      → 400 unauthorized
push_gone(가짜 토큰)         → 400 unauthorized
push_subscribe(없는 선수)    → 400 bad_player
push_subscribe(http 주소)    → 400 bad_endpoint
GET push_subs / push_log     → 401 permission denied
live_check(가짜)             → 200 null
notify(가짜 토큰)            → 200 {ok:false, code:unauthorized}   (실행 전: "Could not find the function public.push_targets")
```
- app_state rev 456 (11/23 오전 확인 때 453, 그 사이 저장분). schema.sql은 맨 위에서 app_state를 바꾸지 않음(update는 함수 안에만).
- 아직 못 본 것: 실제 휴대폰에서 구독 → 코트 넣기 → 알림 도착.

## 55. 알림 받기 카드: 돼장·도우미 기기에서도 보이게 (브랜치 fix/push-card-admin, 2026-11-23)
#15는 돼장·도우미로 로그인한 기기에서 카드를 숨겼음(오답 노트 24). 둘 다 선수라 조건을 뺌.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 알림 받기 카드: 돼장·도우미로 로그인한 기기에서도 보여야 함
43 passed
$ (고친 뒤) node deploy.test.js | tail -1; node logic.test.js | tail -1
44 passed
134 passed
```
가짜 서버(390px, 내 기록 탭, 이름 p001): 돼장 로그인 카드 1·알림 받기 버튼 1 / 도우미 로그인 1·1 / 회원 1·1.

## 56. 알림 켠 뒤 "화면 위에 뜨게 하기" 안내 + 시험 알림 (사용자 요청, 브랜치 feat/push-popup-guide, 2026-11-23)
- 실제 휴대폰 확인(사용자, #16 배포 뒤): 코트에 넣자 알림이 **옴**. 다만 카톡처럼 화면 가운데·위 팝업이 아니라 알림창에만 쌓임.
- 원인: 웹 푸시는 Chrome의 사이트별 알림 채널로 오고, 팝업(헤드업) 여부는 휴대폰 설정이 정함. 웹 페이지가 이 등급을 바꾸는 API는 없음 → 회원마다 처음 한 번 설정 필요. 사용자 선택: 앱 안에서 그 설정까지 안내(1번). 진짜 앱(Play 스토어) 방식은 비용·관리 때문에 안 함.
- 바꾼 것: 알림 받기 성공 → 서비스 워커로 **시험 알림**을 바로 띄움(서버 안 거침, tag `ddw-test`) + 카드에 안내 펼침. 안드로이드: 시험 알림 길게 누르기 → ⚙ 알림 설정 → 팝업으로 표시(그림 포함). 아이폰: 설정 › 알림 › 다승왕전 › 알림 스타일 배너. 켜진 상태에서 "시험 알림 보내기"·"카톡처럼 화면 위에 뜨게 하려면?" 버튼.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 알림 켠 뒤 팝업 설정 안내 …
44 passed
$ (바꾼 뒤) node deploy.test.js | tail -1; node logic.test.js | tail -1
45 passed
134 passed
```
가짜 서버(360px, 구독·showNotification은 흉내): 안드로이드 UA → "이 알림을 길게 눌러 ⚙ › 팝업으로 표시를…" 시험 알림 1건, 아이폰 UA → "설정 › 알림 › 다승왕전에서 배너로…" 1건, 둘 다 가로 넘침 없음. 처음엔 그림 속 알림 제목이 360px에서 "코트 5에…"로 잘려 두 줄 배치로 바꿈.
아직 못 본 것: 실제 휴대폰에서 시험 알림을 길게 눌렀을 때 그 사이트 설정으로 바로 가는지(기종마다 다름).
사진: docs/screenshots/push/popup_guide_360.jpg

## 57. 이번 주 · 내 경기 보기 맨 위에 알림 카드 (사용자 요청, 브랜치 feat/push-card-top, 2026-11-23)
"내 경기 진행 탭 맨 위에 알림 허용 안 돼 있으면 표시" → 내 경기 보기에서 `내 경기 | 전체` 바로 아래(지금 코트·내 경기보다 위)에 알림 카드. 경기날이 아니어도 보임. 보이는 상태: 아직 안 켬 / 아이폰 홈 화면 앱 아님(설치 안내) / 차단됨(허용 방법). 켜짐·지원 안 함·키 없음이면 안 보임. 원래 있던 맨 아래 카드(경기날 + 아직 안 켬)는 두 번 보이지 않게 뺌. 내 기록 탭 카드는 그대로.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 이번 주 · 내 경기 보기 맨 위에 알림 카드 …
45 passed
$ (바꾼 뒤) node deploy.test.js | tail -1; node logic.test.js | tail -1
46 passed
134 passed
```
가짜 서버(360px, 이번 주 탭·내 경기): 아직 안 켬 → 카드 1, 순서 `내 경기|전체 → 알림 카드 → 내 경기` / 켜짐 → 카드 0 / 아이폰 Safari(PushManager 없음) → 카드 1(홈 화면에 추가 안내). 셋 다 가로 넘침 없음.
사진: docs/screenshots/push/card_top_360.jpg

## 58. 내 경기 화면에서 알림을 켜도 팝업 안내가 남게 (사용자 질문 "알림 받기 뒤의 그 안내는?", 브랜치 fix/push-guide-in-mine, 2026-11-23)
#57에서 내 경기 맨 위 카드는 "안 켠 사람만"이라, 거기서 알림 받기를 누르면 카드가 바로 사라져 #56의 팝업 설정 안내를 볼 수 없었음(내 기록 탭에서만 보임). → 켠 직후에는 안내가 펼쳐진 채 그 자리에 남고, **다 했어요**를 누르면 사라짐. 내 기록 탭에도 같은 버튼.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 내 경기 화면에서 알림 받기를 눌러도 팝업 안내가 그 자리에 남고 …
46 passed
$ (바꾼 뒤)
  FAIL 이번 주 · 내 경기 보기 맨 위에 알림 카드 …   ← #57 테스트가 예전 한 줄(`if (mine && pushNeeded())`)을 글자 그대로 찾음
$ (#57 테스트를 `if (mine && (pushNeeded()…`로 넓힘, 위치 검사는 그대로) node deploy.test.js | tail -1; node logic.test.js | tail -1
47 passed
134 passed
```
가짜 서버(390px, 안드로이드 UA, 권한 요청·구독·showNotification 흉내): 알림 받기 → 서버 구독 1건(p001) + 시험 알림 1건 + 카드 1·안내 1 남음, 토스트 "방금 온 시험 알림으로 화면 위 팝업을 켜 주세요" → 다 했어요 → 카드 0.
사진: docs/screenshots/push/mine_flow_390.jpg

## 59. 갤럭시 팝업 안내를 실제로 된 순서로 고침 (브랜치 fix/galaxy-popup-guide, 2026-11-23)
- 실제 기기 확인(사용자 갤럭시, PC에서 조영재 경기 m10382hh를 코트 5에 넣었다 바로 뺌, 15:32·15:35 두 번, 둘 다 notify sent 1·failed 0, 뺀 뒤 court·startedAt null·결과 그대로): 알림은 오지만 헤드업 없음.
- 원인: Chromium `WebApkServiceImplWrapper.java` 원문 — 채널 ID가 HIGH_PRIORITY일 때만 IMPORTANCE_HIGH, 나머지는 IMPORTANCE_DEFAULT. 웹 API로 바꿀 수 없음. 갤럭시는 One UI 6.1부터 알림 카테고리가 숨겨져 앱 단위 "알림 팝업 ✓"만 보였음(오답 노트 25).
- 사용자 갤럭시에서 확인된 순서: 설정 › 알림 › 고급 설정 › 앱별 알림 카테고리 관리 켬 → 다승왕 알림 설정 맨 아래 "알림 카테고리" 생김(항목 "일반" 하나) → "일반" 글자(스위치 아님) → 팝업으로 표시 켬 → **헤드업 뜸**(사용자 "되네").
- 앱 안 안드로이드 안내를 이 5단계로 바꿈(아이폰 안내는 그대로).
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 갤럭시 팝업 안내: 숨은 카테고리 켜기 → 일반 글자 → 팝업으로 표시 …
47 passed
$ (바꾼 뒤) node deploy.test.js | tail -1
48 passed
```
가짜 서버 360px 안드로이드 UA: 5단계 안내·그림 "⚙ › 알림 카테고리 › 일반 / 팝업으로 표시", 가로 넘침 없음.
사진: docs/screenshots/push/galaxy_guide_360.jpg
## 60. 경기 진행: 경기를 누르면 빈 코트 고르기, 이김·빼기는 확인 창 (사용자 요청, 브랜치 feat/court-pick-confirm, 2026-11-23)
"진행 가능한 경기마다 '코트 5에 넣기'가 반복됨 → 경기를 누르면 비어 있는 코트 선택 창, 코트에서 뺄 때·승리 눌렀을 때 확인 창"
- 바로 가능: 줄 전체가 버튼, 오른쪽에 › 하나, 제목에 "누르면 코트 선택". 누르면 아래에서 창이 올라와 **빈 코트마다 큰 버튼**(코트 5·코트 6·추가 코트 중 빈 것)과 취소. 빈 코트가 없으면 줄이 눌리지 않고 "빈 코트 없음".
- 코트 카드의 팀 "이김" → "코트 6 결과를 저장할까요? / ○○·○○ 승 / ○○·○○ 패" → 네, 저장 / 취소.
- "코트에서 빼기" → "코트 6에서 뺄까요? / 결과 없이 코트만 비우고 다시 바로 가능으로" → 네, 빼기 / 취소.
- 창이 떠 있는 사이 다른 기기가 바꿨으면(이미 코트에 있음·끝남·빈 코트 없음) 실행 대신 안내만. 창 모양은 예측 제출 확인 창(pc-sheet)을 그대로 씀.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 경기 진행: 경기를 누르면 빈 코트 고르는 창, 이김·코트에서 빼기는 확인 창을 거침
47 passed
$ (바꾼 뒤) node deploy.test.js | tail -1; node logic.test.js | tail -1
48 passed
134 passed
```
가짜 서버(360px, 돼장 로그인, 추가 코트 열고): 바로 가능 17줄, 목록 안 바로 넣기 버튼 0 / 첫 경기 누름 → 창에 [코트 5, 코트 6, 추가 코트] → 코트 6 → 서버에 court 6 / 이김 → "코트 6 결과를 저장할까요?" → 취소 → 서버 결과 null 그대로 / 코트에서 빼기 → "코트 6에서 뺄까요?" → 네, 빼기 → 서버 court null. 가로 넘침 없음. 처음엔 줄마다 "코트 ›" 알약을 붙였다가 그것도 반복이라 › 하나로 줄임.
사진: docs/screenshots/live-courts/pick_confirm_360.jpg

### 60-1. 확인 창을 화면 가운데로, 확인 버튼을 왼쪽에 (사용자 요청 2026-11-24, 같은 브랜치)
- 경기 진행 창(코트 고르기·이김·빼기)만 화면 가운데 상자로. 예측 제출 확인 창은 그대로 아래에서 올라옴.
- 버튼 순서 [취소][네, 저장] → **[네, 저장][취소]**, [취소][네, 빼기] → **[네, 빼기][취소]**.
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 경기 진행 확인 창: 화면 가운데, 확인 버튼이 왼쪽·취소가 오른쪽
48 passed
$ (바꾼 뒤) node deploy.test.js | tail -1
49 passed
```
가짜 서버 360px 돼장: 같은 흐름 다시 — 코트 고르기 [코트 5, 코트 6, 추가 코트] → 코트 6 / 이김 취소 → 결과 그대로 / 빼기 → 코트 비워짐, 세 창 모두 화면 가운데, 가로 넘침 없음.
사진: docs/screenshots/live-courts/pick_confirm_center_360.jpg
- #20 머지 뒤 이 브랜치가 충돌(deploy.test.js·deploy-log.md 같은 자리에 둘 다 추가). main을 합치며 양쪽을 모두 살렸는데, git이 두 테스트를 공통 `});` 줄 기준으로 갈라서 "화면 가운데" 테스트의 닫는 `});`가 빠짐 → `node deploy.test.js`가 SyntaxError로 멈춰서 발견, 한 줄 복구. 합친 뒤 deploy.test.js 50 passed(#20의 48 + 이 브랜치 2), logic.test.js 134, push.test.mjs 5.

## 61. 뚱뚱배 1차 ① 순수 함수 (브랜치 feat/tourney-logic, 2026-11-24)
- 결정(김형준 2026-11-24): 명세 v2 2장 질문 1~12번 모두 기본값으로 진행 (돼장은 판단 안 함). 12/2 명단 마감, 12/4 대진 공개
- 새 파일 `tourney.js`(뚱뚱배 순수 함수)·`tourney.test.js`. 명세는 logic.js에 넣자고 했지만 logic.js가 이미 960줄이라 따로 둠. 아직 화면에서 쓰지 않음(빌드에 안 들어감) → 머지해도 앱은 그대로
- 함수: roundRobin(원형 순환, 홀수·2바퀴), scheduleMatches(조 코트에만·같은 순서 두 코트 금지·도착 전 금지는 반드시 지킴 / 연속 출전·쉬는 간격·길이는 비용으로, 무작위 탐욕 배치 200번 중 최소), estimateStarts, parseRoster(회원 매칭·게스트·급수·중복), defaultMode(공개일~대회 다음 날)
```
$ node tourney.test.js   (테스트 먼저, tourney.js 없음)
0 passed   (FAIL 17)
$ (구현 뒤) node tourney.test.js | tail -1; node logic.test.js | tail -1; node deploy.test.js | tail -1
17 passed
134 passed
51 passed
```
- 역검증(규칙을 일부러 지운 복사본으로 테스트):
  - 도착 시각 검사 제거 → "늦게 오는 사람" 1개 FAIL
  - 같은 순서 겹침 검사 제거 → 1개 FAIL
  - 연속 출전 경고 제거 → 1개 FAIL / 중복 이름 처리 제거 → 1개 FAIL / defaultMode 다음 날 경계 제거 → 1개 FAIL
  - 3연속 비용만 0 → FAIL 없음(오래 쉰 팀 먼저 규칙이 이미 막음). 연속·3연속·쉬는 간격 비용을 모두 0 → "3연속 없음" FAIL
  - 처음 도착 검사 역검증은 sed 치환 실수로 파일이 깨져 17개 FAIL이 나왔던 것(진짜 결과 아님) → 파이썬으로 다시 지워서 1개 FAIL 확인
- CI에 `node tourney.test.js` 추가. 이를 지키는 deploy.test.js 테스트는 워크플로 변경을 되돌린 상태에서 FAIL 확인

## 62. 클럽 홈 틀 (뚱보단 통합 1단계, 브랜치 feat/club-home, 2026-11-24)
사용자 시안(클럽 홈 → 이벤트 카드 → 이벤트 화면)대로 틀만 바꿈. 다승왕 화면 내용은 그대로.
- 하단 탭: 홈 · 기록 · 내 기록 · 관리 (관리는 로그인 전 PIN 표시)
- 홈: '진행 중'에 다승왕전 카드(시즌 상태, 진행 막대 n/11주, 이번 주 날짜, 내 이름을 골랐으면 내 배정 지옥도·천국도·중립) → 누르면 기존 다승왕 화면. '다가오는 일정'에 다음 경기날 3개. 뚱뚱배 카드는 대회 표가 생기면 여기에
- 다승왕전 화면: 맨 위 '‹ 홈', 안쪽 탭은 이번 주·순위·예측 (내 기록·관리는 하단 탭으로 옮김)
- 기록: 기록 보관소 첫 모양(이번 시즌 다승왕전 → 순위). 지난 시즌·뚱뚱배는 대회 뒤에
- 처음 여는 사람은 홈부터. 전에 쓰던 사람은 마지막 탭(예: 이번 주) 그대로 열림
- 새 순수 함수 `homeSummary(state, today, pid)` (logic.js)
- 함께 고침: 데이터 받기 전 render가 돌아 나던 TypeError (#15부터, 오답 노트 26)
```
$ node logic.test.js; node deploy.test.js   (테스트 먼저)
  FAIL homeSummary … / FAIL 클럽 홈 틀 …
134 passed / 51 passed
$ (구현 뒤) logic 135 · deploy 53 · tourney 17 · push 5 passed
```
가짜 서버: 360px 홈→다승왕전(안쪽 탭 [이번 주, 순위, 예측])→기록→내 기록→관리→홈→‹ 홈 모두 이동, pageerror 0, 가로 넘침 없음 / 390·1024px 가로 넘침 없음, 저장된 탭 'week'면 이번 주로 열림 / 회귀: 경기 진행(코트 고르기 [코트 5, 코트 6, 추가 코트] → 코트 6, 이김 취소, 빼기) 그대로, 알림 켜기 흐름(구독 1·시험 알림 1·안내·다 했어요) 그대로
사진: docs/screenshots/club-home/club_home_360.jpg
## 63. 갤럭시 알림 사진 안내 guide.html (브랜치 feat/alarm-guide, 2026-11-25)
- 요청(김형준 2026-11-25): 직접 찍은 갤럭시 설정 화면으로 파트 1(휴대폰 설정)·파트 2(다승왕 알림 설정) 나눠 따라 하기 쉽게. 개인정보는 지우기
- 새 페이지 `guide.html`(앱과 따로 된 정적 페이지 → 단톡방에 링크로 공유 가능), 사진 8장 `guide/*.jpg`(폭 540, 합계 약 160KB). 앱 알림 안내(안드로이드)에 "📷 사진으로 따라 하기" 버튼
  - 파트 1: 설정 › 알림 › 고급 설정 › 앱별 알림 카테고리 관리 켜기
  - 파트 2: 시험 알림 보내기 → 길게 누르기 → ⚙ → 알림 카테고리 → '일반' 글자 → 소리 + 팝업으로 표시 → 다시 시험 알림
- 개인정보 처리(`tools/guide_images.py`, 원본 스크린샷은 저장소에 안 넣음): 설정 첫 화면 위쪽(이름·이어폰 이름) 잘라냄, 시험 알림의 사이트 주소(kimhyeo…) 가림, 모든 사진에서 상태표시줄(통신사·알림 아이콘) 잘라냄. 누를 곳에 노란 테두리
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 갤럭시 알림 사진 안내 guide.html: … → dist/guide.html 없음
  FAIL 앱 알림 안내(안드로이드)에서 사진 안내 guide.html로 가는 링크 → pushGuide에 guide.html 링크 없음
51 passed
$ (만든 뒤) node deploy.test.js | tail -1; node logic.test.js | tail -1; node tourney.test.js | tail -1; node --experimental-strip-types push.test.mjs | tail -1
53 passed
134 passed
17 passed
5 passed
```
- 역검증: 사진 이름 하나 틀리게 → "dist에 사진 없음" FAIL / 'kimhyeo' 넣기 → "개인정보 문자열" FAIL / 파트 2 제목 지우기 → 처음엔 FAIL 없음(본문 "파트 2로 가요"에 걸림) → 제목(h2) 기준으로 테스트를 고친 뒤 FAIL 확인
- 360px·1024px: 깨진 사진 0, 가로 넘침 없음, 페이지 오류 없음. 사진: docs/screenshots/alarm-guide/guide_360.jpg

## 64. "카톡처럼 화면 위에 뜨게 하려면?" → 사진 안내로 바로 (브랜치 feat/guide-direct, 2026-11-25)
- 요청(김형준 2026-11-25): 알림 카드의 이 링크를 누르면 사진 안내 화면이 바로 뜨게
- 안드로이드: 링크를 `<a href="guide.html">`로 바꿔 누르면 바로 guide.html. 아이폰: 사진 안내가 갤럭시용이라 지금처럼 앱 안 글 안내(push-help). 알림을 막 켰을 때 자동으로 펼쳐지는 안내(📷 사진으로 따라 하기 버튼 포함)는 그대로
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 알림 카드 "카톡처럼 화면 위에 뜨게 하려면?" → … 안드로이드 링크가 guide.html로 바로 가지 않음
53 passed
$ (바꾼 뒤) node deploy.test.js | tail -1; node logic.test.js | tail -1; node tourney.test.js | tail -1; node --experimental-strip-types push.test.mjs | tail -1
54 passed
134 passed
17 passed
5 passed
```
- 역검증: 아이폰 쪽도 링크로 바꾸면 → "아이폰은 앱 안 안내(push-help)로" FAIL (기존 "안내 다시 보기 없음"도 같이 FAIL)
- 가짜 서버 360px, 알림 켜진 상태: 안드로이드 UA → 링크 누르면 http://localhost:8799/guide.html, 제목 [파트 1 · 휴대폰 설정, 파트 2 · 다승왕 알림 설정, 안 될 때] / 아이폰 UA → 앱 안 글 안내가 펼쳐지고 시험 알림 1건, 가로 넘침 없음

## 65. 클럽 홈 + 경기날엔 바로 다승왕 (브랜치 feat/club-home 추가, 2026-11-25)
- 요청(김형준 2026-11-25): 클럽 홈(#23)을 머지하되, 경기날(오늘)엔 앱을 열면 바로 다승왕 화면, 왼쪽 위 뒤로 가기(‹ 홈)를 누르면 클럽 홈
- `L.startTab(보던 탭, 오늘, 시즌 날짜)`: 오늘이 다승왕전 날이면 'week'(관리 화면에서 새로 고침한 경우만 그대로), 아니면 보던 탭, 처음이면 'home'. 경기날엔 '이번 주'가 그날로 열림
- 오늘만이 아니라 앞으로 매주 경기날(수요일)에도 같은 동작
- main(#24·#25)을 합치며 deploy-log.md 충돌 → 양쪽 항목(62 / 63·64) 모두 살림
```
$ node logic.test.js; node deploy.test.js   (테스트 먼저)
  FAIL startTab: … → startTab 없음
  FAIL 앱을 열 때: 경기날이면 바로 이번 주(그날) … → start에서 첫 화면을 startTab으로 정하지 않음
$ (구현 뒤) logic 136 · deploy 57 · tourney 17 · push 5 passed
```
- 역검증: 경기날 규칙 줄 삭제 → "경기날인데 홈으로 열림" FAIL / 그날로 맞추는 줄 삭제 → "경기날 이번 주가 오늘 날짜가 아님" FAIL
- 가짜 서버 360px, 브라우저 시계 고정:
  - 11/25 18:00, 마지막 탭 홈 → 이번 주(11/25) + ‹ 홈 버튼, 누르면 클럽 홈(다승왕전 카드)
  - 11/25, 처음 여는 사람 → 같음
  - 11/26, 마지막 탭 홈 → 클럽 홈 / 마지막 탭 기록 → 기록
  - 페이지 오류 없음

## 66. 예측 탭 '내 예측 하기' 버튼이 하단 탭 뒤에 깔림 — 고침 (브랜치 fix/plan-cta-above-nav, 2026-11-25)
- 신고(김형준 2026-11-25 12:51, 경기날): 예측 버튼이 사라짐
- 원인: #23에서 하단 탭(.bnav, bottom: 0, z-index 9)을 넣을 때 .plan-cta(bottom: 0, z-index 9)를 안 올림 → CSS 뒤에 나오는 .bnav가 위에 그려져 버튼을 덮음 (오답 노트 27)
- 고침: .plan-cta를 bottom: calc(60px + safe-area)로, 본문 아래 여백 128 → 150px (버튼 + 탭 높이만큼)
```
$ node deploy.test.js   (테스트 먼저)
  FAIL 하단 탭(.bnav)에 가려지는 고정 버튼 없음 … → .plan-cta가 하단 탭 뒤(bottom: 0)에 깔림
$ (고친 뒤) deploy 58 · logic 136 · tourney 17 · push 5 passed
```
- 가짜 서버(MOCK_DEMO + MOCK_TODAY: 편성 공개된 주를 오늘로), 브라우저 시계 11/25 12:55, 예측 탭:
  - main 빌드: 360·1024px 모두 버튼 가운데를 찍으면 .bnav (버튼 아래 750px, 탭 위 699px) → 재현
  - 고친 빌드: 360·1024px 모두 버튼이 맨 위(버튼 아래 690px), 눌러서 예측 화면(.pe-head) 열림, 페이지 오류 없음
- 사진: docs/screenshots/plan-cta/before_after_360.jpg

## 67. 클럽 홈: 운동 참가(예시 · 신청은 밴드) · 청백전·뚠뚠배 · 진행 중인 공지 (브랜치 feat/home-band-info, 2026-11-25)
- 요청(김형준 2026-11-25): 다승왕 화면·관리 탭은 그대로, 홈은 시안대로 하되 참가는 예시이고 밴드에서 한다는 걸 밝히기, 청백전·다승왕 날짜 넣기, 공지는 지금 진행 중인 것만
- 새 파일 `club.js`(빌드에 인라인): 밴드 공지 6개·참가신청서 2주·행사 2개 데이터 + activeNotices / currentSignup / upcoming. 회원 이름·연락처 없음, 밴드 글 번호만
  - 지난 공지(2025 비상연락망, 하반기 행사일정)는 넣지 않음. until이 지난 공지·주간은 홈에서 자동으로 빠짐
  - 앱 공지·신청 기능 전까지 임시: 새 밴드 공지가 올라오면 club.js에 한 줄 추가해야 함
- 홈 순서: 운동 참가(요일 칸 '예시' 표시 + "참가 신청과 대기는 밴드 참가신청서에서" + 밴드 열기 버튼) → 진행 중(다승왕전 카드 + 청백전 D-4 · 뚠뚠배 D-23) → 진행 중인 공지(누르면 밴드 원문) → 다가오는 일정(다승왕전 + 행사 합쳐 4개)
- 청백전 날짜: 밴드 글에 "11월 29일(금)"인데 2026-11-29는 일요일 → 요일을 붙이지 않고 "11/29"로만 표시, 사용자 확인 요청
```
$ node logic.test.js; node deploy.test.js   (테스트 먼저)
  FAIL activeNotices … / currentSignup … / upcoming … / club.js 데이터 … (club.js 없음)
  FAIL 클럽 홈: 참가 신청은 예시 + 밴드 안내 … → club.js가 app.js보다 먼저 들어가야 함
$ (구현 뒤) logic 140 · deploy 59 · tourney 17 · push 5 passed
```
- 테스트 고침 1건(느슨하게 한 것 아님): 새 창 링크 검사를 viewHome 안 문자열 대신 bandLink 함수에서 확인하도록 (링크를 함수로 뺐기 때문)
- 가짜 서버(MOCK_DEMO+MOCK_TODAY), 시계 고정:
  - 11/25 13:20, 360·390·1024px: 요일 칸 월·화 지남 / 수 오늘 / 목 밴드, 공지 6개, 일정 [11/25 다승왕, 11/29 청백전, 12/2, 12/9], 밴드 링크 9개 모두 /post/번호, 가로 넘침·페이지 오류 없음
  - 11/27: 참가 칸이 다음 주(11/30–12/4)로, 이번 주 신청 공지 빠짐 / 12/5: 등록된 주간이 없어 참가 카드 숨김, 청백전 지나서 빠짐
- 사진: docs/screenshots/home-band/home_360.jpg
- 추가(김형준 확인 2026-11-25): 청백전은 **11/27(금)** → club.js 날짜·공지 기한 11/27, 요일 표시. 테스트(11/27·금요일) 추가, 11/29로 되돌리면 FAIL 확인. logic 140 passed

## 68. 내 기록·관리를 다승왕 안쪽 탭으로 되돌림 (브랜치 fix/dsw-tabs-back, 2026-11-25)
- 요청(김형준 2026-11-25 16:25): 기록·관리 탭을 예전처럼 다승왕 탭에 속하게, 예측 옆에 (오답 노트 28: 처음 요청을 잘못 읽음)
- 다승왕 안쪽 탭: 이번 주 · 순위 · 예측 · 내 기록 · 관리(로그인 전 PIN 표시) — #23 이전과 같은 5칸
- 하단 탭: 홈 · 다승왕 · 기록 (내 기록·관리는 빠짐, 다승왕 안 어느 탭이든 '다승왕'에 불)
- 테스트: 클럽 홈 틀 테스트를 새 요구로 고쳐 쓰고(요구 변경) 먼저 FAIL 확인 → logic 140 · deploy 59 · tourney 17 · push 5 passed
- 가짜 서버 11/25 16:40, 360·390·1024px: 안쪽 탭 5개, 내 기록·관리·예측 모두 다승왕 머리(돼지지옥 배너)와 '‹ 홈' 아래에 열림, 관리는 PIN 입력 화면, 하단 탭 홈·다승왕·기록 이동 정상, 가로 넘침·페이지 오류 없음
- 사진: docs/screenshots/dsw-tabs/admin_360.png

## 71. 회원 로그인(조 → 이름 → 비밀번호 4자리) + 돼장 회원 관리 (브랜치 feat/member-login, 2026-11-26)
- 요청(김형준 2026-11-26 17:32): 밴드를 앱으로 옮기기 1순위. 결정은 2026-11-25·26 대화대로 — 첫 화면 로그인, 게스트 없음, 이름 바꾸기 없음, 이미 비밀번호가 있는 이름은 그 비밀번호로만, 조 변경은 즉시
- **배포 순서 주의**: 운영 DB에 schema.sql '회원 로그인' 부분을 먼저 넣어야 함. 안 넣고 머지하면 비밀번호 확인 함수가 없어 아무도 못 들어옴
- DB(schema.sql): `member_pin`(bcrypt 해시, 틀린 횟수, 잠금 시각) · `member_session`(1년 토큰) 표. 둘 다 anon·authenticated 권한 회수, 함수로만 접근
  - member_has_pin / member_set_pin(이미 있으면 pin_exists) / member_login({token} · {error:wrong,left} · {error:locked,until}) / member_check(쉬는 회원·초기화면 null) / member_change_pin / member_logout
  - admin_member_pins · admin_reset_member_pin: 돼장(admin)만, 도우미(operator)는 unauthorized. 초기화하면 그 회원의 모든 기기 토큰도 지움
  - 5번 틀리면 10분 잠금. 틀린 횟수를 남기려고 오류(raise) 대신 값으로 돌려줌(raise하면 횟수 증가도 같이 취소됨)
- 앱:
  - 로그인 전에는 로그인 화면만(머리·하단 탭 없음): 조 카드(캐릭터 2개 + 인원) → 그 조 이름 → 처음이면 '비밀번호 만들기'(두 번), 있으면 비밀번호 입력
  - 예전에 이름만 골라 둔 기기(ddw-me)는 바로 그 이름의 비밀번호 단계
  - 내 기록 탭의 이름 고르기(select)와 예측 화면의 이름 고르기를 없앰. 내 기록 아래 '비밀번호 바꾸기'
  - 관리 › 회원: 조·쉬는 회원·전체 칸, 회원 줄(급수·조·비밀번호 있음/아직 로그인 안 함), 새 회원(이름 + 급수 → 조 자동), 급수 바꾸기(저장 즉시 조 이동), 쉬는 회원/다시 활동, 비밀번호 초기화(확인 한 번 더)
  - 회원 관리 저장은 app_state 전체 저장이라, 저장 안 된 편성 변경이 있으면 먼저 저장·되돌리라고 막음(편성 변경이 같이 저장되는 것 방지)
- 급수: 운영 명단에는 2026-11-24(rev 463)에 밴드 기준 55명의 `grade`가 이미 들어가 있음(밴드에 없는 3명만 '급수 미정'). 가짜 서버 데모(seed.js)에는 grade가 없어서 화면 확인 때 모두 '급수 미정'으로 보였던 것 — 처음엔 이걸 운영 상태로 잘못 적음(오답 노트 31). 급수를 안 고르면 조는 그대로
```
$ psql < supabase/tests/members.sql   (테스트 먼저: 함수 없음 FAIL → 구현 뒤)
  ok 43개 (3자리·글자·5자리 거절, 이미 있으면 못 만듦, bcrypt, 틀림 4→3, 맞으면 횟수 처음부터, 5번째 잠김·잠긴 동안 맞아도 거절·10분, 도우미 초기화 거절, 초기화 뒤 토큰 무효, 쉬는 회원 토큰 무효, anon 표 직접 읽기 거절 …)
$ node logic.test.js; node deploy.test.js   (테스트 먼저 FAIL 8건 확인)
  logic 145 · deploy 63 · tourney 17 · push 5 passed / live_action.sql·push.sql FAIL 0
```
- 역검증: 잠금 횟수를 50으로 → SQL FAIL 3, member_check에서 쉬는 회원 확인 빼기 → FAIL 1, 로그인 화면 막기 빼기 → deploy FAIL, 같은 이름 막기 빼기 → logic FAIL 2. 모두 되돌리고 다시 통과
- 가짜 서버(MOCK_DEMO, MOCK_MEMBER_PINS) Playwright, 360·390·1024px, 페이지 오류 0·가로 넘침 없음:
  - 새 기기: 조 3개(10·23·13명) → A조 10명 → 조영재 '비밀번호 만들기', 두 번 다르게 → "두 번 적은 비밀번호가 달라요." → 같게 → 홈 + "조영재 님, 반가워요!", 다시 열어도 로그인 유지
  - 내 기록: 이름 고르기 없음, 비밀번호 바꾸기(틀린 지금 비밀번호 → 안내, 맞으면 바뀜)
  - 다른 기기 같은 이름: 비밀번호 입력, 틀림 4→3→2→1번 남음 안내, 5번째 "…까지 잠겼어요"
  - 예전 사용자(ddw-me만 있음): 바로 비밀번호 단계 → 로그인
  - 돼장: 새 회원 홍길동(양갈비 → 소갈비·양갈비조), 박강호 급수 소갈비 → 즉시 B조, 서버 저장 확인. 이제영 비밀번호 초기화 → 그 기기 다시 열면 '비밀번호 만들기'
- 고친 것(화면 확인 중 발견): 비밀번호 바꾸기 접힘 칸이 토스트로 다시 그릴 때 접힘 → 펼침 상태 기억 / 회원 저장 뒤 '저장했어요.'가 내 안내를 덮음 → save(안내) / 초기화 뒤 기기가 '비밀번호 입력'으로 감 → 서버에 다시 물어 '만들기'로
- 사진: docs/screenshots/member-login/
- **고침(2026-11-27 김형준)**: "등급이 랍스터여도 소갈비 조에 뛸 수 있다, 대회(조)랑 회원 등급은 다르다" → 급수와 조를 따로 고르게 바꿈
  - 처음 구현은 급수를 바꾸면 조가 따라 바뀌었음(급수 → 조 자동). 11/24 명단 정리 때 이미 "밴드 급수는 grade 정보로만, 계산에는 안 씀"으로 정해 둔 것과도 어긋남(오답 노트 32)
  - logic `memberEdit`: 급수를 바꿔도 조 그대로, 조(A/B/C)는 `group`으로 따로 바꾸면 바로. 새 회원만 조를 안 주면 급수로 추천한 조
  - 회원 고치기 창: '급수 (회원 등급)' 6칸 + '다승왕·대회에서 뛰는 조 · 급수와 조는 따로예요' 3칸. 조를 바꿀 때만 "○조 → ○조 · 저장하면 바로 바뀌고, 이번 시즌 승수도 새 조 순위로 가요"
  - 새 회원: 급수를 고르면 그 급수의 조를 미리 골라 두고, 조를 직접 고른 뒤에는 급수를 바꿔도 조가 안 바뀜
  - 테스트를 새 요구로 먼저 바꾸고 FAIL 3건 확인 → logic 145 · deploy 63 passed. 역검증: 급수 바꾸면 조도 바꾸게 되돌리면 logic FAIL
  - 가짜 서버 360px: B조 권영순 급수 랍스터로 저장 → 서버 group B 그대로 · grade 랍스터 / 조 A로 → "캐비어·랍스터조로 옮겼어요", 서버 group A / 새 회원 양갈비 → 추천 B, C로 바꾼 뒤 급수 소갈비로 바꿔도 C 유지 → 서버 {group C, grade 소갈비}. 오류 0·넘침 없음
  - 그래서 11/24 표의 '급수 ≠ 조' 5명(박희수 등)은 그대로 둬도 되는 정상 상태

## 72. 운동 참가 신청 + 대기 + 정원 (브랜치 feat/signups, #31 위에, 2026-11-26)
- 요청(김형준 2026-11-26 17:32): 밴드 이관 2순위. 정원은 "우리 방식대로" 월·수·금 24 · 화·목 18 기본 + 그 주 그날만 바꾸기
- **배포 순서**: #31(회원 로그인) 다음. 운영 DB에 schema.sql '운동 참가 신청' 부분, Edge Function notify 새 코드(kind=signup)를 먼저 넣어야 함
- DB:
  - `workout_default`(월~금 기본 정원) · `workout_day`(그날 정원·메모·쉬는 날) · `signup`(회원 또는 게스트 한 줄, 신청 시각 순) · `signup_notice`(자리 나서 들어간 사람 알림 대기열). 네 표 모두 직접 읽기·쓰기 막고 함수로만
  - 상태는 저장하지 않고 계산: 신청 순서대로 정원까지 '신청 완료', 나머지 '대기 n번'. 그래서 취소·정원 늘리기·명단 빼기를 하면 대기 1번이 따로 처리 없이 들어감 → 바뀌기 전 '신청 완료' 목록과 비교해 새로 들어간 사람만 알림 대기열에(게스트는 데려온 회원에게)
  - 같은 날 동시 신청은 `pg_advisory_xact_lock`으로 차례대로
  - 회원: signup_apply / signup_cancel / signup_guest(하루 3명까지) / signup_guest_cancel(데려온 사람만) — 로그인 토큰(member_check) 필수, 오늘~13일 뒤 월~금만
  - 돼장(admin만, 도우미 안 됨): admin_set_day(정원·메모·쉬는 날) / admin_set_default_cap / admin_signup_add·remove(밴드·카톡 신청자 정리, 날짜 제한 없음)
  - 명단 signups_list(from, to)는 누구나(회원 이름은 이미 app_state에 공개. 게스트 이름은 이 함수로만)
- Edge Function notify: `{kind:'signup'}`이면 토큰 없이 signup_notices_take(안 보낸 것만 한 번 꺼내고 표시)로 대상을 받아 "○요일 운동 자리 났어요" 전송, 410은 push_unsubscribe
- 앱:
  - 하단 탭 홈·**참가**·다승왕·기록(4칸). 참가 탭: 이번 주/다음 주, 요일 카드(내 상태 칩, 현재/정원 막대, 메모, 신청·대기 신청·취소(확인 한 번)·＋게스트·명단)
  - 돼장: 카드마다 '정원·메모'(그날 정원·쉬는 날·메모), 명단 펼치면 빼기·넣기, 관리 › 설정에 기본 정원 월~금
  - 홈 참가 카드: 예시 + 밴드 안내 → 이번 주 실제 현황(내 신청 칸 남색·대기 노랑)과 '참가 신청하러 가기'
  - 참가 탭·홈을 보고 있으면 30초마다 명단 새로
- 요구가 바뀐 테스트 2개를 고쳐 씀(느슨하게 한 것 아님): 하단 탭 3→4칸(참가 추가), 홈 참가 카드 '예시+밴드' → '실제 신청 현황'
```
$ psql < supabase/tests/signups.sql   (테스트 먼저: 함수 없음 FAIL → 구현 뒤)
  ok 44 (기본 정원 24,18,24,18,24 · 토요일 없음 · 쉬는 회원·지난 날·3주 뒤 거절 · 정원 2에서 a·b 신청 완료, c 대기 1, 게스트 대기 2 ·
         a 취소 → c 자동 입장 + 알림 'c:in' · 게스트 들어가면 데려온 d에게 'guest_in' · 정원 3 → b 입장 · 돼장 넣기·빼기 · 남의 게스트 취소 거절 ·
         쉬는 날 신청 거절 · 기본 정원 바꾸기 · 알림은 구독한 기기만 한 번 · anon 표 직접 읽기 거절)
$ node logic.test.js; node deploy.test.js; node push.test.mjs   (테스트 먼저 FAIL 확인)
  logic 147 · deploy 66 · tourney 17 · push 7 passed / members.sql 43 ok · live_action·push.sql FAIL 0
```
- 테스트 기대값을 고친 것 1건: 'b 취소 → 게스트 입장 → b 다시 신청'에서 대기 번호를 2로 적었는데 실제 순서상 1이 맞음(계산 실수, 규칙은 그대로)
- 역검증: 알림 대기열 넣기 막기 → SQL FAIL 3, 열리는 기간 13→30일 → FAIL 1, 내 상태 찾기 막기 → logic FAIL, 자리 난 사람 알림 호출 빼기 → deploy FAIL, notify의 signup 대상 조회 빼기 → push FAIL. 되돌리고 다시 통과
- 가짜 서버(MOCK_SIGNUPS: 다음 주 월 15·화 6·수 27(24+대기 3)·목 6·금 3, 밴드 11/30 주 숫자와 비슷하게) Playwright, 360·390·1024px, 페이지 오류 0·가로 넘침 없음:
  - 홈 참가 카드 이번 주(월~수 지남, 목 18자리, 금 24자리), 하단 탭 홈·참가·다승왕·기록
  - 월 신청 → "신청했어요" 16/24, 화 게스트 → 내 게스트 칩, 수 명단 끝 '대기 1~3', 월 취소 → 확인 → 15/24
  - 다른 회원(390px)은 수요일 '대기 3번 · 앞에 2명'
  - 돼장: 수요일 정원 30 → "대기 3명이 들어갔어요", 가짜 서버 '[자리 났어요] … p005' + notify 호출됨(구독 없음 sent 0), 금요일 쉬는 날·메모, 화요일 명단에 넣기 → '돼장 넣음', 설정 기본 정원 24,18,24,18,24
- 고친 것(화면 확인 중): 360px에서 주 버튼 날짜가 두 줄로 깨짐 → '이번 주' / 날짜를 위아래로
- 아직 정하지 않은 것(김형준·돼장): 신청·취소 마감 시각(지금은 당일까지 취소 가능), 게스트 규칙(지금은 회원 1명당 하루 3명, 정원에 포함)
- 사진: docs/screenshots/signups/
## 74. 홈 청백전 카드에 실시간 점수판 링크 (브랜치 feat/cheongbaek-live, main 기준, 2026-11-27)
- 요청(김형준 2026-11-27 09:46): 다른 회원이 만든 청백전 페이지(https://chang333787-boop.github.io/cheongbaek-2026/)로 우리 앱에서 링크만 타고 가게. 청백전이 오늘(11/27)이라 이관 작업(#31~#33)과 따로 main 기준으로 만듦. 69~73번은 머지 전 PR들이 쓰고 있어 74번
- 링크 확인(WebFetch): 제목 '라켓뚱보단 청백전', 11/27(금) 오리초 실시간 점수판(패기팀 vs 짬바팀, 3코트, 32명), 방문자 로그인·개인정보 입력 없음(관리만 PIN)
- `club.js` EVENTS 청백전에 `live` 주소. 홈 행사 카드: live가 있으면 "📺 실시간 점수판"(노란 버튼, 새 창) + "밴드 공지 보기 ›"를 함께 담은 div (a 안에 a를 넣을 수 없어서). live 없는 행사(뚠뚠배)는 예전처럼 카드 전체가 밴드 링크. 행사 날이 지나면 카드가 사라지므로 링크도 같이 사라짐
```
$ node logic.test.js; node deploy.test.js   (테스트 먼저 FAIL 2건 확인 → 구현 뒤)
  logic 141 · deploy 60 · tourney 17 · push 5 passed
```
- 역검증: 처음 테스트는 글자만 찾아서 live 분기를 `if (false)`로 막아도 통과했음(FAIL 0) → 분기 모양까지 확인하게 테스트를 고침. 이제 분기 막기 → deploy FAIL, 새 창(target·rel) 빼기 → deploy FAIL. 되돌리고 통과
  - 처음 커밋의 이 로그 줄은 확인 전에 'FAIL'이라고 적었던 것 → 오답 노트 33
- 가짜 서버, 시계 11/26·11/27·11/28, 360·390·1024px: 11/26 D-1·11/27 D-DAY에 버튼(href 그 주소 · target _blank · rel noopener · 높이 40px), 11/28엔 청백전 카드 없음, a 안 a 0개, 가로 넘침·오류 없음
- 고친 것(화면 확인 중): 360px에서 "📺 실시간 점수판 ›"의 ›가 다음 줄로 → › 빼고 한 줄로
- 사진: docs/screenshots/cheongbaek-live/home_card_360.jpg
- 배포(2026-11-27 09:5x): 김형준 "진행" → #34 squash 머지(ed713c3) → GitHub Pages 배포 success → 실제 사이트(Chrome)에서 홈 청백전 카드 'D-DAY · 📺 실시간 점수판'(href 그 주소, target _blank) 확인, 뚠뚠배 카드는 그대로

## 75. 앱을 열면 늘 홈 + 청백전 당일엔 청백전이 홈 맨 위 큰 카드 (브랜치 feat/home-first-cb-hero, main 기준, 2026-11-27)
- 요청(김형준 2026-11-27 10:01): ① 앱 접속하면 다승왕이 아니라 홈 ② 오늘만 청백전이 메인(다승왕과 자리 바꿈) ③ '실시간 점수판' 말고 '청백전'으로만 ④ 다승왕처럼 꾸미되 돼장 청백전 공지(밴드 글 2638) 포스터 참고
- ① `L.startTab`: 늘 'home'(관리 화면에서 새로 고침할 때만 그대로). 경기날이면 다승왕에 들어갔을 때 그날 주가 보이게 `ui.week = 오늘`은 탭과 상관없이
- ② `Club.heroEvent(today)`: 따로 페이지(live)가 있고 오늘이 그 행사 날이면 그 행사. 홈 '진행 중'에서 그 행사가 큰 카드(다승왕 카드 자리), 다승왕은 작은 카드(행사 카드 줄 맨 앞, 누르면 다승왕)
- ③ 큰 카드 글씨 "청백전", 작은 카드(전날까지) 버튼도 "청백전 바로가기 ›". '실시간 점수판' 글씨는 홈에서 없음
- ④ 포스터에서 가져온 것: 하늘색 집중선 배경, 왼쪽 청팀 파랑 → 오른쪽 백팀 흰색, '청팀 VS 백팀' 뱃지(노란 테두리 빨간 VS), 굵은 남색 테두리 제목(청 파랑·백 흰색·전 빨강), 빨간 D-DAY. 포스터 그림 자체는 쓰지 않음
- 테스트를 새 요구로 먼저 바꾸고 FAIL 5건 확인 → logic 142 · deploy 61 · tourney 17 · push 5 passed. 요구가 바뀐 테스트 3개(경기날 다승왕으로 열기 → 늘 홈, 버튼 글씨 '실시간 점수판' → '청백전')는 고쳐 씀
- 역검증: heroEvent를 '오늘 이후'로 넓히면 logic FAIL 1(heroEvent 테스트, 전날에도 큰 카드), 홈에서 heroEvent를 안 쓰면 deploy FAIL 1 → 되돌리고 통과
- 가짜 서버, 360·390·1024px, 페이지 오류 0·가로 넘침 없음·a/button 안 링크 0:
  - 11/27, 저장된 탭이 다승왕·기록·없음 모두 → 홈. 큰 카드 'D-DAY · 오늘 · 청팀 VS 백팀 · 청백전 · 11/27(금) · 성남오리초 · 바로가기 ›'(href 청백전 페이지, 새 창), 작은 카드 '돼지지옥 다승왕전 5/11주 완료 · 이번 주 12/2(수)' + 뚠뚠배
  - 11/28: 예전처럼 다승왕 큰 카드, 청백전 없음 / 12/2(경기날): 홈으로 열리고, 다승왕 누르면 12/2 주
- 고친 것(화면 확인 중): 360px에서 부제 두 줄 → 짧게
- 사진: docs/screenshots/cheongbaek-hero/home_hero_360.jpg
- 배포(2026-11-27 10:1x): 김형준 "진행" → #35 squash 머지(edaee79) → GitHub Pages 배포 success → 실제 사이트(Chrome): 홈으로 열림(하단 탭 홈 선택), '진행 중' 맨 위 청백전 큰 카드(href 청백전 페이지), 작은 카드 '돼지지옥 다승왕전 7/11주 완료 · 이번 주 12/2' + 뚠뚠배, '실시간 점수판' 글씨 없음
  - 사용자 Chrome은 다크 모드 확장 프로그램이 색을 바꿔 그려서(계산된 배경색이 rgba(24,26,27…)로 바뀌어 있음, 앱 CSS엔 다크 모드 규칙 없음) 카드가 어둡게 보였음. 일반 화면 모습은 가짜 서버 사진과 같음

## 76. 앱 이름 '라켓뚱보단' (브랜치 fix/app-name, main 기준, 2026-11-27)
- 요청(김형준 2026-11-27 10:18): 앱 이름을 다승왕이 아니라 라켓뚱보단으로
- 바꾼 곳: manifest name '라켓뚱보단 다승왕전' → '라켓뚱보단', short_name(홈 화면 아이콘 밑 이름) '다승왕' → '라켓뚱보단', 창 제목(build.js TITLE), 아이폰 홈 화면 이름(apple-mobile-web-app-title), 알림 기본 제목(sw.js), 시험 알림 제목. 화면 안 '돼지지옥 다승왕전' 같은 행사 이름은 그대로
- 테스트를 먼저 바꾸고 FAIL 확인 → deploy 61 · logic 142 · tourney 17 · push 5 passed. 요구가 바뀐 테스트 1개(manifest 이름)는 고쳐 씀. 역검증: short_name을 '다승왕'으로 되돌리면 deploy FAIL
- service worker는 네트워크 먼저라 manifest 새 이름을 바로 받아 감. 이미 설치한 앱의 아이콘 이름은 안드로이드 Chrome은 다음에 앱을 열 때 manifest를 다시 확인해 바뀌고(바로 안 바뀔 수 있음), 아이폰은 홈 화면에서 지우고 다시 추가해야 바뀜
- 배포(2026-11-27 10:2x): 김형준 "진행" → #36 squash 머지(c6d7cb7) → GitHub Pages 배포 success → 실제 사이트(Chrome): 창 제목·아이폰 홈 화면 이름·manifest name·short_name 모두 '라켓뚱보단', 청백전 큰 카드 그대로

## 77. 앱 시작이 '불러오는 중'에서 멈추지 않게 (브랜치 fix/boot-stuck, main 기준, 2026-11-27)
- 계기(김형준 10:24): 폰(설치한 앱)에서 '불러오는 중…'만 보이고 안 열림 — 화면 캡처
- 원인 조사:
  - PC Chrome 실제 사이트는 정상. 저장된 이름을 회원 58명으로 하나씩 바꿔(iframe) 홈을 열어 봐도 58명 모두 '진행 중'까지 그려짐(멈춤 0) → 특정 회원 데이터 문제는 아님
  - 앱 JS에 최신 문법(?. ?? => let const 템플릿) 없음 → 오래된 폰 브라우저 문법 오류도 아님
  - 남은 가능성: 폰 쪽(앱 이름 바꾼 직후 설치 앱 업데이트 중, 느린 네트워크로 데이터 응답이 안 옴, 그 기기에 남은 화면 기억). 확정 못 함
  - 10:38 김형준: 앱을 다시 여니 잘 열림 → 한때만 생긴 일(이름 바꾼 직후 업데이트·네트워크 쪽으로 보임). 같은 일이 다시 생기면 이 PR의 오류 화면으로 원인을 볼 수 있게 함
  - 지금 구조의 약점: 데이터를 받은 뒤 화면을 그리다 오류가 나면 잡지 않아서, 데이터 응답이 끝없이 늦어지면 기다리기만 해서 둘 다 '불러오는 중'에 멈춤
- 고친 것:
  - start를 try/catch → 오류 화면 "화면을 그리지 못했어요 + 오류 글자 + 다시 시도 + 처음 상태로 열기"
  - '처음 상태로 열기': 이 기기의 화면 기억(임시 저장·탭·보기·주·관리 메뉴)만 지우고 다시 열기. 내 이름·관리자 로그인은 그대로
  - 15초 넘게 데이터를 못 받으면 "불러오는 데 오래 걸려요 + 다시 시도"(나중에라도 받으면 그대로 열림)
- 테스트를 먼저 쓰고 FAIL 확인 → deploy 62 · logic 142 · tourney 17 · push 5 passed. 역검증: try/catch 빼면 deploy FAIL
- 가짜 서버 Playwright 360px:
  - viewHome에 일부러 오류를 넣으면 → "화면을 그리지 못했어요 · 시험 오류: viewHome · 다시 시도 · 처음 상태로 열기"
  - 처음 상태로 열기 → 이름(p001) 남고 탭·임시 저장 지워짐, 앱 열림
  - 데이터 응답이 안 오면 2초 '불러오는 중…' → 15.5초 '불러오는 데 오래 걸려요 · 다시 시도' / 정상이면 16초 뒤에도 그 안내 안 뜸
  - 테스트 데이터를 처음에 settings: {}로 줬더니 시즌 날짜 계산이 끝나지 않아 페이지가 멈춤 → 실제 상태에 오류만 넣는 방식으로 바꿈(앱 코드 문제 아님, 실제 settings엔 시작·끝 날짜가 있음)
- 사진: docs/screenshots/boot-error/render_error_360.jpg
- 배포(2026-11-27 10:4x): 김형준 "진행" → #37 squash 머지(33e6e64) → GitHub Pages 배포 success → 실제 사이트(Chrome): 새 시작 코드(오류 화면·15초 안내) 들어감, 홈 정상(청백전 큰 카드, 제목 라켓뚱보단)

## 78. #31·#32 운영 반영 준비 (2026-11-27)
- 요청(김형준 11:38): 로그인과 요일별 참가 기능을 최우선으로
- 최신 main(#34~#37: 청백전 링크·큰 카드, 늘 홈, 앱 이름, 시작 오류 화면)을 feat/member-login → feat/signups로 merge. 충돌은 css·테스트·이 로그·오답 노트의 '둘 다 덧붙인' 부분뿐이라 둘 다 살림. 정리하다 테스트 두 곳씩 닫는 `});`가 빠짐 → 테스트가 문법 오류로 알려 줘서 고침(지난번과 같은 모양)
- 합친 뒤: logic 149 · deploy 70 · tourney 17 · push 7 passed / members 43 · signups 44 ok
- **운영 DB용 SQL 묶음** `supabase/migrations_2026-11-27_member_signups.sql`(334줄): schema.sql의 '회원 로그인' + '운동 참가 신청' 부분 그대로. 표 6개(member_pin, member_session, workout_default, workout_day, signup, signup_notice)를 새로 만들고 함수만 추가 — 기존 표·데이터(app_state 등)는 안 건드림
  - 확인: 운영과 같은 상태(main의 schema.sql만 넣은 새 DB)에 묶음을 넣고 → 한 번 더 넣어도 오류 없음(여러 번 돌려도 같음) → members 43 · signups 44 ok
  - deploy 테스트: 묶음이 schema.sql과 글자까지 같은지, 지우는 SQL(drop table·truncate·app_state 지우기)이 없는지. 역검증: 묶음의 잠금 시간을 바꾸면 FAIL
- 가짜 서버 E2E(합친 브랜치): 로그인(새 기기 만들기·다시 열기 유지·잠금·예전 사용자), 회원 관리(급수·조 따로), 참가(신청·대기·게스트·취소 확인·다른 회원 대기 3번·돼장 정원 30 → 대기 3명 입장 + 알림 호출·쉬는 날·명단 넣기·기본 정원) 모두 예상대로, 페이지 오류 0·가로 넘침 없음
- **운영 DB SQL 실행(2026-11-27 11:5x, 김형준 "sql 진행")**: Claude in Chrome으로 Supabase SQL Editor(project ovnagheqsygclposiemh)에 GitHub raw `8b9b7bb`의 묶음 파일을 받아 넣음 — 받은 파일과 편집기 내용 모두 SHA-256 `1542f9bf…3d23`(커밋된 파일과 같음), 335줄
  - "Potential issue detected(destructive operations)" 경고: 함수 안의 delete(만료 세션 정리·로그아웃·초기화·신청 취소)와 revoke 때문. 지금 바로 지우는 문장은 없음(테스트로 drop table·truncate·app_state 지우기 없음 확인) → Run query → "Success. No rows returned"
  - Chrome 자동 번역이 켜져 있었지만 편집기 내용은 SHA로 같은지 확인했고, 결과는 아래처럼 API로 따로 확인
  - 실행 뒤 공개 키로 확인: member_has_pin(p010) → 200 false · workout_defaults → [24, 18, 24, 18, 24] · signups_list(11/30~12/4) → 정원 24·18… 빈 명단 · 토큰 없이 signup_apply → unauthorized · 비밀번호 없는 회원 로그인 → no_pin · member_pin·signup 표 직접 읽기 → 401(권한 없음) · app_state rev 508 그대로
  - 앱 코드는 아직 머지 전이라 회원 화면은 그대로. 머지는 김형준 요청대로 밤 10시 예약
- **미리보기(2026-11-27 12:1x, 김형준 "미리보기 만들기")**: 머지 전에 직접 눌러 보도록 새 공개 저장소 `kimhyeongjun-1204/dasungwang-preview`(사용자 Chrome에서 만듦, 이 세션 GitHub 권한으로는 저장소를 못 만들어서) → feat/signups `01879fe` 빌드 결과만 올리고 GitHub Pages(main / 루트) 켬 → https://kimhyeongjun-1204.github.io/dasungwang-preview/ 200
  - 맨 위 빨간 띠 "미리보기 · 실제 DB를 써서 신청·비밀번호가 실제로 남아요", 창 제목·manifest 이름에 '미리보기'
  - 같은 주소(github.io)라 이 기기 저장값(ddw-me 등)을 실제 앱과 같이 씀 → PC Chrome은 ddw-me가 김성곤이라 미리보기가 '김성곤 님 비밀번호 만들기'로 열림(만들지 않음). 사용자에게 '‹ 이름 다시 고르기'로 본인 이름을 고르라고 안내
  - 확인 끝나면 저장소는 지워도 됨

## 79. 게스트 팝업·참가자 명단 팝업(밴드처럼) (2026-11-27)
- 요청(김형준 13:08): 게스트 추가는 이름 선택, 이름·성별(남/여)을 가운데 팝업으로 / 참여 목록에 이름과 급수 아이콘 / 신청 일시를 밴드처럼 / 목록 창은 밴드 참고
- 바꾼 것:
  - 게스트 추가 → 가운데 팝업: '이름 (선택)' 칸 + 성별 남/여(꼭 골라야 함) + 추가·취소. 이름 없이 넣으면 명단에 '게스트'로 보임
  - '명단 n' → 밴드 '참가자' 창처럼 가운데 팝업: 급수 캐릭터 아이콘 · 이름(급수) · 신청 일시("2026년 11월 26일 오후 2:38", 한국 시간) · 오른쪽 순서/대기 n · 아래 '확인'. 게스트는 남/여 색 동그라미 + "(게스트·여 · 데려온 사람 데려옴)". 돼장은 줄마다 빼기 + 아래 '명단에 넣기'
  - DB: signup에 guest_gender(M/F) 추가, 게스트 이름은 비워도 됨, signup_guest(token, d, 이름, 성별) 4개 인자, signups_list에 gender·at(신청 시각) 추가
  - 이미 있는 게스트 행(성별 없음)은 지우지 않으려고 새 검사 규칙은 NOT VALID로 추가(새로 넣는 행만 검사)
- 테스트 먼저 쓰고 FAIL 확인 → logic 150 · deploy 71 · tourney 17 passed / members 43 · signups 49 ok
- 역검증(실제로 돌린 결과):
  - SQL에서 bad_gender 검사를 빼면 → signups FAIL 2(성별 없음·이상한 값). 표의 검사 규칙이 대신 막긴 하지만 오류 이름이 달라 앱 안내가 안 맞음
  - 앱에서 '성별 안 고르면 막기'를 빼면 → 처음엔 deploy가 그대로 통과(테스트가 약했음) → 보내기 직전에 막는지 보는 검사를 더하고 다시 빼 보니 deploy FAIL 1
- 운영 상태에서 올리는 길: 예전 묶음(운영에 들어간 것) + 예전 모양 게스트 행이 있는 DB(ddw2)에 새 묶음 → 오류 없음, 예전 행 남음, signup_guest 인자 4개, members·signups 테스트 통과
- 가짜 서버 Playwright 360·1024px:
  - 게스트 팝업 가운데(세로 중심 380/760), 성별 안 고르고 추가 → "성별을 골라 주세요." / 이름 없이 여 → "게스트(여) 추가했어요." / 성별 누른 뒤에도 적은 이름 그대로 / 하루 4번째 게스트 → "게스트는 하루 3명까지…" 팝업 그대로
  - 명단 팝업: "화요일 운동 · 12/1 8/18", 급수 아이콘, 신청 일시, 게스트 줄 / 27명 날은 목록만 스크롤되고 창은 화면 안 / 바깥 누르면 닫힘 / 페이지 오류 0 · 가로 넘침 없음
  - 처음 토스트가 "홍길동(남)를 추가했어요"로 어색 → "홍길동(남) 추가했어요"로 고침
- 사진: docs/screenshots/signup-modal/guest_360.jpg · list_360.jpg
- **운영 DB SQL 다시 넣기(2026-11-27 13:3x, 김형준 "지금 SQL 진행")**: Claude in Chrome으로 Supabase SQL Editor에 GitHub raw `f2b9d3f`의 묶음을 넣음. 받은 파일과 편집기 내용 모두 SHA-256 `d15eebf6…bd21`(커밋된 파일과 같음), 343줄
  - "destructive operations" 경고: 이번엔 예전 함수 2개(signup_guest 3개 인자·signup_rows)와 예전 검사 규칙을 지우는 문장 때문(새 모양으로 바꾸려는 것). 표를 지우는 문장은 없음 → 실행
  - 실행을 누른 직후 대시보드 화면이 'browser extension may have caused an error'로 깨짐(Chrome 자동 번역 탓으로 보임) → 실행됐는지 화면으로는 못 봐서 공개 키 API로 확인
  - 확인: signup_guest(4개 인자, 가짜 토큰) → 400 unauthorized(함수 있음) · 예전 3개 인자 → 404(없어짐) · signups_list(11/30~12/4) → 정원 24·18·24·18·24 빈 명단 · workout_defaults → [24, 18, 24, 18, 24] · member_has_pin(p010) → false · signup 표 직접 읽기 → 401 · app_state rev 508 그대로
  - 운영엔 아직 신청이 없어서 gender·at 값은 운영에서 직접 못 봄(로컬 signups 테스트로만 확인). 실제 회원 이름으로 신청을 넣어 보지는 않음

## 80. 참가 카드 밴드식 체크 · "15/22 ›" · 참가자 급수 탭 (2026-11-27)
- 요청(김형준 13:41·13:55): 취소 확인의 "다시 신청하면 맨 뒤로 가요." 빼기 / 밴드 참가신청서 띄워 보기(Claude in Chrome으로 11/23 김성곤 글 '배드민턴 위크 11.30~12.4' 열어 둠) / 신청은 체크 버튼, "15/22 ›"처럼 인원 보고 › 눌러 명단 — 이건 밴드처럼, 나머지는 그대로 / 참가자 창은 밴드처럼(신청 일시) + 프로필 자리에 급수 아이콘 + 탭 '전체·캐비어·랍스터·소갈비·양갈비·돼지갈비·닭갈비'
- 밴드에서 본 것(11/30 주): 월 15/22 · 화 6/18 · 수 24/24 · 목 7/16 · 금 3/20 — 이번 주는 기본 정원(24·18·24·18·24)과 다름. 수요일은 이름 20명인데 24명(외부 참석자 4명으로 보임)
- 바꾼 것:
  - 카드: 진행 막대·'신청' 큰 버튼·'명단 n' 버튼 → 한 줄 [체크 동그라미 · 요일민턴(작게 '체크하면 신청' / '신청했어요' / '대기 n번이에요') · 15/22(대기 있으면 '대기 n') ›]. 체크 = 신청(꽉 차면 대기 신청), 체크된 걸 누르면 기존 취소 확인. 대기 중이면 노란 체크
  - 위쪽 요일·날짜·상태 칩, 메모, ＋게스트, 돼장 정원·메모, 내 게스트 칩은 그대로
  - 참가자 창: 4칸 탭(전체 / 캐비어·랍스터 / 소갈비·양갈비 / 돼지갈비·닭갈비, 칸마다 인원). 게스트·급수 없는 사람은 전체에만. 열 때마다 전체부터. 순서 번호는 탭을 바꿔도 원래 신청 순서
  - 처음 탭을 한 줄 가로 스크롤로 만들었더니 360px에서 세 번째 탭이 잘림 → 4칸 고정(두 줄 글자)으로 바꿈
- 테스트 먼저 쓰고 FAIL 확인 → logic 151 · deploy 73 · tourney 17 passed
- 역검증: sgFilter가 탭을 무시하면 logic FAIL 1 · 체크된 동그라미도 신청으로 보내면 deploy FAIL 1
- 가짜 서버 Playwright 360·1024px: 화 체크 → "12/1(화) 신청했어요." 7/18 · 다시 누르면 "12/1(화) 신청을 취소할까요?" → 취소 6/18 / 수 "24/24 대기 3 ›" → 참가자 창 탭 전체 27·캐비어·랍스터 7·소갈비·양갈비 12·돼지갈비·닭갈비 8, 탭마다 그 급수만 / 다시 열면 전체 / 가로 넘침 없음 · 페이지 오류 0
- 사진: docs/screenshots/signup-modal/card_check_360.jpg (탭 사진은 81의 얼굴 탭으로 바뀜)
- DB 변경 없음(화면만)

## 81. 참가 카드 문구·얼굴 아이콘·급수 탭 6개 (2026-11-27)
- 요청(김형준 14:03): "체크하면 신청" 문구 빼기 / 프로필은 전신 캐릭터 말고 얼굴만 나오는 아이콘 / 탭은 묶지 말고 캐비어·랍스터… 각각 / 탭도 얼굴 아이콘으로
- 바꾼 것:
  - 카드: 신청 전에는 '요일민턴'만(체크하면 신청·체크하면 대기 신청 문구 뺌). 신청 뒤 '신청했어요'·'대기 n번이에요', 쉬는 날·지난 날 안내는 그대로
  - 참가자 창 프로필: 다승왕 화면에서 쓰던 얼굴 아이콘(images.css face-cv…)으로
  - 탭 7칸: 전체 + 캐비어·랍스터·소갈비·양갈비·돼지갈비·닭갈비 얼굴, 아래 인원. 0명인 탭은 흐리게. 화면 읽기는 "양갈비 6명"처럼 이름으로
- 테스트 먼저 바꾸고 FAIL 확인 → logic 151 · deploy 73 · tourney 17 passed
- 역검증: 급수 대신 예전처럼 두 급수 묶음으로 거르면 logic FAIL 1 · 프로필을 전신 아이콘으로 되돌리면 deploy FAIL 1
- 가짜 서버 Playwright 360·1024px: 카드 "월요민턴 15/24 ›"(문구 없음) / 탭 전체 27·캐비어 4·랍스터 3·소갈비 6·양갈비 6·돼지갈비 4·닭갈비 4, 탭마다 그 급수만 / 탭 한 칸 너비 360px 40px · 1024px 59px, 가로 넘침 없음 · 페이지 오류 0
- 사진: docs/screenshots/signup-modal/list_faces_all_360.jpg · list_faces_lm_360.jpg · card_check_360.jpg(다시 찍음)

## 82. 참가 탭 맨 위 안내문 뺌 (2026-11-27)
- 요청(김형준 14:06): "동그라미를 체크하면 바로 신청돼요. 정원이 차면…" 문구 다 빼기
- 테스트 먼저(문구 없어야 함) FAIL 확인 → 줄 삭제 → deploy 73 · logic 151 passed. 빌드 결과에도 문구 0개

## 83. 체크 해제 = 바로 취소 (2026-11-27)
- 요청(김형준 14:08): 체크 버튼을 해제하면 "취소할까요?" 없이 그냥 해제
- 바꾼 것: 체크된 동그라미를 누르면 바로 취소 요청 → "취소했어요."(대기자가 들어가면 "대기하던 n명이 들어갔어요." 덧붙임). 확인 배너·sgAsk 상태·sg-cancel-yes/no 처리 뺌
- 테스트 먼저 바꾸고 FAIL 확인 → deploy 73 · logic 151 · tourney 17 passed. 처음 쓴 검사가 처리 코드 위 주석 줄을 못 넘어가서 구현 뒤에도 FAIL → 검사식을 고침(구현은 그대로)
- 역검증: sg-cancel을 다시 한 단계 거치게 바꾸면 deploy FAIL 1
- 가짜 서버 Playwright 360·1024px: 화 체크 → 7/18 / 다시 누르면 배너 없이 바로 6/18 · "취소했어요." / 가로 넘침 없음 · 페이지 오류 0

## 84. 참가자 창 게스트 줄 문구 (2026-11-27)
- 요청(김형준 14:17): "게스트·남 · 김형준 데려옴" 말고 "남게스트 · 김형준 추가" 식으로
- 바꾼 것: 이름 있는 게스트 "홍길동(남게스트 · 조영재 추가)", 이름 없는 게스트 "여게스트 · 조영재 추가". 쓰지 않던 sgName 함수 지움
- 테스트 먼저(예전 문구 없음·새 문구) FAIL 확인 → deploy 74 · logic 151 passed
- 가짜 서버 Playwright 360px 명단: "여게스트 · 조영재 추가" / "홍길동(남게스트 · 조영재 추가)" 확인. 처음엔 이름 없는 쪽이 "여게스트· 조영재"로 붙어 보여서 띄어쓰기 고침

## 85. 뒤로 가기 · 라켓뚱보단 눌러 홈 (2026-11-27)
- 요청(김형준 14:18·14:20): 참가 신청에 들어가면 뒤로 가기 버튼이 없고, 폰에서 뒤로 가면 앱이 꺼짐 / 왼쪽 위 '라켓뚱보단' 누르면 홈으로
- 원인: 화면 전환이 화면 안 상태만 바꾸고 브라우저 기록을 안 남김 → 폰 뒤로 가기 = 첫 페이지 뒤 = 앱 밖
- 바꾼 것:
  - 홈 → 다른 화면(참가·다승왕·기록)으로 갈 때, 팝업(참가자·게스트)을 열 때 기록을 하나씩 쌓음. 폰 뒤로 가기는 L.backStep대로 한 단계: 팝업 닫기 → 홈 → (홈이면) 앱 밖
  - 화면 안 버튼으로 닫을 때(‹·라켓뚱보단·확인·취소·게스트 추가 완료)는 쌓인 기록도 하나 빼서 다음 뒤로 가기가 맞게(그때 오는 popstate는 무시)
  - 참가·기록 화면 맨 위 왼쪽에 '‹'(홈으로), '라켓뚱보단' 글자도 누르면 홈. 다승왕 화면은 원래 '‹ 홈' 있음
  - 같이 고친 버그: 지난 날·쉬는 날(흐린 카드)에서 연 참가자 팝업이 다음 카드 아래로 깔려 '확인'이 안 눌림 → 팝업을 카드 밖에서 그림(오답 노트 34)
- 테스트 먼저 쓰고 FAIL 확인 → logic 152 · deploy 75 · tourney 17 passed (팝업 위치 검사는 고친 뒤 추가, 역검증으로 FAIL 확인)
- 역검증: 홈→화면 기록을 안 쌓으면 deploy FAIL 1 · 팝업을 카드 안에 다시 그리면 deploy FAIL 1 · backStep이 팝업을 무시하면 logic FAIL 1
- 가짜 서버 Playwright 360px(브라우저 뒤로 = 폰 뒤로): 참가 → 뒤로 → 홈 / 참가 → 명단 팝업 → 뒤로 → 팝업만 닫힘 → 뒤로 → 홈 / ‹ → 홈 / 기록에서 라켓뚱보단 → 홈 / 명단 '확인' 뒤 뒤로 → 홈 / 게스트 추가 완료 뒤 뒤로 → 홈 / 다승왕 → 순위 → 뒤로 → 홈 / 참가 → 기록 → 뒤로 → 홈 / 홈에서 뒤로 → 앱 밖. 매번 남은 기록이 화면과 맞음(홈=base). 앱 오류 0
- 실제 폰(설치한 앱)에서는 아직 못 눌러 봄 — 미리보기에서 확인 필요

## 86. 참가자 탭 다시 두 급수씩 묶음 + 급수 높은 순 (2026-11-27)
- 요청(김형준 14:24): 탭을 캐비어·랍스터 / 소갈비·양갈비 / 돼지갈비·닭갈비로 묶고 등급 순 내림차순
- 바꾼 것: 탭 4칸(전체 + 묶음 3개, 묶음 탭은 얼굴 두 개 + 인원). 묶음 탭 안은 급수 높은 순(캐비어 → 랍스터), 같은 급수는 신청 순. 전체 탭은 그대로 신청 순(14:03 "전체는 참가 누른 일시"). 오른쪽 번호·대기는 원래 신청 순서 그대로
- 테스트 먼저 바꾸고 FAIL 확인 → logic 152 · deploy 75 · tourney 17 passed
- 실수: 탭 코드를 통째로 바꾸다가 바로 위에 넣어 둔 backStep(뒤로 가기) 함수까지 지움 → logic 테스트가 멈추고 deploy 2개가 "backStep is not defined"로 FAIL → 다시 넣음
- 역검증: 묶음 안 정렬을 빼면 logic FAIL 1
- 가짜 서버 Playwright 360·1024px(급수는 가짜 서버가 조 안에서 번갈아 넣은 값): 캐비어·랍스터 탭 = 캐비어 #1·#7·#20·대기 2 → 랍스터 #13·#19 / 소갈비·양갈비 탭 = 소갈비 6명 → 양갈비 6명 / 돼지갈비·닭갈비 탭 = 돼지갈비 4명 → 닭갈비 4명 / 탭 한 칸 360px 71px, 가로 넘침 없음 · 오류 0
- 사진: docs/screenshots/signup-modal/list_group_tabs_360.jpg

## 88. '게스트는 돼장만' 되돌림 (2026-11-27)
- 요청(김형준 14:33): 게스트 추가는 돼장뿐 아니라 다른 사람도 가능하게 그냥 둠 → 87(47e12e9)을 git revert
- 운영 DB에는 87의 SQL을 넣지 않았음 → 운영(d15eebf6 묶음)과 코드가 다시 같음. 묶음 SHA-256 d15eebf6… 확인
- 되돌린 뒤: deploy 75 · logic 152 passed / signups 49 · members 43 ok (Postgres가 꺼져 있어서 처음엔 0 ok로 나옴 → 켜고 다시 돌림)

## 89. 밴드 11/30 주 신청자 → 앱(운영 DB)으로 옮김 (2026-11-27 14:5x)
- 요청(김형준 14:33): 다음 주 신청 회원 찾아서 옮기자
- 밴드 글 '[참가신청서] 배드민턴 위크 11.30~12.4'(11/23 김성곤)의 요일별 '참가자' 창 5개를 Claude in Chrome으로 읽음: 월 15/22 · 화 6/18 · 수 24/24 · 목 7/16 · 금 3/20, 모두 55줄(28명). 외부 참석자 없음(아까 수요일 '이름 20명'은 카드 글자가 잘려 보인 것 — 참가자 창엔 24명 다 있음)
- 이름 28개 모두 앱 명단에 한 명씩만 있음(같은 이름 없음), 급수도 밴드와 같음
- SQL(저장소에 안 올림 — 실제 회원 id·시각): 정원 월 22 · 목 16 · 금 20(화 18 · 수 24는 기본값과 같아 그대로) + signup 55줄. 신청 시각은 밴드 시각(분까지) 그대로, 같은 분에 둘이면 밴드 순서대로 초를 1초 차이로. 회원이 직접 신청한 것으로(by_admin false). 이미 있는 (날짜, 회원)은 건너뜀. 알림 안 만듦
  - 먼저 ddw2 복사본(ddw3)에 두 번 → 두 번째도 15/6/24/7/3 그대로, 알림 0, 순서가 밴드와 같음
  - 넣기 직전 밴드 다시 확인: 15/6/24/7/3 그대로
  - Supabase SQL Editor에 넣고 SHA-256 c081fa5b…9c06(만든 파일과 같음), 68줄 확인 → 실행 → 결과 15·6·24·7·3
- 실행 뒤 공개 키로 확인: signups_list 11/30~12/4 = 15/22 · 6/18 · 24/24 · 7/16 · 3/20, 대기 없음, 순서·처음·마지막 신청 시각이 밴드와 같음 · app_state rev 508 그대로
- 남은 일: 지금부터 밴드에서 새로 신청·취소하는 사람은 앱에 따로 반영해야 함(돼장 '명단에 넣기·빼기', 또는 같은 SQL을 다시 만들어 돌리면 새 사람만 들어감)

## 90. 회원 로그인(#31) · 운동 참가 신청(#32) 머지·배포 (2026-11-27 14:4x)
- 요청(김형준 14:42): 청백전 관계없이 로그인이랑 참가 신청 머지 진행 (밤 10시 예약보다 앞당김)
- 머지 전: main이 두 브랜치에 이미 다 들어가 있음(충돌 없음). feat/signups에서 logic 152 · deploy 75 · tourney 17 · push 7 passed / members 43 · signups 49 ok. 운영 DB 묶음 SHA-256 d15eebf6…(운영에 넣은 것과 같음)
- #31 'merge' 방식 머지(ab71e04) → #32 base를 main으로 → 'merge' 방식 머지(4683f88). main과 feat/signups 글자 차이 없음
- GitHub Pages 배포(4683f88) success
- 실제 사이트(Chrome): 새 코드 들어감(체크 버튼·뒤로 가기·로그인·급수 탭·‹ 버튼), 제목 '라켓뚱보단', 홈에 청백전 큰 카드 그대로. 참가 탭 다음 주 = 월 15/22 · 화 6/18 · 수 24/24 · 목 7/16 · 금 3/20(89에서 옮긴 그대로), 들어가면 기록이 쌓이고 ‹ 버튼 있음
- 확인하다 본 것: 이 PC Chrome은 미리보기와 같은 주소라 저장값을 같이 씀 → ddw-me가 김성곤(p005)이고 회원 로그인 상태로 열림. member_has_pin: p005 true · p010 false → 김성곤 비밀번호가 이미 만들어져 있음(Claude가 만든 것 아님 — 비밀번호를 넣은 적 없음). 돼장 본인이 만든 게 아니면 관리에서 초기화 필요 → 김형준에게 확인 요청
- 밤 10시 예약 작업(같은 머지)은 끄려 했으나 권한이 막힘 → 남아 있음. 10시에 돌면 이미 머지된 걸 보고 보고만 하면 됨

## 91. 로그인: 예전에 고른 이름으로 바로 가지 않기 (2026-11-27)
- 신고(김형준 14:49): 로그인하면 바로 '주성모 님'으로 뜸
- 원인: 토큰이 없는데 예전에 고른 이름(ddw-me, 로그인 생기기 전 '내 이름')이 있으면 그 사람 비밀번호 단계로 바로 감(#31에서 '예전 사용자 편하게' 하려던 것). 같이 쓰던 폰·PC면 남의 이름 화면이 뜨고, 처음이면 남의 이름으로 비밀번호를 만들 수 있음. PC Chrome이 김성곤으로 열린 것도 같은 이유로 보임
- 고친 것: 토큰 없으면 늘 '내 조를 골라 주세요'부터. 로그인했던 사람이 풀렸을 때(초기화·만료, memberOut)만 그 이름 비밀번호 단계로
- 테스트 먼저(처음 열 때 lgPick 없음) FAIL 확인 → deploy 76 · logic 152 passed
- 가짜 서버 Playwright 360px: 예전 이름만(p005, 토큰 없음) → "내 조를 골라 주세요" / p010 토큰 → 로그인 상태·하단 탭 / 아무것도 없음 → "내 조를 골라 주세요" · 오류 0
- 운영 확인(공개 키, member_has_pin 58명): 비밀번호 있는 사람 김성곤(p005) · 김형준(p006) · 최서연(p031) — 주성모(p008)는 없음(남의 이름으로 만든 것 없음)
- 배포(2026-11-27 14:5x, 김형준 "머지"): #38 squash 머지(e465a93) → GitHub Pages success → 실제 사이트 index.html에 예전 바로 가기(lgPick(meP.id)) 없음, 새 코드 들어감

## 92. 관리 PIN 입력 없앰 — 돼장·진행 도우미를 회원 로그인으로 (2026-11-27)
- 요청(김형준 15:02): 다승왕 관리 PIN 입력 지우기 / 돼장(김성곤)은 PIN 9999로
  - 물어본 것: 진행 도우미 → "돼장이 회원 중에서 지정" / 돼장 권한 → "김성곤 + 김형준"
  - 김성곤 비밀번호 9999는 Claude가 넣지 않음(비밀번호를 대신 만들지 않기로 한 규칙) → 김형준에게 방법 안내
- DB(새 '회원 역할' 부분): club_role 표(돼장 p005·p006 넣음, 아무도 직접 못 읽음), admin_session에 player_id
  - member_role_session(회원 토큰) → 역할 있으면 {token, role}, 없으면 null. 하루 넘게 남은 같은 열쇠가 있으면 그걸 다시 줌(앱을 열 때마다 안 쌓임)
  - admin_operators / admin_set_operator(돼장만): 도우미 지정·해제. 해제하면 그 회원 열쇠 바로 끊음. 돼장은 도우미로 못 바꿈(is_admin)
  - admin_reset_member_pin: 그 회원 관리 열쇠도 같이 끊음
  - 예전 admin_login·operator_login(PIN) 함수는 앱에서 안 쓰지만 비상용으로 남김
- 앱: 관리 탭 PIN 입력·잠그기·진행 PIN 카드·관리 PIN 바꾸기 카드 뺌. 로그인·앱 열 때 roleSync로 열쇠 받기, 로그아웃·초기화 때 버림, 서버가 열쇠를 거절하면 다시 받기(adminExpired). 관리 탭은 돼장·도우미에게만 보임. 설정에 '진행 도우미' 카드(고르기·✕)
- 운영에 넣을 SQL: 작은 묶음 supabase/migrations_2026-11-27b_member_roles.sql(68줄, SHA-256 083bade7…9e4a). 전체 묶음도 schema.sql 따라 다시 뽑음(다시 돌려도 같음)
- 테스트 먼저 쓰고 FAIL 확인 → roles 27 · members 43 · signups 49 ok / deploy 78 · logic 152 · tourney 17 · push 7 passed
  - 처음 쓴 roles 테스트 하나('돼장은 해제로 못 뺌')의 기대값이 틀림 — 그때 b가 아직 도우미라 목록은 ["b"]. 코드는 그대로, 기대값만 고침
- 역검증:
  - 도우미 해제 때 열쇠를 안 끊으면 roles FAIL 1 · 비밀번호 초기화 때 안 끊으면 FAIL 1
  - admin_set_operator 첫 줄의 돼장 확인을 빼도 FAIL 0 — 끝에서 부르는 admin_operators가 다시 확인해서 예외가 나고 바꾼 게 되돌아감(권한은 그대로 막힘). 확인이 두 겹이라 남김
  - 로그인 뒤 roleSync를 빼도 처음엔 deploy가 통과(검사식이 파일 뒤쪽 다른 roleSync까지 잡음) → memberIn 함수 안만 보게 고친 뒤 FAIL 1. 로그아웃 때 열쇠를 안 버려도 FAIL 1
- 운영과 같은 상태에서 올리기: #31 전 schema + 운영 묶음(d15eebf6) + 밴드 55줄 + 새 역할 묶음 두 번 → 오류 없음, 신청 55줄 그대로, 돼장 p005·p006, 함수 3개, player_id 칸 / roles·members 통과. signups 테스트는 그 DB에서 FAIL 18 — 테스트가 다음 주 월요일을 쓰는데 옮겨 둔 55줄과 겹침. 같은 DB에 역할 묶음 없이(밴드만) 돌려도 FAIL 18, 밴드 없이 역할 묶음만이면 49 ok → 역할 SQL 탓 아님
- 가짜 서버 Playwright 360px: 돼장(p010) → 관리 탭 보임, PIN 칸·잠그기 없음, 설정 카드 '운동 기본 정원 / 고정 코트 번호 / 진행 도우미' → 최신웅 지정 / 그 회원 → 관리 탭 보임, "진행 도우미예요" / 일반 회원 + 예전 PIN 열쇠 남은 기기 → 관리 탭 없음, 열쇠 지워짐 / 해제 뒤 그 회원 → 관리 탭 없음 / 오류 0
## 93. 끝난 주 숨기기 · 명단 급수 글자·순서 번호 빼기 · 대기 신청 버튼 · 홈에 내 이름 (2026-11-27)
- 요청(김형준 15:55): ① 11/27(금)은 청백전이라 참가 신청 안 받음, 이번 주가 끝났으면 다음 주 탭만 ② 이름 옆 (소갈비) 지우기 ③ 참가자 창 오른쪽 신청 순서 번호 지우기 ④ 수요일처럼 꽉 차면 대기 신청 버튼 / ⑤ 홈 맨 위 오른쪽에 내 급수 아이콘·이름
- 바꾼 것:
  - L.signupOpenWeeks: 오늘부터 남은 날이 전부 '쉬는 날'인 주는 뺌(명단 못 받은 날은 열린 것으로 봄, 다 빠지면 그대로). 참가 탭 주 고르기와 홈 '운동 참가' 카드 둘 다
  - 참가자 창: 이름만(급수는 얼굴 아이콘으로), 오른쪽은 대기한 사람만 '대기 n'
  - 꽉 찬 날·내가 아직 없을 때: 체크 동그라미 대신 '대기 신청하기' 버튼. 카드 줄 오른쪽 '대기 n' 작은 글자는 뺌(위 칩 '꽉 참 · 대기 n명'에 있음) — 360px에서 '수요민턴'이 두 줄로 꺾여서
  - 홈 맨 위 오른쪽 '얼굴 + 내 이름'(로그인했을 때만)
  - ①의 11/27 쉬는 날 지정은 운영 데이터라 따로(아래)
- 테스트 먼저 FAIL 확인 → logic 153 · deploy 77 · tourney 17 · push 7 passed
- 역검증: signupOpenWeeks가 다 돌려주면 logic FAIL 1 / 대기 버튼을 끄면 처음엔 deploy 통과(검사가 글자만 봄) → 버튼을 그리는 조건식까지 보게 고친 뒤 FAIL 1
- 가짜 서버 Playwright 360px(급수·이름은 가짜): 11/27 열림 → 주 '이번 주·다음 주', 홈 11/23–11/27 / 11/27 쉬는 날(청백전) → 주 '다음 주'만, 홈 11/30–12/4 / 수요일 줄 "대기 신청하기 수요민턴 24/24 ›" 동그라미 없음 → 눌러서 "대기 4번으로 신청했어요." → "대기 4번이에요" / 명단 줄 "박강호 2026년 11월 15일 오전 5:57"(급수·번호 없음), 대기만 "대기 4" / 홈 오른쪽 위 "얼굴 + 유성준" / 오류 0
- 사진: docs/screenshots/signup-modal/next_only_wait_360.jpg · list_no_grade_no_num_360.jpg · home_me_360.jpg
- 운영 데이터(2026-11-27 16:0x, 김형준 "금요일은 청백전이라 참가 신청 안 받아도 됨"): Supabase SQL Editor로 workout_day 11/27 = 쉬는 날 + 메모 '청백전'(정원 24 그대로). 넣기 전 11/27 신청 0명 확인. 실행 뒤 signups_list: 11/27 쉬는 날·청백전·open false · 11/30~12/4는 22·18·24·16·20, 15·6·24·7·3명 그대로

## 94. 내 정보 탭 — 달력·다가오는 운동·다승왕전 기록 (2026-11-27)
- 요청(김형준 16:04): 하단에 '내 정보' 추가 → 달력으로 운동 나간 날·신청한 날 표시, 대회 기록. 물어본 것: 지난 기록 → "밴드 기록도 가져오기", 대회 → "앱 대회만"
- 바꾼 것(#40 위에 쌓음):
  - 하단 탭 다섯 번째 '🙂 내 정보'
  - 위: 급수 얼굴 · 이름 · 급수 · 조 / 달력(일요일 시작, ‹ › 달 넘기기): 지난 날 신청 완료 = '운동함'(남색), 오늘 이후 신청 = '신청'(테두리), 대기 = '대기'(노랑), 오늘은 빨간 테두리. 지난 대기·내가 데려온 게스트는 운동한 날로 안 셈. 아래 그 달 개수
  - 다가오는 운동(이번 주·다음 주 명단에서 신청함·대기 n번), 참가 신청 바로가기
  - 대회 기록: 다승왕전 나간 주·승패(주별, 최근부터), '다승왕 내 기록 자세히'. 뚱뚱배는 앱에서 열리면
  - 그 달 명단은 signups_list로 그때그때(새 SQL 없음). 탭에 들어올 때마다 새로 읽음
  - L.monthGrid · L.myDays · L.myDsw (logic.js)
- 테스트 먼저 FAIL 확인 → logic 154 · deploy 78 · tourney 17 passed (예전 '하단 탭은 4개' 검사는 내 정보를 허용하게 고침)
- 역검증: 지난 대기도 '운동함'으로 세면 logic FAIL 1
- 가짜 서버 Playwright 360·1024px(가짜 데이터): 하단 탭 '홈·참가·다승왕·기록·내 정보' / 제목 '🙂 내 정보' / 11월 달력 11/30 '신청', 오늘 테두리 / 다가오는 운동 '11/30(월) 신청함' / 다승왕전 '5주 · 4승 4패', 주별 줄 / 12월로 넘기기 됨 / 가로 넘침 없음 · 오류 0
- 사진: docs/screenshots/signup-modal/my_info_360.jpg
- 밴드 지난 기록: #정기모임(벙)_알림 글을 훑어보니 2025-06부터 있음(2025년은 요일마다 따로 올린 글, 2025-10월 무렵부터 '배드민턴 위크' 주 단위 글). 명단은 글마다 요일별 '참가자' 창을 열어야 나옴 → 범위 정한 뒤 옮기기(아직 운영 DB에 안 넣음)

## 95. 이달의 출석왕 (2026-11-27)
- 요청(김형준 16:12): 이달(11월 등)의 출석왕 순위 집계 / 밴드 정보 수집은 이번 달 것부터만
- 바꾼 것(#41에 이어서): L.attendRank — 그 달 명단에서 오늘 전 날짜의 '신청 완료'만 셈(대기·게스트·오늘 이후 빼고), 같은 수는 같은 순위. 기록 탭 맨 위 'n월 출석왕' 카드(‹ › 달 넘기기, 10위까지 + 내 줄 강조, 1위 👑). 내 정보 달력 아래 'n월 출석 n회 · n위 (n명 중)'
- 테스트 먼저 FAIL 확인 → logic 155 · deploy 79 passed
- 역검증: 오늘 것도 세면 logic FAIL 1
- 가짜 서버 Playwright 360px(가짜 데이터, 11/23~26에 돼장 넣기로 8줄): '👑 이제영 3회 · 2 유성준 2회 · 2 최신웅 2회 · 4 김건율 1회', 내 줄 강조 / 12월 '아직 운동한 기록이 없어요' / 내 정보 '11월 출석 2회 · 2위 (4명 중)' / 오류 0
- 사진: docs/screenshots/signup-modal/attend_rank_360.jpg

## 96. 밴드 11월 기록 옮기기 · 회원 역할 SQL · #39·#40·#41 머지 (2026-11-27 16:3x)
- 요청(김형준 16:12·16:16): 정보 수집은 이번 달 것부터 / 완료되면 SQL 작업하고 순서대로 머지
- **밴드 11월 참가신청서 → 운영 DB**
  - 글 4개(11.2~6, 11.9~13, 11.16~20, 11.23~26 — 11/27은 청백전이라 없음)의 요일별 '참가자' 창 19개를 Claude in Chrome으로 읽음. 줄 수가 창 위 인원(23·11·24·9·4 / 16·7·26·6·10 / 19·16·26·13·7 / 22·5·26·4)과 모두 같음
  - 회원 이름 45개 모두 앱 명단에 한 명씩(빠진 사람 없음). 외부 참석자 6줄은 게스트로(이름·남/여는 밴드 글자에서, 데려온 사람 = 밴드의 '…님이 추가'). 돼장이 넣은 회원 2줄은 by_admin
  - 신청 시각은 밴드 시각, 같은 분은 밴드 순서대로 초를 1초씩. 그날 정원 = 밴드 최대 인원(19일). 이미 있는 줄은 건너뜀, 알림 안 만듦. 회원 268줄 + 게스트 6줄
  - 운영과 같은 복사본(#31 전 schema + 운영 묶음 + 11/30 주 + 11월 두 번 + 역할 묶음)에서 확인: 19일 모두 밴드와 같은 인원·정원, 대기 0, 알림 0, 두 번째는 추가 0
  - SQL Editor에 넣고 SHA-256 4625e46d…8348(만든 파일과 같음), 291줄 → 실행 → signups_list 11/2~12/4가 밴드와 같음(11/27은 쉬는 날 0/24). SQL은 실제 회원 id라 저장소에 안 올림
- **회원 역할 SQL(#39)**: GitHub raw(feat/member-roles)의 묶음 → SHA-256 083bade7…9e4a 확인 → 'destructive operations' 경고(함수 안 delete) → 실행. 공개 키로 확인: member_role_session·admin_operators·admin_set_operator 가짜 토큰 → unauthorized(함수 있음) · club_role 표 직접 읽기 401 · app_state rev 508 그대로
- **머지**: #39 merge(c8bc0e5) → #40에 main 합침(deploy-log만 충돌, 92·93 둘 다 남김) → 테스트 전부 통과 → #40 merge(f07bdbb) → #41 base를 main으로, main 합침(충돌 없음) → logic 155 · deploy 81 · tourney 17 · push 7 / roles 27 · members 43 · signups 49 → #41 merge
- #41 merge(869a4a0) → GitHub Pages c8bc0e5·f07bdbb·869a4a0 모두 success → 실제 사이트 index.html에 새 코드(대기 신청하기·내 정보 달력·출석왕·회원 역할·홈 내 이름·끝난 주 숨기기) 들어감, 관리 PIN 입력 칸 없음
- 운영 데이터로 계산한 11월 출석(11/2~11/26, 신청 완료만): 45명, 1위 김진호 17 · 2위 박복균 14 · 3위 김예슬 12 · 4위 이은미 11 · 공동 5위 조영재·박희수 10

## 97. 홈 오른쪽 위 내 프로필 → 내 정보 (2026-11-27)
- 요청(김형준 16:27): 오른쪽 위 내 프로필 클릭해도 내 정보로
- 바꾼 것: 얼굴·이름을 버튼(data-act tab → my)으로, 누르기 쉬운 높이 44px. 화면 읽기 '내 정보 (이름)'
- 테스트 먼저 FAIL 확인 → deploy 82 · logic 155 · tourney 17 passed. 역검증: 홈으로 가게 바꾸면 deploy FAIL 1
- 가짜 서버 Playwright 360px: 프로필 81×44 → 누르면 '🙂 내 정보', 하단 탭도 내 정보, 기록 쌓임 → 뒤로 가기 → 홈 / 오류 0
- 배포(2026-11-27 16:3x, 김형준 "머지"): #42 squash 머지(2e55cac) → GitHub Pages success → 실제 사이트 index.html에 내 프로필 버튼(→ 내 정보) 들어감

## 98. 회원 성별 (2026-11-27)
- 요청(김형준 17:33~17:42): 성별 데이터 있나 → 없음(회원은 이름·급수·조만, 성별은 게스트만) → 이름으로 나누고 애매한 이름은 김형준이 정해 줌. 곤자는 예측 기능 만들기 전 시험용 가짜 회원이라 뺌
- 바꾼 것: 회원 명단에 gender(M·F, 없으면 모름). L.memberEdit가 성별을 받고 다른 값은 거절, null이면 칸을 지움. 관리 › 회원 고치기 창에 남/여(다시 누르면 모름), 목록 이름 옆에 남·여 표시
- 테스트 먼저 FAIL 확인 → logic 156 · deploy 83 · tourney 17 passed. 역검증: 성별 값 검사를 빼면 logic FAIL 1
- 가짜 서버 Playwright 360px(MOCK_ROLES 돼장): 첫 회원 고치기 → 여 → 저장 "저장했어요." → 목록 '여' 표시, 저장된 값 gender F → 다시 눌러 저장 → 칸 지워짐 / 오류 0
- 운영 데이터(2026-11-27 17:5x, 김형준 "진행"): SQL Editor로 app_state 명단에 성별 — rev 508 확인 → SHA-256 71211766…caf6 확인 → 실행 → rev 509, 58명 중 남 32 · 여 25 · 없음 1(곤자), 이제영 M · 박희수 F · 한주원 F · 김성곤 M, 조 그대로. SQL은 실제 이름이라 저장소에 안 올림
- 배포: #43 squash 머지(4c7740a) → GitHub Pages success

## 99. 로그인 이름 고르기: 조 안에서 남자·여자 탭 (2026-11-27)
- 요청(김형준 17:51): 로그인할 때 이름 찾기 힘드니 조에 들어가면 남자·여자 탭으로 나누기
- 바꾼 것: L.loginGroups가 성별도 넘김. 이름 고르기 위에 '남자 n · 여자 n' 탭(성별 없는 사람이 있으면 '그 밖 n'). 처음엔 사람이 있는 첫 탭, 조를 다시 고르면 처음 탭부터
- 테스트 먼저 FAIL 확인 → logic 157 · deploy 84 · tourney 17 passed. 역검증: 탭과 상관없이 이름을 다 보이면 deploy FAIL 1
- 가짜 서버 Playwright 360px(성별은 가짜로 A조 7명에만 넣음): A조 '남자 5 · 여자 2 · 그 밖 3', 탭마다 그 사람들만 / 성별 없는 B조 → '그 밖 23' 탭이 먼저 열림(처음엔 빈 남자 탭이 열려서 고침) / 고른 탭이 표시 안 돼서(기존 .seg는 aria-pressed만 칠함) aria-selected 스타일 추가 / 가로 넘침 없음 · 오류 0
- 김형준(17:56): '그 밖' 탭 필요 없음 → 남자·여자 탭만, 성별 없는 회원은 로그인 목록에 안 보임. 테스트 먼저(그 밖 없음) FAIL 확인 → deploy 84 passed. Playwright: A조 '남자 5 · 여자 2'만, 오류 0
- '기록 없음 + 성별 없음 회원은 제거' 확인: 성별 없는 회원은 곤자(pmw04qe34epi) 1명뿐인데 기록이 있음 — 11/4 경기 2개(박복균·김용숙과 한 편), 11/11(공개 안 한 주) 22경기(회원들이 곤자 상대로 이긴 승수 기록용), 11/18 경기 1개(정채원과 한 편). 지우면 다른 회원 승수가 깨져서 데이터는 그대로 둠 → 김형준에게 '쉬는 회원'으로 돌리는 방법 제안
- 배포(2026-11-27 18:0x, 김형준 "배포 진행해"): #44 squash 머지(71fd8b2) → GitHub Pages success → 실제 사이트 index.html에 남자·여자 탭 들어감, '그 밖' 없음

## 100. 내 정보 맨 아래: 비밀번호 바꾸기 + 로그아웃 (2026-11-27)
- 요청(김형준 20:41): 내 정보에서 로그아웃할 수 있게
- 바꾼 것: 내 정보 맨 아래에 '비밀번호 바꾸기'(다승왕 내 기록에 있던 카드 그대로)와 '로그아웃' 카드. 로그아웃을 누르면 한 번 더 묻고(로그아웃/취소 — 브라우저 확인창은 안 씀), 확인하면 서버 세션 지움(member_logout) → 이 기기 토큰·관리 열쇠 지움 → 조 고르기 화면(다른 사람이 이어서 들어올 수 있게)
- 테스트 먼저 FAIL 확인 → logic 157 · deploy 85 · tourney 17 passed. 역검증 5개 모두 deploy FAIL 1: member_logout 호출 빼기 / dropAdmin 빼기 / 비밀번호 카드 빼기 / 묻기 없이 바로 / 조 고르기 대신 이름 단계로
- 가짜 서버 Playwright 360px(가짜 회원 p001): 내 정보 → 로그아웃 → "이 기기에서 로그아웃할까요?" → 취소하면 버튼만 → 다시 로그아웃 → 확인 → 토큰 null, 조 고르기 화면, 하단 탭 없음, 옛 토큰 member_check null, 새로고침해도 로그인 화면, 페이지 오류 0
- 배포 확인(2026-11-27 21:0x, 김형준 "머지"): #45 squash 머지(de468c6) → GitHub Pages success. 2026-11-30 09:1x 실제 사이트 index.html에 my-logout-ok 들어간 것 Chrome으로 확인

## 101. 밴드 11/30 주 신청 2차 옮기기 — 운영 데이터 (2026-11-30)
- 요청(김형준 09:19): 밴드에서 신청한 목록 앱으로 옮기기
- 09:2x Chrome으로 밴드 참가신청서(11.30~12.4) 참가자 창을 읽어 앱 명단과 비교: 금요일 옮긴 뒤 밴드에만 새로 들어온 신청 10건, 금요일에 옮겨 왔다가 밴드에서 취소된 4건(12/1 1건, 12/2 3건)
- 김형준 선택: 4건도 앱에서 지우기. 지우는 줄은 신청 시각이 금요일 옮기기 전(2026-11-27 14:00 이전)인 것만 — 앱에서 새로 한 신청은 안 건드림
- 로컬 빈 DB에서 먼저 실행: 추가 10, 옮겨 온 줄만 지워지고 같은 회원의 나중 신청은 남음 확인
- 운영: SQL Editor에 넣고 SHA-256 7a86a022…b168 확인 → 실행(파괴적 작업 확인창 승인) → 대시보드는 자동 번역 오류 화면이 떠서 공개 API(signups_list)로 확인: 11/30 18/22 · 12/1 4/18 · 12/2 22/24 · 12/3 11/16 · 12/4 4/20 — 밴드 숫자와 다섯 날 모두 같음
- 회원 이름이 든 SQL은 저장소에 안 올림(작업 폴더에만)

## 102. 참가 탭·홈: 다음 주 탭 잠시 숨김 (2026-11-30)
- 요청(김형준 09:52): 다음 주 참가 신청 탭은 숨기고 신청 데이터는 그대로
- 바꾼 것: 보이는 주 수 SG_SHOW_WEEKS = 1 (다시 열려면 2). 주가 하나면 주 고르기 버튼도 없음. 명단은 지금처럼 두 주 다 불러와서 내 정보 '다가오는 운동'에는 이미 한 다음 주 신청이 보임. 서버(workout_open, 13일 뒤까지)는 그대로 — 데이터·DB 변경 없음
- 주말에는 다가오는 주가 첫 주라 그 주가 보임(토요일부터 12/7 주가 보이게 됨)
- 테스트 먼저 FAIL 확인 → logic 157 · deploy 86 · tourney 17 passed. 기존 '끝난 주 빼기' 테스트는 계산이 sgShownWeeks로 모여서 그쪽을 보게 고침(요구사항은 같음). 역검증 4개 모두 FAIL: 보이는 주 2 / 끝난 주 빼기 없애기 / 홈만 옛 계산 / 주 버튼 항상
- 가짜 서버 Playwright 360px(가짜 데이터, 오늘 11/30 월): 홈 '운동 참가 11/30–12/4', 참가 탭 주 버튼 0개·카드 11/30~12/4, 다음 주 가짜 신청(12/7)이 내 정보 '다가오는 운동'엔 '12/7(월) 신청함'으로 보임, 페이지 오류 0
- 배포 확인(2026-11-30 09:5x, 김형준 "머지"): #46 squash 머지(95de1f0) → GitHub Pages success, 실제 사이트에 SG_SHOW_WEEKS = 1 들어간 것 Chrome으로 확인

## 103. 승부 예측 조별 경기 수를 주마다 바꾸기 (2026-12-01)
- 요청(돼장 → 김형준 09:33): "이번주 예측 소갈3경기 닭1경기로 바꿔줭"
- 확인한 상황(운영 공개 API, 09:4x): 12/2 주는 아직 공개 전, 편성은 소갈비·양갈비 7경기 · 돼지갈비·닭갈비 4경기, 캐비어·랍스터 0경기. 그래서 기본(A1·B2·C1)을 채울 수 없어 지금 규칙대로면 조 상관없이 아무 4경기. 12/2 예측 제출 0건(바꿔도 어긋나는 예측 없음)
- 바꾼 것: 주(week)에 predQuota({"B":3,"C":1} 같은)를 둘 수 있게. 맞는 모양(객체, 키 A·B·C만, 0 이상 정수, 합 4, 빠진 조 0)이면 그 수, 아니면 기본. 앱(logic.js weekQuota)·서버(schema.sql pred_quota_of·prediction_quota → pred_check)·가짜 서버 셋 다 같은 규칙
- 관리 › 주 편성에 '승부 예측 조별 경기 수' 카드: 조마다 −/+, 합 n/4, 기본으로 되돌리기. 공개 중엔 못 바꿈(이미 낸 예측이 어긋나지 않게). 기본과 같아지면 predQuota를 지움. 고르기 화면은 0경기인 조를 안내에서 빼고 그 조 칸엔 '이번 주는 예측 없음'
- 테스트 먼저 FAIL 확인 → logic 159 · deploy 87 · tourney 17 passed, SQL pred_quota 12 ok(새 파일) · members 43 · signups 49 · roles 27 ok, push·live_action psql 오류 0. 기존 'pred_check 조별 고정 = PREDICT.quota' 테스트는 기본값이 pred_quota_of로 옮겨서 그쪽을 보게 고침(요구사항 같음)
- 역검증: logic 3개·app 1개·가짜 서버 1개·SQL 5개 모두 FAIL. 처음엔 2개(모르는 키 검사, 가짜 서버가 weekQuota를 실제로 쓰는지)와 SQL 1개(공개 전 주 predQuota 무시)가 살아남아 테스트를 보강한 뒤 다시 돌려 FAIL 확인. SQL 역검증 첫 시도는 postgres가 작업 폴더 파일을 못 읽어 전부 같은 15 FAIL이 나온 가짜 결과라 /tmp 사본으로 다시 돌림
- 운영 SQL: supabase/migrations_2026-12-01_pred_quota_week.sql (SHA-256 c63e84d8…41e9). 이 변경 전 schema.sql로 만든 로컬 DB에 두 번 적용해도 오류 없고 pred_quota 12 ok. predQuota가 있는 주가 없으면 지금과 동작이 같아서 앱 배포 전에 먼저 넣어도 됨
- 가짜 서버 Playwright 360px(가짜 데이터, 가짜 오늘 주): 공개 중 카드는 −/+ 비활성 → 공개 취소 후 A −1(합 3/4, '기본 수로 적용' 안내) → B +1(합 4/4, '이번 주만 바꾼 수') → 공개·저장 → 저장된 주 predQuota {"A":0,"B":3,"C":1}. 서버 검사: 바꾸기 전 A1·B2·C1 통과·B3·C1 bad_quota → 바꾼 뒤 A1·B2·C1 bad_quota·B3·C1 통과. 다른 회원 고르기 화면 '소갈비·양갈비 3 · 돼지갈비·닭갈비 1', 페이지 오류 0
- 배포 확인(2026-12-01, 김형준 "진행"): 운영 SQL 먼저 실행(SHA-256 c63e84d8…41e9, 공개 API로 확인) → #47 squash 머지(d880fdc) → GitHub Pages success

## 104. 뚱뚱배 바닥: 대진·순위·진행 판정 함수 + 대회 서버(표 3개·RPC 3개) (2026-12-01)
- 요청(김형준 12/1): 뚱뚱배 기능 구현. 바닥(데이터·서버·순수 함수)은 직접, 화면은 하위 에이전트가 나눠서, 리뷰는 따로
- 순수 함수(tourney.js, 화면·서버 없이 Node로 테스트): groupMatches(조마다 리그 1·2바퀴, 늦게 오는 사람 도착 시각을 보고 순서 번호) · applyPoint(±1, 핸디 시작 점수 밑 X, 목표 점수에서 멈춤, 듀스 없음) · finalScoreError · standings(승 → 득실 → 2팀이면 승자승 → 다득점 → 돼장 추첨) · buildPlayoff(리그 끝나면 4강 1-4·2-3, 순위 높은 팀 핸디, 4강 끝나면 결승·3·4위전) · tBoard(다승왕 진행 화면 틀: 코트 칸 / 바로 가능(번호순) / 지금 못 함(다른 코트에서 뛰는 중·늦음·자리 비움) / 빈 코트 추천, 방금 끝낸 팀은 기본 경고만)
- 서버(schema.sql 끝 '뚱뚱배 대회'): tournaments(대회 한 줄, setup jsonb에 조·참가자·팀·경기, 초안은 RLS로 숨김) · t_live(코트에 들어간 경기, 경기마다 version) · t_score_log(끝내기·빼기·고치기를 누가, 밖에서 못 읽음)
  - admin_tournament_save(돼장만, rev로 동시 저장 막음, 진행 중·끝난 경기를 빼거나 팀을 바꾸면 match_in_play) · admin_tournament_status(draft·published·live·done)
  - t_action 한 함수: start·cancel·edit는 돼장·도우미 / claim은 대회 참가 회원(먼저 맡은 한 명) / point(version이 맞아야, 두 기기 동시 누름 막음)·finish는 그 심판 또는 돼장·도우미. 점수 규칙은 tourney.js와 같게
  - t_live·tournaments Realtime 등록(심판 점수판·빔 화면이 새로고침 없이)
- remote.js: tournaments·tLive·tSave·tStatus·tAction·watchTourney, 오류 코드 15개. 가짜 서버: tools/mock_tourney.js(같은 규칙, 점수는 tourney.js 그대로) — MOCK_TOURNEY=1 가짜 대회(1~4시드 랍스터·소갈비·양갈비·닭갈비, 공개), MOCK_TOURNEY=live 끝난 경기 4개 + 코트 1·2 진행 중
- 테스트 먼저 FAIL 확인 → tourney 36(새 19) · logic 159 · deploy 89(새 2) passed. SQL tourney 61 ok(새 파일, 처음엔 'admin_tournament_save 없음'으로 실패), members 43 · signups 49 · roles 27 · pred_quota 12 ok, push·live_action 출력이 바꾸기 전 schema와 같음
- 역검증: tourney.js 17개 모두 FAIL(처음엔 다득점 순서·조 순서 2개가 살아남아 테스트 보강). SQL 41개 모두 FAIL(처음엔 핸디 쪽 −1 바닥, 목표 점수 넘는 고침, 초안 대회 진행 상태 정책 3개가 살아남아 테스트 3줄 추가). remote.js 5개 모두 FAIL(인자 이름·순서, 구독 필터, 대회 필터, 오류 코드)
- 만들면서 잡은 것: t_action에서 `mgr := role in (...)`이 회원 토큰이면 NULL이 돼 `if not mgr`가 안 걸려 회원이 코트에 넣을 수 있었음 → coalesce(…, false). SQL 테스트가 바로 잡음(커밋 전)
- 대회 날 자리 비움: avail_attending이 그날 공개·진행 중인 대회 참가자도 참석으로 봄(다승왕 참석 명단이 아니어도 본인이 늦음·레슨 표시). SQL 테스트 5줄 먼저 FAIL 확인, 역검증 3개 모두 FAIL(처음엔 '날짜 조건 빼기'가 살아남아 '다른 날 대회' 줄 추가)
- 화면 틀(tourney_app.js): 하단 탭 다섯 번째 자리를 대회 기간(공개된 대회가 30일 안~다음 날)엔 '뚠뚠배'로, 기록은 그동안 내 정보 안 링크로. 안쪽 탭 홈·대진·순위(+도우미 경기 진행, +돼장 관리). 로그인 없이 #tv(빔프로젝터)·#board/코트(전자 점수판). 화면 파일 3개(tourney_admin·view·live.js)와 css 파일 4개를 build.js가 묶음. 화면은 아직 '준비 중' 자리만
  - 경기 진행 요청 한 곳(TApp.action): 돼장·도우미는 관리 열쇠, 심판은 회원 토큰, point는 지금 version을 실어 보냄, 같은 경기 두 번 동시 요청 막음, stale·claimed면 다시 읽기
  - Realtime 구독(watchTourney), 안 되면 보고 있는 동안 5초마다 다시 읽기
  - 테스트 먼저 FAIL 확인 → tapp 12 passed(새 파일). deploy 하단 탭 테스트 2개는 다섯 번째 자리가 바뀌는 요구사항에 맞게 고침. 역검증 11개 모두 FAIL(처음엔 '역할 없는데 남은 관리 열쇠 쓰기', '도우미에게 관리 탭' 2개가 살아남아 보강)
  - 가짜 서버 Playwright 390px(가짜 회원 p003, MOCK_TOURNEY=live): 하단 탭 홈·참가·다승왕·뚠뚠배·내 정보, 홈 대회 카드, 뚠뚠배 안쪽 탭 홈·대진·순위, 내 정보에 기록 보관소 링크, 로그인 없이 #tv 열림, 페이지 오류 0
- 운영 SQL: supabase/migrations_2026-12-01b_tourney.sql (SHA-256 5b372d93…2da6). 이 변경 전 schema.sql로 만든 로컬 DB에 두 번 적용해도 오류 없고 tourney 61 ok. 새 표·함수 + avail_attending 확장. 아직 운영에 안 넣음(김형준 "진행" 뒤)
  - ※ 정정(12/1 리뷰): '앱 배포와 순서 상관없음'은 틀림 — 운영 SQL을 **먼저** 실행해야 함(wrong-answers 35)

## 105. 뚱뚱배 화면 3개 + 독립 리뷰 반영 (2026-12-01)
- 화면(하위 에이전트, 파일 분리): 관리(tourney_admin.js, 돼장) / 회원 보기(tourney_view.js: 대회 홈·대진·순위·클럽 홈 카드) / 경기 날(tourney_live.js: 경기 진행·점수 고치기·심판 점수판·빔 #tv·전자 점수판 #board/코트). 관리·경기 날은 토큰 한도로 멈춘 작업(WIP 커밋)을 새 에이전트가 이어받음
- 돼장 12/1 오후: 40명 → 1~4시드 각 5팀 풀리그, 플레이오프 없음. 기본 방식 league, 핸디 0, 5팀 리그 쉬는 팀 경고 X, 가짜 대회도 20팀·40경기
- 김형준 12/1: 심판은 직전 경기 이긴 두 사람 → 경기 진행 화면 코트 칸·추천·바로 가능에 '심판 이름·이름' 작게(같은 시드 가장 최근 끝난 경기 승자, 이 경기 팀·뛰는 중 팀 건너뜀, 없으면 다른 시드)
- 돼장 진입로: 공개된 대회가 없으면 하단 탭에 뚠뚠배가 없어서 관리 화면에 '🏆 뚠뚠배 대회 관리' 버튼
- 독립 리뷰(만든 사람과 다른 에이전트, bd94196 기준) 지적 → 고침. 모두 테스트 먼저 FAIL 확인
  1. 대회 목록 읽기 실패 시 그릴 때마다 다시 읽는 고리(재현 초당 ~130번) → 실패 뒤 30초 쉼. 리뷰 재현 스크립트로 다시: 첫 1초 1번, 다음 3초 0번
  2. 심판을 놓을 방법 없음 → t_action release(본인·돼장·도우미), 점수판 '심판 놓기'·'심판 비우기'
  3. 다시 읽기가 늦게 오면 점수 유실 → 합칠 때 다시 읽기 출발 뒤 받은 더 새 줄 유지(mergeLive). 리뷰 재현: 400ms 지연 12번 21:12(전 20:12), 1.5초 지연 9번 18:12(전 14:12), 기대값과 같음
  4. 빔 순위가 추첨 무시 → lots 넘김. 재현: 빔 C=1 A=2 B=3 = 회원 순위 화면
  5. 코트에서 빼기(DELETE)가 필터 Realtime으로 안 갈 수 있음(Supabase 문서) → t_live replica identity full
  6. 진행·끝난 경기의 팀원·목표 점수·시작 점수를 바꿔 저장해도 통과 → match_in_play
  7. 진행 중 대회를 초안으로 돌리면 돼장도 못 읽음 → 진행·끝난 경기가 있으면 draft 거부
  8. 저장과 코트 넣기 경합 → save도 같은 advisory lock (테스트 없음: 두 세션 동시성은 단위 테스트로 못 만듦)
  - 그 밖: 경기 0개 setup 검사 NULL → coalesce, 시간 지난 레슨 자동 풀림, 도착 시각(arrive) 전이면 지금 못 함(게스트 포함, '도착 전(19:30)'), 설정에서 뺀 코트라도 진행 중이면 코트 칸 유지, Realtime 없을 때 30초마다 대회 줄도 다시 읽기, 점수판 닫으면 연 화면으로, 경기 진행 버튼 44px
  - 남긴 것(리뷰 '사소'): 당일 대체 선수·기권 처리, 끝낸 경기 다시 열기, 도착 시각 바꿔도 대진 '다시 만들기' 표시 안 됨, groupMatches 연속 출전 경고 버림
- 테스트: logic 159 · deploy 89 · tourney 39 · tapp 17 · tview 33 · tadmin 39 · tlive 38 passed, SQL tourney 72 ok(members·signups·roles·pred_quota도 실행). 역검증: SQL 새 줄 7개 중 6개 FAIL(남은 1개 setup coalesce는 NULL·false 결과가 같아 동작으로 구분 불가), JS 새 줄 15개 모두 FAIL(처음엔 mergeLive 3개가 살아남아 '방금 넣은 경기'·'다시 넣어 version 1' 경우 추가)
- 운영 SQL: supabase/migrations_2026-12-01b_tourney.sql (SHA-256 9ae2ae7d…4be7). 이 변경 전 schema.sql 로컬 DB에 두 번 적용 → tourney 72 ok. **앱 배포보다 먼저 실행**. 아직 운영에 안 넣음

## 106. 뚱뚱배 디자인 정리: 포스터에서 뽑은 색 + 역할 나누기 (2026-12-01)
- 김형준 12/1 원칙: 머리만 포스터처럼(깃발·전구·캐릭터), 카드는 흰색, 점수 숫자는 줄이지 않음, 1위 금색·우리 팀 연한 초록, 대진은 장식 없이, 하단 메뉴는 그대로
- 색 근거: 밴드 포스터 이미지(1080×2340)에서 영역 중앙값 + k-means(8색)로 뽑음. 시안의 밤 보라(#2A1631)는 포스터에 없는 색이었음 — 포스터는 따뜻한 버건디·갈색 계열
  | 쓰는 곳 | 색 | 포스터에서 | 대비(WCAG) |
  |---|---|---|---|
  | 머리 바탕 | #2B1A1E | 깃발 #391A1F·그늘 #261D24 | 금빛 제목 13.4:1 |
  | 선택 탭·주 버튼 | #5A2630 | 리본 글씨 #572725 | 흰 글씨 12.0:1 |
  | 금빛 제목·1위 바탕 | #FAE7A8 | 제목 글자 | 네이비 글씨 10.8:1 (흰 바탕 글씨로는 1.3:1이라 안 씀) |
  | 리본 | #E1AB79 | 리본 | 버건디 글씨 7.7:1 |
  | 삼각 깃발(장식) | #BD7366 · #F5DFC4 | 깃발·밝은 크림 | 장식만 |
  | 진행 중 테두리·승리 | #247653 | — | 흰 바탕 5.5:1 |
  | 패배 | #6B7280 | — | 흰 바탕 4.8:1 (빨강은 점수판 오른쪽 팀 색이라 패배에 안 씀) |
- 바꾼 것: tourney.css 공통 변수(값만 바꿔 세 화면에 한 번에), 대회 머리에 삼각 깃발 줄·돼장 캐릭터(기존 --img-pig), 1위 배지 금색, 3위 메달색 → 회색, 내 경기 '지금' 배지 채운 초록 → 초록 테두리, 패배 글씨 회색. 점수판·빔 점수 크기와 하단 메뉴는 그대로
- 확인: 가짜 서버(가짜 이름) 390px 스크린숏(대회 머리·홈·순위·클럽 홈 카드), 페이지 오류 0. 테스트 tapp 17 · tview 33 · tlive 38 · deploy 89 그대로

## 107. 심판 = 그 코트 직전 경기 이긴 팀 (2026-12-01)
- 김형준 12/1 17:00: "가장 최근에 끝난 코트가 아니라 그 코트 직전 경기" → 105의 '같은 시드 가장 최근' 규칙을 바꿈
- 끝난 경기는 court가 비워져 어느 코트였는지 몰랐음 → t_live.played_court(처음 넣은 코트, 끝나도 남김) 추가. start에서 채움
- refTeam(setup, live, m, court): 그 코트에서 끝난 경기를 최근순으로 보며 이 경기 팀·지금 뛰는 팀은 건너뜀. 코트 칸·빈 코트 추천은 그 코트, '바로 가능'은 시드 기본 코트 기준. 그 코트에 후보가 없으면 표시 안 함
- 테스트 먼저 FAIL 확인(SQL 2 · tlive 2 · tapp 1) → 통과: SQL tourney 72 ok, tourney 39 · tapp 17 · tview 33 · tadmin 39 · tlive 38 · logic 159 · deploy 89. 역검증 6개 모두 FAIL
- 가짜 서버 390px: 1코트·2코트·3코트 추천에 각 코트 직전 승자, 페이지 오류 0
- 운영 SQL 다시 만듦: migrations_2026-12-01b_tourney.sql (SHA-256 2acc65e8…a639), 변경 전 schema 로컬 DB에 두 번 적용 → 72 ok. 앱보다 먼저 실행

## 108. 뚱뚱배 머리·바닥을 포스터 그림으로 (2026-12-01)
- 김형준 12/1 17:07: 머리와 아래는 시안 그림처럼, 진하기만 연하게 → 밴드 포스터(1080×2340)에서 제목 부분(y 425~872)과 돼지들(y 1090~1420)을 잘라 밝기 1.25배 + 크림(#FAF0E4) 18% 섞음, 780px WebP(머리 28KB·바닥 20KB)를 tourney.css에 넣음
- 머리: 그림 안에 제목·리본·깃발·전구가 있어 글자는 날짜·장소 줄만, 대회 이름은 화면 읽기용 h1. 대회가 없을 때(돼장 관리)는 예전 머리
- 바닥: 대회 홈에만 '라뚱 송년의 밤, 함께해요!' + 돼지 그림(위쪽이 배경으로 흐려짐). 대진·순위·진행·점수판은 장식 없이 그대로
- 테스트 먼저 FAIL(tapp 1) → 통과. 전체: logic 159 · deploy 89 · tourney 39 · tapp 18 · tview 33 · tadmin 39 · tlive 38. 가짜 서버 390·360px 가로 스크롤 없음, 페이지 오류 0. dist 706→771KB
- ※ 그림이 12/18 송년 대회용이라 다음 대회 때는 그림을 바꾸거나 예전 머리로

## 109. 머리·바닥 그림을 디자인 시안 그림으로 교체 (2026-12-01)
- 김형준 12/1 17:19~17:30: 잘라 쓰지 말고 시안 그림을 쓰자 → 밴드 확인: 12/18 공지 글(post 2656)의 그림은 포스터 1장(원본 960×1280)뿐이고, 시안의 라켓 든 돼지·돼지들 줄은 디자인 AI가 새로 그린 것이라 밴드엔 없음
- 그래서 김형준이 준 시안 그림(853×1844)에서 이름('라켓뚱보다'·가짜 이름)·탭·카드가 없는 부분만 잘라 씀: 머리 y 156~428(왼쪽 위 아바타 끝자락은 바로 아래 배경으로 덮음), 바닥 y 1446~1648('라뚱 송년의 밤 함께해요!' 글자 포함이라 우리 글자는 뺌). 밝기 1.22배 + 크림 15%, WebP(머리 36KB·바닥 29KB). 머리 위 돼장 동그라미는 그림에 돼지가 있어 뺌
- 확인: 테스트 전부 그대로 통과(tapp 18 등), 가짜 서버 390·360px 가로 스크롤 없음·페이지 오류 0. dist 792KB
- 한계: 시안 그림 폭 853px라 폰 고해상도(3배)에선 살짝 흐림. 디자인 AI가 글자 없는 원본(1170px)을 주면 같은 자리에 바꿔 끼우면 됨

## 110. 디자인 AI가 따로 뽑아 준 그림으로 교체 (2026-12-01)
- 김형준 12/1 17:42: 그림 묶음(1619×971 한 장: 머리 1174×586, 바닥 1174×359, 라켓 돼지·왕관·셔틀콕·소 얼굴) 받음
- 머리·바닥: 밝기 1.15배 + 크림 12%, 900px WebP(53KB·31KB). 이제 전구·깃발 줄까지 들어감, 시안 글자가 없어 잘라 덮는 처리 필요 없음
- 왕관·셔틀콕: 그림의 체크무늬(가짜 투명) 배경을 바깥에서부터 채워 지워 투명 WebP(5KB씩). 내 팀 카드·결과 카드 모서리에 왕관, 내 경기 카드에 셔틀콕. 대진·순위 표·점수판엔 장식 없음
- 라켓 돼지·소 얼굴은 아직 안 씀(머리 그림에 돼지가 이미 있음, 시드 얼굴은 기존 급수 얼굴 아이콘)
- 확인: 테스트 그대로 통과, 가짜 서버 390·360px 가로 스크롤 없음·페이지 오류 0. dist 831KB

## 111. 뚱뚱배 운영 SQL 실행 + 머지 (2026-12-01, 김형준 "진행" 17:52)
- 실행 전: 공개 API로 tournaments 표 없음 확인(404 PGRST205)
- Supabase SQL 편집기(김형준 Chrome)에 GitHub raw(fdb5c70)의 migrations_2026-12-01b_tourney.sql을 넣고 브라우저에서 SHA-256 2acc65e8…a639 확인(3초 뒤 다시 확인, 같음) → 실행(파괴 경고 = drop policy if exists·revoke) → Success. No rows returned
- 실행 뒤 SQL로 확인: Realtime 등록 t_live·tournaments, t_live replica identity f, played_court 칸 있음, 함수 5개(admin_tournament_save·admin_tournament_status·avail_attending·t_action·t_setup_ok), 익명 t_setup_ok 실행 권한 false, 익명 t_score_log 읽기 false
- 공개 API로 확인: tournaments 200 [] · t_live 200 [] · t_score_log 401 · admin_tournament_save(가짜 토큰) unauthorized · t_action(가짜 토큰) unauthorized
- ※ SQL 편집기가 예전 저장 쿼리(11/30 밴드 신청 반영 SQL)로 열려서 그 칸에 덮어써짐. 원본은 scratchpad band_1130b.sql에 있음(실명 포함이라 저장소엔 안 넣음)

## 112. 막아 둔 날 문구: 신청자가 있으면 '신청 마감' (2026-12-02)
- 김형준 12/2 07:08 "오늘 수요일 참가신청 막아둬, 밴드에서 다 신청완료" → 기존 '쉬는 날'(workout_day.closed)로 막으면 회원 화면에 '쉬는 날'로 보여 운동이 없는 줄 알 수 있음
- logic.js closedLabel(row): 막아 둔 날 중 신청(in)이 있으면 '신청 마감', 없으면 '쉬는 날'. app.js 세 곳(홈 주 카드·참가 탭 칩·안내 문구)이 이 함수를 씀. 돼장 체크칸 이름 '쉬는 날' → '신청 막기 (쉬는 날·마감)'. 서버는 그대로(closed면 이미 closed_day로 신청 거부)
- 테스트 먼저 FAIL 2 → 통과: logic 161 · deploy 89 · tapp 18 · tview 33 · tlive 38 · tadmin 39 · tourney 39. 역검증: 'in만 셈' 조건 빼기 → FAIL 1
- 가짜 서버(가짜 이름, 오늘=12/2): 12/2 신청 1명 있는 상태에서 돼장이 막기 → 참가 탭 '수 12/2 신청 마감 · 신청했어요 1/24', 다른 회원 신청 → closed_day 거부. 신청 0명이면 '쉬는 날'. 페이지 오류 0

## 113. 심판 태블릿 + 코트 '다음 경기' 예약 + 문구(승리·패배, 실시간, '시드' 빼기) (2026-12-02)
- 김형준 12/2 14:29·14:49:
  - 태블릿 3대: 로그인 화면 '대회 심판 태블릿으로 들어가기'(#tablet) → PIN 4자리 → '코트를 선택하세요' 1·2·3번코트 → 그 코트 전용. 진행 중이면 점수판(심판 맡기 없이 바로 누름), 아니면 그 코트 다음 경기 카드 [이 경기 시작]
  - 다음 경기 = 그 코트 예약 경기, 없으면 돼장이 정한 그 코트 순서(1코트 1경기 → 1코트 2경기). 못 하는 경기(자리 비움·도착 전)·다른 코트 예약 경기는 건너뜀. 없으면 '다음 경기 없음 · 도우미가 배정할 때까지 기다려요'
  - 도우미: 경기 진행 화면에서 경기 → 코트 고르기는 '그 코트 다음 경기로 예약'(경기 중인 코트도 됨). 코트 칸에 다음(예약/자동)·예약 취소·[바로 시작](태블릿이 없을 때만)
  - 심판 안내(그 코트 직전 경기 승자)는 돼장·도우미 화면에만. 회원 폰 '심판 하기'는 없앰
  - 이김·짐 → 승리·패배. 대회 홈 '지금 코트' → '실시간', 내 경기보다 위. '시드' 글자 전부 빼고 조 이름만(기본 이름 랍스터·소갈비·양갈비·닭갈비, 옛 이름 "1시드 랍스터"도 화면엔 랍스터), 묶음 말은 '조'
- 서버(schema.sql, 마이그레이션 migrations_2026-12-02_tourney_tablet.sql = 대회 부분 전체, 두 번 실행해도 됨):
  - t_live status 'reserved' · t_tablet_secret(PIN 해시)·t_tablet_session(하루 열쇠) — 밖에서 못 읽음
  - tablet_login(5번 틀리면 1분 잠김) · admin_set_tablet_pin(돼장, 바꾸면 모든 태블릿 다시 PIN)
  - t_action reserve/unreserve(돼장·도우미), start는 예약된 경기면 그 코트에서만·그 코트 다른 예약 지움, 태블릿 열쇠는 start·point·finish만(태블릿은 live_check에 안 걸려 다승왕·자리 비움 권한 없음)
  - 저장·상태 바꾸기 검사에서 예약 줄은 '진행 중' 아님
- 앱: tourney_app(예약 줄은 st.res로 따로, 태블릿 열쇠·코트는 이 기기에 기억, 태블릿 화면 요청은 태블릿 열쇠, 만료면 PIN 다시) · tourney_live(nextOn, 태블릿 화면, 진행 화면 예약) · tourney_view · tourney_admin · remote.js(tabletLogin·adminSetTabletPin, locked) · 가짜 서버(태블릿 PIN 기본 1234 — 개발용)
- 덤으로 찾은 것: remote.js tLive가 played_court를 안 읽고 있었음 → 실제 서버에선 심판 안내가 늘 비었을 것(가짜 서버는 줄 전체를 돌려줘서 안 보임). 테스트 먼저 FAIL → 고침
- 테스트 먼저 FAIL 확인 → 통과: SQL tourney 104 ok(태블릿·예약 블록) · tlive 47 · tapp 25 · tview 34 · tadmin 40 · tourney 39 · logic 161 · deploy 89. SQL 다른 테스트 6개 오류 0
- 역검증(돌린 결과): SQL 11개 변형 모두 FAIL. 앱 14개 변형(nextOn 예약 건너뛰기·끝난 예약 무시·진행 중을 끝난 셈·태블릿 mine·PIN 4자리·닫기 숨김·태블릿 열쇠·예약 줄 분리·같은 코트 예약 하나·만료 시 열쇠 지움·#tablet 밖 태블릿 아님·승리/패배·'시드' 떼기·기본 이름) 모두 FAIL — 처음 돌렸을 땐 '#tablet 밖' 변형이 통과해서 #board에서도 null인지 보는 테스트를 더함
- 마이그레이션: 옛 바탕 + 12-01b + 12-02를 두 번 실행한 DB에서 tourney 테스트 104 ok
- 가짜 서버(가짜 이름, MOCK_TOURNEY=live): 태블릿 1024×768 PIN 틀림 안내 → 1234 → 3번코트 → 다음 경기(양갈비 2번째) → 도우미가 폰에서 닭갈비 2번째를 3코트에 예약 → 5초 뒤 태블릿이 그 경기('도우미 예약')로 바뀜 → 시작 → 21점 → 끝내기 → '방금 끝남' + 다음 경기(양갈비 2번째). 회원 홈 순서 실시간 → 내 경기, 화면에 '시드'·'심판 하기'·이김/짐 없음. 가로 스크롤 없음, 페이지 오류 0
- 순서: 운영 SQL 먼저(새 앱이 reserve·tablet_login을 부름) → 태블릿 PIN 한 번 넣기(저장소에 안 올림) → 머지
- (같은 PR 추가, 12/2 15:38 → 16:03 김형준) 처음엔 [이 경기 시작] 전에 "왼쪽에 선 팀은?"을 묻게 했다가, 김형준 제안으로 바꿈: 시작은 바로, **태블릿 점수판을 처음 열면 '팀 위치 확인'**(왼쪽·오른쪽 팀 이름) → 다르면 ⇄ 바꾸기(바뀐 모습을 보고) → 맞아요. 확인 전엔 점수 버튼이 안 눌림. 확인한 쪽은 이 기기에 기억(ddw-tleft, 새로 고쳐도 다시 안 묻음), 같은 경기를 코트에서 뺐다가 다시 시작하면 다시 확인. 돼장·도우미 폰 점수판엔 없음. 시작 점수는 원래 팀에 붙어 있어 좌우와 상관없음(시작 점수 크게 보이기는 빼기로 함)
  - 테스트 먼저 FAIL → 통과(tlive 49). 역검증 7개(확인 칸 안 보임·폰에도 보임·확인 전 점수 막기 빼기·바꾼 쪽 무시·다시 시작 때 기억 안 지움·기억 안 읽기·확인 칸 좌우 고정) 모두 FAIL
  - 가짜 서버(가짜 이름) 1024×768: 시작 → 확인 칸 '왼쪽 박채원·임로운 / 오른쪽 안지호·최윤서' → ⇄ → 좌우 바뀜 → 맞아요 → 점수판 왼쪽 안지호·최윤서, 새로 고쳐도 같고 다시 안 물음, 페이지 오류 0
- (같은 PR 추가, 12/2 16:07 김형준 "팝업창 가운데에 좀 둬라 앞으로도") 점수판 팝업(끝낼지 묻기·팀 위치 확인)을 화면 아래쪽 → 가운데(위아래·좌우), 글자·버튼도 가운데 정렬. 테스트 먼저 FAIL 1 → 통과(tlive 50). 가짜 서버 1024×768 팝업 가운데 (512, 384), 390×844 (195, 422) — 화면 가운데와 같음, 페이지 오류 0
- (운영 작업, 12/2 16:2x, 김형준 "돼장 아이디로 진행해도 됨") 운영 앱(Chrome, 돼장 김성곤 로그인)에서 다승왕 → 관리 → 설정 → 진행 도우미에 최서연(p031) 추가. 안내 '진행 도우미로 정했어요' 확인, 새로 고친 뒤에도 목록에 최서연. 운영 SQL·PR 머지는 아직
- (운영 SQL, 12/2 16:3x, 김형준 "진행") Supabase SQL 편집기(Chrome, 돼장 계정)
  - 실행 전: 공개 API tablet_login 404(없음)
  - GitHub raw(9187863)의 migrations_2026-12-02_tourney_tablet.sql을 넣고 브라우저에서 SHA-256 1f2682fa…2470 확인(3초 뒤 다시, 같음) → 실행(파괴 경고 = drop constraint/policy if exists·revoke) → Success. No rows returned
  - 태블릿 PIN: 편집기에서 한 번만 넣음(bcrypt 해시, 저장소에 없음) → 편집기 내용은 안내 주석으로 바꿔 PIN 글자가 남지 않게 함
  - SQL 확인: t_live_status_check = playing·done·reserved, 함수 5개(admin_set_tablet_pin·admin_tournament_save·admin_tournament_status·t_action·tablet_login), PIN 해시 있음, 익명 t_tablet_secret·t_tablet_session 읽기 false, 익명 tablet_login 실행 true, 태블릿 세션 0
  - 공개 API: tablet_login(틀린 PIN) 200 null · t_live(played_court 포함) 200 [] · t_tablet_secret 401 · t_action reserve(가짜 토큰) unauthorized. 맞는 PIN으로 열쇠를 만드는 건 운영에 세션이 생겨서 안 해 봄 — 대회 전 태블릿에서 처음 넣을 때 확인
  - ※ 편집기가 새 쿼리로 열렸는데 이미 4644자가 들어 있었고 그 위에 덮어씀(되돌리기로 원래 내용 못 찾음). 111번 때처럼 예전 저장 쿼리였을 수 있음

## 114. 12/18 대진대로: 코트별 고정 순서 · 계단식 · 6강 · 스페셜 · 플옵 칸 고치기 (2026-12-08)
근거: 밴드 대진 공개(12/7 post/2678, 프로젝트 문서 '뚱뚱배_대진공개_20261207') + 돼장 카톡(12/7) + 김형준 "태블릿 빌려볼 테니 태블릿 쓰는 걸로 진행"(12/8 10:18)
- 같은 브랜치에 먼저 있던 것(feat/tourney-fair-next에서 이어 옴): 점수판 팝업 뒤 어둡고 흐리게(.tl-dim), 기본 4코트·조마다 자기 코트, 순서 시뮬레이션(tools/sim_order.js·sim_1218.js, docs/sim-order.md)
- **순서 고정**(돼장 "고정시켜버려", AI·늦은 사람 기준 재배치 없음): 코트마다 그 코트가 기본인 조의 경기를 리그(조 순서·번호) → 스페셜 → 플레이오프 순으로(`Tourney.courtQueue`). 다음 경기 = 그 순서의 첫 남은 경기(`nextFixed`) — 사람이 다른 코트에 있거나 늦어도 건너뛰지 않고 이유만 보여 줌(같은 코트에서 뛰는 중은 이유 아님)
  - 예약(도우미가 코트 다음 경기 고르기)·'바로 가능/지금 못 함' 목록 없앰 → 경기 진행 화면은 코트 칸 + 'N코트 순서'(남은 경기, 맨 위 '다음'). 서버의 reserve 함수는 그대로 두고 앱에서 안 부름(예전 예약 줄은 무시)
  - 태블릿·빔·전자 점수판의 '다음'도 같은 순서. 태블릿에 남은 경기가 없으면 "이 코트 순서에 남은 경기가 없어요. 플레이오프는 돼장이 추가하면 떠요"
- **플레이오프 방식 2개 추가**(tourney.js `buildPlayoff`)
  - 계단식(ladder): 리그 끝 → (n−1)위 vs n위 → 이긴 팀 vs 다음 순위 … → 1위. 기다린 위 순위 팀이 핸디(+3). 앞 칸 승자는 실제 경기 결과에서 읽음(돼장이 칸을 고쳤어도 맞게)
  - 6강(q6): 4위-5위·3위-6위(위 순위 +3) → 준결승 1위 vs 4·5위 승자, 2위 vs 3·6위 승자(1·2위 +3) → 결승(리그 순위 높은 팀 +3). 3·4위전 없음, 회원 화면 최종 순위는 준결승 진 두 팀 공동 3위
  - 플레이오프 경기는 리그 순위에 안 섞임(리그 = stage 없음/league만)
- **스페셜(special)**: 팀을 두 개씩 묶어 한 경기(1-2, 3-4 …), 순위 없음. 스페셜 팀엔 다른 조 사람·여러 스페셜 팀에 겹친 사람도 넣을 수 있음(서주영·정채원처럼). 일반 조끼리 겹침·짝 없음 경고는 그대로, 스페셜 팀 수가 홀수면 경고. 빔 순위·회원 순위에 안 나오고 대진엔 경기 목록만
- **플옵 칸 고치기**(돼장 "플옵은 명단만 수정할 수 있게"): 관리 7단계에 이미 추가한 플레이오프 칸마다 팀 고르기 + 시작 점수. 시작한 칸·리그 경기·다른 조 팀·같은 팀 두 번·이상한 시작 점수는 막음(`setPoSlot`). 소갈비 공지의 "하위 팀 +3" 같은 경우도 여기서 시작 점수로 맞출 수 있음
- 관리: 새 대회 기본값 = 12/7 대진(캐비어 2바퀴 25점 3코트 · 소갈비 계단식 4코트 · 퀸데이 6강 2코트 · 양갈비·닭갈비 계단식 1코트 · 스페셜 1코트), 조 최대 6개, 플레이오프 방식으로 바꾸면 핸디 0 → 3. 스페셜 경기 이름은 'N번째'(조 이름이 이미 스페셜)
- 빔: 4코트일 때 "1코\n트"로 줄 바뀌던 것 고침(코트 번호 nowrap, 조 이름 말줄임)
- 서버 SQL 바꿀 것 없음: 저장 함수는 setup 안의 방식·stage를 검사하지 않음(schema.sql 확인)
- 테스트 먼저 FAIL 확인 → 통과: tourney 49(새 10개 FAIL 10) · tadmin 44(새·바뀐 5개 FAIL 5) · tview 38(새 3개 FAIL 3) · tlive 50(예약 기준 9개 FAIL → 고정 순서 기준으로 고쳐 씀) · tapp 25 · logic 161 · deploy 89
- 역검증 11개(스페셜이 리그보다 먼저·첫 경기 대신 마지막·계단 승자 대신 순위·준결승 짝 바꿈·같은 코트도 이유·플옵이 순위에 섞임·스페셜도 겹침 막음·시작한 칸도 고침·핸디 3 기본 없음·계단 최종 순위 거꾸로·다른 코트 순서) 모두 FAIL
- 가짜 서버(MOCK_TOURNEY=1218, 이름 모두 가짜): 빔 1920×1080 코트 4칸·순위 4칸(스페셜 빠짐), 태블릿 PIN → 4번코트 → 다음 경기 소갈비 4번째, 경기 진행 화면 1~4코트 순서(1코트 양닭 리그 뒤 스페셜 4경기). 브라우저 밖 CDN이 막혀 supabase-js는 npm 판(2.117.0)을 로컬로 넣어 확인
- 남은 것: 운영엔 아직 12/18 대회가 없으면 새로 만들 때 이 기본값이 나옴. 이미 만든 초안이 있으면 조 방식을 손으로 바꿔야 함

## 115. 대회 홈 내 팀 칸에 '다음 경기: N코트 · N경기 뒤 · 약 N분' (2026-12-08)
김형준 12/8 10:56 "평균 경기 시간 기반으로 몇 분 뒤 또는 몇 경기 뒤에 내 경기가 돌아오는지, 내 순위를 한눈에"
- 순위·전적·득실·남은 경기는 이미 내 팀 칸에 있었음 → 그 아래 '다음 경기' 줄만 더함
- `Tourney.myNext`: 내 팀 다음 경기 = 그 코트 고정 순서(114)에서 앞에 남은 경기 수(진행 중 포함). 분 = 앞 경기마다 평균, 진행 중 경기는 평균에서 지난 분을 뺌(0 밑 X). 내가 뛰는 중이면 '지금 N코트에서 경기 중', 맨 앞이면 '곧 내 차례 · N코트로'
- `Tourney.cycleMin`: 오늘 같은 코트에서 연달아 시작한 간격(교대 포함) 평균, 60분 넘는 간격은 뺌, 간격 2개부터 '오늘 기록'. 그 전엔 추정 21점 15분 · 25점 17분(12/2 다승왕 실측 13.6분 + 교대 약 1분, 25점은 25/21배 — docs/sim-order.md). 화면에 '기준 예상/오늘 기록'을 같이 씀
- 테스트 먼저 FAIL 확인 → 통과: tourney 55(새 6) · tview 39(새 1) · tlive 50 · tadmin 44 · tapp 25 · logic 161 · deploy 89
- 역검증 6개(쉬는 시간도 평균에·진행 중 지난 분 안 뺌·끝난 경기도 앞에 셈·간격 1개로 실측·맨 앞 문구 없음·추정인데 기록이라 함) — 처음엔 '끝난 경기도 앞에 셈'이 통과해서 테스트를 더함 → 6/6 FAIL
- 가짜 서버(MOCK_TOURNEY=1218, MOCK_ME로 회원 한 명만 팀에 넣고 그 이름은 찍기 전에 가짜로 바꿈) 390×844: "다음 경기 4코트 · 2경기 뒤 · 약 38분 (11:36쯤) · 한 경기 평균 19분 기준 (오늘 기록)", 페이지 오류 0

## 116. 빔 박빙 표시: 금색 테두리 + 두 팀 사이 큰 불꽃 (2026-12-08)
김형준 12/8 11:04 "15점 뒤 1·2점 차면 빔에 박빙 표시" → 글자 뱃지 시안은 싫다고 함(11:12) → "테두리 채우고 속 채워진 불꽃 최대한 크게"(11:19)
- `Tourney.closeLevel`: 진행 중 · 앞선 팀이 목표−6점(21점 15, 25점 19) 이상 · 2점 차 이하 → hot. 둘 다 목표−1(20:20, 듀스 없음 = 다음 점수로 끝) → golden. 끝난 경기는 없음
- 빔 코트 칸: hot = 금색(#EF9F27) 두꺼운 테두리 + 바깥 옅은 띠, 두 팀 점수 사이에 꽉 찬 불꽃 동그라미(5.2vw, Tabler Icons flame-filled MIT). golden은 같은 모양 빨강(#E24B4A). 화면 글자 없음(읽어 주기용 aria-label만). 들어갈 때 한 번만 살짝 커졌다 돌아옴, 애니메이션 줄이기면 안 함. 박빙 칸은 위 조 색 띠 대신 금색 테두리
- 테스트 먼저 FAIL 확인 → 통과: tourney 56(새 1) · tlive 51(새 1) · 나머지 그대로
- 역검증 5개(16점부터·3점 차도·골든 없음·끝난 경기도·불꽃이 두 팀 아래) — 처음엔 '끝난 경기도'가 통과(끝난 경기는 보통 목표 점수라 어차피 null) → 목표 전에 끝낸(고친) 17:16 경우를 테스트에 더함 → 5/5 FAIL
- 가짜 서버(MOCK_TOURNEY=1218, 1코트 17:16 · 3코트 캐비어 24:24) 1920×1080: 1코트 hot(금색), 3코트 golden(빨강), 2코트 13:9 표시 없음, 페이지 오류 0
- (같은 PR 추가, 12/8 11:23 김형준 "듀스여도 둘 다 색깔 있게") 빔 코트 칸에서 같은 점수(0:0 빼고)면 두 팀 줄 모두 조 색으로. 테스트 먼저 FAIL → 통과(tlive 51), 역검증 2개(같은 점수 색 없음·0:0도 색) 모두 FAIL. 가짜 서버 3코트 24:24 두 줄 다 색, 페이지 오류 0

## 117. 빔: 불꽃은 색·원은 흰색, 팀 이름 위에 조 순위 (2026-12-08)
김형준 12/8 13:14 "불꽃 안에 색상을 채우고 그 밖은 흰 원" · "작게라도 각 순위를 기재"
- 박빙 불꽃: 흰 원(옅은 그림자) 안에 금색/빨강 불꽃, 불꽃 3.4vw → 3.9vw
- 코트 칸 팀 이름 위에 지금 조 순위 작게("1위"). 그 조 리그 경기가 하나라도 끝났을 때만, 스페셜은 안 씀. 처음엔 이름 옆에 붙였더니 이름이 "가온 · …"로 잘려서 이름 위로 옮김(가짜 서버에서 잘린 이름 0개 확인)
- 테스트 먼저 FAIL 확인 → 통과(tlive 52, 나머지 그대로), 역검증 2개(진행 중만 있어도 순위·두 팀 다 a팀 순위) 모두 FAIL
- 가짜 서버 1920×1080, 페이지 오류 0

## 118. 다른 코트 경기 당겨오기 · 지금 못 함 표시 · 코트 안 순서 바꾸기 (2026-12-14)
김형준 12/14 10:38 "다승왕처럼 늦게 오는 사람·지금 경기 중인 사람 체크 → 불가능한 경기로 보여 주고, 코트 고정이 아니라 다른 코트로 옮길 수 있게(랍스터 대진 밀려 있고 다른 코트 비어 있으면 랍스터 다음 경기를 다른 코트에서 바로)" + "코트 안 순서 바꾸기 진행"
- `Tourney.whyOf`: 경기 하나를 지금 못 하는 이유(다른 코트에서 뛰는 중 · 늦음/레슨/못 옴 · 도착 시각 전). `nextFixed`가 이걸 씀(동작 같음, 늦음도 시각이 지나면 풀림)
- `Tourney.pullable`: 빈 코트가 다른 코트 순서의 앞 3경기 중 지금 바로 할 수 있는 첫 경기를 가져옴. 남은 경기 많은(밀린) 코트부터, 같으면 코트 번호 순. 원래 코트에서 지금 뛰는 팀 경기는 안 가져옴
- 경기 진행(돼장·도우미): 빈 코트 칸에서 다음 경기가 없거나 못 하면 '다른 코트 경기 당겨오기' — "1코트 다음 · 양갈비·닭갈비 5번째 · 남은 10경기" + '이 코트에서 시작'. 코트 순서의 다음 경기를 못 하면 그 줄에 '지금 못 함' + 이유(순서는 그대로)
- 태블릿: 그 코트 순서에 남은 경기가 없거나 다음 경기를 못 하면 같은 후보를 보여 주고 태블릿에서 바로 시작(서버 `t_action start`는 원래 아무 코트나 허용 — SQL 변경 없음). 당겨온 경기는 원래 코트 순서에서 자동으로 빠짐(진행 기록이 생기므로)
- `Tourney.courtQueue`: `setup.order[코트]`가 있으면 그 순서가 먼저, 목록에 없는 경기(나중에 추가한 플레이오프 등)는 원래 순서로 뒤에. `moveInQueue`: 아직 안 한 경기만 한 칸 위/아래, 시작·끝난 경기 위로는 못 감
- 관리: 대진 만들기 단계(초안) 또는 공개·진행 중엔 따로 펼친 '코트별 순서 바꾸기' 칸에 코트마다 순서 + ▲▼, 바꾸면 '순서 저장'. 대진을 다시 만들면 손으로 바꾼 순서는 지움. 저장은 기존 `admin_tournament_save`(돼장만) — 서버는 setup 안 order를 검사하지 않음
- 기존 테스트 2개를 새 요구에 맞게 고침: "배정된 조 없는 3코트엔 시작 버튼 없음" → "3코트 시작 버튼은 당겨오기 후보만"
- 테스트 먼저 FAIL 확인 → 통과: tourney 65(새 9, FAIL 6 → 이후 추가) · tlive 57(새 5) · tadmin 46(새 2) · tview 39 · tapp 25 · logic 161 · deploy 89
- 역검증 10개(첫 경기만 봄 · 밀린 코트 먼저 아님 · 자기 코트도 후보 · 원래 코트에서 뛰는 사람 무시 · 끝난 경기 위로 옮김 · 손 순서 무시 · 못 하는 다음 경기면 당겨오기 없음 · 태블릿 늘 당겨오기 · 다시 만들어도 순서 남음 · 시작한 경기에도 버튼) — 처음 7/10, 놓친 3개는 그 경우를 만드는 테스트를 더해 10/10
- 가짜 서버(MOCK_TOURNEY=1218 MOCK_SCENE=pull, 이름 모두 가짜: 4코트 소갈비 리그 끝·플옵 추가 전): 태블릿 4번코트에 당겨오기 후보 3개(2코트 퀸데이 남은 12 · 1코트 양닭 남은 10 · 3코트 캐비어 남은 9), 관리 '코트별 순서 바꾸기'에서 ▲로 8번째↔7번째, 페이지 오류 0. 처음 찍은 태블릿 화면은 후보 글자가 배경색과 같아 안 보여서 CSS 고침
- (같은 PR 추가, 12/14 10:57 김형준 "코트별로 나뉘어 있으니 조 이름 지우고 진행 중은 색으로, 끝난 경기는 밑으로, 불가는 이름 옆 빨간 표시, 옆 코트로 보낼 경기 찾기 쉽게") 관리 '코트별 순서':
  - 그 코트 기본 조 이름은 안 씀(다른 조·플레이오프만 작은 표시: '스페셜', '계단 1'). 진행 중 경기는 빨간 바탕으로 맨 위, 남은 경기 1·2·3…, 끝난 경기는 흐리게 맨 아래(점수)
  - 사람 이름 옆: 늦음·레슨·못 옴 → 빨간 '불가', 다른 코트에서 뛰는 중 → 'N코트'. 진행 중인 줄과 같은 코트에서 지금 뛰는 사람은 표시 안 함(처음엔 '경기 중'을 다 붙였더니 줄마다 4개씩 붙어 어지러워서 바꿈)
  - 지금 바로 할 수 있는 경기는 초록 줄 + '바로 가능' + 빈 코트마다 'N코트로 시작'(공개·진행 중일 때)
  - `Tourney.entStatus`(사람별 상태) 추가. 테스트 먼저 FAIL → 통과(tourney 66 · tadmin 47), 역검증 7개 중 6개 FAIL — '진행 중 줄에도 표시'는 같은 코트 사람은 이미 빠지는 규칙 때문에 결과가 같은 변형이라 못 잡음(동등 변형)
  - 가짜 서버 390px 화면 확인, 페이지 오류 0

## 119. 리그 경기 핸디(상대 팀이 점수를 얻고 시작) · 12/14 대진 기본값 (2026-12-14)
근거: 밴드 12/14 돼장 공지(대진·핸디 변경) + 돼장 카톡(12/14 11:30 "핸디는 마이너스가 아니라 상대팀이 점수 얻고 시작", 11:31 "1시드 2코트 · 2시드 3코트 · 3시드 1코트 고정", 11:41 "3시드 이은미·김서현")
- `Tourney.leagueStart`: 리그 경기 시작 점수 = 팀 고정 핸디(+n 그 팀이 n점 먼저, -n 상대 팀이 n점 먼저) + 팀 종류 핸디(group.kindH: MW 남복→여복, MX 남복→혼복, XW 혼복→여복, 받는 팀 점수). 두 팀이 다 받으면 차이만 남김(내 판단, 돼장 확인 필요 — 지금 대진엔 3시드 +9 팀 vs -3 팀 한 경기만 해당: 12:0). 마이너스 시작 없음
- `groupMatches`가 리그 경기에 이 시작 점수를 넣음. `refreshStarts`: 핸디를 바꾸면 아직 안 한 리그 경기만 다시 계산(시작한 경기·플레이오프·스페셜 그대로)
- 관리: 페어 단계 팀마다 종류(남복·여복·혼복) + 핸디(-15~+15), 조 단계 '팀 종류 핸디' 3칸, 대진 목록에 '5:0 시작'. 서버 SQL 변경 없음(start_a/start_b는 원래 setup 안에 있고 t_action이 그대로 씀)
- 새 대회 기본값: 1시드 2바퀴 21점 2코트 / 2시드 1바퀴 21점 3코트(종류 핸디 5·3·3) / 3시드 1바퀴 25점 1코트. 4코트는 배정 없음(당겨오기로 씀)
- 태블릿: 플레이오프 없는 코트에선 "플레이오프는 돼장이 추가하면 떠요" 안 씀
- 기존 테스트 2개를 새 기본값에 맞게 고침(기본 조 이름 '캐비어' → '1시드', 12/8 계단식 기본값 → 리그만). '앱 글자에 시드 없음' 검사는 조 이름(데이터)을 빼고 검사
- 테스트 먼저 FAIL 확인 → 통과: tourney 70(새 4) · tadmin 50(새 3) · tlive 57 · tview 39 · tapp 25 · logic 161 · deploy 89
- 역검증 9개(마이너스 핸디 무시·차이만 안 남김·순서 바뀌면 종류 핸디 없음·플옵 시작 점수도 덮음·대진 만들 때 핸디 없음·범위 검사 없음·팀 핸디 바꿔도 다시 계산 안 함·대진 목록 시작 점수 없음·플옵 없는데 플옵 안내) 9/9 FAIL
- 가짜 서버(MOCK_TOURNEY=1214, 이름 모두 가짜) 빔·태블릿 4번코트 당겨오기·관리 페어/조 화면 확인, 페이지 오류 0
- 확인할 것: 빔·태블릿이 조 이름 '1시드'를 '1조'로 보여 줌(12/2 김형준 '시드 대신 조' 규칙 때문) — 돼장 공지가 '시드'라 바꿀지 김형준에게 물음

## 120. 한 조가 코트 두 개(2시드 3·4코트) · 남복 핸디 삭제 (2026-12-16)
근거: 돼장 카톡 12/16 "2시드3시드 좀 바꼈어", "용담복균 핸디삭제임" + 김형준 12/16 10:09 "2시드가 34코트 쓰게해줘, 저 위글 및 밴드 공지 참고해서 진행해줘". 밴드 12/14 공지(12/16 확인, 글 수정됨): 2시드 핸디는 "강동현·김다영 / 김진호·최원정 / 이태훈·한지윤 팀 여복팀 상대 시 -3점, 혼복팀 간 없음"만 남음
- `Tourney.gCourts(g)`: 조가 쓰는 코트 = `g.courts`(2개 이상) 또는 `[g.court]`
- `groupMatches`: 코트가 두 개인 조는 기존 일정 계산(`scheduleMatches`, 원래 코트 여러 개 지원)에 그 코트들을 넘겨 경기마다 `court`를 정함 → 같은 순서 칸에 같은 팀이 두 코트에 동시에 안 섬. 코트 하나인 조는 그대로(court 없음)
- `courtQueue`: 두 코트 조 경기는 자기 코트 줄에만. 코트가 안 정해진 경기(나중에 추가한 플레이오프 등)는 첫 코트로. 심판 추천(`refTeam`)·다음 경기 시간(`myNext`)도 경기 코트 기준
- 관리 조 단계: '같이 쓰는 코트' 버튼(기본 코트는 늘 켜짐·못 끔), 기본 코트를 바꾸면 그 코트 하나부터 다시. 코트를 두 개로 바꾸고 대진을 다시 안 만들었으면 '대진 다시 만들기' 안내(`matchesStale`). 대진 목록·대진 화면 머리에 '3·4코트'
- 새 대회 기본값: 2시드 3·4코트, 종류 핸디 남복→여복 0 · 남복→혼복 0 · 혼복→여복 3
- 서버 SQL 변경 없음(경기 court는 setup 안, 서버 `t_action start`는 원래 아무 코트나 받음)
- 같이 고침: #56 커밋의 tadmin.test.js 문법 오류(오답 노트 43)
- 테스트 먼저 FAIL 확인(tourney 4 · tadmin 4 · tlive 1 · tview 1) → 통과: tourney 74 · tlive 58 · tadmin 53 · tview 40 · tapp 25 · logic 161 · deploy 89 · push 7, build OK
- 역검증 13개 중 12개 FAIL. 처음 11/13 — '기본 코트 버튼 눌러도 그대로'는 그 경우를 만드는 테스트를 더해 잡음. 남은 1개(스페셜 조 머리의 코트 표시)는 스페셜 조엔 같이 쓰는 코트 버튼이 없어 화면으로 생길 수 없는 경우
- 밴드 3시드 이미지가 바뀜(12/16 확인): 이우성·김용숙 / 조인규·이영승 / 이수환·여현서(-3) / 이은미·김지현(돼장 정정: 김서현) / 이선미·육민주 / 이정찬·정채원. 글에는 아직 "이민석·정채원 +9(왼손)"이 남아 있어 이미지와 다름 → 돼장 확인 필요. 팀은 관리 화면에서 넣는 데이터라 코드 변경 없음

## 121. 뚱뚱배 우승 예측 (2026-12-16) — 운영 SQL 먼저
근거: 돼장 카톡 12/16 "뚱뚱배도 예측 진행" → "그 조 우승 침" → 김형준 "각 조 우승팀 1팀씩 예측하고 중복 안 되게 만들겠습니다" → 돼장 "오야". 김형준 12/14 "빔프 오른쪽에 예측 성공 유력 1. 박** 2. 김** … 어느 정도 경기가 진행된 이후에"
- 서버(`supabase/migrations_2026-12-16_tourney_pred.sql`, schema.sql 끝에도 같은 내용): `t_pred` 표(대회·회원마다 한 줄 = 중복 없음, 밖에서 직접 못 읽음), `t_pred_submit`(회원 로그인 열쇠, 공개·진행 중 대회, 리그 조(스페셜 빼고)마다 그 조 팀 하나, 다시 내면 덮어씀), `t_pred_mine`, `t_pred_board`(누구나: 마감 전엔 인원·팀별 수만, 마감 뒤엔 누가 뭘 골랐는지), `admin_t_pred_delete`(돼장)
- 마감 = 그 대회 첫 경기 시작(진행 중·끝난 줄이 하나라도. 코트 예약은 아님). 시작과 제출이 겹치지 않게 t_action과 같은 잠금 — 마감 시각을 따로 정하지 않은 건 내 판단(돼장 확인 필요)
- `Tourney.predGroups · maskName · leagueDone · champOdds · predOdds · predRank`: 남은 리그 경기를 2000번 굴려 조마다 1위 확률(한 경기 이길 확률 = 두 팀 (승+1)/(경기+2) 비율, 순위 규칙은 standings 그대로), 사람마다 전부 맞힐 확률 = 조별 곱. 끝난 경기가 같으면 다시 안 굴림. 실제 크기(63경기) 42ms
- 회원 홈 '우승 예측' 카드: 마감 전 조마다 팀 버튼(고른 인원 수), 다 골라야 '예측 내기', 낸 뒤 '냈어요'·'바꾸기'. 로그인 안 했으면 안내만. 마감 뒤엔 내가 고른 팀마다 지금 우승 확률 + '전부 맞힐 확률 약 N%'
- 빔: 순위표 오른쪽 칸. 마감 전 참여 인원 / 리그 절반 전 안내 / 절반 넘으면 '예측 성공 유력' 5명(이름 가림 '서**') + '전부 맞힐 수 있는 사람 N명' / 리그 끝나면 다 맞힌 사람 이름
- 리그 뒤 플레이오프가 있는 방식이면 '우승'을 리그 1위로 계산함(12/18 대진은 셋 다 리그만이라 해당 없음)
- SQL 테스트(로컬 Postgres 16, 빈 DB에 schema.sql 두 번): `supabase/tests/tourney_pred.sql` 함수 없음 FAIL → 31 ok. 기존 tourney 104 · members 43 · signups 49 · roles 27 · pred_quota 12 ok 그대로. 테스트 기대값 하나 고침: 쉬는 회원은 bad_player가 아니라 열쇠 단계(member_check)에서 unauthorized
- SQL 역검증 8개(예약도 마감 · 조 빠져도 통과 · 다른 조 팀 · 마감 전 이름 공개 · anon 표 읽기 · 초안에도 제출 · 회원이 지우기 · 스페셜 포함) 8/8 FAIL
- 앱 테스트 먼저 FAIL(tourney 5 · tapp 3 · tview 5 · tlive 4) → 통과: tourney 80 · tlive 63 · tadmin 53 · tview 46 · tapp 28 · logic 161 · deploy 89. 기존 tapp 테스트 1개(대회 읽을 때 부르는 목록)에 예측판·내 예측 읽기 추가
- 역검증 17개 중 16개 FAIL. 처음 15/17 — '성적 반영 안 하고 50:50'은 확률 값을 재는 테스트를 더해 잡음. 남은 1개(남은 경기 없으면 1번만 굴림)는 결과가 같은 변형(속도만)
- 가짜 서버(이름 모두 가짜로 바꾼 명단 MOCK_STATE, MOCK_TOURNEY=1 · 1214 · 1214+MOCK_SCENE=half): 회원 폰 390px 고르기→내기→'냈어요', 빔 1920 절반 전 안내·절반 뒤 유력 5명, 페이지 오류 0
- **운영 순서: SQL 먼저**(새 앱이 t_pred_board를 부름. 없으면 예측 카드만 안 뜨고 나머지는 그대로 — 실패해도 대회 화면은 뜨게 테스트함)

## 122. 빔: 위 제목 줄 지우고 나머지 크게 (2026-12-16)
근거: 김형준 12/16 10:49 (빔 화면 캡처) "송년 뚠뚠배 위쪽은 지우고 나머지 요소들을 더 크게 해줘"
- 제목 줄(대회 이름·리본·실시간·날짜·장소) 없앰. 대회 이름은 화면 읽기용 h1만
- 글자 약 1.2~1.3배: 코트 번호 2.3→2.9vw, 조·순서 1.25→1.6, 팀 이름 1.75→2.2, 점수 5→6, 다음 경기 1.05→1.25, 순위표 1.25→1.5, 조 제목 1.35→1.8, 우승 예측 칸 17→19vw
- 크게 하니 생긴 문제와 처리(화면을 재서 확인):
  - 코트 칸 '진행 중' 글자 때문에 '3조 · 10번째'가 잘림 → 빨간 점만(글자는 화면 읽기용)
  - 실제 이름은 3+3글자('조영재 · 전철민')라 한 줄이면 잘림(크게 하기 전에도 1.75vw에서 잘릴 길이) → 코트 칸 팀 이름은 한 사람씩 두 줄. 가짜 서버 이름도 3글자로 바꿔서 확인
  - '다음' 줄이 길어 잘림 → 두 줄까지, 팀 이름 중간에서는 안 끊김
  - 코트 칸이 순위표 위로 겹침 → 코트 줄은 높이 고정, 아래(순위표·예측)는 남는 높이 안에서
- 테스트 먼저 FAIL 확인(제목 줄 없음 · 두 줄 이름·점) → tlive 65 · tourney 80 · tadmin 53 · tview 46 · tapp 28 · logic 161 · deploy 89
- 가짜 서버(이름 모두 가짜, MOCK_TOURNEY=1214 MOCK_SCENE=half)에서 잼: 1920×1080 순위표 마지막 줄 1015px·예측 칸 1044px(화면 1080 안), 1280×720 682·696(720 안), 1024×768 548·749(768 안), 잘린 이름 0, 페이지 오류 0

## 123. 조 급수: 1조 랍스터 · 2조 소갈비 · 3조 닭갈비, 다승왕처럼 얼굴·급수 색 (2026-12-16)
근거: 김형준 12/16 10:54 "1조 랍스터 2조 소갈비 3조 닭갈비로 해서 다승왕처럼 아이콘 및 테두리를 이용하여 전반적으로 활용하렴"
- 새 대회 기본 조 이름: '1시드 랍스터' · '2시드 소갈비' · '3시드 닭갈비'. 화면엔 12/2 규칙대로 '랍스터·소갈비·닭갈비'만(관리 조 이름 칸에서 바꾸면 얼굴·색도 따라감). 빔·태블릿에 '1조'로 보이던 문제도 이걸로 해결
- `Tourney.gradeOf · groupColor`: 조 색을 조 순서가 아니라 급수로 — 다승왕과 같게 캐비어·랍스터 빨강 · 소갈비·양갈비 초록 · 돼지갈비·닭갈비 분홍. 급수 없는 조는 예전처럼 순서 색
- 빔: 코트 칸 테두리·이끄는 팀 바탕·조 이름 글자 = 급수 색, 머리에 얼굴. 순위표 머리 얼굴·색(예전부터 이름에 급수가 있으면 나오던 것). 얼굴을 넣으니 머리의 'N번째'가 잘려서 → 머리는 코트·얼굴·조 이름, 'N번째'는 오른쪽 끝(빨간 점 대신)
- 경기 진행(돼장·도우미): 코트 순서 줄·당겨오기·전자 점수판·심판 화면의 조 이름 앞에 작은 얼굴. '다음' 줄은 왼쪽에 이미 얼굴이 있어 글줄엔 안 넣음(처음엔 두 번 나와서 뺌)
- 회원 화면: 실시간 코트·내 경기의 조 표시에 작은 얼굴 + 급수 색, 우승 예측 카드 조 제목에 얼굴 + 급수 색(고른 팀 테두리도 그 색)
- 관리 화면: 조 카드·조 고르기·대진 목록·플레이오프 칸 색을 급수 색으로
- 테스트 먼저 FAIL 8 → tourney 82 · tadmin 54 · tlive 67 · tview 48 · tapp 28 · logic 161 · deploy 89. 기존 테스트 2개 고침(기본 이름 '1시드' → '1시드 랍스터', 빔 머리 '진행 중' 점 → 'N번째')
- 역검증 9개 중 8개 FAIL. 남은 1개(급수 찾는 순서)는 급수 이름끼리 서로 안 겹쳐 결과가 같은 변형
- 가짜 서버(이름 모두 가짜) 1920×1080 · 1280×720 · 1024×768 한 화면 안(순위표 마지막 줄 1017 · 예측 칸 1044 / 1080), 잘린 이름 0, 경기 진행 390px·태블릿 오류 0
- 운영: 이미 만든 대회가 있으면 관리 > 조 이름을 '1시드 랍스터'처럼 바꿔야 얼굴·색이 나옴(새로 만들면 기본값)

## 124. 우승 예측: 확률 대신 고른 팀의 지금 순위 상자 (2026-12-16)
근거: 김형준 12/16 11:00 "왜 예측 성공 유력 1등이 6프로밖에 안 돼?" → 설명(세 조 우승 확률의 곱이라 리그 절반쯤엔 작음, 가짜 데이터 최대 0.34×0.33×0.59≈6.6%) → 11:04 "확률을 없애고 그 자리에 상자로 랍(아이콘) 1위 소 2위 닭 3위 이런 식으로 내 예측 팀의 순위를 보여줄까?"
- `Tourney.predRanks`: 사람마다 조별 고른 팀의 지금 순위(그 조에 끝난 경기가 없으면 null — 경기 전엔 모두 공동 1위라서). 정렬: 아직 다 맞힐 수 있는 사람 먼저 → 지금 1위 수 많은 순 → 순위 합 작은 순 → id. 확률은 화면에 안 쓰고 '우승이 안 되는 사람 빼기'에만 씀
- 빔: '예측 성공 유력' 줄마다 이름(가림) + 조 얼굴 상자 '1위·2위·…'(1위면 조 색으로 채움), 칸 너비 19→22vw(이름이 '정'으로 잘려서)
- 회원 카드(마감 뒤): '지금 순위로 3개 중 N개 맞는 중'(아직 시작 안 한 조 수), 팀마다 순위 상자(1위 채움, 경기 전 –)
- 테스트 먼저 FAIL 3 → tourney 84 · tlive 67 · tview 48 · tapp 28 (그 밖 그대로). 역검증 9개 중 처음 5개 FAIL — 정렬 세 가지(1위 수 · 가능한 사람 먼저 · 1위만 셈)를 놓쳐서 순위 합과 1위 수가 엇갈리는 픽스처 테스트를 더함 → 9/9
- 가짜 서버(이름 모두 가짜) 빔 1080·720·4:3 한 화면 안, 잘린 이름 0, 회원 카드 390px 오류 0

## 125. 내 이름 밑줄 · 디자인 검토 수정 · 로그인하면 내 예측 다시 읽기 (2026-12-16)
근거: 김형준 12/16 11:22 "순위예측도 디자인 한번 보여줘 / 1. 내 이름에 밑줄 넣기 2. 디자인 별로인 것 다시 한번 검토 후 개선사항 있나 확인"
- 내 이름 밑줄: 회원 화면(홈·대진·순위·우승 예측 버튼 등 팀 이름 17곳)에서 로그인한 내 이름만 `<u class="tv-meu">`. 팀 이름이 flex 칸 바로 안에 있던 두 곳(예측 버튼·대진 팀 목록)은 밑줄 이름과 나머지 사이가 벌어져서('김가람 ·이나래') 이름을 한 덩어리로 묶음
- 화면 전체를 가짜 서버로 찍어 보고 고친 것:
  - 조 경기가 하나도 안 끝났는데 내 팀 '1위 · 5팀 중', 조 순위·순위표·빔 순위표가 모두 1(공동 1위)로 보임 → '–' / '경기 전' (`Tourney.groupStarted`)
  - 조 표시가 겹침: 회원 화면 '● 🦞 랍스터'(색 점 + 얼굴), 경기 진행 코트 순서 줄 '● 🦞 5 🦞 랍스터 18번째'(점·얼굴·글줄 얼굴 3번) → 얼굴 있으면 점 없음, 코트 순서 줄은 왼쪽 얼굴 하나 + '18번째'
  - 경기 진행 화면 팀 이름이 줄 끝에서 '김단비· / 이미르'처럼 끊김 → 팀마다 묶음
  - '예측 내기'가 누를 수 있을 때도 흐린 테두리 버튼 → 채운 주 버튼
- 버그: 기억한 로그인 확인이 대회 읽기보다 늦게 끝나거나 화면을 연 채 새로 로그인하면, 다음 대회 다시 읽기(실시간 연결이면 편성이 바뀔 때)까지 내 예측을 안 읽어서 '안 낸 것처럼' 보임 → 로그인·로그인 확인·로그아웃 뒤 `TApp.predMineLoad()`(app.js 세 곳 + 직접 로그아웃). 가짜 서버 화면을 찍다가 마감 뒤 카드가 '예측 마감'만 나와서 발견
- 기존 테스트 4개를 새 표시에 맞게 고침(내 팀 이름에 밑줄 2, 얼굴 있는 조 표시 hf 1, 코트 순서 줄 얼굴 위치 1 — 앞의 둘은 오늘 만든 테스트)
- 테스트 먼저 FAIL(tview 3 · tlive 2 · tapp 2) → tourney 84 · tadmin 54 · tlive 69 · tview 51 · tapp 30 · logic 161 · deploy 89, 빔 3가지 크기 한 화면 안 그대로
- 남은 제안(안 함): 예측을 낸 뒤엔 팀 버튼 목록을 접고 '내 예측 요약 + 바꾸기'만 — 실제 19팀이면 카드가 김

## 126. 우승 예측: 낸 뒤엔 접기 (2026-12-16)
근거: 125의 남은 제안("예측 낸 뒤엔 팀 버튼 목록을 접고 요약 + 바꾸기") → 김형준 12/16 11:30 "엉"
- 냈고 '바꾸기'를 안 눌렀으면: '냈어요 ✓ 첫 경기 시작 전까지 바꿀 수 있어요' + 조마다 얼굴·고른 팀 한 줄 + [바꾸기]. 팀 버튼 없음
- [바꾸기] → 팀 버튼 펼침(낸 팀 눌림) + [취소] [바꾸기]. 취소는 고른 것 버리고 접음, 내면 다시 접힘
- 테스트 먼저 FAIL 2 → tview 53(기존 '이미 냈으면' 테스트는 펼친 상태로 고침), 역검증 4/4 FAIL. 가짜 서버(가짜 이름) 고르기→내기→접힘→바꾸기 펼침, 페이지 오류 0

## 127. 전체 화면 다시 찍으며 고친 것: 8팀 리그 표 · 태블릿 코트 버튼 (2026-12-16)
근거: 김형준 12/16 11:32 "뚱뚱배 디자인 완성된 것들 전부 보내줘" — 보내기 전에 화면 11개를 가짜 서버(이름 모두 가짜)로 다시 찍다가 발견
- 대진 리그 표: 8팀(소갈비)이면 폰(390px)에서 칸이 좁아 '21:15'가 겹침 → 칸 최소 너비를 두고 가로로 밀기(팀 이름 칸은 왼쪽에 붙어 있음). 5팀은 그대로 들어감. 테스트 먼저 FAIL → tview 54
- 심판 태블릿 코트 고르기: 1024×768에서 '1번코 / 트'로 끊김 → 한 줄(글자 조금 작게). 1024×768 · 800×1280 · 1280×800 모두 한 줄 확인
- 가짜 서버: MOCK_SCENE=pre(대회 전 — 예측 고르기), 1214 대진에서도 MOCK_ME로 내 팀(소갈비 첫 팀)

## 128. 뚠뚠배 탭줄에서 '관리' 빼기 (2026-12-16)
근거: 김형준 12/16 11:40 "관리탭은 없어도 됨" → (물어봄) "탭줄에서 빼기"
- 탭줄: 누구나 홈·대진·순위, 돼장·도우미는 + 경기 진행. 관리 화면은 다승왕 관리 화면의 '🏆 뚠뚠배 대회 관리' 버튼(t-admin)으로만 — 돼장이면 그대로 열림, 아니면 홈으로
- 대회가 하나도 없을 때 돼장 첫 화면이 관리인 건 그대로
- 질문할 때 그 버튼이 '내 정보' 안에 있다고 잘못 말함 — 실제는 다승왕 관리 화면(app.js viewAdmin). 답에서 바로잡음
- 기존 테스트 1개 고침(돼장 탭 목록에서 admin 빼고, 탭이 없어도 돼장은 관리 화면이 열리는지·돼장이 아니면 안 열리는지 추가). tapp 30 · 나머지 그대로

## 129. 조 칩 '1시드·2시드' + 코트 · 내 이름 조 색 (2026-12-16)
근거: 김형준 12/16 11:47 (조 칩 캡처) "내 예측 내 이름에 조에 맞는 색깔 채우고 저 탭 우측 위에 몇 코트에서 진행하는지 및 소갈비 이런 거 말고 1시드 2시드로 이름 붙여"
- 대진·순위 조 칩: 이름 = 조 이름 앞부분('1시드' — 없으면 화면 이름), 오른쪽 위에 코트('2코트', 두 코트면 '3·4코트'), 얼굴·급수 색은 그대로. 12/2 '시드 말 없음' 규칙의 예외는 이 칩만(테스트도 칩만 빼고 검사)
- 내 이름(밑줄): 내 조 색으로 옅게 칠함(형광펜처럼, --mc). 예측 카드 포함 회원 화면 전부 — '내 예측 내 이름'을 이렇게 이해함(다르면 고칠 것)
- 테스트 먼저 FAIL 2 → tview 56. 기존 테스트 고침: 밑줄 문자열 8곳(style 붙음), '시드 없음' 테스트(칩 예외), 칩 얼굴 위치 1

## 130. 예측 화면 따로 · 같은 조합 막기 · 내 이름 색은 예측에서만 (2026-12-16)
근거: 김형준 12/16 11:57 "아니 다른 거 말고 예측하는 탭에서만 그리고 지금 예측만 보일 수 있게, 앱 → 뚱뚱배 예측 상자로 클릭해서 들어가면 예측 탭만 보이게 하고, 지금 중복(EX 랍·소·닭) 각 한 팀씩을 누가 먼저 예측했으면 중복 픽 안 되게 해놔" + "해놓고 모두 머지 진행"
- 같은 조합 막기(서버): `t_pred_submit`에서 다른 사람이 이미 낸 조합(조마다 같은 팀)이면 `taken`, 내 조합을 다시 내는 건 됨. 기존 잠금(t_live와 같은 대회 잠금) 안이라 동시에 내도 한 사람만. `t_pred_board`는 마감 전에 이미 나온 조합 목록(이름 없이)을 `taken`으로 줌, 마감 뒤엔 없음. 12/16 앞서 '중복 = 한 사람 한 번'으로 이해했던 것에 더해 '같은 조합 금지'(1인 1예측은 그대로)
- 화면: 고른 조합이 이미 나온 조합이면 '이미 다른 사람이 고른 조합이에요. 한 팀 이상 바꿔 주세요' + 내기 못 함, 서버가 taken을 주면 같은 안내
- 예측 화면(pred): 탭줄 없이 '‹ 뚠뚠배' + 예측 카드만. 앱 홈 대회 카드 아래 '🏆 뚱뚱배 우승 예측' 상자(t-pred → 하단 탭 뚠뚠배 + 예측 화면), 대회 홈엔 큰 카드 대신 한 줄 상자(누르면 예측 화면)
- 내 이름 조 색은 예측 화면에서만(다른 화면은 밑줄만) — 129의 '회원 화면 전부'를 되돌림
- SQL 테스트 먼저 FAIL 7 → tourney_pred 38 ok(빈 DB에 schema.sql 두 번, 기존 SQL 테스트 그대로), SQL 역검증 처음 2/3 → '마감 뒤엔 조합 목록 없음' 테스트 더해 3/3
- 앱 테스트 먼저 FAIL 9 → tourney 84 · tadmin 54 · tlive 69 · tview 60 · tapp 31 · logic 161 · deploy 89 · push 7. 기존 예측 카드 테스트 9개는 그리는 곳을 홈 → 예측 화면으로, 밑줄 테스트는 색 없이로 고침. 역검증 6/6
- 가짜 서버(이름 모두 가짜, MOCK_SCENE=pre): 앱 홈 상자 → 예측 화면 → 남이 낸 조합 고르면 안내, 대회 홈 상자, 페이지 오류 0. 앱 홈 상자 글자가 어두운 카드 위에서 안 보여서·'‹ 뚠뚠배'가 가운데라서 고침

## 131. 우승 예측 숨기기 (2026-12-16)
근거: 김형준 12/16 12:07 "일단 예측 탭은 숨겨만 놔"
- `PRED_ON = false`(tourney_app.js): 예측판·내 예측을 안 읽어서 앱 홈·대회 홈 예측 상자, 예측 화면, 빔 예측 칸이 모두 안 보임. 서버(SQL)·코드는 그대로 — 다시 켜려면 true로 바꾸고 배포
- 미리보기: 그 기기 localStorage `ddw-pred` = '1'이면 그 기기에서만 보임(화면 확인·돼장 미리보기용)
- 테스트 먼저 FAIL → tapp 32(새 1), 화면 테스트의 가짜 기기는 미리보기 켠 기기로. 역검증 4/4

## 132. 이름 통일: 뚠뚠배 → 뚱뚱배 (2026-12-16)
근거: 김형준 12/16 12:40 "근데 이름 원래 뚠뚠배였어?" → 밴드 공지(9/22·12/14)·돼장 카톡은 '뚱뚱배'. 앱은 11/25 클럽 홈 카드 때 밴드 글 2656·포스터의 '아듀 2026 뚠뚠배'를 가져와 썼고 12/1 대회 기능도 그대로 이어 씀 → 12:41 "통일"
- 화면 이름 전부 '뚱뚱배': 하단 탭(LABEL), 예측 화면 '‹ 뚱뚱배', 관리 버튼, 클럽 홈 행사 카드 '2026 아듀 뚱뚱배', 새 대회 기본 이름 '2026 아듀 뚱뚱배'(12/14 밴드 공지 제목). 머리 그림(포스터 이미지) 안 글자는 그림이라 그대로
- 운영 초안 대회(ddb20261218) 이름은 DB에 있어서 관리 화면에서 한 번 고쳐야 함
- 테스트 먼저(기대값을 뚱뚱배로 + 화면 코드에 '뚠뚠배' 없음 검사) FAIL 4 → tourney 84 · tapp 33 · tadmin 54 · tview 60 · tlive 69 · logic 161 · deploy 89 · push 7

## 133. 우승 예측 다시 켜기 (2026-12-16)
근거: 김형준 12/16 12:43 "머지 진행하고 예측 기능도 다시 활성화"
- `PRED_ON = true` — 131의 끄는 장치(PRED_ON, 기기 미리보기 ddw-pred)는 남겨 둠. 다시 숨기려면 false
- 숨김 테스트를 '켜짐: 미리보기 없는 기기도 예측판·내 예측을 읽고 예측 화면이 열림'으로 바꿈(먼저 FAIL 확인) → tapp 33 · 나머지 그대로
- #59(숨기기 + 이름 통일 + 다시 켜기)를 한 번에 머지 — 숨긴 상태로는 배포되지 않음

## 134. 우승 예측: 참여 인원 숨기기 (2026-12-16)
근거: 김형준 12/16 12:46 (앱 홈 캡처) "예측탭 안 보임 그리고 예측한 명수 안 보이게"
- 회원 화면(예측 카드 머리·마감 안내·앱 홈/대회 홈 상자)과 빔 예측 칸의 'N명 참여', 예측 팀 버튼의 고른 인원 'N명'을 뺌. 서버(t_pred_board)는 그대로 — 앱에서만 안 보임
- 빔 '전부 맞힐 수 있는 사람 N명'(리그 절반 뒤)은 예측 인원이 아니라 그대로 둠
- '예측 탭 안 보임'은 앱 문제가 아니라 운영 대회가 초안(draft)이라서 — 공개해야 대회 카드·예측 상자가 나옴(캡처 속 'D-2 2026 아듀 뚱뚱배'는 밴드로 가는 행사 카드)
- 테스트 먼저 FAIL 6 → tview 61 · tlive 69 · 나머지 그대로

## 136. 앱 홈 뚱뚱배 대회 카드 빼기 · 예측 화면은 예측만 (2026-12-16)
근거: 김형준 12/16 13:28 "앱 → 뚱뚱배 예측 박스 누르면 바로 예측만 뜨게" · 13:29 "뚱뚱배 탭은 없애줘" · 13:34 "하단 탭 말고 지금 링크(상자)에 뚱뚱배, 뚱뚱배 승부 예측, 다승왕이 있는데 이중에 뚱뚱배 링크를 빼라는거지"
- 앱 홈: 맨 위 뚱뚱배 대회 카드(D-day·내 팀·진행 수 → 대회 화면) 없앰. 예측판이 열려 있으면 '뚱뚱배 우승 예측' 상자만. 대회 화면은 하단 뚱뚱배 탭으로
- AI 오답(오답 노트 44): "뚱뚱배 탭"을 하단 탭으로 읽고 하단 탭을 없앤 커밋을 먼저 만듦 → 사용자 정정 후 하단 탭·내 정보 기록 링크는 원래대로 되돌림(되돌린 뒤 deploy 테스트 89 그대로 통과)
- 예측 상자 꾸밈: 김형준 13:39 "다승왕전 디자인 왜 저래 됐니" — 다승왕전 카드는 11/24 그대로인데, 예측 상자가 같은 .ev-card 빨강·파랑을 물려받아 대회 카드가 빠지자 두 상자가 쌍둥이처럼 붙어 보였음 → 예측 상자만 뚱뚱배 포스터(밤 보라·금빛 전구·금색 제목). 테스트 먼저 FAIL('금빛 전구 줄') 확인
- 예측 화면: '‹ 뚱뚱배' 링크 없앰, 맨 위 오른쪽 이름 '🏆 우승 예측'(다른 뚱뚱배 화면은 '🏆 뚱뚱배'). 돌아가기는 맨 위 '‹'
- 버그(같이 고침): 예측 상자·대회 관리 버튼으로 들어갈 때 탭 버튼과 달리 뒤로 가기 기록을 안 남겨서, 폰 뒤로 가기를 누르면 앱 밖으로 나갈 수 있었음 → app.js가 TApp에 tabTo(탭 버튼과 같은 navPush·저장)를 줌
- 테스트 먼저 FAIL(tview 2 · tapp 2) → tapp 35 · tview 61 · deploy 89 · 나머지 그대로. 변이 확인: 대회 카드를 되살리면 homeCard 테스트 FAIL
- 가짜 서버(운영과 같은 대진, 이름은 저장소 밖 파일): 앱 홈에 대회 카드 0 · 예측 상자 1, 하단 탭 홈·참가·다승왕·뚱뚱배·내 정보, 예측 상자 → 예측만('🏆 우승 예측') → 폰 뒤로 가기 → 앱 홈, 페이지 오류 0

## 137. 예측 화면 머리 오른쪽 'N명 참여' (2026-12-16)
근거: 김형준 12/16 14:04 "맨 위 오른쪽 상단에 N명 참여로 표시해두면 되겠다" (#60에서 숨긴 인원을 한 곳에만 되살림)
- 예측 화면 카드 머리 '우승 예측' 오른쪽에 'N명 참여'(마감 전·후, 로그인 안 했을 때도). 팀 버튼별 고른 인원·앱 홈 예측 상자엔 그대로 없음
- 테스트 먼저 FAIL 2(tview) → tview 61 · 나머지 그대로. 팀 버튼 인원 없음 테스트는 범위를 팀 버튼으로 좁힘(카드 전체에서 '숫자+명'을 막던 것)
- 가짜 서버(운영과 같은 대진): 처음 '0명 참여' → 세 조 골라 내기 → '1명 참여', 앱 홈 상자엔 인원 없음, 페이지 오류 0

## 138. 예측 화면 내 팀: 조 색 테두리 + 우측 위 작은 '내 팀'(형광펜) (2026-12-16)
근거: 김형준 12/16 14:19 "우승예측 페이지 그냥 나한테 속한 팀을 테두리(각 조에 맞는 색깔로)를 칠하고 우측 위에 작게 내 팀(내 팀 글자에 형광펜)으로 진행하자"
- 예측 화면 팀 버튼: 내가 속한 팀은 조 색 2px 테두리, 버튼 우측 위 테두리에 걸쳐 작은 '내 팀'(노란 형광펜). 고른 팀은 지금처럼 조 색 테두리 + 옅은 조 색 바탕 + 굵게
- 예측 화면에선 내 이름 밑줄·조 색 칠하기(#58·#59)를 없앰 → '내 팀' 표시로 대신. 다른 화면(대진·순위·홈)의 내 이름 밑줄은 그대로
- 낸 뒤 접힌 요약·마감 뒤 순위 줄도 고른 팀이 내 팀이면 이름 옆에 '내 팀'
- 테스트 먼저 FAIL 2(tview) → tview 61 · 나머지 그대로. 변이: 버튼의 '내 팀' 빼면 FAIL 2, 테두리 빼면 FAIL 1
- 테스트 작성 실수: 새 테스트에서 서열하나 팀을 3t1로 적음 → 실제는 2시드 2t2(기존 테스트가 tq-g3 색으로 확인하던 팀). 테스트 기대값만 고침
- 변이 확인 뒤 css를 git checkout으로 되돌리다 커밋 전 css 변경까지 지워짐 → 다시 넣고 전체 테스트 재실행
- 가짜 서버(운영과 같은 대진, 김성곤으로 로그인): 랍스터 '김성곤·박강호'만 tv-pk-me, 테두리 2px rgb(184,64,58), '내 팀'은 버튼 위로 7px 걸침, 페이지 오류 0

## 139. 연말 테마: 돼장 새 포스터('아듀 2026 라뚱 송년의 밤') 느낌 (2026-12-16)
근거: 돼장(김형준 전달 14:25) "이쁘게 바꿔봐랏 연말 반짝반짝이랑 이거 공지 비슷한 느낌으로" · 김형준 14:26 "디자인 시안은 너가 해도 돼" · 14:27 "저 테마로 가면서도 직관성은 해치지 않게"
- 원칙: 장식은 '틀'에만 — 대회 홈 머리, 앱 홈 예측 상자, 예측 카드 맨 위, 빔 바탕. 대진·순위 표, 점수판, 팀 버튼, 정보 카드, 탭은 그대로(위치·색·글씨 크기 안 바꿈)
- 공통(tourney.css): 금빛 보케 밤 배경(--ye-sky), 삼각 깃발 줄(버건디·크림·금·분홍) + 줄에 매달린 전구(숨쉬듯 밝아짐), 반짝이 별 6개. 장식은 aria-hidden·pointer-events none, 움직임 줄이기 설정이면 멈춤
- 대회 홈 머리: 금빛 밤 액자 안에 기존 그림(살짝 따뜻하게) + 날짜·장소 한 줄 → 포스터처럼 나무 테두리 칠판 '일시 2026.12.18(금) 17:30 / 장소 풍덕초'
- 앱 홈 예측 상자: 금빛 밤 + 깃발 + 반짝이, 흰 '예측 보기' 줄은 그대로
- 예측 화면: 카드 맨 위 노란 줄 → 깃발 줄(흰 카드라 전구는 뺌)
- 빔: 바탕만 금빛 밤 + 맨 위 깃발·전구(위 여백 1vw → 2.5vw), 코트·순위 칸은 흰 카드 그대로
- 테스트 먼저 FAIL 5(deploy 1 · tapp 1 · tview 2 · tlive 1) → deploy 90 · tapp 35 · tview 62 · tlive 69 · 나머지 그대로. 변이: 빔 장식 빼면 FAIL 1, 움직임 줄이기 규칙 빼면 FAIL 1
- 가짜 서버(운영과 같은 대진)로 폰 3화면·빔 1920×1080 찍어 확인, 페이지 오류 0. 1차에서 예측 카드 흰 바탕 위 전구가 얼룩처럼 보여 뺌, 카드 모서리 밖으로 깃발이 나와 overflow: clip
- 14:32 김형준 시안(예측 상자 오른쪽에 포스터 트로피 돼지) + 14:43 새 포스터 원본 960×1280 받음:
  - 앱 홈 예측 상자: 오른쪽 56%에 트로피 든 돼지(포스터 (650,410)~(960,690), WebP q82 14KB), 왼쪽 끝은 mask로 번지게(1차는 배경 겹치기라 그림 왼쪽 경계가 보여서 ::before + mask로 바꿈), 흰 '예측 보기' 줄은 왼쪽 62%까지(돼지 안 가리게)
  - 대회 홈 머리 그림: 12/1 그림 → 새 포스터 위쪽 960×404(본문 글씨 시작 전까지, WebP q78), 아래 끝은 금빛 밤으로 번지게. 그림 안에 깃발·전구가 있어 머리엔 코드 깃발 안 씀(반짝이만). 1차 960×430은 본문 첫 줄이 비쳐 보여서 줄임
  - 포스터 그림 속 글자는 '뚠뚠배'(앱 글자는 뚱뚱배)
  - 대회 홈 아래 돼지 그림(.tq-foot)은 12/1 그림 그대로

## 140. 운동 참가 메뉴 없애기 (2026-12-16)
근거: 김형준 12/16 14:49 "그리고 운동 참가 메뉴는 안쓰니 그냥 없애줘"
- 하단 탭 '참가' 뺌 → 홈·다승왕·기록(대회 기간엔 뚱뚱배)·내 정보 4개
- 참가 탭으로 가던 곳도 같이 뺌: 홈 맨 위 '운동 참가' 카드(이번 주 요일·남은 자리·신청하러 가기), 내 정보 '다가오는 운동' 카드(참가 신청하러 가기). 홈에서 30초마다 명단 다시 불러오던 것도 홈에선 안 함
- 남겨 둔 것: 참가 화면 코드(viewSignup)·서버 함수·표 — 다시 쓰면 하단 탭만 되살림. 내 정보 달력(운동함·신청·대기)도 그대로. 앱을 참가 탭에서 닫았던 기기도 다시 열면 홈(startTab은 관리 아니면 홈)
- 테스트 먼저 FAIL 2(deploy) → 고친 뒤 옛 기대값 4곳(홈 참가 카드 = 실제 신청 현황, 홈도 끝난 주 빼기, closedLabel 세 곳 → 두 곳)을 바꿈 → deploy 90 · logic 161 · 나머지 그대로
- 실수: 코드 주석에 '['signup', '참가', …]'·'다가오는 운동'을 적어 "없어야 한다"는 테스트가 주석에 걸림 → 주석 문구만 바꿈
- 가짜 서버: 저장된 탭을 signup으로 바꿔 열어도 홈, 하단 탭 4개, 홈·내 정보에 참가 버튼 0, 페이지 오류 0

## 142. 에셋 팩(RAT.zip) 1단계: 그림만 바꾸기 (2026-12-16)
근거: 김형준 16:20 디자인 요청서("다승왕 익숙함 80% + 뚱뚱배 특별함 20%") + 16:31 RAT.zip. 대회(12/18) 전이라 화면 구조·색 통일은 대회 뒤로 미루고, 이번엔 그림 자리만 바꿈(Claude 제안)
- 에셋 확인: README·manifest 읽음, 24개 파일. 마스코트 5·급수 얼굴 6(512×512)·장식 5는 투명 PNG, 배너 1800×900·빔 배경 1920×1080은 불투명 합성본. README: "원본 시트에서 잘라 2배 이상 확대" — 배너는 바깥 어두운 여백·오른쪽 잘림이 있어 안쪽 그림 (70,204)~(1756,776)만 씀
- 대회 홈 머리: 포스터 위쪽(그림 속 글자 '뚠뚠배') → 에셋 배너(글자 없음) + 가운데 빈 무대에 대회 이름을 실제 데이터로(h1). 칠판(일시·장소)은 그대로
- 앱 홈 예측 상자: 포스터 트로피 돼지 → 고민하는 돼지(돋보기·물음표)
- 순위: 최종 순위 카드(리그 끝 1~3위 확정·플레이오프 끝)에 트로피 든 돼지, 순위 동그라미 2위 은 #C9D1DC · 3위 동 #D9A77A(1위 금은 그대로)
- 빔: 경기 없는 코트 '다음 경기를 준비하고 있어요' 옆에 쉬는 돼지(물병·수건)
- 이미지: WebP로 줄여 CSS에 넣음 — 배너 1200×407 34KB, 돼지 3개 19~24KB(높이 260~300). 포스터 그림 2장은 뺌
- 안 쓴 것(대회 뒤 결정): 급수 얼굴 6종(24px에선 음식 구분이 어렵고, 다승왕 아이콘까지 바꿀지 정해야 함), 빔 배경(가운데 칠한 자국이 보이고 카드에 거의 가려짐), 웃는 돼지·환호 돼지·장식 PNG
- 테스트 먼저 FAIL 4(tapp 1 · tview 2 · tlive 1) → tapp 35 · tview 62 · tlive 69 · 나머지 그대로
- 가짜 서버: 390·360px 폰(가로 넘침 없음), 빔 1920×1080 확인, 페이지 오류 0. 빔 빈 코트 글자가 '있/어요'로 끊겨 keep-all·돼지 폭 줄임
- 16:37 김형준 "우승 예측 위 커튼(삼각 깃발)은 안 예뻐 — 더 이쁜 걸로" → 세 가지를 가짜 서버에 CSS만 얹어 찍어 비교(A 전구 줄 · B 에셋 깃발 PNG · C 깃발 없이 금색 선). B는 PNG 가장자리에 막대 조각이 같이 잘려 와서 뺌 → 16:38 "전구로"
  - .ye-flags: 삼각 깃발(conic-gradient 4겹) + 전구(::after) → SVG 한 칸(64×24, 늘어진 줄 + 전구 2개) 반복, 숨쉬듯 밝아짐(움직임 줄이기면 멈춤). 앱 홈 예측 상자·예측 카드·빔 모두 같음(빔은 4.27vw×1.6vw)
  - 테스트 먼저 FAIL 1(deploy: 전구 SVG·삼각 깃발 없음) → deploy 90

## 143. 우승 예측 페이지: 가운데 정렬 + 테마 머리 + 하단 탭 폭 (2026-12-16)
근거: 김형준 16:41 "우승 예측하는 페이지도 1. 가운데 정렬 해야 될 것 같고 해당 테마에 맞게 캐릭터나 디자인 수정 검토해봐"
- 머리('우승 예측 · N명 참여'): 흰 카드 머리 → 금빛 밤 띠(앱 홈 예측 상자와 같은 얼굴) + 전구 줄 + 오른쪽 고민 돼지, 글자 가운데. 마크업은 그대로(CSS만) — 낸 뒤 접힌 화면·마감 화면도 같은 머리
- 고르는 곳(흰 카드 그대로, 80% 다승왕 쪽): 안내 글·조 이름 가운데, 팀 버튼은 들쭉날쭉 줄바꿈 → 2칸 같은 폭 격자(글자 가운데)
- '예측 내기' 줄은 화면 아래(하단 탭 위)에 붙어 있게(sticky) — 22팀이라 다 고른 뒤 버튼을 찾아 내려가던 것
- 같이 고침(#66 회귀): 참가 탭을 빼서 하단 탭이 4개인데 격자는 5칸이라 왼쪽으로 몰려 있었음 → 탭 수만큼 같은 폭(grid-auto-flow: column)
- 테스트 먼저 FAIL 2(tview 1 · deploy 1) → tview 63 · deploy 91 · 나머지 그대로
- 가짜 서버: 390·360px 가로 넘침 0, 고르기 → 아래 붙은 '예측 내기' → 접힌 화면 확인, 페이지 오류 0
## 141. 우승 예측 마감 = 대회 날 17:30 (2026-12-16)
근거: 김형준 12/16 16:20 "지금 내가 테스트해보느라 예측 기능 닫혔는데 다시 열어주고 그냥 마감을 금요일 17:30으로 설정"
- 원인: 마감이 '첫 경기 시작'(t_live playing/done이 하나라도 있으면)이라, 대회 전에 점수판을 시험해 보면 예측이 닫힘
- 서버: t_pred_deadline(tid) = 대회 날 17:30 KST, t_pred_closed = 지금 ≥ 그 시각(대회가 없으면 닫힘). t_pred_submit·t_pred_board는 그대로. supabase/migrations_2026-12-16_pred_deadline.sql (운영 SQL 편집기에서 한 번 돌려야 함)
- 화면 문구: "첫 경기 시작 전까지" → "12/18(금) 17:30까지 바꿀 수 있어요"(예측 화면 두 곳·낸 뒤 알림)
- 가짜 서버(tools/mock_tourney.js)도 같은 규칙. MOCK_PRED_CLOSED=1이면 마감
- 테스트 먼저 FAIL(SQL 3 · tview 1) → SQL 41 ok(로컬 Postgres 16, begin…rollback) · tview 62 · 나머지 그대로. 새 함수는 anon 실행 권한 없음 확인
- 운영 읽기(16:3x, 공개 키로 읽기만): t_pred_board closed=false·1명 참여, t_live 0행, 대회 상태 live(rev 2) — 시험 경기는 이미 지워져 지금은 열려 있음
- 추가(같은 PR): '첫 경기' 문구가 두 곳 더 남아 있었음 — 빔 우승 예측 칸("첫 경기 시작에 마감" → "12/18(금) 17:30 마감"), 로그인 안 한 예측 화면("(첫 경기 시작 전까지)" → "(12/18(금) 17:30까지)"). 둘 다 테스트 먼저(tlive FAIL 1)
- 실수: 로그인 안 한 화면 테스트를 noMember 없이 써서 로그인한 화면을 검사함 → 고치기 전에도 통과. noMember를 넣고, 옛 문구로 되돌리면 FAIL 나는 것(변이) 확인
- 운영 적용(16:46): 실행 클릭은 자동 모드가 막아서 SQL을 편집기에 넣어 두고 김형준이 Run → 결과 deadline_kst 2026-12-18 17:30, closed_now false (화면 글자로 확인)

## 144. 웃는 돼지·환호 돼지 넣기 (2026-12-17)
근거: 12/16 Claude가 "회원들이 이미 본 화면 배치는 안 건드린다"며 01·02 마스코트를 뺌 → 김형준 12/17 10:03 "아직 본거는 없음" (오답 노트 46)
- 뚱뚱배 홈 내 팀 카드의 '다음 경기' 칸 오른쪽: 기다릴 때 웃는 돼지(01), 지금 경기 중일 때 라켓 들고 환호하는 돼지(02). 글자가 돼지 밑으로 안 가게 오른쪽 76px 비움
- 참가 안 한 사람 카드('이번 대회 참가자가 아니에요') 오른쪽: 웃는 돼지
- 그림: 투명 PNG → 높이 180 WebP(11KB · 13KB), CSS만(마크업 그대로)
- 테스트 먼저 FAIL 1(tview) → tview 65 · 나머지 그대로
- 가짜 서버(운영과 같은 대진, 김성곤): 기다림 화면은 실제 데이터, 경기 중·참가 안 한 사람은 가짜 서버에 그 상태가 없어 화면 요소의 class·글자만 바꿔 넣고 찍음(CSS 확인용), 페이지 오류 0

## 145. 빔: 아래 순위 칸을 위 코트 칸과 열 맞추기 · 코트 순서로 (2026-12-17)
근거: 김형준 12/17 11:33 (빔 스크린샷) "이거 상자 열 위아래 맞춰주고 밑에 순위 위랑 똑같이 닭, 랍, 소 순서로"
- 아래 줄: [순위 칸들(조 개수만큼 같은 폭) + 우승 예측 22vw] → 순위 칸 + 우승 예측을 한 격자(칸 수만큼 같은 폭)로. 위 코트 줄과 같은 간격 1vw·좌우 여백 1.4vw라 칸 수가 같으면 열이 맞음(코트 4 = 순위 3 + 예측 1)
- 순위 칸 순서: 대진 순서(랍·소·닭) → 그 조 첫 코트 순서(1코트 닭갈비 · 2코트 랍스터 · 3·4코트 소갈비). 코트 없는 조는 뒤, 같으면 원래 순서
- 같이 고침: 칸이 좁아져 표 머리글 '순위'가 두 줄이 되며 소갈비(8팀) 8위가 잘림 → 머리글 한 줄
- 테스트 먼저 FAIL 1(tlive) → tlive 70. 변이: 정렬 빼면 FAIL
- 가짜 서버 빔(1920×1080 · 1366×768): 위 코트 칸 왼쪽 x = 아래 칸 왼쪽 x (27·498·970·1441 / 19·354·690·1025), 1920에서 순위 칸 안 잘림, 1366에서도 8위까지 보임(아래 테두리 2px 정도만 걸침), 페이지 오류 0

## 147. 계단식 플레이오프 상위 N팀만 (2026-12-17)
근거: 돼장 밴드 12/17 12:33 '2026 아듀 뚱뚱배 경기 운영 안내' — 3시드 6팀 "예선 종료 후 상위 5팀 계단식 플레이오프, 5위 vs 4위부터" (김형준 14:06 "또 대진 수정됐어 확인하고 고쳐줘")
- 앱의 계단식은 조 전원(6팀이면 6위 vs 5위부터)이라 group.poTeams(상위 N팀)를 더함: 플레이오프 만들기(buildPo2)·시상대(podium2)·안내 문구. poTeams 없으면 예전 그대로
- 테스트 먼저 FAIL 2(tourney 1 · tview 1) → tourney 85 · tview 66 · 나머지 그대로
- 운영 대회 편성은 이 배포 뒤 SQL로(실명이 있어 저장소 밖)
## 146. 대회 리뷰 — 경기가 다 끝나면 바로 (2026-12-17)
근거: 김형준 12/17 11:41 "대회 리뷰는 대회 경기 다 끝나면 바로 볼 수 있게 하고 싶은데 청백전 아이디어 참조해서 + 보다 개선" (12/14 '대회 전반·내 경기 요약·결과 발표 글'을 원함, 12/1엔 12/18 뒤로 미뤘던 것)
- 열리는 때: 스페셜 뺀 모든 경기 끝 + 조마다 최종 순위(플레이오프 끝, 동률 추첨 대기 포함). 플레이오프를 아직 안 만든 조가 있으면 안 열림
- 들어가는 곳: 뚱뚱배 탭줄 '리뷰' 탭, 뚱뚱배 홈 맨 위 '대회가 끝났어요' 배너(트로피 돼지), 앱 홈 상자는 예측 상자 → '뚱뚱배 리뷰' 상자
- 화면(머리만 금빛 밤, 나머지 다승왕 흰 카드): 머리(경기 수·점수 합·걸린 시간) → 내 대회(최종 순위·전적·득실·베스트 경기·아쉬운 경기·최다 연승·코트에 있던 시간) → 조별 시상대(코트 순서, 금·은·동) → 오늘의 상 → 숫자로 본 대회(평균 경기 시간·2점 차 이내 접전·첫~마지막 경기·코트별 경기 수) → '밴드에 올릴 결과 글 복사'
- 오늘의 상(청백전 '다승·득점' 대신, 고정 페어 대회에 맞게): 전승(2승 이상 무패) · 압도왕(2경기 이상, 득점÷(득점+실점), 25점 조·21점 조를 같이 비교하려고 득점 합이 아니라 비율) · 연승왕(끝난 시각 순, 3연승 이상) · 대승 · 명승부(점수 차 최소, 같으면 총점 큰 쪽) · 최장·스피드 경기(5분 미만은 결과만 넣은 경기로 보고 뺌) · 예측왕(다 맞힌 사람, 없으면 가장 많이 맞힌 사람)
- 결과 글: 조마다 🥇🥈🥉(전적·득실) + 상 + 📊 숫자 한 줄 — 클립보드(안 되면 textarea 복사)
- 순수 함수 tourney.js review·myReview, 화면 tourney_view.js viewReview·reviewText·reviewReady, TApp 리뷰 탭·t-review. 서버·DB 안 바꿈(t_live에 이미 있는 점수·시작/끝 시각만 씀)
- 테스트 먼저 FAIL(tourney 5 · tview 5 · tapp 1) → tourney 90 · tview 70 · tapp 36 · 나머지 그대로. 변이: 스페셜 조를 안 빼면 FAIL, 시상대(플레이오프) 확인을 빼면 FAIL(처음엔 안 잡혀서 '리그 다 끝 + 플레이오프 안 만듦' 경우 테스트를 더함)
- 실수(테스트에서 잡음): 시간을 문자열로만 보고 Date.parse → 앱은 tourney_app이 숫자(ms)로 바꿔 들고 있어 가짜 서버 화면에서 최장·스피드·걸린 시간이 통째로 빠짐 → 숫자 테스트 먼저 FAIL 확인 후 toMs로 둘 다 받음
- 가짜 서버(MOCK_SCENE=done 새로 — 63경기 다 끝, 점수·시간은 고정 규칙의 가짜, MOCK_PRED_CLOSED=1): 390·360px 가로 넘침 0, 복사 → 알림·클립보드 글 확인, 페이지 오류 0. 상 카드의 경기 이름이 좁은 2칸에서 중간에 끊겨 '점수 한 줄 + 가·나 vs 다·라'로 바꿈
- 남은 것: 리뷰는 뚱뚱배 탭이 보이는 동안(대회 다음 날까지)만 들어갈 수 있음 → 그 뒤엔 기록 탭으로 옮길 것. 한 점씩 기록(t_score_log)을 쓰는 역전승·최장 연속 득점은 서버 읽기 함수가 필요해서 이번엔 뺌

## 181. 운영 DB: t_staff_po 함수 · 3·4코트 도우미 한 명 operator (2026-12-18)
- 김형준이 Supabase SQL 편집기에서 Run(12:56): #180 마이그레이션 본문 그대로 + club_role p029 operator
- 결과: club_role 7줄(admin 2 · operator 5: p002·p017·p029·p031·p043), t_staff_po·t_staff_queue 함수 2개
- 도우미 진행 안내 영상 다시 만듦(가짜 이름으로 바꾼 진짜 대진 구조, 장면·카드 길이 20% 줄임 — 12:50 "화면 전환 20% 빠르게"): 담당 코트 칩, 준비 중, 태블릿 가운데 코트 바꾸기, 늦은 사람 → 먼저 하기, 맨 위로, 계단 플레이오프 추가. 127.5초(예전 133초, 장면은 늘었는데 짧아짐)

## 180. 도우미도 플레이오프 다음 경기 추가(t_staff_po) · 3·4코트 도우미 추가 (2026-12-18)
근거: 김형준 12:50 "어 그렇게 해(도우미도 추가)" + 코트별 진행 도우미 확정(1코트 닭갈비 · 2코트 랍스터 · 3·4코트 소갈비 두 명)
- 서버 t_staff_po(token, 대회, 붙일 경기, rev): 돼장·도우미(admin_session admin/operator). 플레이오프 조(league_po·ladder·q6)의 플레이오프 칸(sf·final·third·l1~l5·qf1·qf2·sf1·sf2), 그 조 팀 둘, 새 id, 시작 점수 0~15·목표 11~31만 받고 나머지 키는 버림. 기존 경기·다른 설정은 못 바꿈. t_live 잠금·rev 충돌·t_setup_ok
- 앱: 경기 진행 맨 위 '추가하고 저장'을 도우미에게도(remote.tStaffPo). 가짜 서버에도 같은 RPC
- SQL 테스트 supabase/tests/tourney_staff_po.sql 먼저 FAIL(함수 없음) → 16 ok. 변이: 플레이오프 조 확인 빼기 → FAIL 8. (역할 변이는 admin_session 역할이 admin·operator뿐이라 잡을 테스트가 없음 — 로그인 없음·만료로만 확인)
- 앱 테스트: tlive 82(도우미도 버튼, tStaffPo로 계단 1만·지금 rev) · deploy 95(schema·remote 확인)
- 진짜 대진 가짜 서버: 1코트 도우미(p043) 계정으로 리그 71 → 계단 4칸을 '추가하고 저장' 4번으로 끝까지
- 운영 DB: 함수 + 3·4코트 도우미 한 명(p029) operator는 SQL 편집기에서 김형준이 Run(#181 기록)
- 고침: #170·#177 기록에 실제 회원 이름이 들어가 있어서 '그 회원'·역할로 바꿈

## 179. 경기 진행 맨 위 '플레이오프 다음 경기 추가' + 실제 대진 전체 리허설 (2026-12-18)
근거: 김형준 11:28 "시간 있으니 판단해서 개선". 진짜 대진(1시드 맞바꿈 반영)으로 가짜 서버에서 리그 71경기 → 닭갈비 계단 4칸까지 끝까지 돌려 봄(/tmp/reh, 태블릿 열쇠로 시작·한 점씩·끝내기)
- 리허설에서 찾음: 계단식은 앞 칸이 끝날 때마다 돼장이 '대회 관리 → 대회 열기 → 7번 → 플레이오프 경기 추가 · 저장'을 해야 다음 칸이 생김(4번). 그동안 1코트가 놀고, 도우미 화면엔 아무 안내가 없음
- 경기 진행 맨 위: 추가할 플레이오프 경기가 있으면(buildPlayoff가 새 경기를 줄 때) '🏆 플레이오프 다음 경기를 추가해야 해요 · 닭갈비 계단 2 · A vs B'. 돼장은 '추가하고 저장'(대회 관리 7번과 같은 일 — 대회 판에 붙여 tSave, 지금 rev, 충돌이면 다시 읽고 안내), 도우미는 '돼장에게 대회 관리 → 플레이오프 경기 추가를 눌러 달라고' 안내
- 테스트 먼저 FAIL 1 → tlive 82. 변이: 알림 끄기 → FAIL 1
- 리허설 결과: 리그 25경기·71경기·계단 끝 세 시점에 회원(두 팀 아님)·도우미·돼장 모든 탭 + 빔에서 페이지 오류 0, 화면 글자에 undefined·NaN·'오류가 났어요' 없음. 계단 4칸은 새 버튼으로 4번 추가 → 끝까지 진행, 리뷰 헤드라인·시상대 나옴
- 리허설 가정: 경기 결과는 무작위, 시간은 실제가 아니라 리뷰의 '대회 시간'은 몇 분으로 나옴(실제 대회에선 실제 시각)

## 178. 태블릿 점수판 가운데 코트 바꾸기 · 시드별 예측 'N명 참여' 되살림 (2026-12-18)
근거: 김형준 11:33 "중간에 코트 바꾸니 태블릿에 코트 스위치 버튼도 있어야 돼 중앙에" · 11:31 "N명 참여는 넣어"(#176에서 뺀 것)
- 심판 점수판: 두 팀 칸 경계 한가운데 동그란 '⇄ 코트 바꾸기'(84px, 화면만 좌우 바꿈·서버 요청 없음 — 기존 t-l-swap). 아래 막대의 같은 버튼은 뺌
- 예측 탭 '시드별 예측' 머리에 'N명 참여' 다시
- 테스트 먼저 FAIL 2 → tlive 81 · tview 100. 변이: 가운데 버튼 빼기 → 1
- 진짜 대진 가짜 서버에서 태블릿 PIN → 2코트 → 점수판, 1024×768·844×390에서 가운데 버튼이 점수·−1 버튼과 안 겹침, 오류 0

## 177. 다음 경기를 못 하면(늦음) 같은 코트에서 먼저 할 경기를 한 번에 (2026-12-18)
근거: 김형준 10:41 "(두 조에 나오는 회원 한 명이) 2~30분 늦으니 고려해서" + 11:28 "시간 있으니 판단해서 개선" → 실제 대진에서 1코트 첫 경기(3-14)가 그 회원 경기. 늦음으로 표시하면 1코트 칸은 '다음 · 지섭 늦음'만 뜨고, 같은 코트 다음 경기를 하려면 순서 → 옮기기 → 맨 위로(2번 + 스크롤)를 찾아야 했음. 다른 코트 당겨오기(pullable)는 같은 코트를 안 봄
- tourney.js sameCourtNext: 그 코트 다음 경기를 못 하면(늦음·다른 코트에서 뛰는 중·도착 전) 같은 코트 순서에서 지금 바로 할 수 있는 첫 경기. 다음 경기를 할 수 있으면 null
- 경기 진행 빈 코트 칸: '이 코트에서 먼저 할 수 있는 경기 · ⤒ 먼저 하기'(t_staff_queue로 그 경기를 맨 위로 → 칸이 바로 '준비 중'). 같은 코트에 없을 때만 다른 코트 당겨오기
- 테스트 먼저 FAIL 2 → tourney 98 · tlive 81(12/14 당겨오기 테스트는 '같은 코트에 있으면 먼저 하기, 없으면 당겨오기'로 고침). 변이: 먼저 하기 칸 끄기 → tlive 2 / 다음 경기 가능 확인 빼기 → tourney 1
- 진짜 대진(1시드 맞바꿈 반영) 가짜 서버에서 도우미로 그 회원 늦음 → 1코트 칸에 '2번째 (두 팀) ⤒ 먼저 하기' → 누르니 준비 중, 다음 줄에 3-14 '(이름) 늦음'. 오류 0

## 176. 중복 정리(지우기만) — 외부 검토 2건 반영 (2026-12-18)
근거: 김형준 11:07 "겹치는 내용 검토(홈 밑 순위 제거, 홈·대진 겹침)" → 11:17 다른 AI 검토 2건 첨부. 두 검토 모두 '오늘은 지우기만, 탭 재구성(홈·코트/경기·순위·예측)은 대회 뒤'에 가까워서 그 범위만
- 대회 홈: 맨 아래 내 조 순위 뺌(내 순위는 내 팀 카드, 전체는 순위 탭. 참가자 아니면 조별 1위는 그대로) / '남은 내 경기' 머리의 'N/M경기 끝' 뺌(남은 수는 내 팀 카드) / '끝난 내 경기' 머리 '번호 = 몇 번째 경기'와 줄마다 조·번째 뺌
- 대진: '내 경기' 칸 뺌(홈 '남은 내 경기'와 같음). 이 조 다음 경기·리그 표·전체 순서는 그대로
- 순위: 팀 줄의 '지금 N코트 경기 중' 뺌
- 예측: '시드별 예측' 머리의 'N명 참여' 뺌(예측 칸 머리에 한 번)
- 앱 홈: 대회 상자가 뜨는 대회 날엔 행사 작은 카드(D-DAY)·다가오는 일정에서 그날을 뺌
- 안 한 것(대회 뒤): 탭 재구성·홈 실시간 옮기기·리그 표를 순위로·코트 카드 통합·조/팀 이름 표기 통일·색 정리·배너를 홈에만·17:30 전후 홈 순서. 홈 카드 '🏆 N명이 우리 팀 우승을 예측했어요'는 김형준 08:35 요청이라 둠(검토 1은 삭제 제안)
- 테스트 먼저 FAIL 1 → tview 100 · deploy 94. 대진 '내 경기'로 줄 모양을 보던 옛 테스트 4개는 홈 '남은 내 경기'로 옮김. 변이: 조 순위 되살리기 → 1 / 끝난 경기 설명 되살리기 → 1. 처음 고칠 때 줄 끝 주석이 문자열 이어 붙이기를 잘라 화면 파일이 안 읽혀 테스트 대부분 실패 → 주석 위치 고침
- 가짜 서버(리그 절반) 화면 확인, 오류 0

## 175. 내 경기 줄은 상대·상대 순위 크게 · 담당 칩은 코트 번호 · 준비 중 칸 팀 이름 크게 (2026-12-18)
근거: 김형준 10:41 "코트를 작게, 중요한 정보인 상대 누군지와 상대 현재 순위를 크게, 작은 글자 몇 번째는 지워(왼쪽에 있으니), 담당 닭갈비 말고 1코트·2코트·3·4코트로" · 10:42 "준비 중일 때 두 팀 이름을 오른쪽에 글자 키워서"
- 남은 내 경기·대진 '내 경기' 줄: 굵은 줄 = 'vs 상대'(+ 그 조 경기가 시작됐으면 상대 지금 순위 'N위'), 작은 줄 = 'N코트'(경기 중이면 '지금 N코트에서 경기 중'). 작은 줄의 'N번째' 뺌. '이 조 다음 경기' 작은 줄의 'N번째'도 뺌
- 경기 진행 담당: 제목 '담당 3·4코트', 칩 '1코트 · 2코트 · 3·4코트'(조 얼굴은 그대로)
- 준비 중 칸: 두 팀 이름 20px 굵게, 오른쪽 맞춤(경기 중 칸의 점수 자리)
- 테스트 먼저 FAIL 2 → tview 99 · tlive 80. 변이: 상대 순위 빼기 → 1 / 칩 조 이름으로 → 1 / 준비 중 크게 빼기 → 1
- 가짜 서버(리그 절반·시작 전) 화면 확인, 오류 0
- 함께 확인: 빔 박빙(15점 넘어 2점 차 이하 금색 테두리·불꽃, 20:20 빨강)은 12/8부터 있음(tlive 박빙 테스트)

## 174. 대회 리뷰 — 조마다 헤드라인 + 명장면 (2026-12-18)
근거: 김형준 10:10 "청백전 리뷰의 '랍스터 압도, 경기를 지배했다' 같은 게 재밌어 보임 — 사람들이 궁금해하고 흥미진진한 아이템으로, 디자인은 지금 있는 돼지·아이콘 활용"
- 리뷰 머리 바로 아래 '📰 오늘의 헤드라인': 조가 끝나면 조마다 기사 제목 한 줄 + 한 줄 설명 + 돼지 그림. 고르는 순서 = 전승(“{조} 전승 우승”, 트로피 돼지) → 플레이오프에서 리그 1위가 아닌 팀 우승(“{조} 대반전”, 트로피) → 득점 60% 이상(“{팀} 압도 · 득점 N% — {조}를 지배했다”, 환호) → 리그 1·2위 승수 같음(“{조}, 끝까지 몰랐다 · A와 B, 같은 N승 — 득실/승자승으로 갈렸다”, 고민) → 그 밖(“{팀}, {조} 정상”, 웃음). 예측판이 있으면 '🔮 우승 예측 N명이 맞힘' / 0명이면 '🔮 아무도 예상 못 한 우승'
- '오늘의 상' 칸 → '명장면': 최소 점수 차(“21:20, 한 점 차 혈투”), 대승(“25:5 대승 · 팀, 20점 차로 눌렀다”), 골든 포인트(동점에서 한 점으로 끝난 경기 수), 최다 연승(3연승 이상), 최장 경기(“17분 마라톤”), 예측왕. 전승·압도는 헤드라인으로 옮김. 밴드 글 복사(오늘의 상 목록)는 그대로
- 을/를·과/와는 이름 끝 글자 받침으로 고름
- 테스트 먼저 FAIL 4 → tview 98(옛 리뷰 순서 단언에 헤드라인·명장면 반영). 변이 8개(전승·반전·압도 기준·끝까지·예측 0명·골든 포인트·헤드라인 칸·아직 안 끝남) 모두 FAIL. '아직 안 끝남' 변이는 처음 sed가 안 먹어 다시 걸어 확인
- 가짜 서버(가짜 이름, 다 끝난 대회) 화면 확인: 처음엔 명장면 안 굵은 숫자·팀 이름이 줄마다 끊겨서(자식 선택자 없이 b·span 전부 block) 고침. 1·2위 동률 설명이 'A·B·C·D 같은 4승'으로 읽혀 'A와 B, 같은 4승'으로. 골든 포인트 설명의 '20:20'은 25점 조와 섞여서 뺌

## 173. 빔 — 실시간 점수 크게, 순위는 상위만, 예측 후보 3명 (2026-12-18)
근거: 외부 검토 7번(빔 예측 안내 길다) + 김형준 10:07 "순위 위에서 1·2·3위만 보여 주고 실시간 점수를 크게, 예측도 상위 몇 명만" → 10:10 "어"
- 순위: 리그 조(랍스터 2바퀴·소갈비 1바퀴, 1위가 우승)는 3위까지, 3위 동률이면 같이. 계단식(닭갈비, 6팀 중 5팀 플레이오프)은 플레이오프 가는 팀까지 + 머리 줄 '상위 N팀 플레이오프'. 아래 '외 N팀'. 자기 팀 순위는 각자 폰 홈에서
- 예측: 리그 절반 전 안내를 '리그 절반 끝나면 공개' 한 줄로, 유력 후보 5명 → 3명(전부 맞힐 수 있는 사람 수는 전체)
- 아래 줄은 내용만큼만, 남는 높이는 코트 칸으로: 점수 6vw → 7.2vw, 이름 2.2vw → 2.4vw, 순위 딱지 1.2vw → 1.4vw. 처음 8.4vw·2.6vw로 키웠더니 두 자리 점수에서 세 글자 이름이 '정…'으로 잘려서(가짜 서버 1920 화면) 줄임. 모든 점수를 20으로 바꿔 1920×1080·1366×768·1024×768에서 이름 잘림 0, 화면 넘침 0 확인
- 테스트 먼저 FAIL 3 → tlive 79(옛 '시드마다 5팀' 단언은 3위 안으로 고침). 변이: 자르기 빼기 → FAIL 2 / 계단식도 3팀 → 1 / 예측 5명 → 1 / 동률 무시 → 처음엔 통과(픽스처에 3위 동률이 없었음) → 동률 픽스처로 다시 써서 FAIL 1

## 172. 구성이 바뀐 1시드 두 팀을 고른 예측자에게 안내 (2026-12-18)
근거: 김형준 09:54 "영재 팀 선택 → 영재 팀으로, 다른 팀 선택 → 기존 다른 팀으로 저장해 두고, 팀이 바뀌었으니 그 팀 예측하던 사람은 바꾸고 싶으면 바꾸라고"
- 저장된 예측은 손대지 않음: 예측은 팀 id(1t1·1t4)로 저장되고 #169 맞바꿈은 팀 id를 그대로 두고 사람만 바꿨으니, 이미 요청대로(1t1을 고른 사람 → 지금 1t1, 1t4 → 지금 1t4)
- 마감(17:30) 전, 이 대회에서 구성이 바뀐 팀(TEAM_CHANGED: ddb20261218 → 1t1·1t4)을 고른 사람에게만: 예측 칸 맨 위 '🔄 내가 고른 (팀) 팀 구성이 바뀌었어요. 그대로 둬도 되고, 바꾸려면 아래 바꾸기', 대회 홈·앱 홈 예측 상자 줄 '🔄 고른 팀 구성이 바뀌었어요 · 확인하기'. 다른 팀을 고른 사람·마감 뒤엔 없음
- 테스트 먼저 FAIL 1 → tview 94. 변이: 고른 팀 거르기 빼기 → FAIL 2 / 예측 칸 안내 빼기 → 1 / 상자 줄 빼기 → 1 / 마감 확인 빼기 → 처음엔 통과(예측 칸은 마감 뒤 다른 화면이라) → 홈 상자도 보게 고쳐 FAIL 1
- 가짜 서버(가짜 이름)에서 화면 확인, 오류 0

## 171. 외부 검토 반영 + 늦음만 · 회원 늦어요 17:40 전 · 18:00 뒤 늦은 사람 칸 맨 아래 (2026-12-18)
근거: 김형준 09:38 다른 AI 검토 결과를 붙여 "피드백 적절한 거 같은데 꼼꼼하게 검토하고 진행", "못 옴은 필요 없고 늦음만, 늦음은 17:40 전에는 이용자도 쉽게, 18:00 이후엔 늦은 사람이 다 없으면 최하단"
- 늦음만: 도우미 '+ 추가' → 이름을 한 번 누르면 늦음(늦음/못 옴 고르는 단계 없앰, 3번 → 2번). 칸 제목 '늦은 사람'. 추가 목록은 여러 명 연달아 누르게 열어 둠. 예전에 저장된 '못 옴'도 늦음처럼 보임
- 회원 늦어요: 대회 날 17:40 전에만 대회 홈 맨 위와 앱 홈 뚱뚱배 상자 바로 밑에 '🕖 늦어요'. 늦음으로 표시돼 있으면 시간과 상관없이 '× 도착했어요'. 설명 문구 뺌
- 경기 진행: 18:00 뒤 늦은 사람이 0명이면 늦은 사람 칸을 맨 아래로(그 전이거나 1명 이상이면 코트 칸 바로 아래)
- 검토 반영 1 — 예상 시각 전부 뺌: 대회 홈 내 팀 카드(약 N분·N시쯤), 남은 내 경기·대진 '내 경기'·'이 조 다음 경기' 줄 왼쪽(N시쯤), 내 경기 카드(N시쯤 예상). 대회 시작 전엔 그 코트 'N번째', 시작 뒤엔 '다음'·'N경기 뒤'. '앞 경기가 빨리 끝나면 당겨져요' 문구 뺌
- 검토 반영 2 — 대회 홈: 내 팀 카드 안에서 다음 경기를 전적보다 위로. '내 뚱뚱배 경기' 카드는 홈에선 큰 다음 경기 칸 없이 '남은 내 경기' 목록만(다음 경기 반복 제거). 순서는 내 팀 → 예측 → 실시간 → 남은 내 경기(실시간이 내 경기 위 — 12/2 결정 유지)
- 검토 반영 3 — 늦은 사람 칸도 담당 조만(담당 조를 고르면 그 조 사람만, 전체 코트면 모두)
- 검토 반영 4 — 순서 옮기기에 '⤒ 맨 위로'(시작·끝난 경기 바로 다음으로 한 번에). 서버 함수는 그대로(순서 전체를 보냄)
- 검토에서 안 한 것: 늦음 표시된 경기면 태블릿 '이 경기 시작' 막기(늦음이 안 지워진 채 도착하면 시작을 못 함 — 서버는 같은 사람이 다른 코트에서 뛰는 경우만 막음, 그게 맞다고 봄) / 대진 탭 코트별 재구성·연결 상태 표시·점수 수정 이력 화면·빔 문구 정리는 대회 뒤. 검토의 '전송 실패 시 점수가 사라진다'는 실제로는 큐를 비우고 서버 점수를 다시 읽어 화면=서버로 돌아감(오류 안내도 뜸) — 다만 안내가 잠깐이라 대회 뒤 연결 표시는 해 볼 만함
- 테스트 먼저 FAIL(tlive 3+1 · tview 8 · tourney 1) → tview 93 · tlive 77 · tourney 97 · tapp 37 · deploy 93 · logic 162 · tadmin 54. 옛 단언(쯤·곧 시작·못 옴·추가 고르기)은 새 기준으로 고침. 시각에 따라 바뀌는 늦어요 테스트는 Date.now를 고정
- 변이: 17:40 끊기 빼기 → tview 1 / 홈 맨 위 늦어요 빼기 → 2 / 앱 홈 늦어요 빼기 → 1 / 시작 전 판단 끄기 → 6 / 18:00 맨 아래 끄기 → tlive 1 / 담당 조 거르기 빼기 → tlive 1 / 홈 다음 경기 중복 되살리기 → tview 3 / 맨 위로 위치 계산 망가뜨리기 → tourney 1 / 맨 위로 버튼 처리 빼기 → tlive 1
- 가짜 서버(가짜 이름, 대회 날 아침) 화면 확인, 페이지 오류 0. 게스트 참가자(회원 아님)는 늦음 서버 저장이 회원 기준이라 추가 목록에 없음(기존과 같음)

## 170. 뚱뚱배 탭줄에 '예측' 탭 (2026-12-18)
근거: 김형준 09:19 "예측 순위 탭 넣었지? 하단 탭 말고 뚱뚱배의 홈·대진 같은 탭에다가"
- 뚱뚱배 탭줄: 홈 · 대진 · 순위 · **예측** (· 경기 진행). 예측 탭 = 우승 예측 고르기 + 시드별 예측 수 + 예측 순위(마감 뒤). 홈 예측 상자·앱 홈 예측 상자도 이 탭으로
- 12/16 '예측 상자로 들어가면 탭줄 없이 예측만' 화면은 없앰
- 테스트 먼저 FAIL 1 → tview 90, tapp 37(탭 목록 단언 3곳에 pred 추가). 변이: 예측 탭 빼기 → tview FAIL 1 · tapp FAIL 1
- 도우미 화면(탭 5개) 390px에서 한 줄에 들어감 확인, 페이지 오류 0
- 함께 정함(09:19): 하단 '홈'→'내 정보' 이름 바꾸기·실시간 옮기기는 보류. 닭갈비 한 팀의 −3 핸디캡은 플레이오프에 적용 안 함(지금 코드 그대로, 리그만)

## 169. 운영 DB: 1시드 두 팀 한 명씩 맞바꿈 · 도우미 순서 옮기기 함수 · MC 3명 진행 도우미 (2026-12-18)
근거: 김형준 12/18 08:15 1시드 팀 구성 변경 요청 · 12/17 22:16 "도우미들 권한 주고"
- 1번(김형준이 Supabase SQL 편집기에서 Run, 09:04): 1t1·1t4에서 참가자 한 명씩 맞바꿈(e2↔e8). 지금 구성이 예상과 다르면 멈추는 검사, t_setup_ok 통과. 결과 rev 3→4, 1t1 ["e1","e8"], 1t4 ["e7","e2"], 경기 71 그대로, 예측 25건 유지. 공개 API로 다시 읽어 같은 값 확인
- 2번(09:07): t_staff_queue 함수(#84 마이그레이션과 같은 본문, 줄 단위 비교로 확인) + 시드별 MC 3명(p002·p017·p043) operator. 결과 club_role 6줄(admin 2 · operator 4), 함수 1개
- 함수가 실제 호출로 막히는지(가짜 토큰 → unauthorized)는 운영 DB 호출이라 이번에 안 해 봄 — 도우미가 처음 ▲▼를 누를 때 확인

## 168. 경기 진행 탭 이름은 성 빼고 (2026-12-18)
근거: 김형준 08:58 "경기 진행 탭에서는 전부 성 빼고 이름으로 바꿔"
- 경기 진행 탭을 그리는 동안만 세 글자 이상 이름의 첫 글자를 뺌(회원·게스트 모두): 코트 칸 팀 이름, 심판, 다음 경기, 코트 순서, 지금 못 하는 사람·추가 목록, 지금 못 함 이유. 점수판·빔·태블릿 등 다른 화면은 그대로
- 진짜 명단에서 이름만 남겼을 때 다른 두 사람이 같아지는 경우 없음(확인)
- 테스트 먼저 FAIL 1 → tlive 75(성 포함 이름을 기대하던 옛 단언 5개는 이름만으로 고침). 처음엔 게스트(회원 아닌 참가자) 이름이 빠져 화면에서 발견 → 게스트도 줄이고 테스트 추가. 변이: 끄기 → FAIL 4 / 다른 화면으로 새기(try-finally 빼기) → FAIL 7 / 게스트 빼기 → FAIL 1
- 진짜 설정 가짜 서버 화면 확인, 페이지 오류 0

## 167. 경기 진행 — 바로 할 경기가 안 시작됐으면 경기 중 칸 모양 + 준비 중 (2026-12-18)
근거: 김형준 08:56 "사람 대기 중 말고 바로 경기해야 되는데 난타 등으로 경기 안 하고 있으면 '다음'으로 표시하지 말고 경기 중일 때와 똑같이, 점수만 띄우지 말고"
- 빈 코트인데 그 코트 다음 경기를 지금 바로 할 수 있으면(늦은 사람 없음): 점선 칸 대신 경기 중 칸 모양(조 색 띠·얼굴·N번째·팀 이름 크게·심판 줄) + 빨간 '준비 중', 점수 칸 없음. 아래 '다음'은 그다음 경기(심판 추천도 준비 중 경기를 뛰는 셈 치고)
- 늦은 사람이 있어 못 하는 경기는 예전대로 점선 칸 '다음 · 지금 못 함' + 다른 코트 경기 당겨오기
- 테스트 먼저 FAIL 1 → tlive 74. 다음 줄 심판 추천이 실제 진행 상태로 셈해 2t1(준비 중 경기에 뛰는 팀)을 추천 → 기존 테스트가 잡아서 가상 진행 상태로 셈. 변이: 준비 중 칸 끄기 → FAIL 1 / 다음 줄을 같은 경기로 → FAIL 1 / 점수 0:0 넣기 → FAIL 1
- 진짜 설정 가짜 서버(대회 날, 도우미) 화면 확인, 페이지 오류 0

## 166. 앱 홈 뚱뚱배 상자 — 시작 전엔 'N코트 · M번째 경기' (2026-12-18)
근거: 김형준 08:48 "다음 경기 제거, 2경기 뒤 말고 경기 시작 전이니 그냥 몇 번째 경기로, 몇 시쯤 진행되는지도 빼버려"
- '내 다음 경기 ·' 글자와 '18:00쯤' 시각 뺌
- 대회에서 아직 아무 경기도 시작 안 했으면 '2코트 · 3번째 경기 · vs 민근·철민'. 한 경기라도 시작·끝났으면 '2코트 · 2경기 뒤'(곧 내 차례), 내가 뛰는 중이면 '지금 3코트에서 경기 중'
- 테스트 먼저 FAIL 2 → tview 90. 처음 구현에서 끝난 경기 상태를 'finished'로 씀(실제는 'done') → 시작 뒤 테스트가 잡아서 고침. 변이: 시작 전 판단 끄기 → FAIL 1 / 항상 시작 전 → FAIL 1 / 번째 1 빼기 → FAIL 1
- 진짜 설정 가짜 서버(대회 날 아침, 돼장 계정)로 화면 확인, 페이지 오류 0

## 165. 경기 진행 정리 — 준비 중 · 담당 코트만 · 칩 코트순 · 문구 줄임 (2026-12-18)
근거: 김형준 08:42 "바로 시작 없애고 심판이 태블릿에서 시작 안 했으면 준비 중 빨간색, 담당 눌렀을 때 자기 코트만, 다음 줄에서 조 이름 제거, 탭 코트순, 전체랑 각 조 위아래 바꿔" · 08:43 "문구는 불필요하게 긴 것 삭제하거나 간단하게"
- 빈 코트 칸: '바로 시작' 버튼 뺌. 다음 경기가 있으면 코트 번호 옆 빨간 '준비 중'(심판이 태블릿에서 시작하면 사라짐), 없으면 '비어 있음'. 다른 코트 경기 당겨오기의 '이 코트에서 시작'은 그대로
- 담당 조를 고르면 그 조 코트 칸만 보임(전에는 담당 코트를 위로 올리고 나머지도 보였음)
- 코트 칸 '다음' 줄에서 조 이름 뺌(얼굴로 구분)
- 담당 칩: '전체 코트'를 윗줄, 조 칩을 아랫줄에 코트 번호 순(지금 닭갈비 1 · 랍스터 2 · 소갈비 3·4)
- 문구 줄임: '남은 경기 · 위에서부터'→'남은 경기', '다른 코트로 보내기 (그 코트 다음 경기로)'→'다른 코트 다음 경기로', 당겨오기 설명 뺌, '모두 있어요. 늦거나 …'→'모두 있어요', 내 경기 목록 시각 설명→'앞 경기가 빨리 끝나면 당겨져요', 늦어요 설명→'도착하면 × 로 지워요', '코트 순서대로' 뺌
- 테스트 먼저 FAIL 3 → tlive 74. 전체 보기를 전제한 옛 테스트 3개는 대회에 안 뛰는 도우미(전체)로 바꿈. 변이: 담당 코트만 거르기 빼기 → FAIL 1 / 다음 줄에 조 이름 되살리기 → 처음엔 통과(조 이름 패턴이 '시드'라 픽스처 이름과 안 맞음) → '다음 N번째'만 허용하게 다시 써서 FAIL 1
- 진짜 설정 가짜 서버(대회 날, 1시드 MC 도우미)로 화면 확인, 페이지 오류 0

## 164. 우승 예측 집계 — 시드별 · 예측 순위 · 내 팀 예측 수 (2026-12-18)
근거: 김형준 08:35 "내 팀을 몇 명이 예측했나, 다승왕처럼 예측 순위 전체, 시드별"
- 우승 예측 화면 아래 '시드별 예측': 조마다 팀별로 몇 명이 골랐는지(많은 순, 막대, 내가 고른 팀 테두리). 서버가 마감 전에도 주는 팀별 수(t_pred_board counts)라 마감 전에도 보임
- '예측 순위'(마감 뒤에만 — 누가 뭘 골랐는지는 마감 뒤 공개): predRanks 순(지금 1위 맞힌 수 → 고른 팀 순위 합), 이름 · 고른 세 팀(성 빼고) 지금 순위 · ★맞힌 수, 내 줄 금색 테두리
- 대회 홈 내 팀 카드 아래 '🏆 N명이 우리 팀 우승을 예측했어요'(0명이면 없음)
- 테스트 먼저 FAIL 3 → tview 90. 변이: 많은 순 정렬 빼기 → FAIL 1 / 마감 전에도 순위 → FAIL 1 / 내 팀 예측 수 빼기 → FAIL 1. 처음 쓴 정렬·마감 전 테스트는 데이터가 이미 그 순서·목록 없음이라 변이를 못 잡아서 다시 씀
- 가짜 서버(가짜 이름, 리그 절반, 예측 마감) 확인, 페이지 오류 0

## 163. 내 팀 카드 정리 · 앱 홈 상자에 상대 · 코트 순서 이름만 (2026-12-18)
근거: 김형준 08:35 "상대 그러면 간단히 형준·진호 / 내 팀 랍스터 문구 필요없 색깔 너무 컬러풀한데 색 좀 줄여 주고 형광펜은 없어도 됨 한 경기 15분 예상도 지우고 / 경기 진행 몇 번째 필요없고 이름만 표시하고 글자 좀 크게"
- 앱 홈 뚱뚱배 상자: '내 다음 경기 · 2코트 · 2경기 뒤 · 18:00쯤 · vs 민근·철민'(상대는 성 빼고, 이름이 줄 중간에서 안 끊기게)
- 대회 홈 내 팀 카드: '내 팀 · 조' 글자 뺌, 숫자 칸·다음 경기 칸을 무채색으로, 팀 이름 남색, 내 이름 형광펜 뺌(밑줄만), '한 경기 평균 N분 기준 예상' 뺌
- 고침: 내 팀 카드 다음 경기 시각이 대회 시작 전에도 '지금부터'로 세어 '08:58쯤'처럼 나오던 것 → 17:30부터(#76에서 내 경기 목록만 고치고 이 칸은 빠뜨림, wrong-answers 49)
- 경기 진행 코트 순서: 작은 'N번째' 빼고 팀 이름만 16px 굵게
- 테스트 먼저 FAIL 3(tview 2 · tlive 1) → tview 87 · tlive 73 · tapp 37 · tourney 96 · deploy 93 · logic 162 · tadmin 54. 예전 테스트 2개는 일부러 뺀 것('내 팀' 글자 · 평균 문구)에 맞춰 고침
- 변이: 상대 빼기 → FAIL 1 / 시작 전 17:30 기준 빼기 → FAIL 1(처음 테스트는 첫 경기가 '곧 내 차례'인 사람이라 시각이 안 나와 못 잡아서, 첫 경기가 뒤쪽인 사람으로 다시 씀)
- 가짜 서버(운영과 같은 대진, 대회 날짜 고정) 390px 확인, 페이지 오류 0

## 162. 이 조 다음 경기 — 코트 하나인 조는 제목 옆에 코트 (2026-12-18)
근거: 김형준 08:15 (1시드 대진 탭 캡처) "2코트 반복 제거 이 조 다음경기 옆에 붙여"
- 코트 하나인 조(1시드 2코트 · 3시드 1코트): 제목 '이 조 다음 경기 [2코트]', 줄은 '곧 시작 · 1경기 뒤 · 2경기 뒤'만. 두 코트 조(2시드)나 다른 코트로 옮긴 경기가 섞이면 예전처럼 줄마다 코트
- 테스트 먼저 FAIL 1 → tview 85, 변이(한 코트 판정 끄기) → FAIL 1
- 가짜 서버(운영과 같은 대진) 1시드 화면 확인, 페이지 오류 0

## 161. 고침: 한 팀 회원에게 '내 다른 경기와 겹칠 수 있어요'가 뜨던 것 (2026-12-17)
- 원인: #76에서 같은 팀 제외 조건을 빼면서 '경기 중이면 무조건 겹침'이 같은 팀에도 걸림 (wrong-answers 48)
- 고친 것: 같은 팀이면 지금 경기 ↔ 다음 경기는 겹침 아님, 예상 시각 비교만
- 테스트 먼저 FAIL 1 → tview 84. 두 팀(한 팀 경기 중 + 다른 팀 첫 경기 곧)은 그대로 겹침
- 영상용 가짜 서버 화면에서 발견

## 160. 내 정보 → 다승왕 안쪽 탭, 하단 탭 3칸 (2026-12-17)
근거: 김형준 22:34 "내정보 => 다승왕 탭에 넣어" → 고른 답 "하단 탭에서 내 정보 빼기(내 정보 내용은 다승왕 탭 안으로, 뚱뚱배 경기 카드는 뚱뚱배 홈에만)"
- 하단 탭: 홈 · 다승왕 · 뚱뚱배(평소엔 기록) 세 칸. 다승왕 안쪽 탭에 '내 정보'(이번 주 · 순위 · 예측 · 내 기록 · 내 정보 · 관리). 홈 오른쪽 위 내 이름을 눌러도 그대로 열림
- '내 뚱뚱배 경기' 카드(남은 경기 코트·몇 경기 뒤·약 몇 시·늦어요)는 내 정보에서 빼고 뚱뚱배 대회 홈 실시간 아래로(뚱뚱배 열기 버튼 없이). 대회 홈 '내 경기'는 '끝난 내 경기'(결과)만, 늦어요는 이 카드에만
- 대진 탭 안내 '나머지 N경기는 대회 홈에서'
- 일부러 바뀐 것에 맞춰 예전 테스트 6개 고침(하단 탭 모양 · 다승왕 안쪽 탭 · 대회 홈 순서 · 두 팀 목록 · 대진 안내 글 · 카드 위치)
- 테스트: tview 83 · tlive 72 · tapp 37 · tourney 96 · deploy 93 · logic 162 · tadmin 54
- 변이: 하단 탭에 내 정보 다시 → FAIL 2
- 가짜 서버(운영과 같은 대진, 2시드 참가자) 360px: 하단 3칸, 다승왕 > 내 정보, 대회 홈 '내 뚱뚱배 경기' 확인, 페이지 오류 0

## 159. 도우미 맞춤 — 담당 조 먼저 · 순서 바꾸기 · 다른 코트로 보내기 (2026-12-17)
근거: 김형준 22:16 "각 도우미(1시드 2시드 3시드) 맞춤형 생각해서 진행해 그리고 도우미들 권한 주고 아까 기재되었던 도우미" + 17:55 "대진 순서 변경이나 코트 다른 코트로 보내는건?"
- 경기 진행 탭 위 '🎙 담당 ○○ · N코트' + 조 칩(전체 포함). 기본 담당 = 도우미가 뛰는 조(staffFocus), 참가자 아니면 전체. 담당 코트 칸이 먼저, 코트 순서는 담당 코트만
- 코트 순서 줄마다 '옮기기' → ▲ 위로 / ▼ 아래로 / N코트로(그 코트 다음 경기로, 시작·끝난 경기 뒤 첫 자리). 시작한 경기엔 버튼 없음
- 서버(새 함수, migrations_2026-12-17_staff_queue.sql): t_staff_queue(도우미·돼장 토큰, 대회, 코트, 순서, 보낸 경기, rev). setup.order[코트] 저장, 보낸 경기는 matches[].court + 다른 코트 순서에서 뺌, rev +1 → 태블릿·빔이 대회를 다시 읽음. rev가 다르면 conflict
- courtQueue·예상 시각: 경기에 court가 있으면 그 코트(한 코트 조도). 운영 대진(rev 3)으로 1~4코트 순서가 전과 같은지 확인함
- 운영 DB: 함수 + 시드별 MC 3명 진행 도우미 권한은 12/18 김형준이 Chrome을 열면 SQL 에디터에 넣기로 함(12/17 22:22 "그 작업은 내일"). 그 전엔 옮기기를 누르면 '서버 준비 전' 안내
- 테스트 먼저: SQL 16줄(함수 없음 FAIL → 16 ok), FAIL 5(tourney 3 · tlive 2) → tourney 96 · tlive 72 · tview 83 · tapp 37 · tadmin 54 · deploy 93 · logic 162. 예전 테스트 2개는 일부러 바뀐 것(참가자 도우미는 담당 코트만 · 줄 끝 '옮기기' 버튼)에 맞춰 고침
- 변이: 담당 무시 → FAIL 1 / 바꾼 뒤 다시 읽기 빠짐 → FAIL 1 / rev 빠짐 → FAIL 1 / 보낸 경기를 맨 뒤로 → FAIL 2
- 가짜 서버(운영과 같은 대진, 2시드 참가자를 도우미로): 담당 소갈비 · 3·4코트, 위로 → 순서 바뀜, 4코트로 → '4코트 다음 경기로 보냈어요', 페이지 오류 0

## 158. 우승 예측 상자 — 내가 고른 팀 지금 순위 · 경기 중 코트 (2026-12-17)
근거: 김형준 22:21 "내 예측 각 몇 등인지(빔프처럼 우승 예측탭에 상자로 이름 작게 1등처럼 3개로), 내 예측경기가 어디서 진행중인지"
- 대회 홈 '🏆 우승 예측' 상자: 예측을 냈으면 조마다 작은 상자 3개 — 조 얼굴 · 두 사람 이름(성 빼고) · 지금 조 순위(N위, 경기 전이면 '경기 전') · 그 팀이 뛰는 중이면 '● N코트 경기 중'. 1위면 조 색으로 채움. 안 냈으면 예전 그대로
- 마감 뒤 예측 화면의 조별 줄에도 '● N코트 경기 중'
- 가짜 서버: MOCK_TDATE를 12/14 대진 장면에도 적용(대회 날짜 고정 — 저녁에 예측 마감 전 화면 확인용)
- 테스트 먼저 FAIL 1(tview) → tview 83 · tlive 70 · tapp 37 · tourney 93 · deploy 93 · logic 162 · tadmin 54
- 변이: 경기 중 빼기 → FAIL 1 / 순위 빼기 → FAIL 1 / 마감 뒤 줄 경기 중 빼기 → FAIL 1
- 가짜 서버(12/14 대진 모양, 가짜 이름, 리그 절반 진행): 상자 3개에 'N위 · N코트 경기 중' 확인, 페이지 오류 0

## 157. 늦음 — 본인도 누르고, 도착하면 × (2026-12-17)
근거: 김형준 22:14 "늦음 몇 시 도착 예정인지 개인이 선택할 수 있게" → 22:22 "그냥 늦음을 도우미와 각 개인이 누를 수 있게 하고 도착하면 x표로 제거 진행하자"
- 처음엔 도착 시각 고르기 + 새 서버 함수(t_member_arrive)로 만들었다가, 22:22 말대로 '그냥 늦음'으로 바꿈 → 새 서버 함수·운영 DB 변경 없음(있던 set_availability 그대로: 대회 날·참가자 본인)
- 본인: 대회 날 내 정보 '내 뚱뚱배 경기' 카드와 대회 홈 내 팀 카드에 '🕖 늦어요' → 누르면 '늦음으로 표시했어요 · × 도착했어요'(누르면 지움). 돼장이 '못 옴'이면 못 바꿈. 대회 전날엔 버튼 없음(서버가 당일만 받음)
- 도우미 '지금 못 하는 사람': 늦음 15분·30분 빼고 늦음 · 못 옴만. 도착하면 이름 옆 ×(있던 것)
- tview 테스트 틀이 async 테스트를 기다리지 않고 통과로 세던 것을 고침(차례로 기다림)
- 테스트: 새 테스트 2개 + 고친 1개 → tview 82 · tlive 70 · tapp 37 · tourney 93 · deploy 93 · logic 162 · tadmin 54
- 변이: 늦음 칸 없음 → FAIL 1 / 전날에도 보임 → FAIL 1 / 누른 뒤 다시 읽기 빠짐 → FAIL 1 / 도우미 15분 다시 → FAIL 1
- 가짜 서버(운영과 같은 대진, 2시드 참가자): 늦어요 → '늦음으로 표시했어요 · × 도착했어요' 확인, 페이지 오류 0

## 156. 대진 탭 더 간단하게 — 이 조 다음 경기, 표·순서는 누구에게나 접음 (2026-12-17)
근거: 김형준 17:58 "대진 좀 편의성 패치좀 하라니깐" → 고른 답 "대진 탭이 아직 예전 화면 · 더 간단하게"
- 원인: #76은 '내 조'를 볼 때만 리그 표·전체 순서를 접었음. 운영 대진에 참가자가 아닌 회원(돼장 쪽 운영진 등)은 예전처럼 다 펼쳐져 보였음(서비스 워커는 네트워크 먼저라 캐시 문제 아님)
- 순수 함수 groupNext(setup, live, gid, now, n): 그 조 진행 중 경기 + 기다리는 경기 n개(코트·앞에 남은 수·예상 시각). myQueue와 같은 계산을 etaOf로 묶음
- 대진 탭: 조 칩 → (내 조면) 내 경기 3개까지 + '나머지 N경기는 내 정보 탭에서' → '이 조 다음 경기'(지금 경기 + 다음 3개, 내 팀 경기는 테두리, 첫 경기는 '곧 시작') → 팀 목록 → 리그 표(접힘) → 전체 경기 순서(접힘)
- 접힌 줄 글자 사이 띄어쓰기 깨짐(전체 경기 순서20경기) 고침
- 테스트 먼저 FAIL 2(tourney 1 · tview 1) → tourney 93 · tview 80 · tapp 37 · tlive 70 · deploy 93
- 변이: groupNext n개 자르기 빼기 → FAIL 1 / 리그 표 open → FAIL 2 / '곧 시작' 바꾸기 빼기 → FAIL 1 / 내 경기 3개 자르기 빼기 → FAIL 1. 처음 쓴 '곧 시작'·'3개까지' 테스트는 변이를 못 잡아서(조건이 안 맞는 데이터) 시작 전·4경기 팀 데이터로 다시 씀
- 가짜 서버(운영과 같은 대진): 참가자 아닌 회원·2시드 참가자로 390px 확인, 페이지 오류 0

## 155. 뚱뚱배 '지금 못 하는 사람'에서 레슨 뺌 (2026-12-17)
근거: 김형준 17:55 "레슨은 필요없음"
- 경기 진행 탭 '+ 추가' → 이름 → 늦음 15분 · 늦음 30분 · 늦음 · 못 옴 (레슨 버튼 없음). 안내 글 '늦거나 못 오는 사람은 + 추가'
- 다승왕 '지금 못 하는 사람'(레슨 있음)은 그대로. 예전에 저장된 'away' 상태는 화면에 '레슨'으로만 보임
- 테스트 먼저 FAIL 1(tlive) → tlive 70 · tview 79 · tapp 37 · tourney 92 · deploy 93 · logic 162 · tadmin 54

## 154. 운영 대회 시작 전 상태로 되돌림 (2026-12-17)
근거: 김형준 17:10 "엉"(테스트로 'live'가 된 대회를 시작 전으로) → 17:32 "완료함"(본인이 SQL 에디터에서 Run)
- SQL(저장소 밖): 이 대회의 t_live·t_score_log 삭제, status 'live' → 'published'. 대진·우승 예측·태블릿 PIN/세션은 그대로. 대회 날 17:00(KST) 이후엔 예외로 멈춤
- 미리 확인(로컬 Postgres, 가짜 데이터, rollback): 경기 상태 1·점수 기록 1 삭제, 예측 1 남음, status published / 시각 조건을 과거로 바꾼 사본은 too_late_real_matches로 멈춤
- 운영 확인(공개 REST, publishable 키로 읽기): status published · rev 3 · matches 71 · t_live 0행. 라이브 빔(#tv) 1~4코트 모두 '쉬는 중 · 다음 1번째 경기' 표시

## 153. 로그인 화면 빔프로젝터 버튼 · 뚱뚱배 홈 대회 정보 카드 뺌 (2026-12-17)
근거: 김형준 16:59 (대회 정보 카드 캡처) "이거는 필요 없고 로그인에서 빔프 들어갈 수 있게 빔프 버튼 만들어"
- 로그인 첫 화면(조 고르기) 아래: '📽️ 빔프로젝터'(#tv) · '🏸 심판 태블릿'(#tablet) 버튼 두 개 나란히. 예전 '대회 심판 태블릿으로 들어가기' 밑줄 글 링크를 대신함
- 뚱뚱배 홈 맨 아래 '대회 정보'(날짜·시작·장소·조·코트) 카드와 CSS를 뺌. 예전 테스트의 '17:30'·'장소' 확인 두 줄은 일부러 뺀 것이라 지움(일시·장소는 앱 홈 바로 가기 상자에 있음)
- 테스트 먼저 FAIL 2(tview 1 · deploy 1) → tview 79 · deploy 93 · tapp 37 · tourney 92 · logic 162
- 변이: 빔프로젝터 버튼 빼기 → FAIL 1
- 가짜 서버 390px: 로그인 화면에 버튼 둘, 빔프로젝터 누르면 #tv 빔 화면이 열림(로그인 없이), 페이지 오류 0

## 152. 홈 다승왕 상자 잠시 내림 — 토요일까지 뚱뚱배가 메인 (2026-12-17)
근거: 김형준 16:54 "홈의 다승왕 상자는 잠시 내리고 토요일까진 다승왕을 메인 상자로 진행하자" — '다승왕을 메인'은 '뚱뚱배를 메인'의 오타로 읽음(답장에 적음)
- club.js dswPaused(today): 2026-12-17 ~ 12-19(토) 참. 그동안 앱 홈에서 다승왕 큰 상자·작은 상자·'진행 중' 제목을 뺌 → 뚱뚱배 바로 가기 상자 + 예측 상자가 맨 위. 12/20(일)부터 저절로 다시 나옴(코드 다시 안 고쳐도 됨)
- 하단 다승왕 탭은 그대로
- 테스트 먼저 FAIL 2(logic 1 · deploy 1) → logic 162 · deploy 92 · tview 78 · tapp 37 · tourney 92
- 변이: 큰 상자 조건 빼기 → FAIL 1 / 토요일 빼기(<) → FAIL 1
- 가짜 서버 앱 홈 390px: 다승왕 상자 없음, 뚱뚱배 상자 맨 위, 페이지 오류 0
- 김형준 16:54 "내가 머지하지 말라고 안 하면 그냥 너가 수정하고 바로 배포해" → 물어보지 않고 머지·배포

## 151. 내 경기 일정 한눈에 — 내 정보 카드 · 대진 탭 접기 (2026-12-17)
근거: 김형준 15:15 "대진 저렇게 전체로 나와 있는 거 보기 힘들어, 내 정보에서 내가 몇 번째고 몇 경기 정도 뒤에 하겠구나 한눈에"
- 순수 함수 myQueue(setup, live, tid, now): 남은 내 경기 전부(진행 중 맨 앞, 끝난 경기 빼고) — 코트 · 그 코트에서 앞에 남은 경기 수 · 약 몇 분 뒤 · 예상 시각. myNext는 그 첫 칸(돌려주는 모양은 그대로)
- 대회 날 17:30 전이면 17:30부터 셈(시작 전에 '지금부터'로 세면 시각이 틀림)
- 앱 내 정보 탭: 대회 기간·참가자만 '내 뚱뚱배 경기' 카드 — 다음 경기(코트 · 곧 내 차례/N경기 뒤 · HH:MM쯤 · 상대 · N번째) + 남은 경기 한 줄씩 + 뚱뚱배 화면 열기
- 대진 탭: 내 조면 맨 위 '내 경기'(같은 줄 모양), 리그 표·전체 경기 순서는 접어 둠(눌러서 펼침). 내 조가 아니면 예전처럼 펼쳐 둠
- 앱 홈 바로 가기 상자: 참가자면 아래 안내 줄 대신 '내 다음 경기 · N코트 · M경기 뒤 · HH:MM쯤'
- 테스트 먼저 FAIL 4(tourney 1 · tview 3) → tourney 92 · tview 74 · tapp 37 · deploy 91
- 변이 확인: 끝난 경기 포함 → FAIL 2 / 다른 조에도 내 경기 칸 → FAIL 1 / 내 정보 연결 빠짐 → FAIL 1 / 비참가자에게 카드 → FAIL 1
- 가짜 서버(운영과 같은 대진, 2시드 참가자로 로그인): 390·360px 화면 확인, 페이지 오류 0. 기다리는 경기 시각은 기록 없을 때 21점 15분 기준
- 같은 PR, 김형준 16:47 "엉"(두 팀에 든 사람 고치기): '내 팀'이 첫 팀만 잡아 두 번째 팀 경기가 안 보이던 것
  - teamsOf(전부) 추가. 내 정보 카드·앱 홈 상자는 두 팀 경기를 시각 순으로 합침(조 표시), 대회 홈은 팀마다 내 팀 카드, 내 경기 목록 두 팀 다, 대진 탭은 지금 보는 조의 내 팀, 예측 화면 내 팀 표시 둘
  - 내 경기 둘의 예상 시각이 한 경기 시간 안으로 붙으면 주황 테두리 + 카드에 안내 한 줄(줄마다 경고 글은 너무 많아서 뺌)
  - 테스트 먼저 FAIL 4 → tview 78 · tourney 92 · tapp 37 · deploy 91
  - 변이: 첫 팀만 → FAIL 4 / 겹침 안 봄 → FAIL 1 / 대진 첫 팀만 → FAIL 1. '같은 팀끼리는 경고 안 함' 조건은 테스트로 못 잡아서 조건을 없앰(2시드처럼 두 코트를 쓰는 팀도 붙으면 경고)
  - 가짜 서버에서 두 팀 참가자로 확인: 13경기 중 8경기에 주황 테두리. 기본 시간(21점 15분·25점 17분) 기준이라 대진 짤 때 따로 셌던 값(13분·16분 기준 겹침 2건)과 다름 — 당일 기록이 쌓이면 다시 셈

## 149. 앱 홈 '뚱뚱배 바로 가기' 상자 (2026-12-17)
근거: 김형준 15:00 "뚱뚱배 바로 가기 상자도 홈에 띄우고 머지 및 배포" (12/16 "뚱뚱배 링크를 빼라"로 뺀 대회 카드를 가볍게 다시)
- 대회 기간(navOn) 앱 홈 맨 위: 에셋 배너(무대) 위에 대회 이름 + 경기 전엔 '12/18(금) 17:30 · 장소', 진행 중엔 '지금 N경기 진행 중' + '코트 · 내 경기 · 대진 · 순위 ›' → 누르면 뚱뚱배 탭 홈(t-open, 뒤로 가기는 앱 홈). 그 아래 예측 상자(다 끝나면 리뷰 상자)
- 예전 대회 카드(D-day·내 팀·진행 수)처럼 정보를 많이 넣지 않음 — 들어가는 문 역할만
- 테스트 먼저 FAIL 2(tview 1 · tapp 1) → tview 71 · tapp 37 · 나머지 그대로
- 가짜 서버(운영과 같은 새 대진): 390·360px 가로 넘침 0, 누르면 뚱뚱배 탭 홈 → 뒤로 가기 → 앱 홈, 페이지 오류 0
- 같은 PR: #72 대회 리뷰를 main(#73 이후)에 다시 얹으며 tview 테스트 닫는 괄호가 빠진 충돌을 고침

## 148. 운영 대회 대진 다시 편성 (2026-12-17)
근거: 김형준 14:06 "또 대진 수정됐어 확인하고 고쳐줘" → 밴드 12/17 12:33 돼장 '경기 운영 안내'(이미지 3장) + 14:40 고친 2시드 이미지. 김형준 답: 플레이오프 25점, 바뀌기 전 팀 번호로 낸 예측 2건은 지워도 됨, "진행"
- 바뀐 것: 1시드 팀 구성, 2시드 8 → 9팀 36경기·핸디는 팀별(7·8·9팀 −3), 3시드 6팀 + 상위 5팀 계단식(#73 poTeams), 게스트 5명(회원 명단에 없음)
- 한 선수가 1시드·3시드 두 팀에서 뜀: 예상 시간(21점 13분·25점 16분)으로 두 코트 겹침을 세면 3번 → 1코트 순서만 다시 짜서(같은 코트 연속 출전 없게) 1~2분 붙는 2곳으로 줄이고, 3시드 번호를 새 순서대로 다시 매김(화면 'N번째' = 실제 순서)
- 오프라인 검산: 71경기(20/36/15), 팀당 8/8/5, 같은 코트 연속 출전 0, 3·4코트 같은 칸 겹침 0, 핸디 경기 23
- 운영 SQL(실명이 있어 저장소 밖): 예측이 정확히 2건일 때만 지움 → rev 2·시작한 경기 0·t_setup_ok일 때만 편성 바꿈. 실행 클릭은 자동 모드가 막아 김형준이 Run → rev 3 · teams 20 · matches 71 · preds 0 · g3_po_teams 5
- 운영 빔 화면(#tv)에서 새 팀·1번째 경기·'12/18(금) 17:30 마감' 확인
- 남은 것: 두 팀에서 뛰는 선수는 앱 '내 팀' 카드에 첫 팀만 나옴, 밴드 본문의 2시드 핸디 문구가 이미지와 다름(돼장이 고칠 일)
- 기록 실수: 이 항목 첫 초안에 선수 실명을 넣어 커밋하려다 자동 모드에 막힘(저장소에 실명 안 넣는 규칙) → 이름 빼고 다시 씀

## 150. 뚱뚱배 홈 머리 칠판(일시·장소) 빼기 (2026-12-17)
근거: 김형준 15:05 (뚱뚱배 홈 머리 스크린샷) "이거 밑에 일시는 필요없음"
- 머리 = 배너 + 대회 이름만, 아래 여백 0. 칠판 마크업·CSS·안 쓰게 된 색 토큰 4개(--ye-board 등) 지움. 일시·장소는 앱 홈 바로 가기 상자에 남아 있음
- 테스트 먼저 FAIL 1(tapp) → tapp 37 · 나머지 그대로. 가짜 서버 390px 확인, 페이지 오류 0

## 182. 대진 전체 순서: 두 코트 조는 줄마다 몇 코트 (2026-12-18)
- 요청: 13:12 김형준 "대진표 완성된 거지? 밴드 단톡에 보내게 사진 찍어 봐" → 찍어 보니 소갈비(3·4코트) 전체 순서 36경기에 코트가 없어 몇 번째가 어느 코트인지 모름
- 바꾼 것: 대진 탭 '전체 경기 순서'에서 코트가 둘 이상인 조는 대기 줄에 'N코트 대기'(경기 court, 없으면 조 첫 코트). 도우미가 다른 코트로 옮기면 그 코트로 바뀜. 한 코트 조는 그대로 '대기'
- 테스트 먼저 FAIL(tview 1) → tview 101 · tlive 82 · tapp 37 · tourney 98 · deploy 95 · logic 162 · tadmin 54 통과. 변이 3개(코트 표시 끄기 · 기본 코트를 마지막 코트로 · 한 코트 조에도 표시) 다 잡힘
- 실수(테스트에서 잡음): 고정값을 운영과 다른 모양으로 만듦 → wrong-answers 51
- 운영 대진 확인(Chrome, 공개 읽기): rev 4, 순서 따로 바꾼 것 없음, 시작한 경기 0, 경기·팀·참가자가 로컬 사본과 같음(같은 해시). 그 사본으로 가짜 서버를 띄워 시드별 대진 사진 3장(리그 표는 폭이 넘쳐서 접고 전체 순서만 펼침)
- 소갈비 순서 1~36번째는 3코트·4코트가 번갈아 나옴(홀수 3코트, 짝수 4코트)

## 183. 도우미 수기 결과 넣기 (2026-12-18)
- 요청: 14:10 김형준 "태블릿·인터넷이 안 될 수 있으니 예전처럼 수기 점수판 → 끝나면 도우미에게 몇 대 몇 → 도우미가 결과 입력, 준비해 놔야 하나" → 확인해 보니 시작 안 한 경기에 결과를 바로 넣는 길이 없었음(점수 고치기는 끝난 경기만, 시작은 태블릿만)
- 서버: supabase/migrations_2026-12-18_staff_result.sql(schema.sql에도) `t_staff_result(token, 대회, 경기, a, b, 코트)` — 돼장·도우미만, t_live 잠금, 점수 규칙은 점수 고치기와 같음(시작 점수 이상·목표 이하·한 팀만 목표 = 듀스 없음), 시작 안 함·예약·진행 중 → 바로 완료(코트 비움, played_court 남김), 이미 끝난 경기는 already_done, t_score_log 'finish'(누가·역할), 공개 → 진행 중
- 화면: 경기 진행 탭 코트 칸 — 준비 중·빈 코트 다음 경기에 '수기 결과 넣기', 진행 중 경기에 '결과 넣기' → '결과 넣기' 화면(점수 고치기 화면 재사용, 제목·안내만 다름) → 저장하면 결과 저장 후 경기 진행으로, 코트는 다음 경기로
- 테스트 먼저 FAIL: SQL 16(함수 없음) · tlive 1 → SQL 16 ok · tlive 83 · tview 101 · tapp 37 · tourney 98 · deploy 96 · logic 162 · tadmin 54 · 다른 SQL 묶음 FAIL 0
- 변이 5개 다 잡힘: 코트 안 보냄 · 점수 고치기로 보냄 · 준비 중 칸 버튼 없앰 · 끝난 경기 막기 없앰(SQL) · 한 팀만 목표 검사 없앰(SQL 4개)
- 가짜 서버 브라우저 확인(도우미 로그인, 390px): 1코트 진행 중 6:16 → 결과 넣기 → 25:17 저장 → 서버 done 25:17 · court null · played_court 1, 1코트에 다음 경기 '준비 중' + '수기 결과 넣기', 같은 경기 버튼 사라짐
- 실수: wrong-answers 52
- 운영 DB: 마이그레이션은 김형준이 SQL 편집기에서 Run 해야 반영(그 전엔 저장 실패 안내만 뜸)

## 184. 수기 결과 넣기 버튼은 평소 숨김 (2026-12-18)
- 요청: 14:20 김형준 "버튼은 일단 놔두고 문제 생기면 추가" → 대회 중엔 배포를 기다릴 수 없어서, 경기 진행 탭 맨 아래 '태블릿이 안 될 때 ›'로 그 기기에서 켜게 함(ddw-paper). 켜면 '수기 결과 넣기 켜짐 · 끄기'
- 테스트 먼저 FAIL(tlive 1: 평소엔 버튼 없음) → tlive 83 · tview 101 · tapp 37 · tourney 98 · deploy 96 · logic 162 · tadmin 54 통과. 변이 2개(늘 켜짐 · 기억 안 함) 잡힘
- 가짜 서버 브라우저(도우미, 390px): 처음 버튼 0개 → 맨 아래 누르면 4개 → 새로고침해도 4개

## 185. 운영 DB: t_staff_result 함수 (2026-12-18)
- 김형준이 Supabase SQL 편집기에서 Run(14:2x): #183 마이그레이션 본문 그대로 + 확인 줄
- 결과(편집기 화면에서 읽음): fns = t_staff_po, t_staff_queue, t_staff_result (1 row)

## 186. 태블릿 점수판 왼쪽 위 '‹ 뒤로' (2026-12-18)
- 요청: 14:29 김형준(태블릿 사진) "왼쪽 위에 작게 뒤로가기, 태블릿의 점수는 저장해 두고"
- 바꾼 것: 태블릿 점수판 왼쪽 위 '‹ 뒤로' → 코트 화면에 '진행 중인 경기 · 점수는 저장돼 있어요' + 두 팀 + 지금 점수 + '점수판으로 돌아가기'(코트 바꾸기도 그대로). 점수는 누를 때마다 서버에 있어서 따로 저장할 것 없음. 점수를 보내는 중이면 뒤로를 막고 안내. 회원·도우미 점수판엔 없음(원래 닫기 있음)
- 테스트 먼저 FAIL(tlive 1) → tlive 84 · tview 101 · tapp 37 · tourney 98 · deploy 96 · logic 162 · tadmin 54. 변이 2개(뒤로 무시 · 보내는 중 안 막음) 잡힘
- 가짜 서버 브라우저(1280×800 태블릿): 4코트 +1 → 서버 7:4 → 뒤로 → 코트 화면 7:4 → 새로고침해도 점수판 → 점수판으로 돌아가기 → 점수판

## 187. 하단 '내 정보' 탭 되살림 · 로그아웃은 모든 계정에 (2026-12-18)
- 요청: 14:38 김형준 "모든 계정에 로그아웃 기능 줘 내정보 탭에, 그리고 하단에 내정보 탭 있던 거 사라졌어"
- 사실: 12/17 22:34 김형준 "내 정보 => 다승왕 탭에"로 하단에서 빼고 다승왕 안쪽 탭으로 옮겼었음. 로그아웃은 11/27부터 내 정보 맨 아래에 있었음(명단에서 이름을 못 찾는 계정만 안 보였음)
- 바꾼 것: 하단 네 칸 홈·다승왕·뚱뚱배(평소 기록)·내 정보, 다승왕 안쪽 탭에서 내 정보 뺌(두 곳에 겹치지 않게). 로그아웃 카드를 따로 빼서 명단에 이름이 없어도 보임
- 테스트 먼저 FAIL(deploy 2) → deploy 96 · tview 101 · tlive 84 · tapp 37 · tourney 98 · logic 162 · tadmin 54. 변이 2개(하단 칸 없앰 · 이름 없을 때 로그아웃 없앰) 잡힘
- 가짜 서버 브라우저(390px): 하단 [홈 · 다승왕 · 뚱뚱배 · 내 정보], 내 정보 칸 켜짐, 맨 아래 로그아웃 → 확인 → 토큰 지워지고 조 고르기 화면, 다승왕 안쪽 탭 [이번 주 · 순위 · 예측 · 내 기록]

## 188. 운영 DB: 게스트 3명 회원 연결 · 도우미 1명 · 대회 전 초기화 (2026-12-18)
- 14:4x 돼장 요청 "게스트도 앱에서 확인할 수 있게 3명 넣어줘" → 회원 명단에 3명 추가(pg1218a~c) + 대회 참가자 e5·e7·e14를 그 회원으로 연결. 나머지 게스트 2명은 그대로. 대진 사본으로 로컬 DB에서 두 번 돌려 확인(두 번째엔 안 바뀜) 뒤 김형준 Run. 공개 읽기로 확인: 회원 61명, 대회 rev 5, 연결 3
- 15:44 김형준 Run: 진행 도우미 p024 추가, 대회 전 초기화 — t_live·t_score_log 지움(테스트로 시작한 4코트 경기 1개), 상태 live → published. 넣기 전 공개 읽기로 대진(경기·팀·코트) 해시가 아침 사본과 같고 순서 따로 없음, 늦음 0건 확인
- 결과(편집기 화면 캡처): live_rows 0 · log_rows 0 · published rev 5 · 예측 31 · 역할 admin 2 + operator(p024 포함) · 출전자 한 명은 아직 비밀번호 없음(로그인 안 함)

## 189. 심판 태블릿: 대회 당일엔 PIN 없이 (2026-12-18)
- 요청: 16:36 김형준 "심판 태블릿 로그인 핀 없애줘"
- 판단: PIN을 아예 없애면 주소만 알면 아무 날이나 점수를 넣을 수 있어서, 한국 날짜로 오늘 공개·진행 중 대회가 있을 때만 PIN 없이 열쇠를 줌. 다른 날은 not_today → 앱이 예전 PIN 화면
- 서버: supabase/migrations_2026-12-18_tablet_open.sql(schema.sql에도) `tablet_open()` — 하루짜리 태블릿 세션(tablet_login과 같은 권한: 시작·점수·끝내기)
- 화면: 태블릿 열쇠가 없으면 '여는 중…' → 받으면 이 기기에 기억하고 코트 고르기. 인터넷 오류면 '다시 열기'. '태블릿에서 나가기'를 누르면 바로 다시 열지 않고 '나왔어요 · 다시 열기'
- 테스트 먼저 FAIL(SQL 4 · tlive 1) → SQL 4 ok · tlive 85 · tview 101 · tapp 37 · tourney 98 · deploy 96 · logic 162 · tadmin 54 · SQL 묶음 12개 FAIL 0. 변이 4개 잡힘(대회 날 아님도 오류로 · 나가기 뒤 다시 엶 · 열쇠 안 기억 · 서버 날짜 검사 없앰)
- 가짜 서버 브라우저(1280×800): 앱 첫 화면 '심판 태블릿' → PIN 없이 바로 '코트를 선택하세요'
- 운영 DB는 김형준이 SQL 편집기에서 Run 해야 반영(그 전엔 not_today가 아니라 함수 없음 오류 → '인터넷 연결 확인 · 다시 열기'가 뜸)

## 190. 수기 결과 넣기 늘 보이게 (2026-12-18)
- 요청: 17:19 김형준 "수기 입력 기능 온오프 하지 말고 넣자, 태블릿 가져오는 사람 6시 도착"
- 바꾼 것: 경기 진행 코트 칸에 '수기 결과 넣기'(준비 중·빈 코트)·'결과 넣기'(진행 중)가 늘 보임. 맨 아래 '태블릿이 안 될 때 ›' 켜기·끄기는 뺌(#184 되돌림)
- tlive 85 · tview 101 · tapp 37 · tourney 98 · deploy 96 · logic 162 · tadmin 54. 변이(늘 숨김) → 수기 결과 테스트 FAIL로 잡힘

## 192. 도우미 결과 넣기: 목표 점수 안 돼도 끝내기 (2026-12-18)
- 요청: 20:45 김형준 "21점 안 되어도 경기 끝낼 수 있게 해, 13:15로 끝낸대"
- 바꾼 것: 서버 t_staff_result 점수 검사를 '시작 점수 이상 · 목표 이하 · 비기지 않음'으로(supabase/migrations_2026-12-18_staff_result_early.sql, schema.sql도). 화면 '결과 넣기'(수기 결과 넣기·진행 중 결과 넣기)도 같은 검사(tourney.js earlyScoreError) + 안내 한 줄. 태블릿 '경기 끝내기'·끝난 경기 '점수 고치기'는 그대로(한쪽만 목표 점수)
- 순위: standings는 점수 큰 팀을 이긴 팀으로 셈 → 13:15도 그대로 1승·득실 반영
- 테스트 먼저 FAIL(SQL 1 · tlive 1) → SQL 17 ok · tlive 86 · tview 101 · tapp 37 · tourney 98 · deploy 96 · logic 162 · tadmin 54. 변이 2개(화면 늘 예전 규칙 · 서버 비김 검사 없앰) 잡힘
- 운영 DB는 SQL 편집기 Run 필요

## 193. 도우미 점수 고치기도 목표 점수 아래로 (2026-12-18)
- 요청: 20:54 김형준(사진: 끝난 경기 점수 고치기 15:14가 '한쪽만 21점'으로 막힘) "sql 바꿔도 안 됨" — #192는 '결과 넣기'(안 끝난 경기)만 풀었고 끝난 경기 '점수 고치기'(t_action edit)는 그대로였음
- 서버: supabase/migrations_2026-12-18_staff_edit.sql(schema.sql에도) `t_staff_edit(token, 대회, 경기, a, b)` — 돼장·도우미, 끝난 경기만(not_done), 시작 이상·목표 이하·비기지 않음, 잠금, t_score_log 'edit'
- 화면: 점수 고치기 검사도 earlyScoreError. 저장할 때 21점 규칙에 맞으면 예전 edit, 아니면 tStaffEdit
- 테스트 먼저 FAIL(SQL 6 · tlive 1) → SQL 6 ok · tlive 86 · 나머지 묶음 통과. 변이(늘 예전 edit) 잡힘
- 실수: wrong-answers 53

## 194. 완료 목록: 시드별 · 최근 끝난 순 (2026-12-18)
- 요청: 21:05 김형준 "15점에서 안 끝나 21점으로 끝낸 경기 바꾸려고 — 완료된 경기 시드별 정렬 및 최신순(최근에 끝난 경기를 맨 위로)"
- 원인(버그): 경기 진행 '완료'는 끝난 시각 순으로 정렬하려 했지만 서버의 finished_at이 글자(ISO)라 빼기가 NaN → 순서가 뒤섞임. 점수 고치기 목록은 조·번호 순이었음
- 바꾼 것: 두 목록 모두 조 순서 → 최근에 끝난 경기 먼저(Date.parse), 조가 바뀌는 곳에 머리 줄(얼굴 + 조 이름 '최근 끝난 순')
- 테스트 먼저 FAIL(tlive 1) → tlive 87 · 나머지 묶음 통과. 변이(Date.parse 뺌) 잡힘

## 195. 완료 목록 조 탭 (2026-12-18)
- 요청: 21:09 김형준 "메뉴 탭으로 해야 보기 편하지"(#194의 조 머리 줄 대신)
- 바꾼 것: 경기 진행 '완료'와 점수 고치기 '끝난 경기' 위에 조 탭(얼굴 + 이름 + 끝난 수). 고른 조만, 최근 끝난 순. 기본 탭 = 고른 탭 → 담당 조 → 끝난 경기가 있는 첫 조
- 테스트 먼저 FAIL(tlive 1) → tlive 87 · 나머지 통과. 변이(탭 골라도 전부 보임) 잡힘
- 실수(테스트에서 잡음): 탭 버튼 안 얼굴 태그를 생각 못 한 테스트 정규식, 고치면서 역슬래시 두 번 이스케이프 — 테스트만 고침

## 196. 운영 DB: 다승왕 시즌 끝 12/23 → 12/30 (2026-12-22)
- 요청: 14:54 돼장 "다음주 하나만 더 만들어줘, 돼블스플랜 진행" → 김형준 확인: 한 주 더 진행, 12/30(수)
- 사실(공개 읽기): settings.seasonEnd 2026-12-23, 주차 11개(10/07~12/23, 10/14 건너뜀). 시즌 끝을 바꾸는 관리 화면은 없음 → 코드 변경 없이 설정 한 줄
- 김형준이 SQL 편집기에서 Run(15:08): seasonEnd를 12/23일 때만 12/30으로, rev +1
- 확인(공개 읽기): seasonEnd 2026-12-30, rev 669, saved_at 15:08
- 12/30 편성·공개는 돼장이 관리에서. 돼블스플랜은 주차마다 붙어서 공개되면 17:30 마감으로 열림


## 197. 새로고침해도 보던 탭 · 돼장 저장 바로 반영 · 새 버전 알림 (2026-12-22)
- 요청: 15:33 김형준 "다승왕·뚱뚱배에서 새로고침하면 홈 탭으로 튕김. 새로고침 안 해도 반영될 방법은? 아님 새로고침하라고 알림"
- 원인: logic.startTab이 관리 화면 말고는 늘 'home'(11/27 '앱 열면 늘 홈' 요청). 돼장 저장(app_state) 실시간 구독은 경기 날에만, 다시 읽기는 경기 날 다승왕 탭에서만. 새 배포를 알 길 없음
- 바꾼 것:
  - 탭: 고른 탭을 sessionStorage(ddw-tab-s)에도 → 같은 창에서 새로고침이면 그 탭, 앱을 새로 열면 그대로 홈(11/27 요청 유지). 뚱뚱배 안쪽 화면은 원래 저장돼 있음
  - 반영: remote.watchState(app_state 실시간)를 경기 날 아니어도 늘 구독, 앱으로 돌아올 때(visibilitychange)도 다시 읽기. 저장 안 한 편집이 있으면 덮지 않음(reloadState 그대로)
  - 새 버전: build.js가 코드 내용으로 빌드 번호를 만들어 index.html(DDW_BUILD)과 version.json에 넣음. 앱이 15초 뒤 · 5분마다 · 돌아올 때 version.json을 보고 다르면 가운데 창 '새 버전이 나왔어요 · 새로고침 / 나중에'. 편집 중엔 안 띄움
- 테스트 먼저 FAIL(logic 1 · deploy 1) → tview 101 · tlive 87 · tapp 37 · tourney 98 · deploy 97 · logic 163 · tadmin 54. 예전 정규식 2개(tapp tabTo, deploy startTab)는 saveTab·세션 인자에 맞게 고침
- 변이: 세션 탭 무시 → logic FAIL 1 잡힘. 새 버전 표시 안 함 → 처음엔 안 잡힘(글자만 확인) → 테스트 보강 후 잡힘
- 가짜 서버 브라우저 확인(390×844): 다승왕·기록·내 정보·뚱뚱배에서 새로고침 → 그 탭 그대로, 새 탭으로 열면 세션 없음(홈). version.json을 바꾸고 돌아오기 이벤트 → 가운데 창 뜸, '나중에' → 닫힘. 다른 기기 저장(rev 1→2, 시즌 끝 12/30) 뒤 돌아오기 이벤트 → 다승왕 화면에 12/30. 페이지 에러 0
- 확인 못 한 것: 운영 Supabase 실시간(app_state) — 경기 날 구독과 같은 테이블이라 될 걸로 보지만 배포 뒤 확인 필요
- 실수(내 쪽 작업): 커밋 전 `git cherry-pick -q`(없는 옵션)로 명령 묶음이 중간에 멈춰 빈 브랜치가 먼저 푸시됨 → stash에서 되살려 다시 커밋

## 198. 라뚱 2026 연말 결산 (2026-12-22, 배포 전 브랜치)
- 요청: 15:43 김형준 "연말정산 느낌으로 각 회원 2026년을 돌아보는 기록 — 밴드 기록 등 이용". 고른 것: 출석·운동 메이트, 다승왕전·돼블스플랜, 뚱뚱배(6/12 입상 + 12/18), 외부 대회 출전·입상, 찬조, 행사 참가, 기타(적마 다승왕·승급·스승의날). 다른 회원 결산도 보기, 홈 카드 + 내 정보, 앱 회원만
- 밴드 조사(김형준 Chrome 로그인, 읽기만): 글 목록 API 224개(2025-12-18~12-01) + 12월 글 번호 따로 → 2026년 글 본문·신청서·투표. 참가신청서 명단은 글 안에 20명까지만 보여서 20명 넘는 신청서 25개 + 6/12 뚱뚱배는 '참가자' 창에서 전체 명단. 투표 30명 넘는 것(11/27 청백전)은 '전체보기'
- 옮긴 값 확인: 운동 명단 11,768자 · 전체 명단 2,188자를 브라우저와 작업 폴더에서 같은 해시로 비교(일치)
- 데이터(저장소 밖, 실명): 운동일 213일(신청서 기준) · 행사/대회/찬조/배지 56건. 저장은 DB year_wrap(새 테이블, 누구나 읽기만)에 SQL 한 줄 — 운영 반영은 김형준이 SQL 편집기에서 Run
- 코드: wrap.js(계산) · wrap_view.js(화면·이미지) · wrap.css · tools/wrap_build.js(로컬 파일 → SQL) · tools/mock_wrap.js(가짜 결산) · remote.yearWrap · TView.placeOf/groupLabel 내보내기 · 12/18 대회 결과는 결산을 열 때 공개 대회 데이터로 계산
- 테스트 먼저 FAIL(wrap 11 → 추가 묶음마다 FAIL 확인, deploy 1) → wrap 22 · tview 101 · tlive 87 · tapp 37 · tourney 98 · deploy 97 · logic 162 · tadmin 54. CI에 wrap.test.js 추가
- 변이 3개 잡힘: 앱 대회 파트너에 나를 넣음 · 같은 날 같은 사람 두 번 셈 · 모르는 이름을 그냥 통과
- 가짜 서버 화면(390×844): 가짜 결산 8~9장, 실제 결산 JSON(MOCK_WRAP_FILE, 저장소 밖)으로 김형준 8장, 다른 회원 고르기, 폰 뒤로 가기로 닫힘, 이미지 저장(1080×1350) — 첫 이미지에서 제목과 숫자가 겹쳐 위치 고침. 페이지 에러 0
- 모르는 것·한계: 신청 기록이라 실제 출석과 다를 수 있음(카드에 '참가신청서 기준'), 결과 글이 없는 대회(4/25·9월 청춘장년부·10/24·11월 회장기)는 출전만, 청백전 팀별 성적·곤자탄신배 순위는 사진에만 있어 안 넣음, 12/28~ 마지막 주는 데이터에 아직 없음(asOf 12/23)
- 실수: wrong-answers 54·55
- 12/22 17:39 추가: 김형준이 휴대폰 앱에서 내보낸 '라뚱' 단톡 txt(2025-06-27~12-22, 2026년 1,770개 메시지)를 전부 읽고 사실만 결산 데이터에 더함 — 대회 3개(4/15·8/29·10/4) 추가, 대회 결과 5건 보완(10/24 준우승·우승, 11/21 우승 2, 12/13 준우승), 대회 날짜 2개 정정, 찬조 22건(뚠뚠배 찬조 목록·물티슈·돼장 포카리 등, 금액은 안 적음), 코트 게임대장·태블릿 지원 배지. 대화 통계(누가 몇 번 말했나 등)는 넣지 않음. 행사·대회·찬조·배지 56 → 85건
- 12/22 17:45 다시 디자인: 김형준 "AI 티 나게 말고 참조할 디자인" → 시안 3개(고깃집 주문서·출석 도장판·선수 카드)에서 섞는 안으로 "가자". 첫 장 선수 카드(급수마다 바탕색), 출석은 도장 하나 = 하루, 마지막 장·저장 이미지는 같은 주문서 그림(canvas 하나), 모든 장에 캐릭터 머리띠 줄. 얼굴 256px는 icons/face-*.webp(6개)
- 데이터 정정: 운동일 213 → 202일(신청 2명 미만·취소 확인 10/29·12/17 제외, 기준일 12/23 → 12/22). 신청 2,631 → 2,603. 투표로 신청받은 1/5~9·2/9~13은 아직 빠짐(브라우저 연결되면 채움)
- #122(197)를 이 브랜치에 합침. 충돌 4곳은 양쪽 다 살림. 새 버전 번호 계산에 결산 파일이 빠져 있던 것 고침
- 테스트 먼저 FAIL(wrap 5 → 3 · deploy 1) → wrap 28 · tview 101 · tlive 87 · tapp 37 · tourney 98 · deploy 98 · logic 163 · tadmin 54. 변이 4개 잡힘(도장 하나 빠짐 · 1명짜리 날 셈 · 공동 1위 요일 하나만 · 새 버전 계산에 결산 빠짐)
- 화면 확인: 390×844(회원 3명) · 360×640(회원 4명: 출석 1위, 급수 없음, 10월 이후 가입, 요일 공동 1위). 작은 폰에서 도장판·주문서가 잘리던 것, 출석 0일 주문서의 큰 0, 급수 없는 회원에게 돼장 사진이 나오던 것 고침. 페이지 에러 0
- 12/22 17:56 빠진 2주 채움(김형준 Chrome, 읽기만): 1/5~9·2/9~13은 참가신청서가 아니라 투표로 신청받은 주. 투표 10개 모두 인원수 = 보이는 이름 수, 옮긴 값 676자 해시 일치. 1/7은 뒤에 올라온 적마대제전 1·2부 신청서 명단을 씀(투표와 6명 다름). 1/9는 투표와 오후 신청서가 둘이라 하루로 합침(mergeDays, 테스트 먼저 FAIL → wrap 29, 변이 1개 잡힘)
- 결과: 운동일 202 → 211일, 신청 2,603 → 2,718. 같은 날짜 두 번 없음 확인

## 199. 결산 VS 비교 (2026-12-22, 배포 전 브랜치)

17:58 김형준 "VS 상대(비교)도 되나?" → 결산 위쪽 `VS 비교` 버튼. 늘 나와 1:1로 비교해요(남끼리 비교는 없음). 남의 결산을 보다 누르면 그 사람과 바로, 내 결산에서 누르면 상대를 골라요.

- 맨 위: 다승왕전 맞대결 전적(내 기준 승패) · 같은 편일 때 전적 · 같이 나온 날. 기록 제외 경기는 빼요.
- 아래: 운동 · 최장 연속 출석 · 다승왕전 승 · 뚱뚱배 최고 · 외부 대회 · 대회 입상 · 찬조. 둘 다 기록이 없는 줄은 빼고, 뚱뚱배 순위는 작은 쪽이 앞서요.
- 폰 뒤로 가기는 결산으로 한 번, 다시 누르면 닫혀요.

검증(측정값)
- 테스트 먼저: `wrap` 새 테스트 5개, `deploy` 1개 FAIL 확인 → 구현 뒤 통과. 맞대결을 위로 올릴 때도 순서 검사를 먼저 FAIL로 확인.
- 전체: tview 101 · tlive 87 · tapp 37 · tourney 98 · deploy 98 · logic 163 · tadmin 54 · wrap 34, 모두 exit 0.
- 변이 3개(맞대결과 같은 편 뒤바꿈 · 순위 큰 쪽을 승으로 · 상대 목록에 나를 포함) 모두 잡힘.
- 가짜 서버 390×844 · 360×640: 열기 → 상대 고르기 → 뒤로 → 상대 바꾸기 → 결산으로 → 닫기, 페이지 에러 0. 처음엔 390에서 카드 안 내용이 55~102px 넘쳐 맞대결이 아래로 밀렸고, 순서와 크기를 바꾼 뒤 0~6px. 360×640은 6~45px 남아 안에서 스크롤돼요.

## 200. PR #122 배포 (2026-12-22 18:02, 사용자 요청 "일단 새로고침만 배포")

- 머지 전: PR #122에 결산 파일 0개, 그 브랜치에서 tview 101 · tlive 87 · tapp 37 · tourney 98 · deploy 97 · logic 163 · tadmin 54, 모두 exit 0. 결산(PR #123)은 머지 안 함.
- 머지 8953b10 → Actions 51017351418 성공(40초).
- 실제 사이트(사용자 PC Chrome, 읽기만): `DDW_BUILD`와 `version.json`이 둘 다 `d30bd4158b54`. 다승왕 탭에서 새로고침 → 다승왕 탭 그대로.
- 운영 실시간: `app_state` 구독이 "Subscribed to PostgreSQL". 비교로 구독한 `notices`와 없는 테이블은 "Unable to subscribe" 오류라서, 등록 여부를 가려내는 확인임.
- 아직 못 본 것: 돼장이 실제로 저장했을 때 다른 폰 화면이 바뀌는 것(운영에 시험 저장을 하지 않음), 새 버전 알림이 실제 폰에 뜨는 것(다음 배포 때 처음 뜸).

## 201. 홈 뚱뚱배 리뷰 카드 · 전체 리뷰 | 내 뚱뚱배 (2026-12-22, 배포 전 브랜치)

(198~200은 결산 브랜치 feat/wrap-2026에 있음)

18:19 김형준 "뚱뚱배 리뷰는 아직 배포 못했지?" → 전체 리뷰는 12/18에 배포됐지만 뚱뚱배 탭이 대회 다음 날(12/19)까지만 보여서 12/20부터 들어갈 길이 없었음(146번 '남은 것'에 적어 두고 안 함). 18:26 "홈 화면에 뚱뚱배 리뷰 카드 → 전체 리뷰 및 내 뚱뚱배 탭 두 개".

- 홈: 대회가 지나도 리뷰 카드가 남음(다승왕 카드 아래). 다음 대회를 공개하면 그 대회로 바뀜.
- 리뷰: 탭 두 개. 지난 대회면 홈·대진·순위 탭줄은 없음. '내 대회' 카드는 전체 리뷰에서 빼서 내 뚱뚱배로 옮김.
- 내 뚱뚱배: 팀마다 순위·전적·득실·베스트/아쉬운 경기, 내 경기 전부(내 점수가 앞), 내 우승 예측 조별 결과. 안 나간 사람은 안내와 예측만.
- 고친 것: '예측왕'이 리그 순위로 세서 헤드라인 칩(최종 우승 기준)과 다를 수 있었음 → 최종 우승 기준으로. 6강 준결승 진 두 팀이 3위·4위로 나오던 것 → 둘 다 3위.

검증(측정값)
- 테스트 먼저 FAIL: tview 7(새 6 + 고친 1), deploy 1 → 통과. tview 107 · tlive 87 · tapp 37 · tourney 98 · deploy 98 · logic 163 · tadmin 54, 모두 exit 0.
- 변이 6개: 처음엔 5개만 잡힘. '내 점수가 앞'은 테스트 팀이 늘 왼쪽이라 못 잡음 → 오른쪽인 팀을 더한 뒤 잡힘.
- 가짜 서버(가짜 대회) 390×844 · 360×640: 홈 카드 → 전체 리뷰 → 내 뚱뚱배 → 새로고침(그대로) → 뒤로(홈), 가로 넘침 0, 페이지 에러 0.

12/23 09:08 실제 데이터로 배포 전 확인(사용자 PC Chrome, 읽기만. 새 화면 코드를 그 탭 안에서만 실행)
- 돼장 결과 포스터와 비교(12/22 18:32 "맞는지 확인후 배포"): 세 조 1·2·3등 9팀 모두 앱과 같음.
- 바로잡음: 위의 "12/19까지만 보여서"는 틀린 원인이었음. 75경기 중 2경기(랍스터 리그 마지막)가 결과 없이 남아 '모든 경기 완료' 조건을 못 채웠고, 실제로는 대회 당일부터 리뷰가 한 번도 안 열렸음. 이 PR도 그대로 냈으면 홈 카드가 안 떴음.
- 고침: 대회 날짜가 지나면 치른 경기만으로 마감(`rvSetup`). 당일이거나, 절반도 못 치렀거나, 플레이오프 결승이 없으면 안 엶. DB의 경기는 안 건드리고 '숫자로 본 대회'에 '안 치른 경기 2경기'로 밝힘.
- 테스트 먼저 FAIL → tview 110(새 3개), 나머지 6묶음 그대로 exit 0. 변이 3개: 절반 조건은 처음에 못 잡아 테스트를 더한 뒤 잡힘.
- 실제 데이터 화면: 73경기 · 2,729점 · 3시간 27분, 예측왕 1명(3개 조 모두 적중).
- 결산 브랜치에 옮길 것: 12/18 순위를 읽는 wrapCup도 rvSetup을 거쳐야 랍스터 조가 빠지지 않음. → 12/23 확인: placeOf가 안 끝난 조는 리그 순위를 돌려줘서 그대로 둬도 순위가 맞음, 안 바꿈.

## 202. 리뷰: 임의로 채운 점수는 명장면·접전·평균 시간에서 뺌 (2026-12-23, 배포 전 브랜치)

(PR #124는 09:11 배포: 머지 b03a9bb, Actions 51205369038 성공 44초, 실제 앱 `27c41658ab22`에서 홈 카드 · 전체 리뷰 · 내 뚱뚱배 확인, 1~3위 9팀이 결과 포스터와 같음)

09:41 김형준 "리뷰에 직접 점수 고친 경기 등은 포함 안시켰지?" → 포함돼 있었음. 09:43 "막바지에 15점 => 결과 저장이 안돼서 임의로 25,21점으로 끝낸 경기들도 있음".

- 기준(`roughMatch`): 목표 점수 아래로 고친 경기 · 저장 횟수(version)보다 점수가 큰 경기(결과만 넣음) · 한 점에 12초가 안 걸린 경기.
- 12초 근거(실측): 20:30 전에 끝난 경기는 가장 빨라도 한 점 14초대, 20:45 뒤 채운 경기는 4.6~11.3초.
- 승패·순위·전적·득실·경기 수는 그대로. 명장면(접전·대승·골든 포인트·마라톤), 접전 수, 평균 시간, 내 뚱뚱배의 베스트/아쉬운 경기에서만 뺌. 뺀 경기 수는 '숫자로 본 대회'에 적음.
- 실제 데이터(사용자 PC Chrome, 읽기만): 73경기 중 11경기. 대승 25:5 → 25:8, 골든 포인트 4 → 3번, 접전 11 → 7경기, 평균 9 → 10분. 순위 변화 없음.

검증: 테스트 먼저 FAIL(새 2개) → tview 111 · tourney 99 · tlive 87 · tapp 37 · deploy 98 · logic 163 · tadmin 54, 모두 exit 0. 변이 6개 모두 잡힘. 기존 테스트 고정값의 version이 9로 박혀 있어 실제처럼(누른 횟수 + 2) 맞추고, 평균 시간 기대값 1개를 새 규칙으로 고침.
한계: 점수를 고친 기록(t_score_log)은 앱에서 못 읽어서, 원래 21점까지 정상으로 친 뒤 한두 점만 고친 경기는 못 가려냄.

10:03 김형준 "대충 8:30 분 전후로 이상한 경기들은 그냥 리뷰에 넣지 말고 배포해" → 점수를 리뷰 어디에도 안 보이게 더 함.
- 총점도 제대로 넣은 경기만 더함. 내 뚱뚱배 경기 목록은 승패만 두고 점수는 '–' + 이유 한 줄. 승패·순위·득실·경기 수는 그대로(순위가 달라지면 안 됨).
- 시각으로 자르지 않고 `roughMatch` 기준 그대로 씀: 걸린 11경기가 모두 20:45 뒤에 끝난 경기라 같은 뜻.
- 테스트 먼저 FAIL → tview 112 · tourney 99 · 나머지 그대로, 모두 exit 0. 변이 4개 잡힘. fullDone 고정값이 테스트끼리 점수를 나눠 쓰던 것 → 매번 복사.

## 203. 결산 브랜치에 main 합침 (2026-12-23, 배포 전)

- 리뷰 배포(#124·#125)와 겹친 4곳(app.js 홈 카드 자리, tourney_view.js 내보내기, 기록 2개)은 양쪽 다 살림. 홈 순서: 결산 → 다승왕 → 뚱뚱배 리뷰.
- 8묶음 모두 exit 0(tview 112 · tlive 87 · tapp 37 · tourney 99 · deploy 99 · logic 163 · tadmin 54 · wrap 34). 가짜 서버 390×844에서 결산·VS·리뷰 눌러 봄, 페이지 에러 0.
- 남은 것: 12/23~12/31 신청 기록 추가, 운영 DB에 결산 SQL 실행(김형준 Run), 그 뒤 머지.

## 204. 결산 배포 (2026-12-23 10:43, 사용자 요청 "지금으로 하자")

- 머지 e7789f4(PR #123) → Actions 51221085240 성공(42초), 실제 앱 `be3c3edc1017`.
- 운영 DB: `year_wrap` 표 + 2026년 한 줄(기준일 12/22, 229묶음 · 행사 85건). SQL은 11:13 김형준이 Run. 미리 로컬 postgres에서 두 번 실행(두 번째도 오류 없음), 회원 권한은 읽기만 되고 고치기·지우기는 막힘.
- 편집기에 넣은 내용은 원본 파일과 해시로 비교(같음).
- 실제 앱에서 확인(사용자 PC Chrome): 홈 카드, 결산 10장·9장, 회원 고르기 61명, VS 비교, 마지막 장 그림(1080×1350), 페이지 에러 0. '이미지 저장' 버튼은 PC에 파일이 받아져서 누르지 않음.
- 남은 것: 12/23~12/31 신청 기록과 행사를 더해 SQL을 한 번 더 실행.

## 205. 내 정보 달력·출석왕도 결산과 같은 출석 기록으로 (2026-12-23, 배포 전 브랜치)

11:22 김형준 "내 정보에서의 출석도 업데이트했니" → 안 돼 있었음.

- 원인: 달력과 '출석왕'은 앱의 운동 참가 신청 표(signup)를 읽음. 11월에 밴드에서 옮긴 뒤로 밴드 신청이 안 들어갔고 12/16엔 참가 메뉴도 뺌. 운영 비교(읽기만): 11/2~11/26은 결산 기록과 날짜별로 같음, 10월은 앱 0건, 12/7 앱 2 / 결산 20, 12/14 0 / 17, 12/21 0 / 19.
- 바꾼 것: 결산 기준일(asOf)까지는 결산의 운동일 명단으로 달력과 출석왕을 채움(`Wrap.monthRows`), 그 뒤 날짜는 앱 신청 그대로. 1월부터 볼 수 있고, 아래에 '밴드 참가신청 기준 · 12/22까지'를 적음. DB 변경 없음 — 연말에 결산 SQL을 다시 Run 하면 같이 갱신됨.
- 테스트 먼저 FAIL(wrap 2, deploy 1) → wrap 36 · deploy 100 · tview 112 · tlive 87 · tapp 37 · tourney 99 · logic 163 · tadmin 54, 모두 exit 0. 달마다 더하면 결산 운동 일수와 같은지도 검사. 변이 3개 잡힘.
- 가짜 서버(실제 결산 기록) 390×844 · 360×640: 1·10·11·12월 달력과 12월 출석왕, 가로 넘침 0, 페이지 에러 0.

## 206. 홈 결산 카드 다시 디자인 (2026-12-23, 배포 전 브랜치)

(PR #126은 11:26 배포: 머지 aaac78a, Actions 51228021862 성공 35초, 실제 앱 `f28745f03924`에서 달력·출석왕 확인)

11:36 김형준 "결산 홈 디자인좀 개선" → 시안 3개(주문서 · 선수 카드 · 월별 도장)를 홈 화면에 얹어 보고 선수 카드로.
- 결산 첫 장(선수 카드)과 같은 모양: 내 급수 색 바탕 · 급수 캐릭터 · 머리띠 줄에 이름과 운동 일수. 기록이 없으면 이름만, 이름을 모르면 돼지 캐릭터와 '우리 클럽 한 해'.
- 월별 도장은 쉰 달이 홈에서 바로 드러나고, 주문서는 작은 폰에서 글자가 많아 뺌.
- 테스트 먼저 FAIL(wrap 1 · deploy 1) → wrap 37 · deploy 100 · tview 112 · tlive 87 · tapp 37 · tourney 99 · logic 163 · tadmin 54, 모두 exit 0. 변이 2개 잡힘.
- 가짜 서버(실제 결산 기록) 390×844 · 360×640: 회원 61명 카드 모두 이름·일수와 캐릭터 겹침 0, 가로 넘침 0, 페이지 에러 0.

## 207. 접속 기록 — 나만 보는 카드 (2026-12-23, 배포 전 브랜치)

(PR #127은 11:42 배포: 머지 eeb6dec, Actions 51230611007 성공 54초. 실제 앱 화면은 Chrome 연결이 안 돼 못 봄)

11:56 김형준 "하루에 누가 언제 접속했는지 알수있나?" → 기록이 없었음(로그인 시각만 세션 만료일로 알 수 있음). 11:58 "나만, 오늘 몇명 접속했는지, 어떤 화면 봤는지".

- 서버: 표 `app_visit`(하루·회원·화면마다 한 줄, 90일 뒤 지움). `visit_log`는 로그인한 회원만 · 정해진 화면 이름만. `visit_report`는 p006만(돼장도 거절). 표는 밖에서 못 읽음.
- 앱: 같은 화면은 30분에 한 번만 보냄. 실패하면 조용히 멈춤(SQL 전에 배포돼도 다른 기능에 영향 없음). 내 정보에 '오늘 접속' 카드: 인원, 최근 7일, 본 화면(인원수), 누가 언제(처음~마지막).
- 누가 어떤 화면을 봤는지는 화면에 안 냄. 인원수를 세려고 표에는 회원·화면이 같이 남음.
- 회원 안내는 앱에 넣지 않음: 12:04 김형준 "직접 밴드 단톡에 말할게 넣지마". SQL은 12:04 김형준이 Run.
- 테스트 먼저 FAIL(logic 2 · deploy 1) → logic 165 · deploy 101 · wrap 37 · tview 112 · tapp 37 · tlive 87 · tourney 99 · tadmin 54. SQL(로컬 Postgres 16, schema.sql 두 번): visits 11 · members 43 · roles 27 ok. 변이: SQL 3개 · 앱 1개 모두 잡힘.
- 가짜 서버 390×844 · 360×640: 화면 6개를 돌면 6번만 보냄, 30분 안엔 다시 안 보냄, 돼장 계정엔 카드 없음, 가로 넘침 0, 페이지 에러 0.

## 208. 접속 기록 배포 (2026-12-23 12:05)

- 머지 7dad36c(PR #128) → Actions 51234235770 성공(35초), 실제 앱 `9260580ca6d6`.
- 운영 DB: 12:04·12:09 "완료" 뒤에도 표가 없었음(서버 응답 404, Supabase 표 목록에도 없음) → 새 창에 다시 넣고 12:11 김형준이 Run. 이름이 같은 'Untitled query'가 여러 개라 다른 창을 실행한 것으로 보임(확인은 못 함).
- 12:11 뒤 확인(로그인 없이): 남기기 `unauthorized`, 보기 `forbidden`, 표 직접 읽기 권한 없음(42501).
- 아직 못 본 것: 실제 회원이 들어왔을 때 숫자가 오르는 것. PC Chrome은 돼장 계정이라 앱을 열면 돼장 접속으로 남아서 앱을 열지 않고 서버 응답만 봄.

## 209. 홈 결산 카드: 물어보고 큰 버튼으로 (2026-12-23, 배포 전 브랜치)

13:22 김형준 "이전처럼 클릭해서 보는거란걸 좀 더 돋보이게" → 206번 선수 카드는 답(운동 일수)을 홈에서 이미 보여 줘서 눌러 볼 이유가 적었음.
- 처음 카드처럼 '올해 나는 몇 번 나왔을까?'로 묻고, '내 결산 열어 보기 ›'를 카드 폭 버튼(높이 50px)으로. 캐릭터 넷은 버튼 위에 앉힘. 운동 일수는 열어야 보임.
- 테스트 먼저 FAIL(wrap 1 · deploy 1) → wrap 37 · deploy 101 · logic 165 · tview 112 · tapp 37 · tlive 87 · tourney 99 · tadmin 54, 모두 exit 0. 변이 1개 잡힘.
- 가짜 서버 390×844 · 360×640: 글자와 캐릭터 겹침 없음, 누르면 결산 열림, 가로 넘침 0, 페이지 에러 0.
- 13:24 "배경이 노란색인게 맘에 안들어서 참조할 디자인이 있어?" → 배경 시안 4개(송년 포스터 · 배드민턴 코트 · 유니폼 머리띠 · 고깃집 식탁보) → 13:27 "배드민턴 코트 형식으로 진행". 초록 바탕 + 흰 코트 선 4개, 흰 버튼에 빨간 화살표.
- 실수: 배경 위치 값을 3개로 적어(예: `right 119px top`) 브라우저가 배경 전체를 무시함. 테스트는 통과했고 화면을 보고 알았음 → 위치 값 개수를 테스트에 추가(오답 노트 58). 고친 뒤 실제 계산된 바탕색 rgb(31, 122, 84) 확인.

## 210. 새 버전 자동 새로고침 (2026-12-23, 배포 전 브랜치)
- 13:36 김형준 "앱 자동 새로고침은 못하는거지?" → 방식 제안 → "괜찮네 진행하자".
- 다른 앱에서 막 돌아왔고(4초 안) 보기만 하는 화면이면 묻지 않고 새로고침, 보던 탭 그대로(`L.autoReloadOk`). 켜 둔 채 보고 있으면 지금처럼 알림 창.
- 적는 중 · 예측 고르는 중 · 저장 전 · 창 열림 · 경기 진행 화면이면 새로고침도 알림도 미루고 20초마다 다시 봄(`L.verWait`).
- 같은 버전으로 한 번 새로고침했는데 그대로면 다시 하지 않고 알림 창(반복 막기, sessionStorage).
- 고친 버그: 새 버전 알림(#122)이 뜰 때 화면을 다시 그려 적던 비밀번호가 지워졌음(오답 노트 59).
- 테스트 먼저 FAIL(logic 3 · deploy 1, 고칠 때 logic 1 · deploy 1) → logic 169 · deploy 102 · wrap 37 · tview 112 · tapp 37 · tlive 87 · tourney 99 · tadmin 54, 모두 exit 0. 변이 8개 잡힘.
- 가짜 서버 390×844(보임/숨김은 스크립트로 흉내): 기록 탭에서 돌아옴 → 새로고침 1번 · 기록 탭 유지, 다시 돌아옴 → 새로고침 없이 알림, 결산 창 열림 → 안 함, 비밀번호 적는 중 → 안 함 · 글자 남음, 지우고 21초 뒤 → 알림. 페이지 에러 0. 실제 폰은 아직 확인 안 함.
- 배포 뒤 한 번은 직접 새로고침해야 하고, 자동은 그다음 배포부터.

## 211. 결산 이전·다음 버튼을 카드 양옆 가운데로 (2026-12-23, 배포 전 브랜치)
- 14:00 김형준 "결산 다음으로 이동하는 버튼을 가운데 측면에 배치해줘". 아래 줄에는 쪽수만, 첫 장엔 이전 없음 · 마지막 장엔 다음 없음.
- 버튼 폭 26px(창 밖 12px + 카드 여백 14px), 누르는 자리는 투명하게 안쪽으로 10px 더. 처음 32px은 글자에 딱 붙어 보여 줄임.
- 테스트 먼저 FAIL(wrap 1) → wrap 38 · logic 165 · deploy 101 · tview 112 · tapp 37 · tlive 87 · tourney 99 · tadmin 54. 변이 3개 잡힘.
- 가짜 서버 390×844 · 360×640, 9장 모두: 버튼이 가린 글자 0(마지막 장은 주문서 종이의 빈 가장자리만 겹침), 넘침 0, 페이지 에러 0. VS 비교 화면은 그대로.

## 212. 시즌 마지막 날 다승왕 레이스 (2026-12-30, 배포 전 브랜치)
- 11:54 김형준 "오늘 마지막 날인만큼 1,2위전 대결인 경기에 표시하던가" → 표시·경쟁 표시·레이스 카드·발표 카드 4가지 제안 → 11:56 "진행".
- 계산(`L.crownRace`): 남은 경기의 모든 승패 조합(12경기 = 4,096가지)을 따져 모든 조합에서 자리를 지킬 때만 확정. 다른 조 경기에 나간 승수, 추가출전 제외, 다승왕 2명인 조, 동률 추첨까지 순위표와 같은 규칙.
- 17:30 마감 전에는 서버가 예측을 안 주므로 '사실상 확정'으로만 쓰고 돼블스플랜은 빼고 계산했다고 적음. 마감 뒤에는 걸려 있는 +3/−2까지 조합마다 채점. 예측이 빈 채로 오면(폰 시계가 빠른 경우) 마감 3분 뒤까지 못 읽은 것으로 보고 15초마다 다시 읽음.
- 화면: 홈 맨 위 카드, 다승왕 탭은 조마다 한 줄, 경기 카드 맨 위 띠(맞대결은 남색), 진행 화면·코트엔 작은 표시. 모든 결과가 들어오면 발표 카드로 바뀌고 2주 동안 남음.
- 테스트 먼저 FAIL(logic 7 · deploy 1, 고칠 때 deploy 4번 더) → logic 176 · deploy 104 · wrap 38 · tview 112 · tapp 37 · tlive 87 · tourney 99 · tadmin 54. 변이 8개 잡힘.
- 가짜 서버 390×844 · 360×640: 경기 전 · 진행 중 · 예측 걸림 · 확정 · 동률, 돼장 진행 화면. 가로 넘침 0, 페이지 에러 0.
- 운영 데이터 읽기만 해서 새 계산을 돌림(12:04): 조별 총합이 앱 순위표와 같고, 맞대결 1경기 · 경쟁 6경기 표시.
- 만들면서 화면에서 잡은 것: 함수 하나를 내보내지 않아 앱 전체가 안 뜸(오답 노트 60), 진행 화면에 표시 안 뜸, 2명 뽑는 조의 승차를 1위 기준으로 적음.

## 213. 예측왕 칸 + 이른 발표 막기 (2026-12-30, 배포 전 브랜치)
- 13:20 김형준 "예측왕 이런 어워드도 만들까?" → 오늘은 예측왕만, 나머지 상은 오늘 결과를 반영한 뒤 어워드로 제안. 13:21 "추가출전 최다 승 또는 최다 승률 이런것도" → 어워드 후보에 추가(운영 데이터: 결과가 있는 추가출전은 30명, 최다 4승).
- 예측왕(`L.predKing`): 시즌 누적 보너스 1위, 동점이면 공동. 마감 전엔 지난 주까지만 쓰고 확정이라고 안 씀. 마감 뒤엔 1위의 최악(−2)이 다른 사람의 최선(+3)보다 높을 때만 확정.
- 고친 것(#132에서 생긴 틈): 경기가 다 끝난 뒤 켜거나 돌아온 폰은 오늘 예측을 다시 읽기 전 잠깐 돼블스플랜이 빠진 승수로 수상자를 발표할 수 있었음 → 읽기 전엔 '결과를 모으는 중', 앱으로 돌아오면 바로 다시 읽음.
- 테스트 먼저 FAIL(logic 3 · deploy 2) → logic 179 · deploy 106 · wrap 38 · tview 112 · tapp 37 · tlive 87 · tourney 99 · tadmin 54. 변이 4개 잡힘.
- 가짜 서버 390 · 360 폭: 경기 전 · 예측 대기 · 끝난 뒤, 넘침 0 · 에러 0. 늦게 켠 경우는 처음 시도가 재현이 안 돼(로그인 중 이미 두 번 읽음) 읽기 횟수를 세며 다시 함: 앞의 3번에 오늘 예측이 없으면 12초까지 '모으는 중', 네 번째 읽기 뒤 발표.
- 14:03 김형준 "마지막은 추첨이에요 제외 추첨 아님" → 다승왕 동률은 공동 다승왕으로(뚱뚱배 순위 추첨은 다른 규칙이라 그대로). 문구뿐 아니라 확정 계산도 동률 포함으로 바꿈: 2위가 따라와도 동률까지면 확정. 순위표·내 기록의 추첨 안내도 바꿈. 테스트 먼저 FAIL(logic 2 · deploy 1) → logic 180 · deploy 107, 변이 2개 잡힘. 화면 확인 중 공동 글자가 안 보인 것은 변이 검사가 dist를 망가진 코드로 다시 만들어 둔 탓 → 변이 뒤엔 다시 빌드하고 본다.

## 214. 라뚱 어워드 자동 공개 (2026-12-30, 배포 전 브랜치)
- 14:14·14:15 김형준 "나를 제일 많이 지지해준 사람", "최고의 역배 승 경기(역배 말좀 풀어서)" → 14:18 "어워드 끝나고 바로 뜰 수 있도록 설계 못해?" → 마지막 날 결과가 모두 저장되고 그날 예측까지 읽은 순간 홈에 저절로 열림(`awardsOpen`, 60일). 서버·SQL 변경 없음, 앱 안의 경기·예측 기록으로 계산.
- 네 장: 다승왕+연장근무왕 / 이변의 경기+나 홀로 적중상 / 예측왕·족집게상·인기왕·이심전심상 / 출석왕·단짝상·급상승상·찬조왕·개근상(밴드 기록 12/22까지, 결산을 갱신하면 같이 바뀜). 내 결산엔 '나의 응원단·내가 제일 믿은 사람' 장이 같은 때 추가됨.
- 테스트 먼저 FAIL(wrap 9 + 화면 2 + 기준 2, deploy 1) → wrap 50 · deploy 108. 변이 7개 중 2개(이변 최소 3명, 참여 기준 절반↔3분의 2)가 처음엔 안 잡혀 테스트를 더한 뒤 모두 잡힘. 가짜 서버 390×844 · 360×640 넘침 0 · 에러 0, 경기 전에는 카드가 없음.
- 규칙: 동점은 공동. 이변 = 진 팀에 3명 이상 몰린 경기 중 표 차이 순. 족집게 = 결과가 나온 주의 3분의 2 이상 예측한 사람만(처음엔 절반). 취소된 12/16 예측은 세지 않음. 인기왕·응원단은 본인 표 제외. 상대에게 건 사람은 안 보여 줌. 찰떡 파트너는 결산 다승왕전 장에 이미 있어 뺌.
- 운영 데이터(읽기만) 확인: 계산 33ms. 이심전심상이 세 사람 동률이라 한 쌍이 화면에서 빠지던 것을 찾아 서로 모두 짝이면 한 줄로 묶음.
- 14:33 김형준 "여기 오른쪽 위 버튼으로 다승왕 바로가기 버튼을 해놔" → 홈 레이스 카드 오른쪽 위에 '다승왕 바로가기'(이번 주 탭으로). 테스트 먼저 FAIL(deploy 1) → deploy 109. 가짜 서버 390 · 360 폭: 제목과 안 겹침, 누르면 다승왕 탭 맨 위, 에러 0.
