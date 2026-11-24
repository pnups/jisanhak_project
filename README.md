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

`settings.json`, `foods.json`, `pickup_locations.json`, `server.py`, `static/`을 저장소에 포함해야 합니다. 개인 `.env`, 비밀키, 가상환경, 예전 DB는 올리지 않습니다. Google Sheets 연결의 기존 환경변수와 Apps Script v3는 유지합니다.

현재 프로토타입은 공개 음식점 목록 선택·전통시장 코드 선택·가게명 직접 입력을 허용하고 소상공인 확인 여부를 구분합니다. 확인 매장만으로 제한하려면 settings.json의 require_verified_merchants를 true, allow_unverified_merchants를 false로 바꾸고 실제 확인 매장 자료를 등록해야 합니다.

## 2026-11-25: 음식 안내·밥상 이미지 공유·수령처 지도

- 음식은 12종을 유지합니다. foods.json의 dietary에 대표 조리법의 알레르기 재료, 추가 확인 재료, 비건/알코올 상태와 출처가 있습니다. 이는 매장 인증 정보가 아니며 비건·무알레르기·할랄을 보장하지 않습니다. 금정산성막걸리의 밀누룩도 표시합니다.
- 식탁 5칸 완성 → 밥상 이미지 만들기 → PNG 다운로드 또는 휴대폰 이미지 공유 → 굿즈 수령 안내 순서입니다. table-image.js가 1080×1440 PNG를 브라우저에서 만듭니다. 별도의 이미지 생성 서버나 사진 업로드가 없습니다.
- 기본 이미지는 음식 그림입니다. 내 사진 모드는 별도 확인을 받고, 영수증으로 구분된 사진은 제외합니다. 사진 자체에 들어 있는 얼굴·영수증·개인정보를 자동으로 찾아 지우지는 않으므로 음식 사진만 선택해야 합니다. 설문·매장명·별점은 이미지에 추가하지 않습니다.
- 이미지 파일 공유를 지원하는 HTTPS 브라우저에서는 Web Share API로 준비된 PNG File을 넘깁니다. 설치된 카카오톡·SNS 앱이 공유창에 표시될지는 기기/브라우저에 따릅니다. 특정 앱으로 자동 게시하거나 전송 성공·실제 게시 여부를 검증하지 않습니다. 카카오 JavaScript 앱 키는 필요 없습니다.
- 공유창 취소, 공유 오류, 다운로드만으로는 굿즈 안내가 열리지 않습니다. 파일 공유가 안 되면 다운로드 후 앱에서 직접 보내고 명시적으로 완료 확인을 합니다. 이 경우 share_completion.method는 manual입니다. 공유 완료 상태는 이 브라우저에만 저장하며, 음식 기록을 수정/삭제하면 해제합니다. 이는 프로토타입 UI 흐름이며 부정 수령 방지 인증은 아닙니다.
- 실제 굿즈 접수·배송·현장 재고 관리 기능은 없습니다. 기존 DEMO 신청은 데이터 제출 확인과 이미지 공유를 모두 마친 뒤만 동작합니다. 구글 시트 집계는 기존 명시적 식탁 제출 방식과 기존 Apps Script v3를 그대로 사용합니다. 이 변경 때문에 Apps Script나 Render 환경변수를 바꿀 필요가 없습니다.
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
