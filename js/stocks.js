/* =========================================================
   📈 종목 타점 대시보드 (실전 핵심판 + α) · 2026-12-25
   - data/stock-signals.json (scripts/update_stock_signals.py 가 생성) 을 읽어 그린다.
   - 모든 수치는 실측 데이터로만 계산하고, 없는 값은 "미확인"으로 표시한다.
   - app.js 의 renderSub("stocks") → window.PickleStocks.render(data) 로 호출된다.
   ========================================================= */
(function () {
  "use strict";

  const LS_KEY = "pickle-daily-stocks-v1";
  const DEFAULT_SLOTS = ["IVV", "ISSP.AS", "IBIT", "ETHA", "QQQ"];
  const PERIODS = [60, 120, 260];
  const STATUS_TONE = {
    "분할 매수": "green",
    "분할 관찰": "amber",
    "관망·현금 사수": "muted",
    "회피": "red",
    "미확인": "muted",
  };
  const KIND_LABEL = { etf: "ETF", stock: "주식", index: "지수", crypto: "암호화폐" };

  const st = {
    data: null,
    store: loadStore(),
    active: null,
    period: 120,
    editOpen: false,
    editMsg: "",
    geo: null,
    bound: false,
    resizeTimer: null,
  };

  /* ── 저장소 (localStorage, 이 기기에만) ─────────────── */
  function loadStore() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      const o = raw ? JSON.parse(raw) : null;
      if (o && Array.isArray(o.slots) && o.slots.length === 5) {
        return {
          slots: o.slots.map(String),
          overrides: (o.overrides && typeof o.overrides === "object" && !Array.isArray(o.overrides)) ? o.overrides : {},
        };
      }
    } catch (e) { /* ignore */ }
    return { slots: DEFAULT_SLOTS.slice(), overrides: {} };
  }
  function saveStore() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(st.store)); } catch (e) { /* ignore */ }
  }

  /* ── 작은 도우미 ───────────────────────────────────── */
  const isNum = (v) => typeof v === "number" && isFinite(v);
  const num = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return isFinite(n) ? n : null;
  };
  const esc = (s) => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]
  ));
  const round = (x, nd) => { const m = Math.pow(10, nd == null ? 4 : nd); return Math.round(x * m) / m; };

  function symOf(cur) { return cur === "EUR" ? "€" : cur === "KRW" ? "₩" : "$"; }
  function fmtPrice(v, cur, nd) {
    if (!isNum(v)) return "미확인";
    cur = cur || "USD";
    const digits = nd != null ? nd : (cur === "KRW" ? 0 : 2);
    return symOf(cur) + v.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function fmtPct(v, sign) {
    if (!isNum(v)) return "미확인";
    return (sign !== false && v > 0 ? "+" : "") + v.toFixed(2) + "%";
  }
  function deltaClass(v) {
    if (!isNum(v)) return "flat";
    return v > 0.005 ? "up" : v < -0.005 ? "down" : "flat";
  }
  function fmtVol(v) {
    if (!isNum(v) || v <= 0) return "미확인";
    if (v >= 1e9) return (v / 1e9).toFixed(2) + "B";
    if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (v >= 1e3) return (v / 1e3).toFixed(1) + "K";
    return String(Math.round(v));
  }
  function fmtRR(v) {
    if (!isNum(v)) return "미확인";
    return "1 : " + v.toFixed(2);
  }
  function inputVal(v) {
    if (!isNum(v)) return "";
    return String(Math.round(v * 10000) / 10000);
  }
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    let step;
    if (norm <= 1) step = 1;
    else if (norm <= 2) step = 2;
    else if (norm <= 2.5) step = 2.5;
    else if (norm <= 5) step = 5;
    else step = 10;
    return step * mag;
  }

  function tickerMap() {
    const m = {};
    ((st.data && st.data.tickers) || []).forEach((t) => { m[t.id] = t; });
    return m;
  }
  function watchIds() {
    const meta = (st.data && st.data.meta) || {};
    if (Array.isArray(meta.watchlist) && meta.watchlist.length) return meta.watchlist;
    return Object.keys(tickerMap());
  }
  function activeTicker() {
    return tickerMap()[st.active] || null;
  }
  function activeCurrency(t) {
    return (t && t.currency) || "USD";
  }

  /* 직접 수정값(override)을 반영한 유효 값 */
  function eff(t) {
    const ov = (st.store.overrides && st.store.overrides[t.id]) || {};
    const lv = t.levels || {};
    const ovN = (k) => num(ov[k]);
    const price = ovN("price") != null ? ovN("price") : t.price;
    const entry1 = ovN("entry1") != null ? ovN("entry1") : lv.entry1;
    const stop = ovN("stop") != null ? ovN("stop") : lv.stop;
    const target1 = ovN("target1") != null ? ovN("target1") : lv.target1;
    const entry2 = ovN("entry1") != null ? (isNum(entry1) ? round(entry1 * 0.9, 4) : lv.entry2) : lv.entry2;
    const pct = (a, b) => (isNum(a) && isNum(b) && b !== 0) ? (a / b - 1) * 100 : null;
    const rr = (isNum(entry1) && isNum(stop) && isNum(target1) && entry1 > stop) ? (target1 - entry1) / (entry1 - stop) : null;
    const rrNow = (isNum(price) && isNum(stop) && isNum(target1) && price > stop) ? (target1 - price) / (price - stop) : null;
    const overridden = ["price", "entry1", "stop", "target1"].filter((k) => ovN(k) != null);
    return {
      price, entry1, entry2, stop, target1, target2: lv.target2,
      rr, rrNow,
      entry1VsNowPct: pct(entry1, price),
      entry2VsNowPct: pct(entry2, price),
      stopVsNowPct: pct(stop, price),
      target1VsNowPct: pct(target1, price),
      target2VsNowPct: pct(lv.target2, price),
      target1VsEntryPct: pct(target1, entry1),
      weightPct: lv.weightPct,
      overridden,
      priceOverridden: ovN("price") != null,
      entryOverridden: ovN("entry1") != null || ovN("stop") != null || ovN("target1") != null,
    };
  }

  /* ── 진입점 ───────────────────────────────────────── */
  function render(data) {
    st.data = data || null;
    const section = document.getElementById("viewStocks");
    if (!section) return;
    if (!st.bound) bind();

    const body = document.getElementById("stocksBody");
    const sub = document.getElementById("stocksAsOf");
    const note = document.getElementById("stocksNote");
    if (note) note.textContent = "";

    if (!data || !Array.isArray(data.tickers) || !data.tickers.length) {
      if (sub) sub.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      if (body) body.innerHTML = '<div class="stk-card"><p class="stk-loading">종목 타점 데이터를 불러오지 못했어요.<br>data/stock-signals.json 을 확인한 뒤 이 탭을 다시 눌러 주세요.</p></div>';
      return;
    }

    const meta = data.meta || {};
    if (!Array.isArray(st.store.slots) || st.store.slots.length !== 5) st.store.slots = DEFAULT_SLOTS.slice();
    const map = tickerMap();
    if (!st.active || st.store.slots.indexOf(st.active) < 0) {
      const known = st.store.slots.find((id) => map[id]);
      st.active = known || st.store.slots[0];
    }

    if (sub) {
      const dates = data.tickers.map((t) => t.asOf).filter(Boolean).sort();
      const latest = dates.length ? dates[dates.length - 1] : "미확인";
      const gen = meta.generatedAt ? String(meta.generatedAt) : "";
      const genShort = gen ? gen.slice(5, 16).replace("T", " ") + " KST" : "미확인";
      sub.textContent = "시세 기준일 " + latest + " (미장 마감) · 출처 " + (meta.source || "Yahoo Finance chart API") +
        " · 데이터 갱신 " + genShort + " · 슬롯 5개 / 예비 포함 " + data.tickers.length + "종목";
    }
    renderAll();
  }

  function renderAll() {
    const body = document.getElementById("stocksBody");
    if (!body) return;
    const t = activeTicker();
    body.innerHTML = [
      chipsHtml(),
      st.editOpen ? editHtml() : "",
      judgeHtml(t),
      quoteHtml(t),
      macroHtml(),
      chartHtml(t),
      checklistHtml(t),
      footnoteHtml(),
    ].join("");
    st.geo = null;
    drawChart();
  }

  /* ── 5개 종목 전환 칩 + 슬롯 편집 ─────────────────── */
  function chipsHtml() {
    const map = tickerMap();
    const parts = [
      '<div class="stk-chipbar"><span class="stk-chipbar-t">관심종목 · 탭해서 전환</span>' +
      '<button type="button" class="stk-btn stk-btn--sm" data-act="edit-slots" aria-expanded="' + (st.editOpen ? "true" : "false") + '">✏️ 슬롯 편집</button></div>',
      '<div class="stk-chips" role="tablist" aria-label="관심종목 5개 슬롯">',
    ];
    st.store.slots.forEach((id) => {
      const t = map[id];
      const on = id === st.active;
      let sub = "미확인";
      if (t && isNum(t.price)) {
        const cur = t.currency === "EUR" ? "€" : "$";
        const stt = (t.score && t.score.status) || "";
        sub = cur + " · " + stt;
      }
      parts.push(
        '<button type="button" class="stk-chip' + (on ? " is-active" : "") + '" data-act="slot" data-id="' + esc(id) + '" role="tab" aria-selected="' + (on ? "true" : "false") + '">' +
        '<b>' + esc(id) + '</b><small>' + esc(sub) + '</small></button>'
      );
    });
    parts.push("</div>");
    return parts.join("");
  }

  function editHtml() {
    const map = tickerMap();
    const ids = watchIds();
    const opts = (sel) => ids.map((id) => {
      const t = map[id];
      const label = id + " — " + ((t && t.name) || "이름 미확인") + (t && t.currency ? " (" + t.currency + ")" : "");
      return '<option value="' + esc(id) + '"' + (id === sel ? " selected" : "") + '>' + esc(label) + "</option>";
    }).join("");
    let rows = "";
    for (let i = 0; i < 5; i++) {
      const cur = st.store.slots[i] || "";
      const inList = ids.indexOf(cur) >= 0;
      rows += '<div class="stk-edit-row"><span>슬롯 ' + (i + 1) + '</span><select data-slot="' + i + '" aria-label="슬롯 ' + (i + 1) + ' 종목">' +
        (inList ? "" : '<option value="' + esc(cur) + '" selected>' + esc(cur) + " (데이터 없음)</option>") + opts(cur) + "</select></div>";
    }
    return '<div class="stk-edit" id="stkEdit">' +
      '<p class="stk-edit-tit">관심종목 5슬롯 편집 · 이 기기에 저장</p>' + rows +
      '<div class="stk-btnrow">' +
      '<button type="button" class="stk-btn stk-btn--primary" data-act="save-slots">저장</button>' +
      '<button type="button" class="stk-btn" data-act="reset-slots">기본값 복원</button>' +
      '<button type="button" class="stk-btn" data-act="edit-slots">닫기</button>' +
      "</div>" +
      (st.editMsg ? '<p class="stk-edit-err" role="alert">' + esc(st.editMsg) + "</p>" : "") +
      '<p class="stk-edit-note">슬롯을 바꾸면 그 종목 기준으로 모든 카드가 다시 계산돼요. 목록은 data/stock-signals.json 에 함께 받아 둔 종목(기본 5개 + 예비)이에요. 목록에 없는 종목은 scripts/update_stock_signals.py 의 TICKERS 에 추가하고 다시 실행하면 들어와요.</p>' +
      '<p class="stk-edit-note">ISSP.AS 는 Yahoo 에 시세가 내려오지 않아, 같은 ISIN(IE0031442068)의 Euronext Amsterdam 상장 티커 IUSA.AS 로 대체 조회한 값이에요. 2026-12-24 종가 €68.85 로 ISSP NA 와 일치하는 것을 확인했습니다.</p>' +
      "</div>";
  }

  function saveSlots() {
    const sels = Array.from(document.querySelectorAll("#stocksBody select[data-slot]"));
    if (sels.length < 5) return;
    const slots = sels.slice(0, 5).map((s) => s.value);
    const dup = slots.find((v, i) => slots.indexOf(v) !== i);
    if (dup) {
      st.editMsg = "같은 종목이 두 슬롯에 있어요. (" + dup + ")";
      renderAll();
      return;
    }
    st.store.slots = slots;
    saveStore();
    if (st.store.slots.indexOf(st.active) < 0) st.active = slots[0];
    st.editOpen = false;
    st.editMsg = "";
    renderAll();
  }

  /* ── 3초 판단 히어로 카드 ─────────────────────────── */
  function judgeHtml(t) {
    const id = st.active;
    if (!t || !isNum(t.price)) {
      return '<section class="stk-card stk-judge tone-muted">' +
        '<p class="stk-eyebrow">3초 판단 · ' + esc(id) + "</p>" +
        '<p class="stk-oneline">미확인 — 이 종목의 시세 데이터가 없어 판정을 보류합니다.</p>' +
        '<p class="stk-score-note">슬롯 편집에서 다른 종목으로 바꾸거나 data/stock-signals.json 을 갱신해 주세요.</p>' +
        "</section>";
    }
    const sc = t.score || {};
    const tone = STATUS_TONE[sc.status] || "muted";
    const e = eff(t);
    const cur = activeCurrency(t);
    const macro = st.data.macro || {};
    const escN = (macro.escape && macro.escape.met) || 0;
    const recN = (macro.recovery && macro.recovery.met) || 0;
    const recLabel = recN >= 2 ? "회복 " + recN + "/3 확인" : "회복 " + recN + "/3 미회복";

    const warn = (!t.aboveMa100 || escN >= 2);
    let warnHtml = "";
    if (warn) {
      const parts = [];
      if (escN >= 2) parts.push("탈출 " + escN + "단계에서는 평단 아래 추가 매수(물타기)를 하지 않습니다.");
      if (!t.aboveMa100 && isNum(t.ma100)) parts.push("100일선(" + fmtPrice(t.ma100, cur) + ") 아래라 하락 추세 구간입니다.");
      parts.push("눌림 매수는 쓰지 않고, 극단 4/4(패닉)만 봅니다. 현재 탈출 " + escN + "/4.");
      warnHtml = '<div class="stk-warn"><b>물타기 금지:</b> ' + esc(parts.join(" ")) + "</div>";
    }

    const wText = isNum(e.weightPct) ? "≤" + e.weightPct + "%" : "미확인";
    const wSub = isNum(t.atrPct) ? "ATR " + t.atrPct + "% · 허용 손실 1%" : "ATR 미확인 · 허용 손실 1%";
    const scoreTxt = isNum(sc.score) ? String(sc.score) : "—";
    const ovNote = e.overridden.length
      ? " · 직접 수정값 반영(" + e.overridden.map((k) => ({ price: "현재가", entry1: "1차 진입가", stop: "손절가", target1: "1차 목표가" }[k] || k)).join(", ") + ")"
      : "";

    return '<section class="stk-card stk-judge tone-' + tone + '">' +
      '<div class="stk-hero-top">' +
        "<div>" +
          '<p class="stk-eyebrow">3초 판단 · ' + esc(t.id) + "</p>" +
          '<div class="stk-badges">' +
            '<span class="stk-badge stk-badge--' + tone + '">' + esc(sc.status || "미확인") + "</span>" +
            '<span class="stk-badge stk-badge--' + (escN >= 2 ? "red" : "muted") + '">탈출 ' + escN + "/4 경고</span>" +
            '<span class="stk-badge stk-badge--' + (recN >= 2 ? "green" : "muted") + '">' + esc(recLabel) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="stk-score" aria-label="종합 점수 ' + esc(scoreTxt) + '점"><b>' + esc(scoreTxt) + '</b><span>/100</span></div>' +
      "</div>" +
      '<p class="stk-oneline">' + esc(sc.label || "") + (sc.band ? " · " + esc(sc.band) : "") + "</p>" +
      '<div class="stk-hero-grid">' +
        '<div class="stk-cell"><span>1차 진입가</span><b>' + esc(fmtPrice(e.entry1, cur)) + '</b><i class="' + deltaClass(e.entry1VsNowPct) + '">' + esc(fmtPct(e.entry1VsNowPct)) + ' 현재가 대비</i></div>' +
        '<div class="stk-cell"><span>손절가</span><b>' + esc(fmtPrice(e.stop, cur)) + '</b><i class="' + deltaClass(e.stopVsNowPct) + '">' + esc(fmtPct(e.stopVsNowPct)) + ' 현재가 대비</i></div>' +
        '<div class="stk-cell"><span>1차 목표가</span><b>' + esc(fmtPrice(e.target1, cur)) + '</b><i class="' + deltaClass(e.target1VsNowPct) + '">' + esc(fmtPct(e.target1VsNowPct)) + ' · R:R ' + esc(fmtRR(e.rr)) + '</i><em>매수 대비 ' + esc(fmtPct(e.target1VsEntryPct)) + '</em></div>' +
        '<div class="stk-cell"><span>ATR 권장 비중</span><b>' + esc(wText) + '</b><small>' + esc(wSub) + '</small></div>' +
      "</div>" +
      '<p class="stk-score-note">점수 구성: ' + esc(sc.note || "미확인") + ovNote + "</p>" +
      warnHtml +
      "</section>";
  }

  /* ── 종목 시세 카드 + 직접 수정 ─────────────────────── */
  function quoteHtml(t) {
    const id = st.active;
    if (!t) {
      return '<section class="stk-card stk-quote"><p class="stk-oneline">미확인 — data/stock-signals.json 에 없는 종목이에요.</p>' +
        '<p class="stk-meta">슬롯 편집에서 받아 둔 종목으로 바꿔 주세요.</p></section>';
    }
    if (!isNum(t.price)) {
      return '<section class="stk-card stk-quote">' +
        '<div class="stk-q-head"><div><div class="stk-q-name">' + esc(t.name || id) + '</div><span class="stk-q-sub">' + esc(id) + " · " + esc(t.kind ? (KIND_LABEL[t.kind] || t.kind) : "") + "</span></div>" +
        '<span class="stk-badge stk-badge--red">미확인</span></div>' +
        '<p class="stk-meta">시세를 받지 못했어요' + (t.error ? " (" + esc(t.error) + ")" : "") + ". 값은 지어내지 않습니다.</p>" +
        "</section>";
    }
    const cur = activeCurrency(t);
    const e = eff(t);
    const lv = t.levels || {};
    const ov = (st.store.overrides && st.store.overrides[t.id]) || {};
    const ovN = (k) => num(ov[k]);
    const priceShown = isNum(e.price) ? e.price : t.price;
    const chg = t.change;
    const chgPct = t.changePct;

    return '<section class="stk-card stk-quote">' +
      '<div class="stk-q-head">' +
        "<div>" +
          '<div class="stk-q-name">' + esc(t.name || t.id) + "</div>" +
          '<span class="stk-q-sub">' + esc(t.id) + (t.kind ? " · " + esc(KIND_LABEL[t.kind] || t.kind) : "") + (t.exchange ? " · " + esc(t.exchange) : "") + " · " + esc(cur) + "</span>" +
        "</div>" +
        '<span class="stk-badge' + (e.priceOverridden ? " stk-badge--amber" : "") + '">' + (e.priceOverridden ? "현재가 직접 입력" : "시세") + "</span>" +
      "</div>" +
      '<div class="stk-q-price"><b>' + esc(fmtPrice(priceShown, cur)) + "</b>" +
        '<span class="stk-delta ' + deltaClass(chgPct) + '">' + esc(fmtPct(chgPct)) + " · " + esc((chg > 0 ? "+" : "") + (isNum(chg) ? chg.toFixed(2) : "미확인")) + "</span></div>" +
      '<div class="stk-q-grid">' +
        "<div><span>시가</span><b>" + esc(fmtPrice(t.open, cur)) + "</b></div>" +
        "<div><span>고가</span><b>" + esc(fmtPrice(t.high, cur)) + "</b></div>" +
        "<div><span>저가</span><b>" + esc(fmtPrice(t.low, cur)) + "</b></div>" +
        "<div><span>거래량</span><b>" + esc(fmtVol(t.volume)) + "</b></div>" +
      "</div>" +
      '<p class="stk-meta">기준일 ' + esc(t.asOf || "미확인") + " · 출처 " + esc(t.source || "미확인") + " · 전일 종가 " + esc(fmtPrice(t.prevClose, cur)) +
        (e.priceOverridden ? " · 원래 시세 " + esc(fmtPrice(t.price, cur)) : "") +
        (t.dataSymbol && t.dataSymbol !== t.id ? " · 데이터 심볼 " + esc(t.dataSymbol) : "") + "</p>" +
      (t.note ? '<p class="stk-note">' + esc(t.note) + "</p>" : "") +
      '<details class="stk-ov"' + (e.overridden.length ? " open" : "") + ">" +
        "<summary>값 직접 수정 — 현재가 · 1차 진입가 · 손절가 · 1차 목표가</summary>" +
        '<div class="stk-ov-grid">' +
          '<label>현재가<input id="ovPrice" type="number" inputmode="decimal" step="any" min="0" placeholder="' + esc(inputVal(t.price)) + '" value="' + esc(ovN("price") != null ? inputVal(ovN("price")) : "") + '"></label>' +
          '<label>1차 진입가<input id="ovEntry" type="number" inputmode="decimal" step="any" min="0" placeholder="' + esc(inputVal(lv.entry1)) + '" value="' + esc(ovN("entry1") != null ? inputVal(ovN("entry1")) : "") + '"></label>' +
          '<label>손절가<input id="ovStop" type="number" inputmode="decimal" step="any" min="0" placeholder="' + esc(inputVal(lv.stop)) + '" value="' + esc(ovN("stop") != null ? inputVal(ovN("stop")) : "") + '"></label>' +
          '<label>1차 목표가<input id="ovTarget" type="number" inputmode="decimal" step="any" min="0" placeholder="' + esc(inputVal(lv.target1)) + '" value="' + esc(ovN("target1") != null ? inputVal(ovN("target1")) : "") + '"></label>' +
        "</div>" +
        '<div class="stk-btnrow">' +
          '<button type="button" class="stk-btn stk-btn--primary" data-act="apply-ov">적용</button>' +
          '<button type="button" class="stk-btn" data-act="reset-ov">수정 되돌리기</button>' +
        "</div>" +
        '<p class="stk-edit-note">입력한 값은 이 기기에만 저장돼요. 비우면 자동 계산값을 그대로 씁니다. 가격을 직접 고치면 현재가 대비 %·손익비가 다시 계산됩니다.</p>' +
      "</details>" +
      "</section>";
  }

  /* ── 거시 방어 프레임 ─────────────────────────────── */
  function gaugeHtml(value, min, max, ticks) {
    if (!isNum(value)) return '<div class="stk-gauge"></div><div class="stk-gauge-ticks"></div>';
    const pos = Math.max(0, Math.min(100, (value - min) / (max - min) * 100));
    const tk = (ticks || []).map((t) => {
      const p = Math.max(0, Math.min(100, (t.v - min) / (max - min) * 100));
      return '<span style="left:' + p.toFixed(1) + '%">' + esc(t.label) + "</span>";
    }).join("");
    return '<div class="stk-gauge" aria-hidden="true"><i class="stk-gauge-mark" style="left:' + pos.toFixed(1) + '%"></i></div>' +
      '<div class="stk-gauge-ticks" aria-hidden="true">' + tk + "</div>";
  }

  function macroHtml() {
    const m = st.data.macro || {};
    const vix = m.vix || {};
    const dxy = m.dxy || {};
    const tnx = m.tnx || {};
    const btc = m.btc || {};
    const fx = m.usdkrw || {};
    const escObj = m.escape || { checks: [], met: 0, total: 4, action: "" };
    const recObj = m.recovery || { checks: [], met: 0, total: 3, action: "" };

    const vixTone = { "안정": "green", "보통": "muted", "경계": "amber", "위험": "red", "패닉": "red" }[vix.zone] || "muted";

    const vixCard = '<div class="stk-mcard">' +
      '<div class="stk-mhead"><span>VIX 공포지수</span><span class="stk-badge stk-badge--' + vixTone + '">' + esc(vix.zone || "미확인") + "</span></div>" +
      '<div class="stk-mval">' + esc(isNum(vix.value) ? vix.value.toFixed(2) : "미확인") + (isNum(vix.changePct) ? '<small class="stk-mchg ' + deltaClass(vix.changePct) + '">' + esc(fmtPct(vix.changePct)) + "</small>" : "") + "</div>" +
      gaugeHtml(vix.value, 0, 45, [{ v: 22, label: "22" }, { v: 28, label: "28" }, { v: 40, label: "40" }]) +
      '<p class="stk-mdesc">18 미만 안정 · 18~22 보통 · 22~28 경계 · 28~40 위험 · 40↑ 패닉</p>' +
      '<p class="stk-meta">기준일 ' + esc(vix.asOf || "미확인") + " · " + esc(vix.source || "미확인") + "</p>" +
      "</div>";

    const dxyCard = '<div class="stk-mcard">' +
      '<div class="stk-mhead"><span>달러인덱스 DXY</span><span class="stk-badge stk-badge--' + (dxy.warning ? "red" : "green") + '">' + (dxy.warning ? "106 이상 경고" : "106 아래") + "</span></div>" +
      '<div class="stk-mval">' + esc(isNum(dxy.value) ? dxy.value.toFixed(2) : "미확인") + (isNum(dxy.changePct) ? '<small class="stk-mchg ' + deltaClass(dxy.changePct) + '">' + esc(fmtPct(dxy.changePct)) + "</small>" : "") + "</div>" +
      gaugeHtml(dxy.value, 100, 110, [{ v: 106, label: "106" }]) +
      '<p class="stk-mdesc">' + (dxy.warning ? "달러 강세 경고: 위험자산 압박 · 현금 사수" : "106 아래 — 달러 강세 경고 없음") + "</p>" +
      '<p class="stk-meta">기준일 ' + esc(dxy.asOf || "미확인") + " · " + esc(dxy.source || "미확인") + "</p>" +
      "</div>";

    const tnxCard = '<div class="stk-mcard">' +
      '<div class="stk-mhead"><span>미 10년물 금리</span><span class="stk-badge stk-badge--' + (tnx.warning ? "red" : "green") + '">' + (tnx.warning ? "5.0%↑ 압박" : "5.0% 아래") + "</span></div>" +
      '<div class="stk-mval">' + esc(isNum(tnx.value) ? tnx.value.toFixed(2) + "%" : "미확인") + (isNum(tnx.change) ? '<small class="stk-mchg ' + deltaClass(tnx.change) + '">' + esc((tnx.change > 0 ? "+" : "") + tnx.change.toFixed(2) + "%p") + "</small>" : "") + "</div>" +
      gaugeHtml(tnx.value, 3, 6, [{ v: 4.5, label: "4.5" }, { v: 5.0, label: "5.0" }]) +
      '<p class="stk-mdesc">' + (tnx.warning ? "긴축·할인율 압박 — 이익 먼 성장주부터 눌림" : "5.0% 아래 — 할인율 압박 없음") + "</p>" +
      '<p class="stk-meta">기준일 ' + esc(tnx.asOf || "미확인") + " · " + esc(tnx.source || "미확인") + "</p>" +
      "</div>";

    const trendChecks = Array.isArray(btc.trendChecks) ? btc.trendChecks : [];
    const btcMkw = trendChecks.map((c) => '<span class="stk-badge ' + (c.met ? "stk-badge--green" : "stk-badge--muted") + '">' + (c.met ? "✓ " : "· ") + esc(c.label) + "</span>").join("");
    const btcCard = '<div class="stk-mcard">' +
      '<div class="stk-mhead"><span>비트코인 BTC</span><span class="stk-badge stk-badge--' + (btc.above200w ? "green" : "red") + '">' + (btc.above200w === true ? "200주선 위" : btc.above200w === false ? "200주선 아래" : "200주선 미확인") + "</span></div>" +
      '<div class="stk-mval">' + esc(isNum(btc.usd) ? "$" + btc.usd.toLocaleString("ko-KR", { maximumFractionDigits: 0 }) : "미확인") +
        (isNum(btc.vs200wPct) ? '<small class="stk-mchg ' + deltaClass(btc.vs200wPct) + '">' + esc(fmtPct(btc.vs200wPct)) + " vs 200주</small>" : "") + "</div>" +
      '<p class="stk-mdesc">' + (isNum(btc.krw) ? "₩" + btc.krw.toLocaleString("ko-KR", { maximumFractionDigits: 0 }) : "원화 환산 미확인") +
        (isNum(fx.value) ? " · 환율 " + fx.value.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) + "원" : "") + "</p>" +
      '<p class="stk-mdesc">20주선 ' + esc(isNum(btc.week20Ma) ? "$" + btc.week20Ma.toLocaleString("ko-KR", { maximumFractionDigits: 0 }) : "미확인") +
        (isNum(btc.vs20wPct) ? " (" + esc(fmtPct(btc.vs20wPct)) + ")" : "") +
        " · 200주선 " + esc(isNum(btc.week200Ma) ? "$" + btc.week200Ma.toLocaleString("ko-KR", { maximumFractionDigits: 0 }) : "미확인") + "</p>" +
      '<div class="stk-mkw"><span class="stk-badge">주봉 추세 ' + esc(btc.trendMet != null ? btc.trendMet : "—") + "/4</span>" + btcMkw + "</div>" +
      '<p class="stk-meta">기준일 ' + esc(btc.asOf || "미확인") + " · " + esc(btc.source || "미확인") + "</p>" +
      "</div>";

    const escSegs = Array.from({ length: escObj.total || 4 }, (_, i) => '<i class="' + (i < escObj.met ? "on" : "") + '"></i>').join("");
    const escList = (escObj.checks || []).map((c) => (
      '<li class="' + (c.met ? "met" : "") + '"><span class="ic">' + (c.met ? "✓" : "·") + "</span><span>" + esc(c.label) + "</span>" +
      (c.value != null && isNum(c.value) ? "<em>" + esc(Number(c.value).toLocaleString("ko-KR", { maximumFractionDigits: 2 })) + "</em>" : "") + "</li>"
    )).join("");
    const recSegs = Array.from({ length: recObj.total || 3 }, (_, i) => '<i class="' + (i < recObj.met ? "on" : "") + '"></i>').join("");
    const recList = (recObj.checks || []).map((c) => (
      '<li class="' + (c.met ? "met is-good" : "") + '"><span class="ic">' + (c.met ? "✓" : "·") + "</span><span>" + esc(c.label) + "</span>" +
      (c.value != null && isNum(c.value) ? "<em>" + esc(Number(c.value).toLocaleString("ko-KR", { maximumFractionDigits: 2 })) + "</em>" : "") + "</li>"
    )).join("");

    return '<section class="block">' +
      '<div class="block-head"><h2>거시 방어 프레임</h2><span class="block-sub">VIX · 달러인덱스 · 미 10년물 · 비트코인</span></div>' +
      '<div class="stk-macro-grid">' + vixCard + dxyCard + tnxCard + btcCard + "</div>" +
      '<div class="stk-card stk-esc">' +
        '<div class="stk-prog"><span class="stk-prog-tit">탈출 단계</span><span class="stk-prog-n">' + esc(escObj.met) + "/" + esc(escObj.total) + ' 경고</span><span class="stk-segbar" aria-hidden="true">' + escSegs + "</span></div>" +
        '<ul class="stk-checklist">' + escList + "</ul>" +
        '<div class="stk-prog"><span class="stk-prog-tit">회복 단계</span><span class="stk-prog-n">' + esc(recObj.met) + "/" + esc(recObj.total) + '</span><span class="stk-segbar stk-segbar--rec" aria-hidden="true">' + recSegs + "</span></div>" +
        '<ul class="stk-checklist">' + recList + "</ul>" +
        '<p class="stk-cash">현금 비중 가이드: ' + esc(m.cashGuide || "미확인") + "<small>" + esc(escObj.action || "") + (recObj.action ? " · " + esc(recObj.action) : "") + "</small></p>" +
      "</div>" +
      "</section>";
  }

  /* ── 차트 ─────────────────────────────────────────── */
  function chartHtml(t) {
    const periods = PERIODS.map((n) => (
      '<button type="button" class="stk-period' + (st.period === n ? " is-active" : "") + '" data-act="period" data-n="' + n + '" role="tab" aria-selected="' + (st.period === n ? "true" : "false") + '">' + n + "일</button>"
    )).join("");
    const hasSeries = !!(t && t.series && t.series.dates && t.series.dates.length);
    const lg = [
      { cls: "", label: "종가" },
      { cls: "l20", label: "MA20" },
      { cls: "l60", label: "MA60" },
      { cls: "l100", label: "MA100" },
      { cls: "lbb", label: "볼린저 상·하단(20,2)" },
      { cls: "lrsi", label: "RSI 14" },
    ].map((x) => '<span class="stk-lg"><i class="stk-sw ' + x.cls + '"></i>' + esc(x.label) + "</span>").join("");

    return '<section class="block">' +
      '<div class="block-head"><h2>차트</h2><span class="block-sub">일봉 종가 · ' + esc(t && t.asOf ? t.asOf : "미확인") + "</span></div>" +
      '<div class="panel-card stk-chart-card">' +
        '<div class="stk-chart-tools"><div class="stk-periods" role="tablist" aria-label="기간">' + periods + "</div>" +
          '<span class="stk-readout" id="stkReadout">' + (hasSeries ? "차트를 누르거나 끌면 그날 값을 보여줘요" : "차트 데이터가 없어요 (미확인)") + "</span></div>" +
        '<div class="chartbox" id="stkChart"></div>' +
        '<div class="stk-legend">' + lg + "</div>" +
        '<p class="stk-hint">아래 미니 차트는 RSI 14 — 70 위 과열, 30 아래 과매도 기준선. 종가는 실제 일봉 종가만 그립니다(지어낸 값 없음).</p>' +
      "</div>" +
      "</section>";
  }

  function linePath(vals, yFn, xFn) {
    let d = "";
    let pen = false;
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (!isNum(v)) { pen = false; continue; }
      d += (pen ? "L" : "M") + xFn(i).toFixed(1) + " " + yFn(v).toFixed(1) + " ";
      pen = true;
    }
    return d.trim();
  }

  function drawChart() {
    const host = document.getElementById("stkChart");
    if (!host) return;
    const t = activeTicker();
    if (!t || !t.series || !Array.isArray(t.series.dates) || !t.series.dates.length) {
      host.innerHTML = '<p class="chart-empty">차트 데이터가 없어요 (미확인)</p>';
      st.geo = null;
      return;
    }
    const s = t.series;
    const N = s.dates.length;
    const n = Math.max(2, Math.min(st.period, N));
    const start = N - n;
    const slice = (arr) => (Array.isArray(arr) ? arr.slice(start) : []);
    const dates = slice(s.dates);
    const close = slice(s.close);
    const ma20 = slice(s.ma20), ma60 = slice(s.ma60), ma100 = slice(s.ma100);
    const bbU = slice(s.bbUpper), bbL = slice(s.bbLower), rsi = slice(s.rsi14);

    const W = Math.max(280, Math.floor(host.clientWidth || 320));
    const narrow = W < 460;
    const P = { l: narrow ? 40 : 50, r: 12, t: 10, b: 18 };
    const rsiH = 56, gapR = 22;
    const priceH = (narrow ? 168 : 204);
    const H = P.t + priceH + gapR + rsiH + P.b;
    const iw = W - P.l - P.r;
    const priceTop = P.t;
    const rsiTop = P.t + priceH + gapR;
    const xAt = (i) => P.l + (n === 1 ? iw / 2 : (iw * i) / (n - 1));

    const vals = [];
    [close, ma20, ma60, ma100, bbU, bbL].forEach((arr) => arr.forEach((v) => { if (isNum(v)) vals.push(v); }));
    if (!vals.length) {
      host.innerHTML = '<p class="chart-empty">차트 데이터가 없어요 (미확인)</p>';
      st.geo = null;
      return;
    }
    let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (lo === hi) hi = lo + (Math.abs(lo) * 0.05 || 1);
    const span = hi - lo;
    lo -= span * 0.05; hi += span * 0.05;
    const yP = (v) => priceTop + priceH - ((v - lo) / (hi - lo)) * priceH;
    const yR = (v) => rsiTop + rsiH - (Math.max(0, Math.min(100, v)) / 100) * rsiH;

    const axisFmt = (v) => {
      const rng = hi - lo;
      if (rng < 3) return v.toFixed(2);
      if (rng < 30) return v.toFixed(1);
      return Math.round(v).toLocaleString("ko-KR");
    };

    let svg = '<svg class="stk-svg" viewBox="0 0 ' + W + " " + H + '" width="100%" height="' + H + '" role="img" aria-label="' + esc(t.id) + " 일봉 종가 차트\">";

    // 가로 그리드 + y 눈금
    const step = niceStep((hi - lo) / 4);
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
      const y = yP(v);
      if (y < priceTop - 1 || y > priceTop + priceH + 1) continue;
      svg += '<line class="stk-grid" x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"></line>';
      svg += '<text class="stk-tick-t" x="' + (P.l - 5) + '" y="' + (y + 3.4).toFixed(1) + '" text-anchor="end">' + esc(axisFmt(v)) + "</text>";
    }
    // x 날짜 눈금 (처음 · 가운데 · 끝)
    [0, Math.floor((n - 1) / 2), n - 1].forEach((i, k, arr) => {
      if (k > 0 && i === arr[k - 1]) return;
      const lab = dates[i] ? dates[i].slice(5) : "";
      svg += '<text class="stk-tick-t" x="' + xAt(i).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="' + (k === 0 ? "start" : k === arr.length - 1 ? "end" : "middle") + '">' + esc(lab) + "</text>";
    });

    // 볼린저 밴드 채움
    let bf = "";
    for (let i = 0; i < n; i++) { if (isNum(bbU[i])) bf += (bf ? "L" : "M") + xAt(i).toFixed(1) + " " + yP(bbU[i]).toFixed(1) + " "; }
    for (let i = n - 1; i >= 0; i--) { if (isNum(bbL[i])) bf += "L" + xAt(i).toFixed(1) + " " + yP(bbL[i]).toFixed(1) + " "; }
    if (bf) svg += '<path class="stk-bbfill" d="' + bf.trim() + ' Z"></path>';

    const addLine = (arr, cls) => {
      const d = linePath(arr, yP, xAt);
      if (d) svg += '<path class="stk-line ' + cls + '" d="' + d + '"></path>';
    };
    addLine(bbU, "stk-line-bb");
    addLine(bbL, "stk-line-bb");
    addLine(ma100, "stk-line-ma100");
    addLine(ma60, "stk-line-ma60");
    addLine(ma20, "stk-line-ma20");
    addLine(close, "stk-line-close");

    // RSI 영역
    svg += '<rect x="' + P.l + '" y="' + rsiTop + '" width="' + iw + '" height="' + rsiH + '" fill="none" stroke="var(--line)" stroke-width="1"></rect>';
    [70, 30].forEach((lv) => {
      const y = yR(lv);
      svg += '<line class="stk-rsi-guide" x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"></line>';
      svg += '<text class="stk-tick-t" x="' + (P.l - 5) + '" y="' + (y + 3.2).toFixed(1) + '" text-anchor="end">' + lv + "</text>";
    });
    const rd = linePath(rsi, yR, xAt);
    if (rd) svg += '<path class="stk-rsi-line" d="' + rd + '"></path>';
    // RSI 영역 라벨
    svg += '<text class="stk-tick-t" x="' + (P.l + 4) + '" y="' + (rsiTop + 11) + '">RSI 14 · ' + esc(isNum(t.rsi14) ? t.rsi14.toFixed(1) : "미확인") + "</text>";

    // 크로스헤어 (숨김)
    svg += '<line class="stk-cross" id="stkCross" x1="0" x2="0" y1="' + priceTop + '" y2="' + (rsiTop + rsiH) + '" visibility="hidden"></line>';
    svg += '<circle class="stk-dot" id="stkDot" cx="0" cy="0" r="3.4" fill="var(--ink)" visibility="hidden"></circle>';
    svg += '<circle class="stk-dot" id="stkRsiDot" cx="0" cy="0" r="2.8" fill="var(--accent)" visibility="hidden"></circle>';
    svg += '<rect class="stk-hit" x="' + P.l + '" y="' + priceTop + '" width="' + iw + '" height="' + (priceH + gapR + rsiH) + '"></rect>';
    svg += "</svg>";

    host.innerHTML = svg;
    st.geo = { W, H, P, iw, n, priceH, rsiH, gapR, priceTop, rsiTop, xAt, yP, yR, dates, close, ma20, ma60, ma100, bbU, bbL, rsi, cur: activeCurrency(t), id: t.id };
    bindChartHover();
    setReadout(n - 1, false);
  }

  function readoutText(i) {
    const g = st.geo;
    if (!g || i == null || i < 0 || i >= g.n) return "";
    const cur = g.cur;
    const f = (v) => fmtPrice(v, cur);
    let pb = "미확인";
    if (isNum(g.close[i]) && isNum(g.bbU[i]) && isNum(g.bbL[i]) && g.bbU[i] !== g.bbL[i]) {
      pb = ((g.close[i] - g.bbL[i]) / (g.bbU[i] - g.bbL[i]) * 100).toFixed(1);
    }
    return g.dates[i] + " · 종가 " + f(g.close[i]) +
      " · MA20 " + f(g.ma20[i]) + " · MA60 " + f(g.ma60[i]) + " · MA100 " + f(g.ma100[i]) +
      " · %B " + pb + " · RSI " + (isNum(g.rsi[i]) ? g.rsi[i].toFixed(1) : "미확인");
  }

  function setReadout(i, showCross) {
    const g = st.geo;
    const ro = document.getElementById("stkReadout");
    if (ro) ro.textContent = readoutText(i);
    if (!g) return;
    const host = document.getElementById("stkChart");
    if (!host) return;
    const cross = host.querySelector("#stkCross");
    const dot = host.querySelector("#stkDot");
    const rdot = host.querySelector("#stkRsiDot");
    if (!cross || !dot) return;
    if (!showCross) {
      cross.setAttribute("visibility", "hidden");
      dot.setAttribute("visibility", "hidden");
      if (rdot) rdot.setAttribute("visibility", "hidden");
      return;
    }
    const x = g.xAt(i).toFixed(1);
    cross.setAttribute("x1", x); cross.setAttribute("x2", x);
    cross.setAttribute("visibility", "visible");
    if (isNum(g.close[i])) {
      dot.setAttribute("cx", x); dot.setAttribute("cy", g.yP(g.close[i]).toFixed(1));
      dot.setAttribute("visibility", "visible");
    } else {
      dot.setAttribute("visibility", "hidden");
    }
    if (rdot) {
      if (isNum(g.rsi[i])) {
        rdot.setAttribute("cx", x); rdot.setAttribute("cy", g.yR(g.rsi[i]).toFixed(1));
        rdot.setAttribute("visibility", "visible");
      } else {
        rdot.setAttribute("visibility", "hidden");
      }
    }
  }

  function bindChartHover() {
    const host = document.getElementById("stkChart");
    const svg = host && host.querySelector("svg");
    const g = st.geo;
    if (!svg || !g) return;
    const pick = (ev) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const px = ((ev.clientX - rect.left) / rect.width) * g.W;
      let i = Math.round(((px - g.P.l) / g.iw) * (g.n - 1));
      i = Math.max(0, Math.min(g.n - 1, i));
      setReadout(i, true);
    };
    svg.addEventListener("pointermove", pick);
    svg.addEventListener("pointerdown", pick);
  }

  /* ── 매수·매도 조건 체크리스트 + 주봉 20주선 + 가격 5칸 ── */
  function checkRow(c, isSell) {
    const v = isNum(c.value) ? (c.key === "pctB" || c.key === "stochK" ? c.value.toFixed(1) : c.key === "rsi" ? c.value.toFixed(1) : c.value.toFixed(1)) : "미확인";
    const sign = isSell ? "≥" : "≤";
    return '<li class="' + (c.met ? "met" : "") + '">' +
      '<span class="ic">' + (c.met ? "✓" : "·") + "</span>" +
      '<span class="lb">' + esc(c.label) + "</span>" +
      '<span class="val">' + esc(v) + "</span>" +
      '<span class="th">' + sign + " " + esc(c.threshold) + "</span></li>";
  }

  function checklistHtml(t) {
    if (!t || !isNum(t.price)) {
      return '<section class="block"><div class="block-head"><h2>매수·매도 조건 체크리스트</h2><span class="block-sub">미확인</span></div>' +
        '<div class="stk-card"><p class="stk-oneline">미확인 — 시세 데이터가 없어 조건을 계산하지 않았어요.</p></div></section>';
    }
    const cur = activeCurrency(t);
    const e = eff(t);
    const lv = t.levels || {};
    const buy = Array.isArray(t.buyChecks) ? t.buyChecks : [];
    const sell = Array.isArray(t.sellChecks) ? t.sellChecks : [];
    const buyMet = t.buyMet != null ? t.buyMet : 0;
    const sellMet = t.sellMet != null ? t.sellMet : 0;
    const buyMode = t.buyMode || "미확인";

    const weekOk = t.aboveWeek20 === true;
    const weekBad = t.aboveWeek20 === false;
    const weekClass = weekOk ? "ok" : weekBad ? "bad" : "";
    const weekTitle = weekOk ? "주봉 20주선 위 — 추세매수 허용" : weekBad ? "주봉 20주선 하회 · 추세매수 금지" : "주봉 20주선 미확인";
    const weekNums = "20주선 " + (isNum(t.week20Ma) ? fmtPrice(t.week20Ma, cur) : "미확인") +
      " · 이격 " + (isNum(t.week20GapPct) ? fmtPct(t.week20GapPct) : "미확인") +
      " · 기울기(4주) " + (isNum(t.week20Slope4wPct) ? fmtPct(t.week20Slope4wPct) : "미확인");

    const row = (k, v, pct, note, cls) => (
      '<div class="stk-lrow ' + (cls || "") + '"><span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + '</span>' +
      '<span class="d ' + deltaClass(pct) + '">' + esc(fmtPct(pct)) + '</span><span class="n">' + esc(note) + "</span></div>"
    );

    const ovMark = (flag) => flag ? " · 직접 수정" : "";
    const stopPct = isNum(e.rr) ? "" : (isNum(e.stop) && isNum(e.entry1) && e.stop >= e.entry1 ? "손익비 계산 불가(진입가 ≤ 손절가)" : "");

    return '<section class="block">' +
      '<div class="block-head"><h2>매수·매도 조건 체크리스트</h2><span class="block-sub">' + esc(buyMode) + " · 충족 " + esc(buyMet) + "/4</span></div>" +
      '<div class="stk-card">' +
        '<div class="stk-chk-head">' +
          '<span class="stk-badge stk-badge--blue">현재 충족 ' + esc(buyMet) + "/4</span>" +
          '<span class="stk-badge">' + esc(buyMode) + "</span>" +
          '<span class="stk-badge ' + (t.aboveMa100 ? "stk-badge--green" : "stk-badge--red") + '">100일선 ' + (t.aboveMa100 ? "위" : "아래") + " " + esc(fmtPct(t.ma100GapPct)) + "</span>" +
          '<span class="stk-badge ' + (t.inBottom15Of20 ? "stk-badge--green" : "stk-badge--muted") + '">20봉 하위 15% 구간 ' + (t.inBottom15Of20 ? "예" : "아니오") + "</span>" +
        "</div>" +
        '<p class="stk-hint">100일선 ' + esc(isNum(t.ma100) ? fmtPrice(t.ma100, cur) : "미확인") + " (" + esc(fmtPct(t.ma100GapPct)) + ") · 200일선 " + esc(isNum(t.ma200) ? fmtPrice(t.ma200, cur) : "미확인") + " (" + esc(fmtPct(t.ma200GapPct)) + ")</p>" +
        '<div class="stk-subhead">매수 4조건 <small>네 개가 같은 날 동시에 겹쳐야 신호</small></div>' +
        '<ul class="stk-checks">' + buy.map((c) => checkRow(c, false)).join("") + "</ul>" +
        '<p class="stk-hint">100일선 위(눌림) 완화 기준 %B ≤ 12 · %K ≤ 22 · CCI ≤ -100 · RSI ≤ 36 / 100일선 아래(패닉) 엄격 기준 %B ≤ 2 · %K ≤ 15 · CCI ≤ -130 · RSI ≤ 28. 추가 필터: 최근 20봉 하위 15% 구간.</p>' +
        '<div class="stk-subhead">매도 4조건 <small>3개 이상이면 매도 신호 · 현재 ' + esc(sellMet) + "/4" + (sellMet >= 3 ? " · 매도 신호" : "") + "</small></div>" +
        '<ul class="stk-checks stk-checks--sell">' + sell.map((c) => checkRow(c, true)).join("") + "</ul>" +
        '<p class="stk-hint">매도 뒤 10봉 쿨다운 · 매도 기준 %B ≥ 96 · %K ≥ 88 · CCI ≥ +140 · RSI ≥ 75</p>' +
        '<div class="stk-week ' + weekClass + '">' +
          '<div class="tit">' + (weekOk ? "✅ " : weekBad ? "⛔ " : "· ") + esc(weekTitle) + "</div>" +
          '<div class="nums">' + esc(weekNums) + "</div>" +
          (weekBad ? "<p>주봉 20주선 아래에서는 추세매매·골든크로스 매수 신호를 끄고 극단 4/4 동시 분할만 남깁니다. 20일선·60일선 반등은 매수 근거가 아닙니다.</p>" : "") +
        "</div>" +
        '<div class="stk-levels">' +
          row("1차 매수", fmtPrice(e.entry1, cur), e.entry1VsNowPct, "볼린저 하단·찐공포 밴드 중 위쪽" + ovMark(e.entryOverridden), "is-entry") +
          row("2차 매수", fmtPrice(e.entry2, cur), e.entry2VsNowPct, "1차 −10% 패닉 분할") +
          row("1차 목표", fmtPrice(e.target1, cur), e.target1VsNowPct, (lv.target1Basis || "직전 스윙 고점") + " · 매수 대비 " + fmtPct(e.target1VsEntryPct) + ovMark(e.entryOverridden), "is-target") +
          row("2차 목표", fmtPrice(e.target2, cur), e.target2VsNowPct, "120일 최고 종가(직전 박스 상단)") +
          row("손절", fmtPrice(e.stop, cur), e.stopVsNowPct, "2차 매수 −0.5×ATR14 · 종가 이탈 시 계획 무효" + ovMark(e.entryOverridden), "is-stop") +
        "</div>" +
        '<div class="stk-rr">' +
          "<span>손익비(1차 기준) <b>" + esc(fmtRR(e.rr)) + "</b></span>" +
          "<span>현재가 진입 시 <b>" + esc(fmtRR(e.rrNow)) + "</b></span>" +
          "<span>ATR(14) <b>" + esc(isNum(t.atr14) ? fmtPrice(t.atr14, cur) : "미확인") + "</b> (" + esc(isNum(t.atrPct) ? t.atrPct + "%" : "미확인") + ")</span>" +
          "<span>권장 비중 <b>" + (isNum(e.weightPct) ? "≤" + e.weightPct + "%" : "미확인") + "</b> <small>1회 허용 손실 1% ÷ (2×ATR%)</small></span>" +
        "</div>" +
        (stopPct ? '<p class="stk-edit-err">' + esc(stopPct) + "</p>" : "") +
        '<p class="stk-hint">진입 조건: 1차 진입은 종가가 그 자리 위에서 마감(장중 이탈 후 회복)하고 거래량이 20봉 평균 1.2배 이상일 때 비중 50%. 2차는 1차 진입 후에만 비중 30%, 하락 추세면 총 비중 30% 상한.</p>' +
      "</div>" +
      "</section>";
  }

  /* ── 산출 기준 각주 ───────────────────────────────── */
  function footnoteHtml() {
    const meta = st.data.meta || {};
    const m = meta.method || {};
    const warns = Array.isArray(meta.warnings) ? meta.warnings : [];
    return '<div class="stk-footnote">' +
      "<b>산출 기준</b> · 지표: " + esc(m.indicators || "미확인") +
      "<br><b>가격 5칸</b>: " + esc(m.levels || "미확인") +
      "<br><b>비중</b>: " + esc(m.weight || "미확인") +
      "<br><b>점수</b>: " + esc(m.score || "미확인") +
      "<br><b>거시</b>: " + esc(m.macro || "미확인") +
      "<br><b>데이터</b>: " + esc(meta.source || "Yahoo Finance chart API") + " · 생성 " + esc(meta.generatedAt || "미확인") +
      (warns.length ? "<br><b>데이터 메모</b>: " + esc(warns.join(" · ")) : "") +
      "<br>이 화면은 지표 정리·리스크 관리 참고용이며 매매 권유가 아닙니다. 투자 판단과 책임은 본인에게 있습니다." +
      "</div>";
  }

  /* ── 이벤트 ───────────────────────────────────────── */
  function applyOverride() {
    const gv = (id) => { const el = document.getElementById(id); return el ? String(el.value || "").trim() : ""; };
    const ov = {};
    [["price", "ovPrice"], ["entry1", "ovEntry"], ["stop", "ovStop"], ["target1", "ovTarget"]].forEach((pair) => {
      const raw = gv(pair[1]);
      if (raw !== "") {
        const n = Number(raw.replace(/,/g, ""));
        if (isFinite(n) && n > 0) ov[pair[0]] = n;
      }
    });
    st.store.overrides = st.store.overrides || {};
    if (Object.keys(ov).length) st.store.overrides[st.active] = ov;
    else delete st.store.overrides[st.active];
    saveStore();
    renderAll();
  }

  function onClick(e) {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === "slot") {
      st.active = btn.dataset.id;
      st.editOpen = false;
      st.editMsg = "";
      renderAll();
    } else if (act === "edit-slots") {
      st.editOpen = !st.editOpen;
      st.editMsg = "";
      renderAll();
    } else if (act === "save-slots") {
      saveSlots();
    } else if (act === "reset-slots") {
      st.store.slots = DEFAULT_SLOTS.slice();
      saveStore();
      st.active = DEFAULT_SLOTS[0];
      st.editOpen = false;
      st.editMsg = "";
      renderAll();
    } else if (act === "period") {
      st.period = Number(btn.dataset.n) || 120;
      renderAll();
    } else if (act === "apply-ov") {
      applyOverride();
    } else if (act === "reset-ov") {
      if (st.store.overrides) delete st.store.overrides[st.active];
      saveStore();
      renderAll();
    }
  }

  function bind() {
    st.bound = true;
    const section = document.getElementById("viewStocks");
    if (!section) return;
    section.addEventListener("click", onClick);
    window.addEventListener("resize", () => {
      clearTimeout(st.resizeTimer);
      st.resizeTimer = setTimeout(() => {
        const sec = document.getElementById("viewStocks");
        if (sec && !sec.hidden) drawChart();
      }, 160);
    });
  }

  window.PickleStocks = { render: render };
})();
