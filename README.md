# 🥒 피클 데일리 — R 님의 오늘 챙길 것

매일 아침, 피클이 R 님 대신 모아 둔 **일정 · 마감 · 루틴 · 운영 중인 웹앱**을 한 화면에서 보는 대시보드입니다.
정적 페이지라 GitHub Pages에서 바로 열리고, 데이터는 `data/dashboard.json` 한 파일에서 읽습니다.

- **사이트**: https://ruakun4566.github.io/pickle-dashboard/
- **저장소**: https://github.com/ruakun4566/pickle-dashboard

## 구성

| 경로 | 역할 |
| --- | --- |
| `index.html` | 화면 구조 (인사 카드 · **내 웹앱 바로가기**(고정) · 지금 먼저 볼 것 · 탭 · 목록 · 잠금 화면) |
| `css/style.css` | 아이보리/화이트 카드형 디자인, 다크 모드, 반응형 |
| `js/app.js` | JSON 렌더링, 탭·검색·삭제/복원(localStorage), 비밀번호 잠금 |
| `data/dashboard.json` | **오늘 화면 내용** (일정·항목·루틴) |
| `data/sns-history.json` | 📊 SNS·블로그 **누적 기록** (날짜별 스냅샷) — dashboard.json 과 별도라 덮어써도 유지 |
| `data/gifticons.json` | 🎁 기프티콘 보유 현황 (만료 임박순) — 별도 파일 |
| `data/points-history.json` | ✈️ 마일리지·포인트 **잔액 기록** — 별도 파일 |
| `data/seo.json` | ✍️ 블로그 SEO **글감·제목·키워드·작성 우선순위** — 별도 파일 |
| `data/news.json` | 📰 보험·경제·연금 **뉴스 브리핑** (날짜·오전/저녁별 누적 보관) — 별도 파일 |
| `data/trials.json` | 🎯 체험단 **진행·발표 대기 · 플랫폼별 현황 · 추천 후보** — 별도 파일 |
| `data/meta-ads.json` | 📣 메타 광고 **세팅 내역·게시 전 확인 목록** — 별도 파일 |
| `data/creations.json` | 🎨 제작물 **이미지·영상·문서·웹앱 누적 목록** — 별도 파일 |
| `data/insurance.json` | 🛡️ 내 보험 **가입 계약 · 월별 인출 이력 · 실효 D-day** — 별도 파일 |
| `data/books.json` | 📚 독서 · **소장 도서·독서록·독파 챌린지** 초기/예시 데이터 — 별도 파일 (수정분은 기기 localStorage) |
| `scripts/update_dashboard.py` | 아침 브리핑에서 `dashboard.json` 을 갱신하고 커밋·푸시 |
| `scripts/add_creation.py` | 새로 만든 이미지·영상·문서를 `creations.json` 에 누적 (원본은 `assets/` 로 복사) |
| `scripts/sns_snapshot.py` | 날짜별 SNS 스냅샷을 `sns-history.json` 에 누적(같은 날짜는 갱신) |
| `assets/isometric-room.png` | 아이소메트릭 작업실 일러스트 (현재 화면에서는 미사용) |

## 매일 아침 갱신하는 법

```bash
python3 scripts/update_dashboard.py --calendar --push
```

- `--calendar` : 구글 캘린더의 **오늘** 일정을 `schedule` 에 반영
- `--briefing "한 줄"` : 히어로 말풍선 문장 교체
- `--add-json data/inbox.json` : 새 마감 항목 병합 (처리 후 inbox 파일은 비워짐)
- `--done <id>` / `--undo <id>` : 완료 처리 / 되돌리기
- `--add-automation "새 루틴"` : 자동화 루틴 목록에 추가
- `--dry-run` : 파일을 쓰지 않고 미리보기
- `--push` : `git add -A && commit && push origin main`

아침 브리핑 액션(`scheduled-actions/my-day-preparation/action.md`)에 이 명령을 넣어 두어서, 매일 06:28 브리핑이 나간 뒤 대시보드가 자동으로 갱신·배포됩니다.

브리핑이 새 마감을 발견하면 `data/inbox.json` 에 아래 형식으로 적어두고 위 명령을 한 번 실행하면 됩니다.

```json
[
  {
    "id": "meritz-jan",
    "title": "메리츠 1월 보험료 출금 확인",
    "category": "finance",
    "status": "urgent",
    "due": "2027-01-01",
    "summary": "월 31,720원 · 출금 확인 필요",
    "detail": "통장 잔액과 출금 결과 확인",
    "tags": ["보험", "출금"],
    "pin": 1
  }
]
```

- `category`: `content`(체험단·블로그) · `finance`(금융·보험·청약) · `life`(관심사·생활) · `apps`(내 웹앱·프로젝트)
- `status`: `urgent`(긴급) · `active`(진행중) · `waiting`(대기) · `done`(완료)
- `pin`: 1~3을 주면 상단 "지금 가장 먼저 볼 것" 카드로 고정됩니다.

## 🔗 내 웹앱 바로가기 (고정 영역)

인사 카드 바로 아래 **「내 웹앱 · 시트 바로가기」** 카드 8장이 항상 보입니다. 라이브 배포된 웹앱 7개와 치아보험 리드 DB 구글 시트 1개의 이름과 링크(새 탭 열기)를 한 번에 누를 수 있습니다.

- **`index.html` 에 직접 적혀 있습니다.** 매일 도는 `scripts/update_dashboard.py` 는 `data/dashboard.json` 만 고쳐 쓰기 때문에, 데이터를 갱신·푸시해도 이 목록은 지워지지 않습니다.
- 새 웹앱을 배포하면 `index.html` 의 `<section class="apps-shortcuts">` 안에 `<a class="app-card">` 한 장을 복사해 이름·한 줄 설명·주소만 바꿔 넣고 커밋하면 됩니다.
- 카드 이름 옆에 **`공개`** 또는 **`🔒 비밀번호`** 배지를 붙여, 누구나 열리는 앱과 비밀번호를 넣어야 열리는 앱을 구분합니다.
- 현재 고정 링크 (2026-12-21 기준)
  - 🔒 비밀번호: 피클 데일리(이 화면) · 하루연금 · 든든파트너스 전산
  - 🔒 구글 로그인: [메타광고] 든든파트너스 치아보험 리드 DB 시트(`1NV2rQoiy1bEhUpXXh2-0Animt839KJSiXilHpnfrYOU`) — 📣 메타 광고 탭 상단에도 같은 바로가기 버튼이 있습니다
  - 🌐 공개: 연금 비교 웹앱 · 은퇴자산계산기 · 영어 학습 웹앱 · 든든한금융파트너스

## 화면에서 할 수 있는 것

맨 위 전환 버튼으로 **📋 오늘 / 📰 뉴스 브리핑 / 📊 SNS·블로그 / ✍️ SEO·글감 / 🎯 체험단 / 🎁 기프티콘 / ✈️ 마일리지·포인트 / 🛡️ 내 보험 / 📣 메타 광고 / 🎨 제작물** 아홉 화면을 오갑니다.

> **삭제 · 복원**(2026-12-17 16:18 R 님 지시): 동그란 ✓ 완료 체크를 없애고 기프티콘 탭과 같은 **[삭제]** 버튼으로 바꿨습니다 — 오늘 탭의 할 일·일정, 체험단 선정 건·추천 후보, 마일리지·포인트 소멸 일정, 메타 광고 게시 전 체크리스트. [삭제]를 누르면 목록에서 사라지고 **각 목록 맨 아래 '🗑 삭제한 항목'** 에 모이며, [복원] 또는 [전체 복원]으로 되살립니다(`localStorage` `pickle-daily-hidden-v1`, 기기별 저장). 기프티콘 탭은 기존 ✓ + [삭제] + [삭제된 항목 복원] 방식을 그대로 둡니다.

### 📋 오늘 (기본)
- 인사 카드: 오늘 날짜와 한 줄 브리핑, 요약 칩 3개(긴급 · 오늘 일정 · 진행중) — 칩을 누르면 바로 걸러집니다
- 내 웹앱 · 시트 바로가기: 라이브 웹앱 7개와 치아보험 리드 DB 시트 1개를 이름·한 줄 설명·배지와 함께 항상 표시(새 탭 열기)
- "지금 먼저 볼 것": `pin` 1~3 항목을 마감순으로 먼저 보여줌
- 탭: 전체 · 오늘 일정 · 체험단·블로그 · 금융·보험·청약 · 관심사·생활 · 내 웹앱 (개수 표시)
- 검색(`/` 키), 카드를 누르면 상세 펼침, **[삭제]** 로 목록에서 지우기(이 브라우저에만 저장) — 지운 건은 목록 맨 아래 '🗑 삭제한 항목'에서 [복원]
- 우상단 🔒 = 비밀번호 설정, 🌙 = 다크 모드

### 📊 SNS·블로그
- 최신 스냅샷 카드 6종: bujalabs · tax0story · 스레드 `@your_ddpartners` · 스레드 `@buja.lab` · 인스타 2계정 · 유튜브 텍스머니랩. 현재 수치 + **직전 기록 대비 증감 배지**(양수 초록 / 음수 빨강)
- 변화 추이 차트: **일일 방문(선)** · 이웃 수 · 스레드 팔로워 · 유튜브 총 조회를 눌러 전환 (inline SVG, 외부 라이브러리 없음). 누적 방문은 위 스냅샷 카드와 아래 표에서 확인합니다.
- 날짜별 누적 비교표(최신순, 가로 스크롤) — 날짜별 수치와 증감을 나란히
- 최신 핵심 인사이트 + 추천 글감 3종 카드 (정보 카드라 완료 체크 없음)

### 🎁 기프티콘
- 보유 전체 · 카카오 선물함 · 테라박스 발굴 · 사용 가능 요약 카드
- 만료 임박순 목록: 교환처·상품명·가액·유효기간·**D-day(오늘 날짜로 자동 계산)**·출처·바코드/주문번호 뒷자리
- **D-7 이하 및 만료 건은 빨강/만료 배지**
- 행마다 ✓ 완료 체크와 **[삭제]** — 사용한 기프티콘을 목록에서 지우고, 목록 아래 **[삭제된 항목 복원]** 으로 되살립니다(`localStorage` `pickle-daily-gifti-hidden-v1`)

### 🎯 체험단 (`data/trials.json`)
- 오늘의 핵심 3줄 · 요약 카드(발표·결과 대기 / 선정·제출 / 체리뷰 / 오늘 신규 응모)
- **선정된 체험단**: 선정된 건만 표시하고 발표 대기·미선정 건은 숨김(2026-12-17 R 님 지시). **D-day를 가장 크게** 표시하고 그 아래 제출 기한 날짜
- 삭제는 [삭제] → 목록 맨 아래 '삭제한 항목'에서 [복원]
- **플랫폼별 현황**: 레뷰·리뷰플레이스·포포몬·체리뷰·리뷰노트·애드썸·카카오 선물·클라우드리뷰/데일리뷰·chlog 계정·세션 상태와 건수
- **오늘의 추천 후보**: 캠페인명·플랫폼·경쟁률·마감일·주요 요건·바로가기 링크(추천 순서)
- ✓ 완료 체크(또는 [삭제])는 선정 건 행과 추천 후보 카드에만 (플랫폼별 현황은 현황판이라 없음)

### ✈️ 마일리지·포인트
- 항목별 최신 잔액 카드(대한항공·아시아나·스마일캐시·네이버페이·라이프케어몰·한국갤럽) + 직전 확인 대비 증감
- 항목별 잔액 추이 차트 · 날짜별 잔액 표 · 소멸·통합 일정과 다가오는 확인 목록
- [삭제]는 **소멸·통합 일정** 행에만 (잔액 카드에는 없음) · 지운 일정은 블록 맨 아래에서 [복원]

## 📚 독서 · 책장정리 (`data/books.json` + `localStorage`)

R 님 지시(2026-12-17 22:33) — *"데일리 대시보드에 독서 책장정리 탭을 만들고 싶어 [🔖 독서록] | [📚 소장 도서] | [🎯 독파 챌린지]"*.
탭을 열면 **화면 아래 하단 메뉴 3개**가 붙어 있고(데스크톱은 가운데 정렬), 모바일·라이트/다크 모드 모두 같은 화면입니다.

- **🔖 독서록**: 책 · 별점(1~5) · 인상 깊은 문장 · 한 줄 감상 · 날짜. ✏️ 수정 / 🗑 삭제, 목록 위에 별점 평균
- **📚 소장 도서**: 상태 필터(전체/읽는 중/완독/안 읽음) + 형태 필터(종이책·전자책·웹소설·웹툰)
  - 책마다 진도 단위(`권`·`화`·`쪽`·`%`)와 `현재 / 전체` 진행률 바
  - 모바일에서도 누르기 쉬운 **[+1] [+5] [−1]** 원터치 버튼 · [완독] · ✏️(직접 수정/삭제) · [＋ 새 책 추가]
  - 현재가 전체에 닿으면 자동으로 **완독**(완독일 기록) 처리, −1로 내리면 다시 '읽는 중'
- **🎯 독파 챌린지**: 연간(2026/2027) 목표 권수와 진행률 · 이번 달 목표 · **지금 읽는 책 자동 연동**(+1 버튼) · 연속 독서 기록(14일) · 챌린지 목록(연간·월간) + 완독한 책
- **저장**: 고친 내용은 이 기기 브라우저 `localStorage` `pickle-daily-books-v1` 에 통째로 저장됩니다(기기별). 폰↔PC로 옮길 때는 **[📋 JSON 복사] → [📥 불러오기]** 로 붙여넣으면 됩니다.
- **구조**: `books[]`(`id`·`title`·`author`·`form`(paper/ebook/webtoon)·`status`(unread/reading/done)·`unit`·`current`·`total`·`note`·`startedAt`·`finishedAt`·`sample`) · `logs[]`(`bookId`·`title`·`rating`·`quote`·`review`·`date`·`sample`) · `challenge`(`year`·`goals{연도:권수}`·`monthGoals{'YYYY-MM':권수}`)
- `sample: true` 인 항목은 화면에 **'예시'** 배지가 붙고, ✏️로 고치거나 저장하면 사라집니다.
- `dashboard.json` 과 별도 파일이라 매일 아침 `update_dashboard.py` 가 건드리지 않습니다(`KEEP_APART`).

## 📊 SNS 누적 기록 쌓는 법 (매일 아침)

아침 08:00 `📊 SNS·블로그 채널 성과 및 글감 브리핑` 액션이 수집한 결과를 날짜별로 남깁니다.

```bash
# 1) 수집 결과를 한 날짜 분량 JSON 으로 정리 (없는 값은 null)
# 2) 누적 (같은 날짜가 있으면 그 항목만 갱신)
python3 scripts/sns_snapshot.py --json /tmp/sns-2026-12-17.json --push
```

- 파일 구조: `meta` + `history[]`(날짜 오름차순). 각 항목의 `bujalabs` / `tax0story` / `threads_ddpartners` / `threads_bujalab` / `instagram` / `youtube` / `highlights` / `recommended_topics`
- 형식 예시는 `scripts/sns_snapshot.py` 상단 주석에 있습니다.
- **확인하지 못한 값은 `null`** 로 둡니다(추정 금지). 인스타는 로그인 벽에 막힌 회차가 있어, 최신 회차가 null이면 화면이 마지막 확인치와 그 날짜를 함께 보여줍니다.
- `data/dashboard.json` 은 `update_dashboard.py` 가 매일 새로 쓰지만, 위 파일들(`sns-history.json`·`gifticons.json`·`points-history.json`·`seo.json`·`trials.json`·`meta-ads.json`·`creations.json`)은 **손대지 않습니다.**

## 📰 뉴스 브리핑 (`data/news.json`)

- 구조: `updatedAt` · `asOfLabel` · `note` · `days[]`(최신순 누적)
- 각 day: `id` · `date` · `dateLabel` · `slot`(`morning`/`evening`) · `slotLabel` · `headline` · `categories[]`
- 각 카테고리: `key`(`insurance`/`economy`/`pension`) · `name` · `icon` · `summary` · `items[]`
- 각 항목: `title` · `summary` · `points[]` · `source` · `link`
- 날짜 칩을 눌러 이전 브리핑도 다시 볼 수 있습니다. 매일 03:00(오전 브리핑) / 19:00(저녁 결산)에 새 day를 `days` 맨 앞에 추가합니다.
- `dashboard.json`과 별도 파일이라 매일 아침 `update_dashboard.py`가 건드리지 않습니다.

## ✍️ SEO · 글감 (`data/seo.json`)

- 구조: `items[]`(본문 카드, `rank` 오름차순) · `secondary[]`(밀린 소재) · `asOfLabel` · `orderNote` · `note`
- 각 항목: `rank` · `title`(먼저 **굵게** 표시) · `keywords[]`(제목 **아래**에 `#키워드` 칩) · `blog`/`blogLabel`(bujalabs·tax0story) · `priorityWhy`(왜 이 순위인지) · `format` · `reuse` · `est`
- 화면은 `rank` 순으로 정렬해 보여 주고, `secondary` 는 4순위부터 이어서 붙입니다(별도 블록).

## 📣 메타 광고 (`data/meta-ads.json`)

- 구조: `summary[]`(진행 상태·광고계정·결제수단·예산 카드) · `setup[]`(캠페인·광고 세트·인스턴트 양식·소재) · `checklist[]`(게시 전 R 님 확인·결정 필요 항목) · `asOfLabel` · `note`
- [삭제]는 **게시 전 체크리스트(`checklist[]`)** 항목에만 (세팅 현황·요약 카드에는 없음) · 지운 항목은 블록 맨 아래에서 [복원]
- SEO·글감 카드(`data/seo.json`)는 정보 카드라 삭제 버튼이 없습니다
- `setup[].rows[]`: `{k, v, href?}` — `href` 가 있으면 링크로 표시
- `kind: "creative"` 인 항목은 `image`(썸네일)·`imagePreview`(미리보기 화면)·`quote`(접어 둔 기본 문구)를 함께 표시
- `checklist[].options[]`: 선택지(a·b·c·d) 목록, `tag` 는 `결정 필요`·`필수`·`권고` 배지
- 이미지: `assets/meta-ad-creative.jpg`(광고 소재 원본) · `assets/meta-ad-preview.png`(광고 관리자 미리보기 화면)
- `dashboard.json` 과 별도 파일이라 매일 아침 `update_dashboard.py` 가 건드리지 않습니다. 세팅이 바뀌면 이 파일만 갱신하면 됩니다.
- 매일 아침 SNS 스캔(`work/YYYY-MM-DD-sns/summary.md`)의 「추천 글감」을 옮겨 적으면 됩니다.

## 🎨 제작물 (`data/creations.json`)

R 님 지시(2026-12-17 20:58) — *"앞으로 이미지든 영상이든 무엇이든 만들면 항상 데일리 대시보드에 저장해줘"*.
새로 만든 것(이미지 · 영상 · 문서 · 웹앱)을 **한 건씩 누적**해 두는 탭입니다.

- 구조: `items[]`(제작일 최신순) · `asOfLabel` · `note`
- 각 항목: `id` · `title` · `kind`(`image`\|`video`\|`doc`\|`app`\|`other`) · `kindLabel` · `typeLabel`(예: `이미지 (PNG · 1080×1350)`) · `madeAt` · `madeAtLabel` · `file`(원본 경로) · `download` · `fileLabel` · `summary` · `captions[]`({label, text, note}) · `tags[]` · (영상은 `poster`)
- 카드: 미리보기 썸네일 → 누르면 **크게 보기(모달)** + `⬇ 원본 내려받기` / `↗ 새 탭` · 한 줄 멘트는 접어 두고 펼쳐 봄 · [삭제]/[복원]
- 상단 요약 카드: 누적 건수(유형별) · 최근 제작 · 원본 보관 위치 · 유형 칩(전체/이미지/영상/문서/웹앱)

### 새 제작물 추가하는 법

```bash
# 원본을 assets/ 로 복사하면서 한 건 추가 (권장)
python3 scripts/add_creation.py --src ~/다운로드/poster.png \
  --title "4층 연금 안내 1p" --kind image \
  --type "이미지 (PNG · 1080×1350)" --made-at 2026-12-17 \
  --summary "한 줄 설명" --tags 연금,인포그래픽 --push

# 한 줄 멘트(captions)까지 넣을 때는 JSON 으로 여러 건 한번에
python3 scripts/add_creation.py --json /tmp/creations.json --push
```

- `--src` 는 실행한 폴더 기준 상대경로(없으면 저장소 기준). 원본을 `assets/` 로 복사하고 `file`·`download` 를 채웁니다.
- 같은 `id` 가 이미 있으면 중복으로 쌓지 않고 그 항목만 갱신합니다.
- PNG·JPEG 는 가로×세로·용량을 읽어 `fileLabel` 을 자동으로 만듭니다.
- `dashboard.json` 과 별도 파일이라 매일 아침 `update_dashboard.py` 가 건드리지 않습니다.
- 첫 등록: `assets/4tier-pension-1p.png` — 「4층 연금 안내 1p 인포그래픽 (국민연금 최상단)」 (2026-12-17)

## 🔒 비밀번호 잠금 (v2)

정적 페이지라서 **URL을 아는 사람은 파일을 내려받을 수 있습니다.** 이 잠금 화면은 같은 화면을 열었을 때의 1차 잠금 장치이고, 진짜 보호는 저장소·배포를 비공개로 두는 것입니다.

- **비밀번호는 `1112` 하나로 통일**되어 있습니다(피클 데일리 · 하루연금 · 든든파트너스 전산 공통). 처음 여는 기기에서도 반드시 입력해야 열립니다.
- 비밀번호는 코드에 **솔트 + SHA-256 해시**로만 두고 평문은 두지 않습니다. `file://` 처럼 Web Crypto가 없는 환경에서는 내장 대체 해시로 비교합니다.
- 「이 브라우저에서는 다시 묻지 않기」를 켜면 그 브라우저에 한해 자동으로 열립니다(끄면 탭을 닫을 때 다시 잠김).
- 우상단 🔒 → ① 지금 바로 잠그기 ② 비밀번호 안내(확인 후 표시)
- 로그인 화면 **`비밀번호를 잊으셨나요? · 본인확인`** → 생년월일 6자리 + 휴대폰 번호 뒷자리 4자리를 입력하면 등록된 해시와 대조해 본인확인 후 비밀번호를 알려 줍니다. 입력값은 저장하지 않습니다.
- 연속으로 틀리면 대기 시간이 늘어납니다(5회부터 60초 → 최대 900초).
- 세션 키를 v2로 올렸기 때문에(`pickle-daily-session-v2`·`pickle-daily-keep-v2`) 예전 자동 로그인은 한 번 무효화됩니다.
- 검색엔진 색인 차단: `<meta name="robots" content="noindex, nofollow">`

## 직접 고치고 올리기

```bash
git clone https://github.com/ruakun4566/pickle-dashboard.git
cd pickle-dashboard
python3 -m http.server 8080   # http://localhost:8080
```

`data/dashboard.json` 만 고쳐도 화면이 바뀝니다. 커밋 후 `git push` 하면 1분 안에 Pages에 반영됩니다.
