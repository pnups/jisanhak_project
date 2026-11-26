# 마따부산 · My Busan Table

부산 음식 12종을 추천하고, 서로 다른 음식 5개로 나만의 식탁을 채우는 모바일 웹 프로토타입입니다. FastAPI + 브라우저 저장소(사진·작성 중 식탁) + Google Sheets(동의 후 최종 제출)를 사용합니다.

## 실행과 배포

```bash
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8000
```

Render에서는 기존 GitHub main 자동 배포를 그대로 사용합니다.
Build: `pip install -r requirements.txt`
Start: `uvicorn server:app --host 0.0.0.0 --port $PORT`

`settings.json`, `foods.json`, `pickup_locations.json`, `server.py`, `static/`을 저장소에 포함해야 합니다. 개인 `.env`, 비밀키, 가상환경, 예전 DB는 올리지 않습니다. Google Sheets 연결의 기존 환경변수와 제출 API 형식은 유지합니다. Apps Script 저장·집계 복구는 아래 최신 안내를 따릅니다.

## 최신: 기존 카운트 복구와 평가 탭 분리

`google_apps_script/Code.gs`를 Google Apps Script에 교체한 뒤 `repairSheets`를 한 번 실행하고 **기존 웹앱 배포를 새 버전으로 갱신**합니다. GitHub 수정만으로 Google Apps Script에 자동 적용되지는 않습니다. Render 환경변수는 바꾸지 않습니다.

- `matta_submissions`: 기존 앞 7열을 유지한 제출 요약.
- `matta_counts`: v1/v2 기록을 제출번호로 중복 제거한 음식별 카운트·평균 별점·평가 수.
- `matta_participants`: 제출별 기본 정보와 동의.
- `matta_reviews`: 음식 1개당 1행인 가게·별점 기록.
- `matta_store_ratings`: 가게×음식별 평균 별점과 평가 수.

기존 v2 원본을 보존하며 이미 저장된 기록도 재집계합니다. 예전 v1 음식 선택은 `matta_submissions_legacy`에 보관해 복구에 사용합니다. 재시도 중복 집계, 중간 실패 후 복구, 분산 보기의 보관 기간 처리를 함께 검증했습니다. 상세 적용 순서와 열 설명: [SHEETS_STORAGE_FIX.md](SHEETS_STORAGE_FIX.md).

```bash
node tests/test_sheets_reports.cjs
```

현재 프로토타입은 공개 음식점 목록 선택·전통시장 코드 선택·가게명 직접 입력을 허용하고 소상공인 확인 여부를 구분합니다. 확인 매장만으로 제한하려면 settings.json의 require_verified_merchants를 true, allow_unverified_merchants를 false로 바꾸고 실제 확인 매장 자료를 등록해야 합니다.

## 2026-11-25: 음식 안내·밥상 이미지 공유·수령처 지도

- 음식은 12종을 유지합니다. foods.json의 dietary에 대표 조리법의 알레르기 재료, 추가 확인 재료, 비건/알코올 상태와 출처가 있습니다. 이는 매장 인증 정보가 아니며 비건·무알레르기·할랄을 보장하지 않습니다. 금정산성막걸리의 밀누룩도 표시합니다.
- 식탁 5칸 완성 → 밥상 이미지 만들기 → PNG 다운로드 또는 휴대폰 이미지 공유 → 굿즈 수령 안내 순서입니다. table-image.js가 1080×1440 PNG를 브라우저에서 만듭니다. 별도의 이미지 생성 서버나 사진 업로드가 없습니다.
- 기본 이미지는 음식 그림입니다. 내 사진 모드는 별도 확인을 받고, 영수증으로 구분된 사진은 제외합니다. 사진 자체에 들어 있는 얼굴·영수증·개인정보를 자동으로 찾아 지우지는 않으므로 음식 사진만 선택해야 합니다. 설문·매장명·별점은 이미지에 추가하지 않습니다.
- 이미지 파일 공유를 지원하는 HTTPS 브라우저에서는 Web Share API로 준비된 PNG File을 넘깁니다. 설치된 카카오톡·SNS 앱이 공유창에 표시될지는 기기/브라우저에 따릅니다. 특정 앱으로 자동 게시하거나 전송 성공·실제 게시 여부를 검증하지 않습니다. 카카오 JavaScript 앱 키는 필요 없습니다.
- 공유창 취소, 공유 오류, 다운로드만으로는 굿즈 안내가 열리지 않습니다. 파일 공유가 안 되면 다운로드 후 앱에서 직접 보내고 명시적으로 완료 확인을 합니다. 이 경우 share_completion.method는 manual입니다. 공유 완료 상태는 이 브라우저에만 저장하며, 음식 기록을 수정/삭제하면 해제합니다. 이는 프로토타입 UI 흐름이며 부정 수령 방지 인증은 아닙니다.
- 실제 굿즈 접수·배송·현장 재고 관리 기능은 없습니다. 이미지 공유 후 보상받기를 누르면, 동의한 기본 정보와 5개 음식 기록을 기존 Apps Script v3로 제출하고 확인 후 DEMO 번호를 만듭니다. 이미 집계된 식탁은 다시 쓰지 않고 실패한 제출은 같은 ID로 재시도합니다. 이 변경 때문에 Apps Script나 Render 환경변수를 바꿀 필요가 없습니다.
- pickup_locations.json에 공항·버스터미널·여객선터미널·시청/구청·지하철역 9개 후보와 네 언어 명칭, 주소, 좌표, 출처가 있습니다. /api/pickups에서 읽습니다. 모든 장소는 협의 전 candidate이며 실제 수령처가 아닙니다. 핀은 시설 대표 위치이고 세부 부스 위치는 미정입니다. 확정 협의 후 실제 부스 좌표·운영 정보로 수정하고 status를 active로 바꾸세요.
- 지도는 자체 제공 Leaflet 1.9.4(BSD-2-Clause)와 OpenStreetMap 타일을 이용합니다. 별도 API 키/유료 가입/위치 권한/길찾기를 사용하지 않습니다. OpenStreetMap 출처 표시를 유지하세요. 외부 타일을 읽으므로 방문자의 IP 등 일반적인 웹 요청 정보는 타일 제공자에게 전달됩니다. 배경 지도를 못 불러와도 장소 목록·주소를 확인할 수 있습니다. 운영 규모가 커지면 타일 이용 정책과 제공 방식을 검토하세요: https://operations.osmfoundation.org/policies/tiles/

검증(외부 서비스에 테스트 행을 쓰거나 SNS에 게시하지 않음):

```bash
python -m unittest discover -s tests -p 'test*.py'
node tests/test_device.cjs
node tests/test_rating.cjs
node tests/test_script.cjs
node tests/test_sharing.cjs
node tests/test_share_consent.cjs
```

## 2026-11-26: 가이드 검색과 쉬운 음식 서사

- 메인 식탁의 ‘서로 다른 부산 음식 다섯 가지’ 보조 문구를 없앴습니다. 미션은 기존처럼 서로 다른 음식 5개입니다.
- 가이드 검색은 음식 기록과 같은 /api/merchants를 사용합니다. 2글자부터 350ms 자동 검색하며 검색 버튼·Enter·한글 조합을 지원합니다. 확인 참여 매장(items), 공공 등록 매장(candidates), 전통시장(markets)을 모두 구분해 표시합니다. 등록만으로 소상공인 자격을 인정하지 않습니다.
- 12종의 story는 한국어·영어·중국어·일본어마다 쉬운 7문장입니다. ‘어묵과 물떡’과 ‘유부주머니’ 분류를 유지합니다. story_theme, history_note, sources로 지역 맥락·기원설·참고자료를 구분합니다. 상세 화면에서는 출처와 기원 주석을 접어 둡니다.
- 기획 의도는 가이드의 접을 수 있는 짧은 글에 담았습니다. 취향과 식사 조건을 먼저 살피고, 음식의 부산 역사를 만나고, 소중한 사람에게 밥상 이미지를 나누는 흐름입니다. 정이 부산만의 독점적인 문화이거나 번역이 어려워 한국만의 것이라는 주장은 하지 않습니다.
- 보상 디자인은 부산 음식 아크릴 자석과 미니 밥상 세트로 안내합니다. 이미지는 디자인 예시이며 수령처는 계속 협의 전 후보로 구분합니다.
- 기기 내 저장·사진 비업로드를 유지합니다. Google Sheets의 컬럼이나 Apps Script, Render 환경변수 변경은 없습니다.

추가 검증:

```bash
node tests/test_shop_search.cjs
node tests/test_reward_flow.cjs
node tests/test_narrative_ui.cjs
```
