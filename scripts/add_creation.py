#!/usr/bin/env python3
"""🎨 제작물(data/creations.json)에 새 산출물을 한 건 더한다.

R 님 지시(2026-12-17 20:58) — "앞으로 이미지든 영상이든 무엇이든 만들면
항상 데일리 대시보드에 저장해줘". 새로 만든 이미지·영상·문서·웹앱을
`data/creations.json` 의 items[] 에 누적하고 대시보드 🎨 제작물 탭에 띄운다.

사용 예
-------
# 파일 하나 붙이기 (assets/ 로 복사까지)
python3 scripts/add_creation.py --src downloads/poster.png \
  --title "4층 연금 안내 1p 인포그래픽" --kind image \
  --type "이미지 (PNG · 1080×1350)" --made-at 2026-12-17 \
  --summary "한 줄 설명" --tags 연금,인포그래픽 --push

# 여러 건·한 줄 멘트까지 넣을 때는 JSON 으로
python3 scripts/add_creation.py --json /tmp/creations-2026-12-17.json --push

입력 JSON (한 건 또는 배열)
[
  {
    "src": "downloads/poster.png",          // 있으면 assets/ 로 복사
    "title": "제목",
    "kind": "image",                        // image | video | doc | app | other
    "typeLabel": "이미지 (PNG · 1080×1350)",
    "madeAt": "2026-12-17",
    "summary": "무엇을 만든 것인지 한두 줄",
    "captions": [{"label": "4층 · 국민연금", "text": "…", "note": "…"}],
    "tags": ["연금", "인포그래픽"]
  }
]

- `src` 는 작업 폴더 기준 상대경로다. 원본을 `assets/` 로 복사하고 file·download 를 채운다.
- 같은 id 가 이미 있으면 그 항목을 갱신한다(중복 누적 없음).
- JSON·PNG·JPEG 파일은 가로×세로와 용량을 읽어 fileLabel 을 자동으로 만든다.
- dashboard.json 과 분리된 파일이라 `scripts/update_dashboard.py` 는 건드리지 않는다.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import struct
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "creations.json"
ASSETS = ROOT / "assets"

KINDS = {"image": "이미지", "video": "영상", "doc": "문서", "app": "웹앱", "other": "기타"}
WEEKDAY = "월화수목금토일"


def now_kst() -> datetime:
    return datetime.now(KST)


def image_size(path: Path):
    """PNG·JPEG 가로×세로. 모르면 None."""
    try:
        head = path.read_bytes()[:32]
    except Exception:
        return None
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", head[16:24])
        return w, h
    if head[:2] == b"\xff\xd8":
        try:
            data = path.read_bytes()
            i = 2
            while i < len(data) - 9:
                if data[i] != 0xFF:
                    i += 1
                    continue
                marker = data[i + 1]
                if marker in (0xC0, 0xC1, 0xC2, 0xC3):
                    h, w = struct.unpack(">HH", data[i + 5:i + 9])
                    return w, h
                seg = struct.unpack(">H", data[i + 2:i + 4])[0]
                i += 2 + seg
        except Exception:
            return None
    return None


def file_label(path: Path) -> str | None:
    if not path.exists() or not path.is_file():
        return None
    ext = path.suffix.replace(".", "").upper() or "FILE"
    size = path.stat().st_size
    kb = max(1, round(size / 1024))
    dims = image_size(path)
    parts = [ext]
    if dims:
        parts.append(f"{dims[0]}×{dims[1]}")
    parts.append(f"{kb}KB")
    return " · ".join(parts)


def slug(text: str) -> str:
    s = re.sub(r"[^0-9A-Za-z가-힣]+", "-", text or "").strip("-").lower()
    return s[:24] or "creation"


def normalize(item: dict, when: datetime) -> dict:
    made_at = item.get("madeAt") or when.strftime("%Y-%m-%d")
    kind = item.get("kind") or "other"
    if kind not in KINDS:
        kind = "other"

    src = item.get("src")
    file_rel = item.get("file")
    if src:
        src_path = Path(src)
        if not src_path.is_absolute():
            # 실행한 폴더(작업 폴더) 기준 → 없으면 저장소 기준
            cand = Path.cwd() / src_path
            src_path = cand if cand.exists() else ROOT / src_path
        if not src_path.exists():
            sys.exit(f"원본 파일을 찾을 수 없습니다: {src_path}")
        ASSETS.mkdir(parents=True, exist_ok=True)
        dest = ASSETS / src_path.name
        if src_path.resolve() != dest.resolve():
            shutil.copy2(src_path, dest)
        file_rel = f"assets/{dest.name}"

    out = {
        "id": item.get("id") or f"{made_at.replace('-', '')}-{slug(item.get('title', ''))}",
        "title": item.get("title") or "(제목 없음)",
        "kind": kind,
        "kindLabel": item.get("kindLabel") or KINDS[kind],
        "typeLabel": item.get("typeLabel") or "",
        "madeAt": made_at,
        "madeAtLabel": item.get("madeAtLabel") or made_at,
        "file": file_rel or "",
        "download": item.get("download") or file_rel or "",
        "fileLabel": item.get("fileLabel") or "",
        "summary": item.get("summary") or "",
        "captions": item.get("captions") or [],
        "tags": item.get("tags") or [],
    }
    if item.get("poster"):
        out["poster"] = item["poster"]
    if file_rel and not out["fileLabel"]:
        label = file_label(ROOT / file_rel)
        if label:
            out["fileLabel"] = label
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="🎨 제작물 누적 저장")
    ap.add_argument("--json", help="제작물 항목 JSON 파일 (한 건 또는 배열)")
    ap.add_argument("--src", help="원본 파일 경로 (assets/ 로 복사)")
    ap.add_argument("--title")
    ap.add_argument("--kind", default="other", choices=sorted(KINDS))
    ap.add_argument("--type", dest="type_label", help="유형 표기 (예: 이미지 (PNG · 1080×1350))")
    ap.add_argument("--made-at", dest="made_at", help="제작일 YYYY-MM-DD (기본: 오늘)")
    ap.add_argument("--summary")
    ap.add_argument("--tags", help="쉼표로 구분한 태그")
    ap.add_argument("--push", action="store_true", help="커밋 후 origin/main 으로 푸시")
    ap.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 결과만 확인")
    args = ap.parse_args()

    when = now_kst()

    if args.json:
        payload = json.loads(Path(args.json).read_text(encoding="utf-8"))
        raw_items = payload if isinstance(payload, list) else [payload]
    elif args.title:
        raw_items = [{
            "src": args.src,
            "title": args.title,
            "kind": args.kind,
            "typeLabel": args.type_label,
            "madeAt": args.made_at,
            "summary": args.summary,
            "tags": [t.strip() for t in (args.tags or "").split(",") if t.strip()],
        }]
    else:
        ap.error("--json 또는 --title 이 필요합니다")

    new_items = [normalize(it, when) for it in raw_items]

    if DATA.exists():
        doc = json.loads(DATA.read_text(encoding="utf-8"))
    else:
        doc = {"updatedAt": when.strftime("%Y-%m-%d"), "asOfLabel": "", "items": [], "note": ""}
    items = doc.setdefault("items", [])

    by_id = {it.get("id"): i for i, it in enumerate(items)}
    for it in new_items:
        if it["id"] in by_id:
            items[by_id[it["id"]]] = it
            print(f"↻ 갱신: {it['id']} — {it['title']}")
        else:
            items.append(it)
            print(f"+ 추가: {it['id']} — {it['title']}")

    items.sort(key=lambda it: str(it.get("madeAt") or ""), reverse=True)

    doc["updatedAt"] = when.strftime("%Y-%m-%d")
    doc["asOfLabel"] = (
        f"{when.strftime('%Y-%m-%d')}({WEEKDAY[when.weekday()]}) {when.strftime('%H:%M')} KST"
        f" · 누적 {len(items)}건"
    )
    if not doc.get("note"):
        doc["note"] = (
            "이미지·영상·문서·웹앱 무엇이든 새로 만들면 이 파일(items[])에 한 건씩 누적합니다. "
            "원본 파일은 assets/ 에 함께 두고 file·download 경로로 연결해요."
        )

    if args.dry_run:
        print(json.dumps(doc, ensure_ascii=False, indent=2))
        return 0

    DATA.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"→ {DATA.relative_to(ROOT)} · 누적 {len(items)}건")

    if args.push:
        msg = f"feat: 🎨 제작물 저장 — {new_items[0]['title']}" if new_items else "feat: 제작물 갱신"
        for cmd in (["git", "add", "-A"], ["git", "commit", "-m", msg], ["git", "push", "origin", "HEAD:main"]):
            proc = subprocess.run(cmd, cwd=str(ROOT), text=True, capture_output=True, timeout=180)
            tail = (proc.stdout or proc.stderr or "").strip().splitlines()
            print(f"$ {' '.join(cmd)} -> {proc.returncode} {tail[-1] if tail else ''}")
            if proc.returncode != 0 and not (cmd[1] == "commit" and "nothing to commit" in (proc.stdout or "")):
                return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
