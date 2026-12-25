#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""종목 타점 대시보드(📈 종목 타점) 데이터 갱신 스크립트.

`data/stock-signals.json` 을 한 번에 새로 만든다.

    python3 scripts/update_stock_signals.py
    python3 scripts/update_stock_signals.py --dry-run     # 요약만 출력

데이터 원칙
- 모든 수치는 Yahoo Finance chart API 에서 받은 실제 일봉/주봉 OHLC 로만 계산한다.
- 받지 못했거나 계산할 수 없는 값은 지어내지 않고 null 로 두고, 화면에서 "미확인"으로 표시한다.
- 각 종목·지표에 기준일(asOf)과 출처(source)를 함께 적는다.
- 기본 5종목: IVV · ISSP.AS · IBIT · ETHA · QQQ
  · ISSP.AS 는 Yahoo 에 종목 정보는 있으나 시세가 내려오지 않아, 같은 ISIN(IE0031442068)
    인 iShares Core S&P 500 UCITS ETF B (Euronext Amsterdam) 의 다른 상장 티커 IUSA.AS 로
    대체한다(2026-12-24 종가 68.85 EUR 일치 확인). substituted=true 로 표시한다.
- 슬롯 교체용 예비 종목(WATCHLIST)도 함께 받아 둔다. 슬롯을 바꾸면 이 목록 안에서 고를 수 있다.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "stock-signals.json"

# Yahoo 는 데스크톱 Chrome 전체 UA 문자열에 429 를 주고, 짧은 "Mozilla/5.0" 은 통과시킨다.
UA = "Mozilla/5.0"
YAHOO_HOSTS = ["query2.finance.yahoo.com", "query1.finance.yahoo.com"]
YAHOO_PATH = "/v8/finance/chart/{}?range={}&interval={}"
_last_request_at = 0.0

# 기본 5 슬롯 — 사용자 확정(2026-12-25 23:54)
DEFAULT_SLOTS = ["IVV", "ISSP.AS", "IBIT", "ETHA", "QQQ"]

# 슬롯 교체용 예비 종목까지 함께 받는다 (id = 화면 표시 코드, symbol = Yahoo 심볼)
TICKERS = [
    {"id": "IVV", "symbol": "IVV", "name": "iShares Core S&P 500 ETF", "kind": "etf"},
    {"id": "ISSP.AS", "symbol": "IUSA.AS", "alt": ["ISSP.AS"], "name": "iShares Core S&P 500 UCITS ETF B (EUR)",
     "kind": "etf", "currency": "EUR",
     "note": "ISSP.AS 는 Yahoo 에 시세가 없어 같은 ISIN(IE0031442068)의 Euronext Amsterdam 티커 IUSA.AS 로 대체 조회합니다. "
             "ISSP NA 와 같은 종목이며 2026-12-24 종가 €68.85 가 일치합니다."},
    {"id": "IBIT", "symbol": "IBIT", "name": "iShares Bitcoin Trust ETF", "kind": "etf"},
    {"id": "ETHA", "symbol": "ETHA", "name": "iShares Ethereum Trust ETF", "kind": "etf"},
    {"id": "QQQ", "symbol": "QQQ", "name": "Invesco QQQ Trust", "kind": "etf"},
    # ── 예비(교체용) ──
    {"id": "SPY", "symbol": "SPY", "name": "SPDR S&P 500 ETF Trust", "kind": "etf"},
    {"id": "VOO", "symbol": "VOO", "name": "Vanguard S&P 500 ETF", "kind": "etf"},
    {"id": "SCHD", "symbol": "SCHD", "name": "Schwab US Dividend Equity ETF", "kind": "etf"},
    {"id": "TQQQ", "symbol": "TQQQ", "name": "ProShares UltraPro QQQ", "kind": "etf"},
    {"id": "SOXL", "symbol": "SOXL", "name": "Direxion Daily Semiconductor Bull 3X", "kind": "etf"},
    {"id": "NVDA", "symbol": "NVDA", "name": "NVIDIA Corp", "kind": "stock"},
    {"id": "AAPL", "symbol": "AAPL", "name": "Apple Inc", "kind": "stock"},
    {"id": "MSFT", "symbol": "MSFT", "name": "Microsoft Corp", "kind": "stock"},
    {"id": "TSLA", "symbol": "TSLA", "name": "Tesla Inc", "kind": "stock"},
    {"id": "COST", "symbol": "COST", "name": "Costco Wholesale Corp", "kind": "stock"},
]

MACRO_SYMBOLS = {
    "vix": {"symbol": "^VIX", "name": "VIX 공포지수", "range": "1y", "interval": "1d", "source": "Cboe / Yahoo Finance"},
    "dxy": {"symbol": "DX-Y.NYB", "name": "달러인덱스(DXY)", "range": "1y", "interval": "1d", "source": "ICE / Yahoo Finance"},
    "tnx": {"symbol": "^TNX", "name": "미 10년물 국채금리", "range": "1y", "interval": "1d", "source": "CBOE / Yahoo Finance"},
    "spx": {"symbol": "^GSPC", "name": "S&P 500 지수", "range": "2y", "interval": "1d", "source": "S&P Dow Jones / Yahoo Finance"},
    "btc_w": {"symbol": "BTC-USD", "name": "비트코인 (주봉)", "range": "15y", "interval": "1wk", "source": "CoinMarketCap/CCC / Yahoo Finance"},
    "btc_d": {"symbol": "BTC-USD", "name": "비트코인 (일봉)", "range": "1y", "interval": "1d", "source": "CCC / Yahoo Finance"},
    "usdkrw": {"symbol": "KRW=X", "name": "USD/KRW 환율", "range": "1mo", "interval": "1d", "source": "Yahoo Finance"},
}

SOURCE = "Yahoo Finance chart API"


# ── 네트워크 ────────────────────────────────────────────────
def _throttle(min_gap=1.6):
    """Yahoo 가 짧은 시간에 몰아 치는 요청에 429 를 주므로 요청 간 최소 간격을 둔다."""
    global _last_request_at
    wait = min_gap - (time.time() - _last_request_at)
    if wait > 0:
        time.sleep(wait)
    _last_request_at = time.time()


def http_json(path: str, timeout: int = 25):
    last = None
    for attempt in range(5):
        host = YAHOO_HOSTS[attempt % len(YAHOO_HOSTS)]
        url = f"https://{host}{path}"
        _throttle()
        req = urllib.request.Request(url, headers={
            "User-Agent": UA, "Accept": "application/json,text/plain,*/*",
            "Accept-Language": "en-US,en;q=0.9",
        })
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as e:
            last = e
            if e.code == 429:
                time.sleep(6.0 * (attempt + 1))
            else:
                time.sleep(1.5 * (attempt + 1))
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"request failed: {path}: {last}")


def fetch_chart(symbol: str, rng: str = "3y", interval: str = "1d", drop_zero_volume: bool = False):
    """Yahoo chart → dict(meta, bars=[{date,open,high,low,close,volume}], tz). 실패는 None."""
    path = YAHOO_PATH.format(urllib.parse.quote(symbol, safe=""), rng, interval)
    try:
        data = http_json(path)
    except Exception as e:  # noqa: BLE001
        return {"error": str(e)}
    res = (data.get("chart") or {}).get("result")
    if not res:
        err = (data.get("chart") or {}).get("error")
        return {"error": f"no result: {err}"}
    r = res[0]
    meta = r.get("meta") or {}
    ts = r.get("timestamp") or []
    q = ((r.get("indicators") or {}).get("quote") or [{}])[0] or {}
    o, h, l, c, v = q.get("open") or [], q.get("high") or [], q.get("low") or [], q.get("close") or [], q.get("volume") or []
    tzoff = meta.get("gmtoffset") or 0
    tz = timezone(timedelta(seconds=tzoff))
    bars = []
    for i, t in enumerate(ts):
        def pick(arr):
            return arr[i] if i < len(arr) else None
        cl = pick(c)
        if cl is None:
            continue
        bars.append({
            "date": datetime.fromtimestamp(t, tz).strftime("%Y-%m-%d"),
            "open": pick(o), "high": pick(h), "low": pick(l), "close": float(cl),
            "volume": pick(v) or 0,
        })
    # 중복 날짜 정리(마지막 값 유지)
    dedup = {}
    for b in bars:
        dedup[b["date"]] = b
    bars = [dedup[k] for k in sorted(dedup)]
    dropped = 0
    if drop_zero_volume and bars:
        # 거래량 0 봉은 장중 스테일 호가(같은 값이 며칠 밀린 것)인 경우가 많아 지표 계산에서 뺀다.
        nz = [b for b in bars if (b["volume"] or 0) > 0]
        if len(nz) >= len(bars) * 0.6:
            dropped = len(bars) - len(nz)
            bars = nz
    return {"meta": meta, "bars": bars, "droppedZeroVolume": dropped}


# ── 지표 계산 ───────────────────────────────────────────────
def rnd(x, nd=2):
    if x is None or (isinstance(x, float) and (math.isnan(x) or math.isinf(x))):
        return None
    return round(float(x), nd)


def sma_series(vals, n):
    out = [None] * len(vals)
    s = 0.0
    for i, v in enumerate(vals):
        s += v
        if i >= n:
            s -= vals[i - n]
        if i >= n - 1:
            out[i] = s / n
    return out


def ema_series(vals, n):
    out = [None] * len(vals)
    k = 2.0 / (n + 1)
    prev = None
    for i, v in enumerate(vals):
        if prev is None:
            if i >= n - 1:
                prev = sum(vals[i - n + 1:i + 1]) / n
                out[i] = prev
        else:
            prev = v * k + prev * (1 - k)
            out[i] = prev
    return out


def rsi_wilder(closes, n=14):
    out = [None] * len(closes)
    if len(closes) <= n:
        return out
    gains, losses = [], []
    for i in range(1, len(closes)):
        d = closes[i] - closes[i - 1]
        gains.append(max(d, 0.0))
        losses.append(max(-d, 0.0))
    avg_g = sum(gains[:n]) / n
    avg_l = sum(losses[:n]) / n
    def val(g, l):
        if g == 0 and l == 0:
            return 50.0
        if l == 0:
            return 100.0
        rs = g / l
        return 100.0 - 100.0 / (1.0 + rs)
    out[n] = val(avg_g, avg_l)
    for i in range(n + 1, len(closes)):
        g = gains[i - 1]
        l = losses[i - 1]
        avg_g = (avg_g * (n - 1) + g) / n
        avg_l = (avg_l * (n - 1) + l) / n
        out[i] = val(avg_g, avg_l)
    return out


def atr_wilder(bars, n=14):
    out = [None] * len(bars)
    if len(bars) <= n:
        return out
    trs = []
    for i in range(1, len(bars)):
        h, l = bars[i]["high"], bars[i]["low"]
        pc = bars[i - 1]["close"]
        if h is None or l is None:
            trs.append(None)
            continue
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    # None 처리: 직전 값 대체
    for i in range(1, len(trs)):
        if trs[i] is None:
            trs[i] = trs[i - 1]
    trs = [t for t in trs if t is not None]
    if len(trs) < n:
        return out
    a = sum(trs[:n]) / n
    out[n] = a
    idx = n
    for i in range(n + 1, len(bars)):
        t = trs[i - 1] if i - 1 < len(trs) else trs[-1]
        a = (a * (n - 1) + t) / n
        out[i] = a
    return out


def bollinger(closes, n=20, k=2.0):
    mid = sma_series(closes, n)
    upper = [None] * len(closes)
    lower = [None] * len(closes)
    for i in range(n - 1, len(closes)):
        m = mid[i]
        var = sum((x - m) ** 2 for x in closes[i - n + 1:i + 1]) / n
        sd = math.sqrt(var)
        upper[i] = m + k * sd
        lower[i] = m - k * sd
    return mid, upper, lower


def stoch_k(bars, n=14):
    out = [None] * len(bars)
    for i in range(n - 1, len(bars)):
        window = bars[i - n + 1:i + 1]
        hi = max((b["high"] if b["high"] is not None else b["close"]) for b in window)
        lo = min((b["low"] if b["low"] is not None else b["close"]) for b in window)
        if hi == lo:
            out[i] = 50.0
        else:
            out[i] = (bars[i]["close"] - lo) / (hi - lo) * 100.0
    return out


def cci(bars, n=20):
    tp = []
    for b in bars:
        h = b["high"] if b["high"] is not None else b["close"]
        l = b["low"] if b["low"] is not None else b["close"]
        tp.append((h + l + b["close"]) / 3.0)
    out = [None] * len(bars)
    for i in range(n - 1, len(bars)):
        w = tp[i - n + 1:i + 1]
        m = sum(w) / n
        md = sum(abs(x - m) for x in w) / n
        out[i] = 0.0 if md == 0 else (tp[i] - m) / (0.015 * md)
    return out


def weekly_closes(bars):
    """일봉 → 주봉(ISO 주) 마지막 종가."""
    weeks = {}
    order = []
    for b in bars:
        d = datetime.strptime(b["date"], "%Y-%m-%d").date()
        iso = d.isocalendar()
        key = (iso[0], iso[1])
        if key not in weeks:
            weeks[key] = {"date": b["date"], "close": b["close"]}
            order.append(key)
        else:
            weeks[key] = {"date": b["date"], "close": b["close"]}
    return [weeks[k] for k in order]


def analyze_series(bars, quote_meta):
    """일봉 bars 로 종목 지표 묶음 계산."""
    closes = [b["close"] for b in bars]
    n = len(closes)
    res = {"bars": n}
    if n < 30:
        res["error"] = "일봉 데이터 부족"
        return res

    ma20 = sma_series(closes, 20)
    ma60 = sma_series(closes, 60)
    ma100 = sma_series(closes, 100)
    ma200 = sma_series(closes, 200)
    bb_mid, bb_up, bb_lo = bollinger(closes, 20, 2.0)
    rsi = rsi_wilder(closes, 14)
    atr = atr_wilder(bars, 14)
    kk = stoch_k(bars, 14)
    cci20 = cci(bars, 20)

    i = n - 1
    price = closes[i]
    prev = closes[i - 1]
    res.update({
        "price": rnd(price, 4),
        "prevClose": rnd(prev, 4),
        "change": rnd(price - prev, 4),
        "changePct": rnd((price - prev) / prev * 100.0, 2) if prev else None,
        "open": rnd(bars[i]["open"], 4),
        "high": rnd(bars[i]["high"], 4),
        "low": rnd(bars[i]["low"], 4),
        "volume": bars[i]["volume"],
        "ma20": rnd(ma20[i], 4), "ma60": rnd(ma60[i], 4),
        "ma100": rnd(ma100[i], 4), "ma200": rnd(ma200[i], 4),
        "bbMid": rnd(bb_mid[i], 4), "bbUpper": rnd(bb_up[i], 4), "bbLower": rnd(bb_lo[i], 4),
        "rsi14": rnd(rsi[i], 2), "atr14": rnd(atr[i], 4),
        "stochK": rnd(kk[i], 2), "cci20": rnd(cci20[i], 2),
    })
    if bb_up[i] is not None and bb_up[i] != bb_lo[i]:
        res["pctB"] = rnd((price - bb_lo[i]) / (bb_up[i] - bb_lo[i]) * 100.0, 2)
    else:
        res["pctB"] = None
    res["atrPct"] = rnd(atr[i] / price * 100.0, 2) if atr[i] else None
    res["aboveMa100"] = bool(ma100[i] is not None and price > ma100[i])
    res["aboveMa200"] = bool(ma200[i] is not None and price > ma200[i])
    res["ma100GapPct"] = rnd((price - ma100[i]) / ma100[i] * 100.0, 2) if ma100[i] else None
    res["ma200GapPct"] = rnd((price - ma200[i]) / ma200[i] * 100.0, 2) if ma200[i] else None

    # 찐공포 밴드(60일 평균 - 2σ) 하단
    if n >= 60:
        w = closes[-60:]
        m = sum(w) / 60.0
        sd = math.sqrt(sum((x - m) ** 2 for x in w) / 60.0)
        res["panicBandLower"] = rnd(m - 2 * sd, 4)
        res["panicBandMid"] = rnd(m, 4)
    else:
        res["panicBandLower"] = None

    # 최근 20봉 고/저, 60/120봉 최고(스윙 고점), 52주 고/저
    last20 = bars[-20:]
    hi20 = max((b["high"] if b["high"] is not None else b["close"]) for b in last20)
    lo20 = min((b["low"] if b["low"] is not None else b["close"]) for b in last20)
    res["high20"] = rnd(hi20, 4)
    res["low20"] = rnd(lo20, 4)
    res["pos20Pct"] = rnd((price - lo20) / (hi20 - lo20) * 100.0, 2) if hi20 != lo20 else None
    res["inBottom15Of20"] = bool(res["pos20Pct"] is not None and res["pos20Pct"] <= 15.0)
    hi60 = max(b["close"] for b in bars[-60:])
    hi120 = max(b["close"] for b in bars[-120:])
    res["swingHigh60"] = rnd(hi60, 4)
    res["boxHigh120"] = rnd(hi120, 4)
    yr = bars[-252:] if n >= 252 else bars
    res["high52w"] = rnd(max(b["close"] for b in yr), 4)
    res["low52w"] = rnd(min(b["close"] for b in yr), 4)
    res["fromHigh52wPct"] = rnd((price / res["high52w"] - 1) * 100.0, 2) if res["high52w"] else None

    # 주봉 20주선
    wks = weekly_closes(bars)
    wclose = [w["close"] for w in wks]
    wma20 = sma_series(wclose, 20)
    if len(wclose) >= 21 and wma20[-1] is not None:
        res["weekClose"] = rnd(wclose[-1], 4)
        res["week20Ma"] = rnd(wma20[-1], 4)
        res["week20GapPct"] = rnd((wclose[-1] - wma20[-1]) / wma20[-1] * 100.0, 2)
        prev_idx = len(wma20) - 5
        if prev_idx >= 0 and wma20[prev_idx] is not None:
            res["week20Slope4wPct"] = rnd((wma20[-1] - wma20[prev_idx]) / wma20[prev_idx] * 100.0, 2)
        else:
            res["week20Slope4wPct"] = None
        res["aboveWeek20"] = bool(wclose[-1] > wma20[-1])
        res["weekBars"] = len(wclose)
    else:
        res["week20Ma"] = None
        res["aboveWeek20"] = None

    # ── 매수·매도 조건 ──────────────────────────────────────
    above100 = res["aboveMa100"]
    thr = ({"pctB": 12, "stochK": 22, "cci": -100, "rsi": 36} if above100
           else {"pctB": 2, "stochK": 15, "cci": -130, "rsi": 28})
    res["buyThreshold"] = thr
    res["buyMode"] = "완화(100일선 위)" if above100 else "엄격(100일선 아래)"

    def is_le(v, t):
        return v is not None and v <= t

    buy_checks = [
        {"key": "pctB", "label": "볼린저 %B", "value": res["pctB"], "threshold": thr["pctB"], "met": is_le(res["pctB"], thr["pctB"])},
        {"key": "stochK", "label": "스토캐스틱 %K", "value": res["stochK"], "threshold": thr["stochK"], "met": is_le(res["stochK"], thr["stochK"])},
        {"key": "cci", "label": "CCI(20)", "value": res["cci20"], "threshold": thr["cci"], "met": is_le(res["cci20"], thr["cci"])},
        {"key": "rsi", "label": "RSI 14", "value": res["rsi14"], "threshold": thr["rsi"], "met": is_le(res["rsi14"], thr["rsi"])},
    ]
    res["buyChecks"] = buy_checks
    res["buyMet"] = sum(1 for c in buy_checks if c["met"])

    strict = {"pctB": 2, "stochK": 15, "cci": -130, "rsi": 28}
    res["buyStrictMet"] = sum(1 for c in buy_checks if c["value"] is not None and c["value"] <= strict[c["key"]])
    sell_checks = [
        {"key": "pctB", "label": "볼린저 %B", "value": res["pctB"], "threshold": 96, "met": bool(res["pctB"] is not None and res["pctB"] >= 96)},
        {"key": "stochK", "label": "스토캐스틱 %K", "value": res["stochK"], "threshold": 88, "met": bool(res["stochK"] is not None and res["stochK"] >= 88)},
        {"key": "cci", "label": "CCI(20)", "value": res["cci20"], "threshold": 140, "met": bool(res["cci20"] is not None and res["cci20"] >= 140)},
        {"key": "rsi", "label": "RSI 14", "value": res["rsi14"], "threshold": 75, "met": bool(res["rsi14"] is not None and res["rsi14"] >= 75)},
    ]
    res["sellChecks"] = sell_checks
    res["sellMet"] = sum(1 for c in sell_checks if c["met"])

    # ── 가격 5칸 ────────────────────────────────────────────
    entry1 = None
    if res["bbLower"] is not None:
        entry1 = min(res["bbLower"], res["panicBandLower"]) if res["panicBandLower"] is not None else res["bbLower"]
        # 1차 매수는 먼저 닿는 위쪽 자리: 볼린저 하단이 위, 찐공포 밴드 하단이 아래 → 위쪽(큰 값)
        if res["panicBandLower"] is not None:
            entry1 = max(res["bbLower"], res["panicBandLower"])
    if entry1 is None:
        entry1 = None
    entry2 = rnd(entry1 * 0.9, 4) if entry1 else None
    stop = rnd(entry2 - 0.5 * atr[i], 4) if (entry2 and atr[i]) else None
    target1 = res["swingHigh60"]
    target2 = res["boxHigh120"]
    # 스윙 고점이 1차 매수보다 아래/같으면 R:R 1:2 기준으로 대체
    target1Basis = "직전 스윙 고점(60일 최고 종가)"
    if entry1 and (target1 is None or target1 <= entry1):
        if stop is not None and entry1 > stop:
            target1 = rnd(entry1 + 2 * (entry1 - stop), 4)
            target1Basis = "R:R 1:2 기준(스윙 고점이 진입가 아래)"
    rr = None
    if entry1 and stop is not None and target1 is not None and entry1 > stop:
        rr = rnd((target1 - entry1) / (entry1 - stop), 2)
    rr_now = None
    if stop is not None and target1 is not None and price > stop:
        rr_now = rnd((target1 - price) / (price - stop), 2)
    weight = None
    if res["atrPct"]:
        weight = rnd(min(15.0, 1.0 / (2.0 * res["atrPct"]) * 100.0), 1)
    res["levels"] = {
        "entry1": rnd(entry1, 4), "entry2": entry2, "stop": stop,
        "target1": rnd(target1, 4), "target2": target2,
        "target1Basis": target1Basis,
        "rr": rr, "rrNow": rr_now,
        "weightPct": weight,
        "entry1VsNowPct": rnd((entry1 / price - 1) * 100.0, 2) if entry1 else None,
        "stopVsNowPct": rnd((stop / price - 1) * 100.0, 2) if stop else None,
        "target1VsNowPct": rnd((target1 / price - 1) * 100.0, 2) if target1 else None,
        "target1VsEntryPct": rnd((target1 / entry1 - 1) * 100.0, 2) if (target1 and entry1) else None,
    }

    # 차트용 시리즈 (최근 260봉)
    start = max(0, n - 260)
    res["series"] = {
        "dates": [b["date"] for b in bars[start:]],
        "close": [rnd(x, 4) for x in closes[start:]],
        "ma20": [rnd(x, 4) for x in ma20[start:]],
        "ma60": [rnd(x, 4) for x in ma60[start:]],
        "ma100": [rnd(x, 4) for x in ma100[start:]],
        "bbUpper": [rnd(x, 4) for x in bb_up[start:]],
        "bbLower": [rnd(x, 4) for x in bb_lo[start:]],
        "rsi14": [rnd(x, 2) for x in rsi[start:]],
    }
    return res


# ── 거시 ───────────────────────────────────────────────────
def vix_zone(v):
    if v is None:
        return None
    if v < 18:
        return "안정"
    if v < 22:
        return "보통"
    if v < 28:
        return "경계"
    if v < 40:
        return "위험"
    return "패닉"


def analyze_macro(fetched):
    out = {}
    asof = {}
    # VIX
    v = fetched.get("vix") or {}
    if v.get("bars"):
        b = v["bars"]
        last = b[-1]
        prev = b[-2] if len(b) > 1 else None
        out["vix"] = {
            "value": rnd(last["close"], 2), "prev": rnd(prev["close"], 2) if prev else None,
            "change": rnd(last["close"] - prev["close"], 2) if prev else None,
            "changePct": rnd((last["close"] / prev["close"] - 1) * 100.0, 2) if prev and prev["close"] else None,
            "zone": vix_zone(last["close"]), "asOf": last["date"], "source": MACRO_SYMBOLS["vix"]["source"],
            "history5": [rnd(x["close"], 2) for x in b[-5:]],
        }
    else:
        out["vix"] = {"value": None, "asOf": None, "source": MACRO_SYMBOLS["vix"]["source"]}

    # DXY
    d = fetched.get("dxy") or {}
    if d.get("bars"):
        b = d["bars"]; last, prev = b[-1], (b[-2] if len(b) > 1 else None)
        out["dxy"] = {
            "value": rnd(last["close"], 2), "prev": rnd(prev["close"], 2) if prev else None,
            "change": rnd(last["close"] - prev["close"], 2) if prev else None,
            "changePct": rnd((last["close"] / prev["close"] - 1) * 100.0, 2) if prev and prev["close"] else None,
            "warning": bool(last["close"] >= 106), "asOf": last["date"], "source": MACRO_SYMBOLS["dxy"]["source"],
        }
    else:
        out["dxy"] = {"value": None, "asOf": None, "source": MACRO_SYMBOLS["dxy"]["source"]}

    # 10Y
    t = fetched.get("tnx") or {}
    if t.get("bars"):
        b = t["bars"]; last, prev = b[-1], (b[-2] if len(b) > 1 else None)
        out["tnx"] = {
            "value": rnd(last["close"], 2), "prev": rnd(prev["close"], 2) if prev else None,
            "change": rnd(last["close"] - prev["close"], 2) if prev else None,
            "changePct": rnd((last["close"] / prev["close"] - 1) * 100.0, 2) if prev and prev["close"] else None,
            "warning": bool(last["close"] >= 5.0), "asOf": last["date"], "source": MACRO_SYMBOLS["tnx"]["source"],
        }
    else:
        out["tnx"] = {"value": None, "asOf": None, "source": MACRO_SYMBOLS["tnx"]["source"]}

    # S&P500 지수 200일선·20일선·거래량
    s = fetched.get("spx") or {}
    spx = {"value": None, "asOf": None, "source": MACRO_SYMBOLS["spx"]["source"]}
    if s.get("bars") and len(s["bars"]) >= 20:
        b = s["bars"]
        cl = [x["close"] for x in b]
        ma20 = sma_series(cl, 20)
        ma200 = sma_series(cl, 200)
        last, prev = b[-1], b[-2]
        spx.update({
            "value": rnd(last["close"], 2), "prev": rnd(prev["close"], 2),
            "change": rnd(last["close"] - prev["close"], 2),
            "changePct": rnd((last["close"] / prev["close"] - 1) * 100.0, 2),
            "asOf": last["date"], "ma20": rnd(ma20[-1], 2), "ma200": rnd(ma200[-1], 2),
            "aboveMa200": bool(ma200[-1] is not None and last["close"] > ma200[-1]),
            "aboveMa20": bool(ma20[-1] is not None and last["close"] > ma20[-1]),
        })
        # 회복 ① 지수 20일선 위 3일 연속 마감
        consec = 0
        for j in range(len(b) - 1, max(-1, len(b) - 8), -1):
            if ma20[j] is not None and cl[j] > ma20[j]:
                consec += 1
            else:
                break
        spx["aboveMa20Streak"] = consec
        # 회복 ③ 거래량 동반 반등: 최근 봉 거래량 ≥ 직전 20봉 평균 × 1.2
        vols = [x["volume"] or 0 for x in b]
        avg20 = sum(vols[-21:-1]) / 20.0 if len(vols) >= 21 else None
        spx["volLast"] = vols[-1]
        spx["volAvg20"] = rnd(avg20, 0) if avg20 else None
        spx["volRatio"] = rnd(vols[-1] / avg20, 2) if avg20 else None
    out["spx"] = spx

    # BTC (주봉 200주선 등)
    bw = fetched.get("btc_w") or {}
    btc = {"usd": None, "asOf": None, "source": MACRO_SYMBOLS["btc_w"]["source"]}
    if bw.get("bars"):
        wb = bw["bars"]
        wc = [x["close"] for x in wb]
        wma20 = sma_series(wc, 20)
        wma50 = sma_series(wc, 50)
        wma200 = sma_series(wc, 200)
        i = len(wb) - 1
        btc.update({
            "usd": rnd(wc[i], 2), "asOf": wb[i]["date"], "weeks": len(wb),
            "week20Ma": rnd(wma20[i], 2) if len(wc) >= 20 else None,
            "week50Ma": rnd(wma50[i], 2) if len(wc) >= 50 else None,
            "week200Ma": rnd(wma200[i], 2) if len(wc) >= 200 else None,
        })
        if wma200[i] is not None:
            btc["vs200wPct"] = rnd((wc[i] / wma200[i] - 1) * 100.0, 1)
            btc["above200w"] = bool(wc[i] > wma200[i])
        if wma20[i] is not None:
            btc["vs20wPct"] = rnd((wc[i] / wma20[i] - 1) * 100.0, 1)
        # 주봉 추세 4조건: ① 20주선 위 ② 20주선 상승(4주 전 대비) ③ 50주선 위 ④ 최근 4주 수익률 > 0
        t1 = bool(wma20[i] is not None and wc[i] > wma20[i])
        t2 = bool(wma20[i] is not None and i >= 4 and wma20[i - 4] is not None and wma20[i] > wma20[i - 4])
        t3 = bool(wma50[i] is not None and wc[i] > wma50[i])
        t4 = bool(i >= 4 and wc[i] > wc[i - 4])
        btc["trendChecks"] = [
            {"label": "종가 > 20주선", "met": t1},
            {"label": "20주선 상승(4주)", "met": t2},
            {"label": "종가 > 50주선", "met": t3},
            {"label": "최근 4주 상승", "met": t4},
        ]
        btc["trendMet"] = sum(1 for x in btc["trendChecks"] if x["met"])
        # 최근 30주 종가 (미니 게이지용)
        btc["recent"] = [{"date": x["date"], "close": rnd(x["close"], 0)} for x in wb[-30:]]
    out["btc"] = btc

    # USD/KRW
    k = fetched.get("usdkrw") or {}
    if k.get("bars"):
        last = k["bars"][-1]
        out["usdkrw"] = {"value": rnd(last["close"], 2), "asOf": last["date"], "source": MACRO_SYMBOLS["usdkrw"]["source"]}
        if btc.get("usd"):
            btc["krw"] = rnd(btc["usd"] * last["close"], 0)
    else:
        out["usdkrw"] = {"value": None, "asOf": None, "source": MACRO_SYMBOLS["usdkrw"]["source"]}

    # 탈출 n/4 — ① VIX ≥ 22 ② DXY ≥ 106 ③ 10Y ≥ 5.0% ④ 지수 200일선 하회
    esc = []
    if out["vix"].get("value") is not None:
        esc.append({"label": "VIX ≥ 22", "value": out["vix"]["value"], "met": out["vix"]["value"] >= 22})
    else:
        esc.append({"label": "VIX ≥ 22", "value": None, "met": False})
    if out["dxy"].get("value") is not None:
        esc.append({"label": "달러인덱스 ≥ 106", "value": out["dxy"]["value"], "met": out["dxy"]["value"] >= 106})
    else:
        esc.append({"label": "달러인덱스 ≥ 106", "value": None, "met": False})
    if out["tnx"].get("value") is not None:
        esc.append({"label": "미 10년물 ≥ 5.0%", "value": out["tnx"]["value"], "met": out["tnx"]["value"] >= 5.0})
    else:
        esc.append({"label": "미 10년물 ≥ 5.0%", "value": None, "met": False})
    if spx.get("aboveMa200") is not None:
        esc.append({"label": "S&P500 200일선 하회", "value": spx.get("ma200"), "met": not spx["aboveMa200"]})
    else:
        esc.append({"label": "S&P500 200일선 하회", "value": None, "met": False})
    escape_n = sum(1 for x in esc if x["met"])

    # 회복 n/3 — ① 지수 20일선 위 3일 연속 마감 ② VIX 18 미만 5일 유지 ③ 거래량 동반 반등(20봉 평균 1.2배↑)
    rec = []
    rec.append({"label": "지수 20일선 위 3일 연속 마감", "met": bool(spx.get("aboveMa20Streak", 0) >= 3),
                "value": spx.get("aboveMa20Streak")})
    vix5 = out["vix"].get("history5") or []
    rec.append({"label": "VIX 18 미만 5일 유지", "met": bool(len(vix5) >= 5 and all(x is not None and x < 18 for x in vix5)),
                "value": vix5[-1] if vix5 else None})
    rec.append({"label": "거래량 동반 반등(20봉 평균 1.2배↑)", "met": bool(spx.get("volRatio") is not None and spx["volRatio"] >= 1.2),
                "value": spx.get("volRatio")})
    recovery_n = sum(1 for x in rec if x["met"])

    # 현금 비중 가이드
    if escape_n >= 4:
        cash = "신규·추가 매수 전면 금지 · 현금화 검토"
    elif escape_n == 3:
        cash = "신규 매수 금지 · 반등은 익절 기회 · 현금 60~70%"
    elif escape_n == 2:
        cash = "현금 50% 이상 · 신규 비중 30% 이하"
    else:
        cash = "현금 40~50%"
    if recovery_n >= 2 and escape_n <= 1:
        cash = "현금 30~40%까지 낮출 수 있음 (회복 2단계 이상)"

    out["escape"] = {"checks": esc, "met": escape_n, "total": 4,
                     "action": ["0~1단계: 관찰", "0~1단계: 관찰", "2단계: 현금 50% 이상 · 신규 비중 30% 이하",
                                "3단계: 신규 매수 금지 · 반등은 익절 기회", "4단계: 신규·추가 매수 전면 금지 · 현금화 검토"][escape_n]}
    out["recovery"] = {"checks": rec, "met": recovery_n, "total": 3,
                       "action": ("반등 확인 전까지 대기" if recovery_n <= 1 else "지지 확인된 종목만 분할 허용")}
    out["cashGuide"] = cash
    return out


# ── 종합 점수 ───────────────────────────────────────────────
def score_ticker(t, macro):
    """0~100 종합 점수와 4개 상태 배지. 계산 근거를 함께 돌려준다."""
    if t.get("error") or t.get("price") is None:
        return {"score": None, "status": "미확인", "note": "지표를 계산할 수 없어 점수를 보류합니다."}
    esc = macro["escape"]["met"]
    rec = macro["recovery"]["met"]

    trend = 0
    trend += 12 if t.get("aboveMa100") else 0
    trend += 10 if t.get("aboveMa200") else 0
    if t.get("aboveWeek20") is True:
        trend += 8
        if t.get("week20Slope4wPct") is not None and t["week20Slope4wPct"] > 0:
            trend += 5

    buy_n = t.get("buyMet") or 0
    strict_n = t.get("buyStrictMet") or 0
    oversold = min(25, buy_n * 25 / 4.0 * 1.0)  # 4/4 → 25
    oversold = round(oversold)
    if buy_n == 4 and t.get("buyMode", "").startswith("완화"):
        oversold += 5
    if t.get("inBottom15Of20"):
        oversold += 5
    oversold = min(35, oversold)

    risk = 20 - esc * 5
    if (t.get("sellMet") or 0) >= 3:
        risk -= 15
    if t.get("rsi14") is not None and t["rsi14"] > 70:
        risk -= 5
    risk = max(0, risk)

    macro_pts = round(rec * 10 / 3.0)

    raw = trend + oversold + risk + macro_pts
    score = int(max(0, min(100, round(raw))))

    status = "관망·현금 사수"
    if (t.get("sellMet") or 0) >= 3:
        status = "회피"
    elif esc >= 2 and not t.get("aboveMa100"):
        status = "회피"
    elif score >= 70 and buy_n >= 3 and t.get("aboveWeek20") is not False:
        status = "분할 매수"
    elif score >= 50:
        status = "분할 관찰"
    elif score >= 40:
        status = "분할 관찰"
    else:
        status = "관망·현금 사수"

    band = ("80 이상 매수 우위" if score >= 80 else
            "60~79 분할 관찰" if score >= 60 else
            "40~59 매수·매도 팽팽" if score >= 40 else
            "40 미만 관망·현금 사수")
    label = {"회피": "회피 구간 — 신규·추격 매수 보류",
             "분할 매수": "분할 매수 검토 구간",
             "분할 관찰": "분할 관찰 구간",
             "관망·현금 사수": "관망·현금 사수 구간",
             "미확인": "지표 미확인"}.get(status, status)
    return {
        "score": score, "status": status, "label": label, "band": band,
        "parts": {"추세": trend, "과매도조건": oversold, "리스크": risk, "거시회복": macro_pts},
        "note": f"추세 {trend} + 과매도 {oversold} + 리스크 {risk} + 거시회복 {macro_pts} = {score}",
    }


# ── 메인 ───────────────────────────────────────────────────
def build(verbose=True):
    fetched_macro = {}
    macro_errors = {}
    for key, spec in MACRO_SYMBOLS.items():
        r = fetch_chart(spec["symbol"], spec["range"], spec["interval"])
        if r.get("error"):
            macro_errors[key] = r["error"]
            fetched_macro[key] = {"bars": [], "meta": {}}
        else:
            fetched_macro[key] = r
        if verbose:
            print(f"  macro {key:8s} {spec['symbol']:10s} bars={len(fetched_macro[key].get('bars', []))}")

    macro = analyze_macro(fetched_macro)
    macro["errors"] = macro_errors

    tickers = []
    warnings = []
    for spec in TICKERS:
        r = fetch_chart(spec["symbol"], "3y", "1d", drop_zero_volume=True)
        used = spec["symbol"]
        substituted = False
        note = spec.get("note", "")
        err = None
        bars = []
        meta = {}
        dropped_zero = 0
        if r.get("error") or not r.get("bars"):
            # 대체 심볼 시도
            got = False
            for alt in spec.get("alt", []):
                r2 = fetch_chart(alt, "3y", "1d", drop_zero_volume=True)
                if r2.get("bars"):
                    r = r2; used = alt; got = True; break
            if not got:
                err = (r.get("error") or "empty series")
        if not r.get("error") and r.get("bars") and len(r["bars"]) > 30:
            bars = r["bars"]
            meta = r.get("meta") or {}
            dropped_zero = r.get("droppedZeroVolume") or 0
            if used != spec["symbol"]:
                substituted = True
            if dropped_zero:
                warnings.append(f"{spec['id']}: Yahoo {used} 원본에서 거래량 0(장중 스테일 호가) 봉 {dropped_zero}개 제외")
        else:
            err = err or (r.get("error") or "empty series")
            warnings.append(f"{spec['id']}: {err}")

        entry = {
            "id": spec["id"], "symbol": spec["symbol"], "dataSymbol": used,
            "name": spec.get("name") or meta.get("shortName") or spec["id"],
            "kind": spec.get("kind", "etf"),
            "currency": meta.get("currency") or spec.get("currency") or "USD",
            "exchange": meta.get("fullExchangeName") or meta.get("exchangeName") or None,
            "substituted": substituted,
            "droppedZeroVolume": dropped_zero,
            "note": note,
            "source": SOURCE if bars else None,
            "asOf": bars[-1]["date"] if bars else None,
            "bars": len(bars),
        }
        if err or not bars:
            entry["error"] = err or "no data"
            entry["asOf"] = None
            entry["source"] = None
            if verbose:
                print(f"  ticker {spec['id']:8s} ERROR {entry['error']}")
            tickers.append(entry)
            continue

        a = analyze_series(bars, meta)
        entry.update(a)
        # meta 로 보강(호가 통화·이름)
        if not spec.get("name") and meta.get("longName"):
            entry["name"] = meta["longName"]
        entry["score"] = score_ticker(entry, macro)
        if verbose:
            lv = entry.get("levels", {})
            print(f"  ticker {spec['id']:8s} {used:8s} asOf={entry['asOf']} price={entry['price']} "
                  f"({entry['changePct']}%) score={entry['score']['score']} {entry['score']['status']} "
                  f"buy={entry.get('buyMet')}/4 sell={entry.get('sellMet')}/4 entry1={lv.get('entry1')} stop={lv.get('stop')} "
                  f"t1={lv.get('target1')} rr={lv.get('rr')} wt={lv.get('weightPct')} w20={entry.get('aboveWeek20')}")
        tickers.append(entry)

    meta_out = {
        "generatedAt": datetime.now(timezone.utc).astimezone(timezone(timedelta(hours=9))).strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": SOURCE,
        "disclaimer": "지표 정리·리스크 관리 참고용이며 매매 권유가 아닙니다.",
        "defaultSlots": DEFAULT_SLOTS,
        "watchlist": [t["id"] for t in TICKERS],
        "warnings": warnings,
        "method": {
            "indicators": "일봉 종가 기준 MA20/60/100/200, 볼린저(20,2), 스토캐스틱 %K(14), CCI(20), RSI 14(Wilder), ATR 14(Wilder), 주봉 20주선(일봉→주봉 마지막 종가)",
            "levels": "1차 매수 = max(볼린저 하단, 찐공포 밴드 하단=60일 평균-2σ) / 2차 매수 = 1차×0.90 / 손절 = 2차 매수 − 0.5×ATR14 / 1차 목표 = 60일 최고 종가(아래면 R:R 1:2 대체) / 2차 목표 = 120일 최고 종가",
            "weight": "ATR 기반 권장 비중 = min(15%, 1% ÷ (2×ATR%)) — 1회 허용 손실률 1%",
            "score": "종합 점수(0~100) = 추세(최대 35) + 과매도 조건(최대 35) + 리스크(최대 20) + 거시 회복(최대 10). 각 종목 score.parts 에 내역.",
            "macro": "탈출 n/4: VIX≥22, DXY≥106, 미10년물≥5.0%, S&P500 200일선 하회. 회복 n/3: 지수 20일선 위 3일 연속, VIX 18 미만 5일, 거래량 20봉 평균 1.2배 반등.",
        },
    }

    payload = {"meta": meta_out, "macro": macro, "tickers": tickers}
    return payload


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 요약만 출력")
    args = ap.parse_args()
    print("종목 타점 데이터 갱신 · Yahoo Finance chart API")
    payload = build()
    if args.dry_run:
        print("dry-run — 파일을 쓰지 않았습니다.")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(OUT)
    size = OUT.stat().st_size
    ok = sum(1 for t in payload["tickers"] if t.get("price") is not None)
    print(f"✅ 썼습니다: {OUT.relative_to(ROOT)} ({size/1024:.0f} KB) · 종목 {ok}/{len(payload['tickers'])} 정상")
    m = payload["macro"]
    print(f"   VIX {m['vix'].get('value')} ({m['vix'].get('zone')}) · DXY {m['dxy'].get('value')} · 10Y {m['tnx'].get('value')}% · "
          f"탈출 {m['escape']['met']}/4 · 회복 {m['recovery']['met']}/3 · BTC ${m['btc'].get('usd')} / ₩{m['btc'].get('krw')}")
    if payload["meta"]["warnings"]:
        print("   ⚠ " + "; ".join(payload["meta"]["warnings"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
