#!/usr/bin/env python3
"""피클 데일리 대시보드 데이터 갱신기.

매일 아침 브리핑에서 이 스크립트를 한 번 돌리면
  · 구글 캘린더의 오늘 일정을 data/dashboard.json 의 schedule 에 반영하고
  · 새 마감/체크 항목을 items 에 병합하고
  · 완료 처리한 항목을 done 으로 바꾸고
  · generated_at / version 을 올린 뒤
  · (--push) GitHub 에 커밋·푸시합니다.

사용 예
-------
# 오늘 일정만 새로 고침
python3 scripts/update_dashboard.py --calendar

# 아침 브리핑 문장과 새 마감 2건을 넣고 바로 배포
python3 scripts/update_dashboard.py --calendar \
  --briefing "오늘은 09시 원수사 수납, 저녁엔 상페 전시회예요." \
  --add-json data/inbox.json --push

# 항목 완료 처리
python3 scripts/update_dashboard.py --done review-matjeom --push

data/inbox.json 형식 (브리핑이 새로 발견한 항목을 임시로 적어두는 파일)
[
  {"id": "new-item-1", "title": "...", "category": "finance",
   "status": "active", "due": "2026-12-10", "summary": "...", "detail": "...",
   "tags": ["보험"], "pin": null}
]

주의: 이 스크립트는 data/dashboard.json 만 읽고 쓴다.
data/sns-history.json (SNS 누적 기록) · data/gifticons.json · data/points-history.json ·
data/insurance.json (내 보험 계약·인출 이력) 은
별도 파일이라 여기서 덮어쓰지 않는다 — SNS 기록은 scripts/sns_snapshot.py 로 쌓는다.

카테고리: content | finance | life | apps  (today 는 일정 전용)
상태: urgent | active | waiting | done
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "dashboard.json"
# 아래 파일들은 이 스크립트가 건드리지 않는다 (누적 기록·보유 현황은 각자 갱신)
KEEP_APART = [
    ROOT / "data" / "sns-history.json",
    ROOT / "data" / "gifticons.json",
    ROOT / "data" / "points-history.json",
    ROOT / "data" / "seo.json",
    ROOT / "data" / "trials.json",
    ROOT / "data" / "meta-ads.json",
    ROOT / "data" / "creations.json",
    ROOT / "data" / "insurance.json",
    ROOT / "data" / "books.json",
]
INBOX = ROOT / "data" / "inbox.json"

VALID_CATEGORIES = {"content", "finance", "life", "apps", "today"}
VALID_STATUS = {"urgent", "active", "waiting", "done"}


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def now_kst() -> datetime:
    return datetime.now(KST)


def load() -> dict:
    if not DATA.exists():
        sys.exit(f"데이터 파일이 없습니다: {DATA}")
    with DATA.open(encoding="utf-8") as fp:
        return json.load(fp)


def save(data: dict) -> None:
    tmp = DATA.with_suffix(".json.tmp")
    with tmp.open("w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False, indent=2)
        fp.write("\n")
    tmp.replace(DATA)


def run(cmd: list[str], cwd: Path | None = None) -> tuple[int, str]:
    proc = subprocess.run(
        cmd, cwd=str(cwd or ROOT), text=True, capture_output=True, timeout=180
    )
    return proc.returncode, (proc.stdout or "") + (proc.stderr or "")


def dig_events(payload):
    """gog 응답 봉투({"ok":..,"data":{"result":[...]}})에서 이벤트 배열을 꺼낸다."""
    if isinstance(payload, list):
        return payload
    if not isinstance(payload, dict):
        return []
    for key in ("result", "events"):
        if isinstance(payload.get(key), list):
            return payload[key]
    data = payload.get("data")
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in ("result", "events"):
            if isinstance(data.get(key), list):
                return data[key]
    return []


def extract_json(text: str):
    """gog 출력에서 첫 JSON 객체/배열을 꺼낸다 (마커·로그가 섞여도 동작)."""
    for opener, closer in (("{", "}"), ("[", "]")):
        start = text.find(opener)
        end = text.rfind(closer)
        if start != -1 and end > start:
            try:
                return json.loads(text[start : end + 1])
            except json.JSONDecodeError:
                continue
    return None


# --------------------------------------------------------------------------- #
# calendar
# --------------------------------------------------------------------------- #
DECOR = "▶◀★☆■□●○◆◇※◎→←·•|\t "


def clean_title(title: str) -> str:
    """캘린더 제목의 장식 문자(▶◀★ 등)를 걷어낸다."""
    t = str(title).strip()
    while t and t[0] in DECOR:
        t = t[1:].strip()
    while t and t[-1] in DECOR:
        t = t[:-1].strip()
    return " ".join(t.split())


def normalize(title: str) -> str:
    return "".join(ch for ch in str(title).lower() if ch.isalnum())


def fetch_today_schedule(day: str, previous: list[dict] | None = None) -> list[dict]:
    """구글 캘린더에서 해당 날짜 일정을 가져와 schedule 형식으로 변환."""
    cmd = [
        "gog", "--readonly", "calendar", "events", "primary",
        "--from", f"{day}T00:00:00+09:00",
        "--to", f"{day}T23:59:59+09:00",
        "--all-pages",
        "--results-only",
        "--select", "id,summary,start,end,location",
    ]
    code, out = run(cmd)
    payload = extract_json(out)
    if not payload:
        print(f"[warn] 캘린더 응답을 해석하지 못했습니다 (exit {code}). 기존 schedule 유지.")
        return []

    if isinstance(payload, dict) and payload.get("ok") is False:
        print(f"[warn] 캘린더 조회 실패: {payload.get('message')}. 기존 schedule 유지.")
        return []
    events = dig_events(payload)
    if not isinstance(events, list):
        print("[warn] 캘린더 이벤트 형식이 예상과 다릅니다. 기존 schedule 유지.")
        return []

    rows, seen = [], set()
    for ev in events:  # 반복 일정은 원본 start 날짜가 아닌 '시각'만 사용한다
        if not isinstance(ev, dict):
            continue
        summary = clean_title(ev.get("summary") or "")
        if not summary:
            continue
        start = ev.get("start") or {}
        if isinstance(start, str):
            start_dt, all_day = start, len(start) <= 10
        else:
            start_dt = start.get("dateTime") or start.get("date") or ""
            all_day = bool(start.get("date")) and not start.get("dateTime")
        if not start_dt:
            continue
        time_txt = "종일" if all_day else start_dt[11:16]
        key = (summary, time_txt)
        if key in seen:
            continue
        seen.add(key)
        rows.append(
            {
                "date": day,
                "time": time_txt,
                "title": summary,
                "category": "finance" if any(
                    w in summary for w in ("수납", "회신", "계약", "보험", "청구", "카드")
                ) else "life",
                "place": (ev.get("location") or "").strip(),
                "note": "",
            }
        )

    # 기존 항목의 장소·메모·카테고리를 제목 매칭으로 이어받는다
    prev = previous or []
    by_norm = {normalize(p.get("title", "")): p for p in prev}
    for row in rows:
        match = by_norm.get(normalize(row["title"]))
        if not match:
            for key, old_row in by_norm.items():
                if key and (key in normalize(row["title"]) or normalize(row["title"]) in key):
                    match = old_row
                    break
        if match:
            row["place"] = row.get("place") or match.get("place", "")
            row["note"] = match.get("note", "")
            row["category"] = match.get("category", row["category"])

    rows.sort(key=lambda r: (r["time"] == "종일", r["time"]))
    return rows


# --------------------------------------------------------------------------- #
# items
# --------------------------------------------------------------------------- #
def merge_items(data: dict, new_items: list[dict]) -> tuple[int, int]:
    """id 기준 병합. 반환: (추가, 갱신)"""
    by_id = {it["id"]: it for it in data.get("items", [])}
    added = updated = 0
    for raw in new_items:
        item = dict(raw)
        if not item.get("id"):
            item["id"] = "item-" + now_kst().strftime("%Y%m%d%H%M%S")
        if item.get("category") not in VALID_CATEGORIES:
            item["category"] = "life"
        if item.get("status") not in VALID_STATUS:
            item["status"] = "active"
        if item["id"] in by_id:
            by_id[item["id"]].update(item)
            updated += 1
        else:
            data.setdefault("items", []).append(item)
            by_id[item["id"]] = item
            added += 1
    return added, updated


def mark_done(data: dict, ids: list[str], undo: bool) -> list[str]:
    """항목을 완료/완료 취소 처리한다. 되돌릴 때 원래 상태를 복원한다."""
    hit: list[str] = []
    for it in data.get("items", []):
        if it.get("id") not in ids:
            continue
        hit.append(it["id"])
        if undo:
            prev = it.pop("prev_status", None)
            it.pop("done_at", None)
            if it.get("status") == "done":
                it["status"] = prev if prev in VALID_STATUS else "active"
        else:
            if it.get("status") != "done":
                it["prev_status"] = it.get("status")
            it["status"] = "done"
            it["done_at"] = now_kst().strftime("%Y-%m-%d")
    return hit


def add_automation(data: dict, names: list[str]) -> int:
    auto = data.setdefault("automations", [])
    added = 0
    for n in names:
        n = n.strip()
        if n and n not in auto:
            auto.append(n)
            added += 1
    return added


# --------------------------------------------------------------------------- #
# git
# --------------------------------------------------------------------------- #
def git_push(message: str) -> bool:
    steps = [
        ["git", "add", "-A"],
        ["git", "commit", "-m", message],
        ["git", "push", "origin", "HEAD:main"],
    ]
    for cmd in steps:
        code, out = run(cmd)
        tail = out.strip().splitlines()[-1] if out.strip() else ""
        print(f"$ {' '.join(cmd)} -> {code} {tail}")
        if code != 0 and cmd[1] != "commit":
            return False
        if code != 0 and cmd[1] == "commit" and "nothing to commit" not in out:
            return False
    return True


# --------------------------------------------------------------------------- #
# main
# --------------------------------------------------------------------------- #
def main() -> int:
    ap = argparse.ArgumentParser(description="피클 데일리 대시보드 갱신")
    ap.add_argument("--calendar", action="store_true", help="구글 캘린더에서 오늘 일정 가져오기")
    ap.add_argument("--date", help="기준 날짜 (YYYY-MM-DD, 기본: 오늘)")
    ap.add_argument("--briefing", help="히어로 말풍선 한 줄 브리핑")
    ap.add_argument("--add-json", help="새 항목 JSON 파일 경로")
    ap.add_argument("--done", nargs="+", metavar="ID", help="완료 처리할 항목 id")
    ap.add_argument("--undo", nargs="+", metavar="ID", help="완료 취소할 항목 id")
    ap.add_argument("--add-automation", nargs="+", metavar="NAME", help="자동화 루틴 목록에 추가")
    ap.add_argument("--prune-done-days", type=int, default=45, help="완료 항목 보존 일수 (0=끄기)")
    ap.add_argument("--push", action="store_true", help="커밋 후 origin/main 으로 푸시")
    ap.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 결과만 확인")
    args = ap.parse_args()

    data = load()
    today = args.date or now_kst().strftime("%Y-%m-%d")
    meta = data.setdefault("meta", {})

    if args.calendar:
        rows = fetch_today_schedule(today, data.get("schedule"))
        if rows:
            # 캘린더에 잡힌 당일 일정으로 교체 (같은 날짜만)
            data["schedule"] = rows
            print(f"[calendar] {today} 일정 {len(rows)}건 반영")

    if args.briefing:
        meta["briefing"] = args.briefing.strip()
        print("[briefing] 갱신")

    if args.add_json:
        path = Path(args.add_json)
        if not path.is_absolute():
            path = ROOT / path
        if path.exists():
            with path.open(encoding="utf-8") as fp:
                payload = json.load(fp)
            items = payload if isinstance(payload, list) else payload.get("items", [])
            a, u = merge_items(data, items)
            print(f"[items] 추가 {a}건, 갱신 {u}건")
            if not args.dry_run:
                path.unlink()  # 처리한 inbox 는 비운다
        else:
            print(f"[warn] {path} 파일이 없습니다")

    if args.done:
        hit = mark_done(data, args.done, undo=False)
        print(f"[done] {', '.join(hit) if hit else '해당 없음'}")
    if args.undo:
        hit = mark_done(data, args.undo, undo=True)
        print(f"[undo] {', '.join(hit) if hit else '해당 없음'}")

    if args.add_automation:
        n = add_automation(data, args.add_automation)
        print(f"[automations] {n}개 추가")

    # 완료 항목 정리
    if args.prune_done_days > 0:
        cutoff = (now_kst() - timedelta(days=args.prune_done_days)).strftime("%Y-%m-%d")
        before = len(data.get("items", []))
        data["items"] = [
            it for it in data.get("items", [])
            if not (it.get("status") == "done" and (it.get("done_at") or "") < cutoff)
        ]
        removed = before - len(data["items"])
        if removed:
            print(f"[prune] 오래된 완료 항목 {removed}건 정리")

    meta["generated_at"] = now_kst().isoformat(timespec="seconds")
    meta["generated_date"] = today
    meta["version"] = int(meta.get("version") or 0) + 1
    data["meta"] = meta

    if args.dry_run:
        print("[dry-run] 파일을 쓰지 않았습니다")
        return 0

    save(data)
    print(f"[save] {DATA.relative_to(ROOT)} (v{meta['version']}, {meta['generated_at']})")

    if args.push:
        ok = git_push(f"chore: 데일리 대시보드 갱신 {today}")
        print("[push] 완료" if ok else "[push] 실패 — git 상태를 확인하세요")
        return 0 if ok else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
