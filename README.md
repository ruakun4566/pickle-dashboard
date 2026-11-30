# 🥒 피클 데일리 — R 님의 오늘 챙길 것

매일 아침, 피클이 R 님 대신 모아 둔 **일정 · 마감 · 루틴 · 운영 중인 웹앱**을 한 화면에서 보는 대시보드입니다.
정적 페이지라 GitHub Pages에서 바로 열리고, 데이터는 `data/dashboard.json` 한 파일에서 읽습니다.

- **사이트**: https://ruakun4566.github.io/pickle-dashboard/
- **저장소**: https://github.com/ruakun4566/pickle-dashboard

## 구성

| 경로 | 역할 |
| --- | --- |
| `index.html` | 화면 구조 (히어로 · 마감 임박 · 탭 · 목록) |
| `css/style.css` | 따뜻한 크림톤 디자인, 다크 모드, 반응형 |
| `js/app.js` | JSON 렌더링, 탭·검색·상태 필터, 완료 체크(localStorage) |
| `data/dashboard.json` | **모든 내용이 여기에 있습니다** (일정·항목·루틴) |
| `scripts/update_dashboard.py` | 아침 브리핑에서 JSON을 갱신하고 커밋·푸시 |
| `assets/isometric-room.png` | 아이소메트릭 작업실 일러스트 |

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

## 화면에서 할 수 있는 것

- 상단 4칩(마감 임박 / 오늘 일정 / 자동화 루틴 / 운영 웹앱)을 눌러 바로 이동
- 탭: 전체(마감순) · 오늘 일정 · 체험단·블로그 · 금융·보험·청약 · 관심사·생활 · 내 웹앱·프로젝트
- 검색(`/` 키)과 상태 필터(긴급·진행중·대기·완료)
- 카드를 누르면 상세 내용 펼침, `완료 표시`는 이 브라우저(localStorage)에만 저장
- 우상단 🌙 버튼으로 다크 모드

## 직접 고치고 올리기

```bash
git clone https://github.com/ruakun4566/pickle-dashboard.git
cd pickle-dashboard
python3 -m http.server 8080   # http://localhost:8080
```

`data/dashboard.json` 만 고쳐도 화면이 바뀝니다. 커밋 후 `git push` 하면 1분 안에 Pages에 반영됩니다.
