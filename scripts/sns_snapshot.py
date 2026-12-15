#!/usr/bin/env python3
"""SNS·블로그 누적 기록(data/sns-history.json)에 하루치 스냅샷을 더한다.

매일 아침 `📊 SNS·블로그 채널 성과 및 글감 브리핑` 액션이 수집한 결과를
날짜별 스냅샷으로 누적할 때 쓴다. 같은 날짜가 이미 있으면 그 항목만 갱신한다.

사용 예
-------
python3 scripts/sns_snapshot.py --json /tmp/sns-2026-12-17.json
python3 scripts/sns_snapshot.py --json /tmp/sns-2026-12-17.json --push

입력 JSON (한 날짜 분량, 필요한 키만 넣으면 나머지는 null)
[
  {
    "date": "2026-12-17",
    "as_of": "2026-12-17 08:10",
    "bujalabs":  {"visitors_total": 110199, "visitors_today": 7, "neighbors": 4315, "new_posts": 0},
    "tax0story": {"visitors_total": 23661, "visitors_today": 9, "neighbors": 4683, "new_posts": 0},
    "threads_ddpartners": {"followers": 130, "recent_views_text": "17만회",
                           "top_post_likes": 144, "top_post_note": "원베일리 매물 글"},
    "threads_bujalab": {"followers": 1027, "recent_views": 3690, "net_followers_30d": -6},
    "instagram": {"bujalab_followers": null, "ddpartners_followers": null},
    "youtube": {"total_views": 4051, "video_count": 28, "new_uploads": 0},
    "highlights": "한 줄 요약",
    "recommended_topics": [{"title": "...", "channel": "...", "why": "...", "format": "..."}],
    "recommended_note": "보조 소재 메모",
    "source": "work/2026-12-17-sns/summary.md"
  }
]

값을 확인하지 못한 항목은 null 로 둔다(추정 금지).
dashboard.json 과 분리된 파일이라 `scripts/update_dashboard.py` 는 이 파일을 건드리지 않는다.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "sns-history.json"

CHANNEL_KEYS = {
    "bujalabs": ["visitors_total", "visitors_today", "neighbors", "new_posts"],
    "tax0story": ["visitors_total", "visitors_today", "neighbors", "new_posts"],
    "threads_ddpartners": ["followers", "recent_views_text", "top_post_likes", "top_post_note"],
    "threads_bujalab": ["followers", "recent_views", "net_followers_30d"],
    "instagram": ["bujalab_followers", "ddpartners_followers"],
    "youtube": ["total_views", "video_count", "new_uploads"],
}


def normalize(entry: dict) -> dict:
    """채널별 키를 모두 채우고, 없는 값은 null 로 둔다."""
    out = {"date": entry["date"]}
    out["as_of"] = entry.get("as_of")
    for ch, keys in CHANNEL_KEYS.items():
        src = entry.get(ch) or {}
        out[ch] = {k: src.get(k) for k in keys}
        for extra in ("note",):
            if extra in src:
                out[ch][extra] = src[extra]
    out["highlights"] = entry.get("highlights")
    out["recommended_topics"] = entry.get("recommended_topics")
    out["recommended_note"] = entry.get("recommended_note")
    out["source"] = entry.get("source")
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="SNS 누적 기록에 하루치 스냅샷 추가")
    ap.add_argument("--json", required=True, help="스냅샷 JSON 파일 경로 (목록 또는 단일 객체)")
    ap.add_argument("--push", action="store_true", help="커밋 후 origin/main 으로 푸시")
    ap.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 결과만 확인")
    args = ap.parse_args()

    if not DATA.exists():
        sys.exit(f"데이터 파일이 없습니다: {DATA}")
    payload = json.loads(Path(args.json).read_text(encoding="utf-8"))
    entries = payload if isinstance(payload, list) else [payload]

    doc = json.loads(DATA.read_text(encoding="utf-8"))
    history = doc.setdefault("history", [])
    by_date = {e.get("date"): e for e in history}

    for raw in entries:
        if not raw.get("date"):
            sys.exit("date 가 없는 항목이 있습니다")
        item = normalize(raw)
        if item["date"] in by_date:
            by_date[item["date"]].update(item)
            print(f"[update] {item['date']} 기존 기록 갱신")
        else:
            history.append(item)
            by_date[item["date"]] = item
            print(f"[add] {item['date']} 새 기록")

    history.sort(key=lambda e: str(e.get("date")))
    meta = doc.setdefault("meta", {})
    meta["updated_at"] = datetime.now(KST).isoformat(timespec="seconds")
    if entries:
        latest = max(entries, key=lambda e: str(e.get("date")))
    else:
        latest = None

    if args.dry_run:
        print("[dry-run] 파일을 쓰지 않았습니다")
        return 0

    tmp = DATA.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(DATA)
    print(f"[save] {DATA.relative_to(ROOT)} · 기록 {len(history)}개" + (f" (최신 {latest['date']})" if latest else ""))

    if args.push:
        for cmd in (
            ["git", "add", "-A"],
            ["git", "commit", "-m", f"chore: SNS 누적 기록 {latest['date'] if latest else ''}".strip()],
            ["git", "push", "origin", "HEAD:main"],
        ):
            proc = subprocess.run(cmd, cwd=str(ROOT), text=True, capture_output=True, timeout=180)
            tail = (proc.stdout or proc.stderr or "").strip().splitlines()
            print(f"$ {' '.join(cmd)} -> {proc.returncode} {tail[-1] if tail else ''}")
            if proc.returncode != 0 and not (cmd[1] == "commit" and "nothing to commit" in (proc.stdout or "")):
                return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
