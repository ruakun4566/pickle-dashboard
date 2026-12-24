/* =========================================================
   ⚖️ 2대연금 vs 글로벌유배당 비교 계산기 · A4 리포트
   · 2대연금: 국내 변액연금(30세 개시 가능 상품 기준 · 최저연금보증, 연금저축 아님)
     요율·계산식은 js/twogen.js · work/pension-comparison-app/monthly.js 와 동일.
   · 글로벌유배당저축플랜: 15년(180개월) 매월 적립 → 만기 140/180/200/220%
     → $20,000 단위로 글로벌유배당전환플랜(2년납)에 즉시 전환 → 경과년수 자동 매칭 인출.
   · 글로벌유배당전환플랜(2년납) 백데이터: 2026년 4분기 해외 유배당 보험 비교표의
     '2년납 · 가입 40세 · 연 $50,000 × 2년납 = 총 $100,000' 표를 1/5($20,000 = 연 $10,000 × 2년납)로
     환산한 실측 값(3개 기준: 선납 적용 / 가입설계서 / 미선납).
     보험연도 80년차 초과 구간은 같은 연 인출액으로 계속 수령 + 해약환급금(B)은 80년차 말 잔액에서
     매년 복리 6.5% 성장 후 연 인출액 차감(추정).
   · 입력값은 이 기기 localStorage 에만 저장(공유 모드에서는 pickle-daily-share- 키로 분리).
   ========================================================= */
(function () {
  "use strict";

  /* ── 2대연금 요율 데이터 (js/twogen.js 와 동일 원본) ────────────────── */
  const IBK = {
    r1: 8.0, r2: 5.0, r1Limit: 20,
    monthlyFactor: 1.011536,
    maxStartAge: 80,
    minMonthly: 100000,
    minTotalYears: 12,
    minDeferYears: 5,
    allowedPayYears: [5, 7, 10, 12, 15, 20],
    rates: [
      { minAge: 30, maxAge: 39, male: 2.40, female: 2.20 },
      { minAge: 40, maxAge: 49, male: 2.80, female: 2.60 },
      { minAge: 50, maxAge: 54, male: 3.05, female: 2.85 },
      { minAge: 55, maxAge: 59, male: 3.50, female: 3.30 },
      { minAge: 60, maxAge: 64, male: 4.30, female: 4.12 },
      { minAge: 65, maxAge: 69, male: 5.12, female: 4.89 },
      { minAge: 70, maxAge: 79, male: 5.60, female: 5.42 },
      { minAge: 80, maxAge: 80, male: 5.60, female: 5.42 }
    ],
    bonuses: [
      { minY: 0, maxY: 19, pct: 0 },
      { minY: 20, maxY: 24, pct: 20.2 },
      { minY: 25, maxY: 29, pct: 25.2 },
      { minY: 30, maxY: 34, pct: 30.2 },
      { minY: 35, maxY: 39, pct: 32.2 },
      { minY: 40, maxY: 99, pct: 42.2 }
    ]
  };

  const SCENARIOS = [140, 180, 200, 220];
  const KAKAO_URL = "http://pf.kakao.com/_QZdWX";
  const STORE_KEY = "pickle-daily-2gen-vs-global-v1";
  const LEGACY_KEY = "pickle-daily-2gen-vs-ita-v1";
  const SHARE_PREFIX = "pickle-daily-share-";

  /* ── 글로벌유배당전환플랜(2년납) 백데이터 ──────────────────────────────
     총 보험료 $100,000(연 $50,000 × 2년납) 표 → 전환 1개($20,000) = 1/5.
     tiers[].rows = [보험연도 말, 해약환급금(B)] (÷5 전 원표 값).
     인출총액(A) = (연차 − 개시연차 + 1) × 연 인출액 (원표 100% 일치 검증 완료).
  ──────────────────────────────────────────────────────────────────────── */
  const GLOBAL_PLAN = {
    unitUSD: 20000,
    divisor: 5,
    bases: {
      prepaid: { key: "prepaid", label: "선납 적용 (기본)", short: "선납 적용", paidUSD: 93821, discountPct: 6.2 },
      design: { key: "design", label: "가입설계서 기준", short: "가입설계서 기준", paidUSD: 100000, discountPct: 0 },
      noprepaid: { key: "noprepaid", label: "미선납 기준", short: "미선납 기준", paidUSD: 97500, discountPct: 2.5 }
    },
    tiers: [
      { start: 5, annual: 6000, rows: [[5, 94230], [10, 120980], [20, 181088], [30, 258960], [40, 405136], [50, 679530], [60, 1194605], [80, 3976412]] },
      { start: 10, annual: 10000, rows: [[10, 147270], [20, 187896], [30, 217762], [40, 273826], [50, 379064], [60, 576612], [80, 1643521]] },
      { start: 15, annual: 15000, rows: [[15, 221030], [20, 229780], [30, 239942], [40, 247987], [50, 263090], [60, 291440], [80, 444551]] },
      { start: 20, annual: 20000, rows: [[20, 302160], [30, 333821], [40, 356739], [50, 399760], [60, 480515], [80, 916659]] },
      { start: 25, annual: 24000, rows: [[25, 443940], [30, 471722], [40, 561622], [50, 730375], [60, 1047148], [80, 2757972]] }
    ]
  };
  const TIER_STARTS = [5, 10, 15, 20, 25];
  const POST80_GROWTH = 1.065;   // 보험연도 80년차 이후 연 복리 6.5% 가정
  const MATCH_MODES = ["auto", "fixed5", "fixed10", "fixed15", "fixed20", "fixed25", "manual"];

  function tierByStart(s) {
    for (let i = 0; i < GLOBAL_PLAN.tiers.length; i++) if (GLOBAL_PLAN.tiers[i].start === s) return GLOBAL_PLAN.tiers[i];
    return null;
  }

  const DEFAULTS = {
    momAge: 42,
    childAge: 0,
    fx: 1500,
    /* 2대연금 (국내 변액연금) */
    ibkMonthly: 300000,
    ibkPayYears: 15,
    ibkGender: "남",
    ibkStartAge: 30,
    ibkAnnualOverride: null,
    /* 글로벌유배당저축플랜 → 전환플랜 */
    gMonthly: 200,
    gScenario: 180,
    gUnitsOverride: null,
    gBasis: "prepaid",
    gStartAge: 30,
    gMode: "together",
    gMatch: "auto",
    gManualStart: 10,
    gManualAnnual: 2000
  };

  let state = Object.assign({}, DEFAULTS);
  let initialized = false;
  let bound = false;
  let chartTab = "balance";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  /* ── 형식 도우미 ─────────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function parseNum(v) {
    const n = Number(String(v == null ? "" : v).replace(/[^0-9.-]/g, ""));
    return isFinite(n) ? n : 0;
  }
  function clamp(v, min, max) {
    if (!isFinite(v)) v = min;
    return Math.max(min, Math.min(max, v));
  }
  function comma(n) { return Math.round(n).toLocaleString("ko-KR"); }
  function won(n) { return (n == null || !isFinite(n)) ? "—" : comma(n) + "원"; }
  function pct(v, d) { return (v == null || !isFinite(v)) ? "—" : Number(v).toFixed(d == null ? 2 : d) + "%"; }
  function fmtUsd(n) {
    if (n == null || !isFinite(n)) return "—";
    const a = Math.abs(n);
    if (a >= 100) return "$" + Math.round(n).toLocaleString("en-US");
    if (a >= 1) return "$" + (Math.round(n * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return "$" + (Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtUsdFull(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  /* 1/5 환산으로 생기는 소수(예: $18,764.2 · $36,217.6)를 그대로 보여주는 달러 표기 */
  function usd(n) {
    if (n == null || !isFinite(n)) return "—";
    const r = Math.round(n);
    if (Math.abs(n - r) < 0.05) return "$" + r.toLocaleString("en-US");
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  function compactWon(v) {
    const n = Math.round(v);
    if (n >= 100000000) {
      const eok = n / 100000000;
      const s = eok >= 100 ? Math.round(eok).toLocaleString("ko-KR") : (Math.round(eok * 10) / 10).toLocaleString("ko-KR");
      return s + "억";
    }
    if (n >= 10000) return Math.round(n / 10000).toLocaleString("ko-KR") + "만";
    return n.toLocaleString("ko-KR");
  }
  function ymd(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function multTxt(m) {
    if (!isFinite(m) || m <= 0) return "—";
    return "×" + m.toFixed(2);
  }
  function retTxt(m) {
    if (!isFinite(m) || m <= 0) return "—";
    const r = (m - 1) * 100;
    return (r >= 0 ? "+" : "") + r.toFixed(1) + "%";
  }
  function signedWon(n) {
    if (!isFinite(n)) return "—";
    const a = Math.abs(Math.round(n));
    return (n > 0 ? "+" : n < 0 ? "−" : "") + comma(a) + "원";
  }

  /* ── 저장 ────────────────────────────────────────────────────── */
  function storageKey() {
    const isShare = document.body && document.body.classList.contains("is-share-mode");
    return (isShare ? SHARE_PREFIX : "") + STORE_KEY;
  }
  function legacyKey() {
    const isShare = document.body && document.body.classList.contains("is-share-mode");
    return (isShare ? SHARE_PREFIX : "") + LEGACY_KEY;
  }
  function loadState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(storageKey()) || "null"); } catch (e) { saved = null; }
    if (!saved) {
      try { saved = JSON.parse(localStorage.getItem(legacyKey()) || "null"); } catch (e) { saved = null; }
      if (saved && typeof saved === "object") {
        /* 이전 저장값(글로벌유배당 이전 버전)에서 이어받을 수 있는 입력만 옮긴다 */
        saved = {
          momAge: saved.momAge, childAge: saved.childAge, fx: saved.fx,
          ibkMonthly: saved.ibkMonthly, ibkPayYears: saved.ibkPayYears, ibkGender: saved.ibkGender,
          ibkStartAge: saved.ibkStartAge, ibkAnnualOverride: saved.ibkAnnualOverride,
          gMonthly: saved.itaMonthly, gScenario: saved.itaScenario, gUnitsOverride: saved.itaUnitsOverride,
          gStartAge: saved.itaStartAge, gMode: saved.itaMode
        };
      }
    }
    const s = Object.assign({}, DEFAULTS);
    if (saved && typeof saved === "object") {
      Object.keys(DEFAULTS).forEach((k) => {
        if (saved[k] !== undefined) s[k] = saved[k];
      });
    }
    s.momAge = clamp(Math.round(parseNum(s.momAge)), 0, 120);
    s.childAge = clamp(Math.round(parseNum(s.childAge)), 0, 120);
    s.fx = clamp(Math.round(parseNum(s.fx)), 500, 5000);
    s.ibkMonthly = clamp(Math.round(parseNum(s.ibkMonthly)), 0, 50000000);
    s.ibkPayYears = IBK.allowedPayYears.indexOf(Number(s.ibkPayYears)) >= 0 ? Number(s.ibkPayYears) : 15;
    s.ibkGender = s.ibkGender === "여" ? "여" : "남";
    s.ibkStartAge = clamp(Math.round(parseNum(s.ibkStartAge)), 30, 80);
    s.ibkAnnualOverride = (s.ibkAnnualOverride != null && isFinite(Number(s.ibkAnnualOverride)) && Number(s.ibkAnnualOverride) >= 0)
      ? Math.round(Number(s.ibkAnnualOverride)) : null;
    s.gMonthly = Math.max(200, Math.round(parseNum(s.gMonthly) / 100) * 100 || 200);
    s.gScenario = SCENARIOS.indexOf(Number(s.gScenario)) >= 0 ? Number(s.gScenario) : 180;
    s.gUnitsOverride = (s.gUnitsOverride != null && isFinite(Number(s.gUnitsOverride)) && Number(s.gUnitsOverride) >= 0)
      ? Math.min(500, Math.floor(Number(s.gUnitsOverride))) : null;
    s.gBasis = GLOBAL_PLAN.bases[s.gBasis] ? s.gBasis : "prepaid";
    s.gStartAge = clamp(Math.round(parseNum(s.gStartAge)), 0, 120);
    s.gMode = s.gMode === "sequential" ? "sequential" : "together";
    s.gMatch = MATCH_MODES.indexOf(s.gMatch) >= 0 ? s.gMatch : "auto";
    s.gManualStart = clamp(Math.round(parseNum(s.gManualStart)), 1, 80);
    s.gManualAnnual = clamp(Math.round(parseNum(s.gManualAnnual)), 0, 100000);
    state = s;
  }
  function saveState() {
    try { localStorage.setItem(storageKey(), JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  /* ── 공통 나이·마일스톤 ──────────────────────────────────────── */
  function computeCommon() {
    const momAge = clamp(Math.round(state.momAge), 0, 120);
    const childAge = clamp(Math.round(state.childAge), 0, 120);
    const fx = clamp(Math.round(state.fx), 500, 5000);
    const gap = momAge - childAge;
    const defs = [
      { key: "mom100", label: "엄마 100세", short: "엄100", byMom: 100 },
      { key: "mom110", label: "엄마 110세", short: "엄110", byMom: 110 },
      { key: "child100", label: "자녀 100세", short: "자100", byChild: 100 },
      { key: "child120", label: "자녀 120세", short: "자120", byChild: 120 },
      { key: "child140", label: "자녀 140세", short: "자140", byChild: 140 }
    ];
    const milestones = defs.map((d) => {
      const mA = d.byMom != null ? d.byMom : d.byChild + gap;
      const cA = d.byChild != null ? d.byChild : d.byMom - gap;
      return {
        key: d.key, label: d.label, short: d.short,
        momAge: mA, childAge: cA,
        beforeBirth: cA < 0
      };
    });
    const maxAge = Math.max(140, milestones.reduce((mx, m) => Math.max(mx, m.childAge), 0), childAge);
    const reasons = [];
    if (gap <= 0) reasons.push("엄마 나이가 자녀보다 어려요 (엄마 " + momAge + "세 · 자녀 " + childAge + "세)");
    return { momAge, childAge, fx, gap, milestones, maxAge, valid: reasons.length === 0, reasons };
  }

  /* ── 2대연금 (국내 변액연금) 계산 — twogen.js calc() 와 동일 공식 ── */
  function computeIbk(common) {
    const monthly = Math.max(0, state.ibkMonthly);
    const payYears = state.ibkPayYears;
    const startAge = state.ibkStartAge;
    const gender = state.ibkGender === "여" ? "여" : "남";
    const childAge = common.childAge;

    const totalYears = startAge - childAge;
    const deferYears = totalYears - payYears;
    const principal = monthly * 12 * payYears;

    const r1 = IBK.r1 / 100, r2 = IBK.r2 / 100;
    const intDuringPay = monthly * r1 * payYears * (12 * payYears + 1) / 2;
    const afterPayBase = principal + intDuringPay;
    const d1 = Math.max(0, Math.min(deferYears, IBK.r1Limit - payYears));
    const d2 = Math.max(0, deferYears - d1);
    const pensionBase = afterPayBase + principal * r1 * d1 + principal * r2 * d2;
    const accumRate = principal > 0 ? (pensionBase / principal) * 100 : 0;

    let ageRow = null;
    for (let i = 0; i < IBK.rates.length; i++) {
      if (startAge >= IBK.rates[i].minAge && startAge <= IBK.rates[i].maxAge) { ageRow = IBK.rates[i]; break; }
    }
    const condStartAge = Boolean(ageRow) && startAge >= 30 && startAge <= IBK.maxStartAge;
    const condPeriod = totalYears >= IBK.minTotalYears;
    const condDefer = deferYears >= IBK.minDeferYears;
    const condMinPay = monthly >= IBK.minMonthly;
    const condPayYears = IBK.allowedPayYears.indexOf(payYears) >= 0;

    let bonusPct = 0;
    for (let b = 0; b < IBK.bonuses.length; b++) {
      if (totalYears >= IBK.bonuses[b].minY && totalYears <= IBK.bonuses[b].maxY) { bonusPct = IBK.bonuses[b].pct; break; }
    }

    const reasons = [];
    if (!common.valid) common.reasons.forEach((r) => reasons.push(r));
    if (totalYears <= 0 || deferYears < 0) reasons.push("기간오류(개시나이 " + startAge + "세 − 가입 " + childAge + "세 = " + totalYears + "년)");
    if (!condPayYears) reasons.push(IBK.allowedPayYears.join("·") + "년납만 가능");
    if (!condStartAge) reasons.push("개시연령(30~" + IBK.maxStartAge + "세)");
    if (!condPeriod) reasons.push("최소유지 " + IBK.minTotalYears + "년");
    if (!condDefer) reasons.push("최소거치 " + IBK.minDeferYears + "년");
    if (!condMinPay) reasons.push("최저 월 " + comma(IBK.minMonthly) + "원");

    const valid = reasons.length === 0;
    let baseRate = 0, effRate = 0, autoAnnual = 0, monthlyPay = 0;
    if (valid) {
      baseRate = gender === "남" ? ageRow.male : ageRow.female;
      effRate = baseRate * (1 + bonusPct / 100);
      autoAnnual = pensionBase * (effRate / 100);
      monthlyPay = (autoAnnual / 12) * IBK.monthlyFactor;
    }

    const override = (state.ibkAnnualOverride != null && isFinite(state.ibkAnnualOverride)) ? state.ibkAnnualOverride : null;
    const isOverride = override != null;
    const annual = isOverride ? override : autoAnnual;

    return {
      valid, reasons, monthly, payYears, startAge, gender, childAge,
      totalYears, deferYears, d1, d2, principal, intDuringPay, afterPayBase,
      pensionBase, accumRate, bonusPct, ageRow, baseRate, effRate,
      autoAnnual, monthlyPay, isOverride, annual,
      startMomAge: startAge + common.gap
    };
  }

  function ibkMilestones(common, ibk) {
    return common.milestones.map((m) => {
      const ca = m.childAge;
      const eligible = !m.beforeBirth && ca >= ibk.startAge;
      const years = eligible ? ca - ibk.startAge + 1 : 0;
      const cum = ibk.annual * years;
      return Object.assign({}, m, {
        years, cum,
        multiple: ibk.principal > 0 ? cum / ibk.principal : 0
      });
    });
  }

  /* ── 글로벌유배당전환플랜 백데이터 조회 (1개 $20,000 기준 = ÷5) ── */
  function unitA(tier, y) {
    if (y < tier.start) return 0;
    return (y - tier.start + 1) * tier.annual / GLOBAL_PLAN.divisor;
  }
  function unitB(tier, y) {
    const rows = tier.rows;
    if (!rows) return { v: null, status: "none" };
    if (y < rows[0][0]) return { v: rows[0][1] / GLOBAL_PLAN.divisor, status: "interp" };
    if (y <= 80) {
      for (let i = 0; i < rows.length; i++) {
        if (y === rows[i][0]) return { v: rows[i][1] / GLOBAL_PLAN.divisor, status: "pdf" };
        if (i < rows.length - 1 && y > rows[i][0] && y < rows[i + 1][0]) {
          const y0 = rows[i][0], y1 = rows[i + 1][0];
          const b0 = rows[i][1] / GLOBAL_PLAN.divisor, b1 = rows[i + 1][1] / GLOBAL_PLAN.divisor;
          return { v: b0 + (b1 - b0) * (y - y0) / (y1 - y0), status: "interp" };
        }
      }
    }
    /* 보험연도 80년차 초과 구간: 80년차 말 해약환급금(B)에서 시작해 해마다
       B(y) = B(y−1) × 1.065 − 연 인출액 (복리 6.5% 가정 · 0 미만은 0) */
    let b80 = null;
    for (let i = 0; i < rows.length; i++) if (rows[i][0] === 80) b80 = rows[i][1];
    if (b80 == null) b80 = rows[rows.length - 1][1];
    let v = b80 / GLOBAL_PLAN.divisor;
    const payout = tier.annual / GLOBAL_PLAN.divisor;
    const from = 81;
    for (let k = from; k <= y; k++) v = Math.max(0, v * POST80_GROWTH - payout);
    return { v: v, status: "ext" };
  }
  function unitPct(tier, y, paidPerUnit) {
    const b = unitB(tier, y);
    if (b.v == null || !(paidPerUnit > 0)) return null;
    return Math.round((unitA(tier, y) + b.v) / paidPerUnit * 100);
  }

  /* ── 글로벌유배당저축플랜 → 전환플랜 계산 ───────────────────────── */
  function computeGlobal(common) {
    const fx = common.fx;
    const monthly = Math.max(0, state.gMonthly);
    const principalUSD = monthly * 180;               // 15년 = 180개월 고정
    const principalKRW = principalUSD * fx;
    const scenario = SCENARIOS.indexOf(Number(state.gScenario)) >= 0 ? Number(state.gScenario) : 180;
    const maturityUSD = principalUSD * scenario / 100;
    const maturityKRW = maturityUSD * fx;
    const unitUSD = GLOBAL_PLAN.unitUSD;
    const unitKRW = unitUSD * fx;
    const autoUnits = Math.max(0, Math.floor(maturityUSD / unitUSD + 1e-9));
    const override = (state.gUnitsOverride != null && isFinite(state.gUnitsOverride)) ? Math.floor(state.gUnitsOverride) : null;
    const isUnitsOverride = override != null;
    const units = clamp(isUnitsOverride ? override : autoUnits, 0, 500);
    const basisKey = GLOBAL_PLAN.bases[state.gBasis] ? state.gBasis : "prepaid";
    const basis = GLOBAL_PLAN.bases[basisKey];
    const paidPerUnit = basis.paidUSD / GLOBAL_PLAN.divisor;
    const paidTotal = units * paidPerUnit;
    const startAge = clamp(Math.round(state.gStartAge), 0, 120);
    const mode = state.gMode === "sequential" ? "sequential" : "together";
    const matchMode = MATCH_MODES.indexOf(state.gMatch) >= 0 ? state.gMatch : "auto";
    const manualStart = clamp(Math.round(state.gManualStart), 1, 80);
    const manualAnnual = clamp(state.gManualAnnual, 0, 100000);

    /* 전환 스케줄: 15년 적립기간에 전환 개수를 균등 배분 — 금액이 쌓이면 바로 전환
       (예: $200·180% → 3개 → 5·10·15년차) */
    const schedule = [];
    for (let k = 1; k <= units; k++) schedule.push(Math.ceil(k * 15 / units - 1e-9));
    const gmap = {};
    schedule.forEach((y) => { gmap[y] = (gmap[y] || 0) + 1; });
    const cohorts = Object.keys(gmap).map(Number).sort((a, b) => a - b)
      .map((y, idx) => ({ year: y, count: gmap[y], cohortIdx: idx }));

    function buildBlocks(shift) {
      return cohorts.map((c) => {
        const convAge = common.childAge + c.year;
        const target = startAge + shift + (mode === "sequential" ? 5 * c.cohortIdx : 0);
        const elapsed = target - convAge;
        let tier, manual = false;
        if (matchMode === "manual") {
          manual = true;
          const pdfTier = tierByStart(manualStart);
          tier = { start: manualStart, annual: manualAnnual * GLOBAL_PLAN.divisor, rows: pdfTier ? pdfTier.rows : null, manual: true };
        } else if (matchMode === "auto") {
          tier = tierByStart(TIER_STARTS[0]);
          for (let i = 0; i < TIER_STARTS.length; i++) if (elapsed >= TIER_STARTS[i]) tier = tierByStart(TIER_STARTS[i]);
        } else {
          tier = tierByStart(Number(matchMode.replace("fixed", ""))) || tierByStart(5);
        }
        const wait = elapsed < tier.start;
        const withdrawStartAge = Math.max(target, convAge + tier.start);
        const yStart = withdrawStartAge - convAge;
        const bInfo = unitB(tier, yStart);
        let bTag = bInfo.status;
        if (manual && bInfo.v != null) bTag = "manual";
        const bAtStart = bInfo.v;
        const totalAtStart = bAtStart == null ? null : unitA(tier, yStart) + bAtStart;
        const pctAtStart = (bAtStart != null && paidPerUnit > 0) ? Math.round((unitA(tier, yStart) + bAtStart) / paidPerUnit * 100) : null;
        return {
          year: c.year, count: c.count, cohortIdx: c.cohortIdx, convAge,
          targetStartAge: target, elapsed, tierStart: tier.start, tier, manual,
          wait, withdrawStartAge, yStart,
          annualUnit: tier.annual / GLOBAL_PLAN.divisor,
          bAtStart, totalAtStart, pctAtStart, bTag
        };
      });
    }

    const blocks = buildBlocks(0);
    const blocksDelayed = buildBlocks(10);

    const annualAt = (list, age) => list.reduce((s, b) => s + (age >= b.withdrawStartAge ? b.annualUnit * b.count : 0), 0);
    const cumAtList = (list, age) => list.reduce((s, b) => s + (age >= b.withdrawStartAge ? (age - b.withdrawStartAge + 1) * b.annualUnit * b.count : 0), 0);

    const initialAnnualUSD = units > 0 ? annualAt(blocks, startAge) : 0;
    const delayedStartAge = startAge + 10;
    const delayedAnnualUSD = units > 0 ? annualAt(blocksDelayed, delayedStartAge) : 0;
    const delayRatio = initialAnnualUSD > 0 ? delayedAnnualUSD / initialAnnualUSD : 0;
    const waiting = blocks.filter((b) => b.wait).length;
    const convertedUSD = units * unitUSD;
    const remainderUSD = maturityUSD - convertedUSD;

    const g = {
      monthly, principalUSD, principalKRW, scenario, maturityUSD, maturityKRW,
      unitUSD, unitKRW, autoUnits, isUnitsOverride, units,
      basisKey, basis, paidPerUnit, paidTotal,
      startAge, mode, matchMode, manualStart, manualAnnual, delayedStartAge,
      schedule, cohorts, blocks, blocksDelayed,
      initialAnnualUSD, initialAnnualKRW: initialAnnualUSD * fx,
      delayedAnnualUSD, delayedAnnualKRW: delayedAnnualUSD * fx, delayRatio,
      waiting, convertedUSD, remainderUSD
    };

    g.milestones = common.milestones.map((m) => {
      const ca = m.childAge;
      const zero = units <= 0 || m.beforeBirth || ca < common.childAge;
      if (zero) {
        return Object.assign({}, m, {
          zero: true, years: 0, annualUSD: 0, annualKRW: 0, cumUSD: 0, cumKRW: 0,
          bUSD: 0, bKRW: 0, totalUSD: 0, totalKRW: 0, multiple: 0, valueMultiple: 0, ext: false, interp: false
        });
      }
      let cumUSD = 0, bUSD = 0, annualUSD = 0, minStart = null, ext = false, interp = false;
      blocks.forEach((b) => {
        if (ca >= b.withdrawStartAge) {
          cumUSD += (ca - b.withdrawStartAge + 1) * b.annualUnit * b.count;
          annualUSD += b.annualUnit * b.count;
          if (minStart === null || b.withdrawStartAge < minStart) minStart = b.withdrawStartAge;
        }
        if (ca >= b.convAge) {
          const y = ca - b.convAge;
          const binfo = unitB(b.tier, y);
          if (binfo.v != null) bUSD += binfo.v * b.count;
          if (y > 80 || binfo.status === "ext") ext = true;
          else if (binfo.status === "interp" || b.manual) interp = true;
        }
      });
      const years = minStart == null ? 0 : ca - minStart + 1;
      const totalUSD = cumUSD + bUSD;
      return Object.assign({}, m, {
        zero: false, years,
        annualUSD, annualKRW: annualUSD * fx,
        cumUSD, cumKRW: cumUSD * fx,
        bUSD, bKRW: bUSD * fx,
        totalUSD, totalKRW: totalUSD * fx,
        multiple: principalUSD > 0 ? cumUSD / principalUSD : 0,
        valueMultiple: paidTotal > 0 ? totalUSD / paidTotal : 0,
        ext, interp
      });
    });

    return g;
  }

  function scheduleText(common, g) {
    if (g.units <= 0) return "전환 0개 — 만기 금액이 전환 단위($20,000)보다 작거나 전환 개수가 0이에요.";
    const cs = g.cohorts;
    if (cs.length <= 6) {
      const allOne = cs.every((c) => c.count === 1);
      return cs.map((c) => c.year + "년차(자녀 " + (common.childAge + c.year) + "세)").join(" · ") +
        (allOne ? " 각 1개" : " (" + cs.map((c) => c.count + "개").join("·") + ")");
    }
    return cs[0].year + "~" + cs[cs.length - 1].year + "년차에 걸쳐 총 " + g.units + "개 (" +
      cs[0].year + "년차 전환 시작 → " + cs[cs.length - 1].year + "년차 마지막 전환)";
  }

  /* ── SVG 라이프사이클 그래프 ─────────────────────────────────── */
  const PAL_SCREEN = {
    bg: "none", text: "var(--ink-2)", muted: "var(--muted)", grid: "var(--line)",
    ibk: "#a4661f", ibkFill: "rgba(164,102,31,.14)",
    g: "#3f7a9e", gFill: "rgba(63,122,158,.13)",
    mark: "var(--line-strong)", ring: "#ffffff",
    calloutBg: "#fbf0dc", calloutLine: "#e4cfa9", calloutTx: "#7a4a12"
  };
  const PAL_REPORT = {
    bg: "#ffffff", text: "#3a332b", muted: "#7a7166", grid: "#e6e0d6",
    ibk: "#a4661f", ibkFill: "rgba(164,102,31,.12)",
    g: "#3f7a9e", gFill: "rgba(63,122,158,.12)",
    mark: "#cfc6b8", ring: "#ffffff",
    calloutBg: "#fbf0dc", calloutLine: "#e4cfa9", calloutTx: "#7a4a12"
  };

  function chartSvg(common, ibk, g, pal, opts) {
    const W = (opts && opts.w) || 560, H = (opts && opts.h) || 340;
    const compact = Boolean(opts && opts.compact);
    const ml = compact ? 42 : 50, mr = 12, mt = 36, mb = compact ? 40 : 44;
    const xMin = Math.max(0, Math.min(common.childAge, 140));
    const xMax = 140;
    const plotW = W - ml - mr, plotH = H - mt - mb;
    const sx = (a) => ml + (Math.min(xMax, Math.max(xMin, a)) - xMin) / (xMax - xMin) * plotW;

    const cumUsd = (age) => g.blocks.reduce((s, b) => s + (age >= b.withdrawStartAge ? (age - b.withdrawStartAge + 1) * b.annualUnit * b.count : 0), 0);
    const ibkAt = (a) => (!ibk.valid && !ibk.isOverride) || a < ibk.startAge ? 0 : ibk.annual * (a - ibk.startAge + 1);
    const gAt = (a) => cumUsd(a) * common.fx;
    const topVal = Math.max(ibkAt(xMax), gAt(xMax), 1);
    const yMax = topVal * 1.08;
    const sy = (v) => mt + plotH - (Math.max(0, v) / yMax) * plotH;

    const out = [];
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2대연금과 글로벌유배당 누적 수령액 비교 그래프" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto">');
    out.push('<title>2대연금과 글로벌유배당 누적 수령액 비교 그래프</title>');
    if (pal.bg !== "none") out.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="' + pal.bg + '"/>');

    /* 가로 격자 + y 라벨 */
    const ySteps = 4;
    for (let i = 0; i <= ySteps; i++) {
      const v = topVal * i / ySteps;
      const y = sy(v);
      out.push('<line x1="' + ml + '" y1="' + y.toFixed(1) + '" x2="' + (W - mr) + '" y2="' + y.toFixed(1) + '" stroke="' + pal.grid + '" stroke-width="1"' + (i === 0 ? '' : ' stroke-dasharray="2 3"') + '/>');
      out.push('<text x="' + (ml - 5) + '" y="' + (y + 3.2).toFixed(1) + '" text-anchor="end" font-size="' + (compact ? 8.5 : 9.5) + '" fill="' + pal.muted + '">' + esc(compactWon(v)) + '</text>');
    }
    out.push('<text x="' + ml + '" y="13" font-size="' + (compact ? 9 : 10) + '" font-weight="700" fill="' + pal.muted + '">누적 수령액 (원)</text>');

    /* 마일스톤 세로선 */
    common.milestones.forEach((m) => {
      if (m.beforeBirth || m.childAge < xMin || m.childAge > xMax) return;
      const x = sx(m.childAge);
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + mt + '" x2="' + x.toFixed(1) + '" y2="' + sy(0).toFixed(1) + '" stroke="' + pal.mark + '" stroke-width="1" stroke-dasharray="3 3"/>');
      out.push('<text x="' + x.toFixed(1) + '" y="' + (mt - 8) + '" text-anchor="middle" font-size="' + (compact ? 8 : 8.8) + '" font-weight="700" fill="' + pal.muted + '">' + esc(m.short) + '</text>');
    });

    /* 글로벌유배당 곡선 */
    let gLine = "";
    for (let a = xMin; a <= xMax; a++) {
      const v = gAt(a);
      const px = sx(a).toFixed(1), py = sy(v).toFixed(1);
      gLine += (gLine ? " L " : "M ") + px + " " + py;
    }
    const y0 = sy(0).toFixed(1);
    const gArea = "M " + sx(xMin).toFixed(1) + " " + y0 + " L " + gLine.slice(1) + " L " + sx(xMax).toFixed(1) + " " + y0 + " Z";
    out.push('<path d="' + gArea + '" fill="' + pal.gFill + '"/>');
    out.push('<path d="' + gLine + '" fill="none" stroke="' + pal.g + '" stroke-width="' + (compact ? 2.2 : 2.6) + '" stroke-linejoin="round" stroke-linecap="round"/>');

    /* 2대연금 곡선 */
    const xSt = sx(ibk.startAge);
    const ibkLine = "M " + sx(xMin).toFixed(1) + " " + y0 + " L " + xSt.toFixed(1) + " " + y0 + " L " + xSt.toFixed(1) + " " + sy(ibk.annual).toFixed(1) + " L " + sx(xMax).toFixed(1) + " " + sy(ibkAt(xMax)).toFixed(1);
    const ibkArea = ibkLine + " L " + sx(xMax).toFixed(1) + " " + y0 + " L " + sx(xMin).toFixed(1) + " " + y0 + " Z";
    out.push('<path d="' + ibkArea + '" fill="' + pal.ibkFill + '"/>');
    out.push('<path d="' + ibkLine + '" fill="none" stroke="' + pal.ibk + '" stroke-width="' + (compact ? 2.2 : 2.6) + '" stroke-linejoin="round" stroke-linecap="round"/>');

    /* 마일스톤 점 (두 곡선) */
    common.milestones.forEach((m) => {
      if (m.beforeBirth || m.childAge < xMin || m.childAge > xMax) return;
      const x = sx(m.childAge);
      const yg = sy(gAt(m.childAge)), yb = sy(ibkAt(m.childAge));
      out.push('<circle cx="' + x.toFixed(1) + '" cy="' + yg.toFixed(1) + '" r="3.1" fill="' + pal.g + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
      out.push('<circle cx="' + x.toFixed(1) + '" cy="' + yb.toFixed(1) + '" r="3.1" fill="' + pal.ibk + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
    });

    /* 끝값 라벨 */
    const endG = gAt(xMax), endIbk = ibkAt(xMax);
    const labelIbk = "2대연금 " + compactWon(endIbk) + "원", labelG = "글로벌유배당 " + compactWon(endG) + "원";
    const yG = sy(endG), yIbk = sy(endIbk);
    const gAbove = yG <= yIbk;
    out.push('<text x="' + (W - mr) + '" y="' + (Math.max(mt + 10, yG + (gAbove ? -7 : 16))).toFixed(1) + '" text-anchor="end" font-size="' + (compact ? 9 : 10) + '" font-weight="800" fill="' + pal.g + '">' + esc(labelG) + '</text>');
    out.push('<text x="' + (W - mr) + '" y="' + (Math.max(mt + 10, yIbk + (gAbove ? -6 : 16))).toFixed(1) + '" text-anchor="end" font-size="' + (compact ? 9 : 10) + '" font-weight="800" fill="' + pal.ibk + '">' + esc(labelIbk) + '</text>');

    /* X축 눈금: 자녀 나이 + (엄마 나이) */
    const ticks = [xMin];
    for (let a = 20; a <= 140; a += compact ? 40 : 20) if (a > xMin + 2) ticks.push(a);
    if (ticks.indexOf(xMax) < 0) ticks.push(xMax);
    const yAxis = sy(0);
    ticks.forEach((a) => {
      const x = sx(a);
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + yAxis.toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + (yAxis + 4).toFixed(1) + '" stroke="' + pal.grid + '" stroke-width="1.2"/>');
      out.push('<text x="' + x.toFixed(1) + '" y="' + (yAxis + 16).toFixed(1) + '" text-anchor="middle" font-size="' + (compact ? 9 : 10) + '" font-weight="700" fill="' + pal.text + '">' + a + '세</text>');
      out.push('<text x="' + x.toFixed(1) + '" y="' + (yAxis + 27).toFixed(1) + '" text-anchor="middle" font-size="' + (compact ? 8 : 9) + '" fill="' + pal.muted + '">(' + (a + common.gap) + ')</text>');
    });
    out.push('<text x="' + (W - mr) + '" y="' + (H - 2) + '" text-anchor="end" font-size="8.5" fill="' + pal.muted + '">자녀 나이 · 괄호 = 엄마 나이</text>');

    out.push('</svg>');
    return out.join("");
  }

  function legendHtml() {
    return [
      '<span><i style="background:#a4661f"></i>2대연금 누적 수령액</span>',
      '<span><i style="background:#3f7a9e"></i>글로벌유배당 누적 인출액 (백데이터 1/5 환산 · 80년차 초과 추정)</span>',
      '<span><i style="width:16px;height:0;border-radius:0;border-top:2px dashed #948a7d;background:none"></i>5대 비교 시점</span>'
    ].join("");
  }

  /* ── 계좌 잔고 추이 — 국내 2대연금 잔고(줄어듦) vs 글로벌유배당 잔고(늘어남) ──
     · 국내 잔고: 연금기준액에서 매년 연금연액만큼 감소(누적 수령액 차감, 0 미만은 0).
     · 글로벌유배당 잔고: 전환 블록별 잔여 해약환급금(B) 1/5 환산 합계 × 환율.
       보험연도 80년차까지는 백데이터, 80년차를 넘는 구간은 매년 복리 6.5% 성장 후 연 인출액 차감(추정) → 점선.
     · 가로축은 자녀 100세까지(기본, o.xMax 로 조정) — 그 이후 수치는 각주·표에 별도 표기.
  ──────────────────────────────────────────────────────────────────────── */
  function niceScale(maxVal, intervals) {
    const n = Math.max(1, intervals || 4);
    if (!(maxVal > 0)) return { max: 1, step: 0.25 };
    const raw = maxVal / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    let stepN;
    if (norm <= 1) stepN = 1;
    else if (norm <= 2) stepN = 2;
    else if (norm <= 2.5) stepN = 2.5;
    else if (norm <= 5) stepN = 5;
    else stepN = 10;
    const step = stepN * mag;
    const max = Math.ceil(maxVal / step - 1e-9) * step;
    return { max: max, step: step };
  }
  function eokTxt(v, dec) {
    const eok = v / 100000000;
    const d = dec != null ? dec : (Math.abs(eok) >= 10 ? 1 : 2);
    const p = Math.pow(10, d);
    const r = Math.round(eok * p) / p;
    return r.toLocaleString("ko-KR", { minimumFractionDigits: 0, maximumFractionDigits: d }) + "억";
  }
  function manWonTxt(n) {
    if (!isFinite(n) || n <= 0) return "0원";
    if (n < 10000) return comma(n) + "원";
    return Math.round(n / 10000).toLocaleString("ko-KR") + "만 원";
  }
  /* 만 원 단위까지 자세히 쓰는 금액 표기: 122,499,045 → "1억 2,250만 원" */
  function wonDetail(n) {
    if (!isFinite(n) || n <= 0) return "0원";
    let eok = Math.floor(n / 100000000);
    let man = Math.round((n - eok * 100000000) / 10000);
    if (man >= 10000) { eok += 1; man -= 10000; }
    if (eok <= 0 && man <= 0) return "0원";
    const parts = [];
    if (eok > 0) parts.push(eok.toLocaleString("ko-KR") + "억");
    if (man > 0) parts.push(man.toLocaleString("ko-KR") + "만");
    return parts.join(" ") + " 원";
  }
  /* SVG 라벨 너비 추정 (한글 = 1em, 영문·숫자 = 0.56em) */
  function estTextW(str, fs) {
    const s = String(str == null ? "" : str);
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      w += ((c >= 0x1100 && c <= 0xD7AF) || (c >= 0x3130 && c <= 0x318F)) ? fs : fs * 0.56;
    }
    return w;
  }
  function simpleMoney(n) {
    if (!isFinite(n) || n <= 0) return "0원";
    if (n >= 100000000) {
      const r = Math.round(n / 100000000 * 10) / 10;
      return r.toLocaleString("ko-KR", { minimumFractionDigits: Number.isInteger(r) ? 0 : 1, maximumFractionDigits: 1 }) + "억";
    }
    if (n >= 10000) return Math.round(n / 10000).toLocaleString("ko-KR") + "만";
    return comma(n) + "원";
  }
  function domesticBalanceAt(ibk, a) {
    const base = Math.max(0, ibk.pensionBase || 0);
    const annual = Math.max(0, ibk.annual || 0);
    if (!(annual > 0)) return base;
    if (a <= ibk.startAge - 1) return base;
    return Math.max(0, base - annual * (a - ibk.startAge + 1));
  }
  function domesticZeroAge(ibk) {
    const base = Math.max(0, ibk.pensionBase || 0);
    const annual = Math.max(0, ibk.annual || 0);
    if (!(base > 0) || !(annual > 0)) return null;
    const payYears = base / annual;
    if (!isFinite(payYears) || payYears > 500) return null;
    return (ibk.startAge - 1) + payYears;
  }
  function globalBalanceAt(g, fx, a) {
    let usd = 0;
    for (let i = 0; i < g.blocks.length; i++) {
      const b = g.blocks[i];
      if (a < b.convAge) continue;
      const r = unitB(b.tier, a - b.convAge);
      if (r.v != null) usd += r.v * b.count;
    }
    return usd * fx;
  }
  function globalBalanceMeta(g) {
    let firstConv = null, solidUntil = null;
    for (let i = 0; i < g.blocks.length; i++) {
      const b = g.blocks[i];
      if (firstConv == null || b.convAge < firstConv) firstConv = b.convAge;
      const lim = b.convAge + 80;
      if (solidUntil == null || lim < solidUntil) solidUntil = lim;
    }
    return { firstConv: firstConv, solidUntil: solidUntil };
  }

  function balanceChartSvg(common, ibk, g, pal, opts) {
    const o = opts || {};
    const W = o.w || 620, H = o.h || 380;
    const compact = Boolean(o.compact);
    const simple = Boolean(o.simple);
    const ml = compact ? 42 : 52, mr = 14, mt = compact ? 28 : 32, mb = compact ? 42 : 46;
    const xMin = Math.max(0, Math.min(common.childAge, 140));
    const xMax = Math.max(xMin + 1, Math.min(o.xMax != null ? o.xMax : 100, 140));
    const plotW = W - ml - mr, plotH = H - mt - mb;
    const sx = (a) => ml + (Math.min(xMax, Math.max(xMin, a)) - xMin) / (xMax - xMin) * plotW;

    const base = Math.max(0, ibk.pensionBase || 0);
    const zeroAge = domesticZeroAge(ibk);
    const meta = globalBalanceMeta(g);
    const domAt = (a) => domesticBalanceAt(ibk, a);
    const globAt = (a) => globalBalanceAt(g, common.fx, a);
    const solidCap = meta.solidUntil == null ? xMax : Math.min(xMax, meta.solidUntil);
    const maxVal = Math.max(base, globAt(xMax), globAt(solidCap), 1);
    const sc = niceScale(maxVal * 1.05, compact ? 3 : 4);
    const yMax = sc.max;
    const sy = (v) => mt + plotH - (Math.max(0, Math.min(yMax, v)) / yMax) * plotH;
    const y0 = sy(0);
    const y0t = y0.toFixed(1);

    const fsT = compact ? 8.5 : 9.5;
    const fsL = compact ? 8.8 : 10;
    const out = [];
    const aria = "2대연금 계좌 잔고(줄어듦)와 글로벌유배당 계좌 잔고(늘어남) 추이 그래프";
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + aria + '" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto">');
    out.push('<title>' + aria + '</title>');
    if (pal.bg !== "none") out.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="' + pal.bg + '"/>');

    /* y 격자 */
    for (let v = 0; v <= yMax + sc.step * 1e-6; v += sc.step) {
      const y = sy(v);
      out.push('<line x1="' + ml + '" y1="' + y.toFixed(1) + '" x2="' + (W - mr) + '" y2="' + y.toFixed(1) + '" stroke="' + pal.grid + '" stroke-width="1"' + (v === 0 ? '' : ' stroke-dasharray="2 3"') + '/>');
      out.push('<text x="' + (ml - 5) + '" y="' + (y + 3.2).toFixed(1) + '" text-anchor="end" font-size="' + fsT + '" fill="' + pal.muted + '">' + (v === 0 ? "0" : esc(compactWon(v))) + '</text>');
    }
    out.push('<text x="' + ml + '" y="' + (mt - 14) + '" font-size="' + (compact ? 9 : 10) + '" font-weight="700" fill="' + pal.muted + '">계좌 잔고 (원)</text>');

    /* 마일스톤 세로선 */
    const marks = simple
      ? common.milestones.filter((m) => m.key === "mom100" || m.key === "child100")
      : common.milestones;
    marks.forEach((m) => {
      if (m.beforeBirth || m.childAge < xMin || m.childAge > xMax) return;
      const x = sx(m.childAge);
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + mt + '" x2="' + x.toFixed(1) + '" y2="' + y0t + '" stroke="' + pal.mark + '" stroke-width="1" stroke-dasharray="3 3"/>');
      if (!simple) out.push('<text x="' + x.toFixed(1) + '" y="' + (mt - 8) + '" text-anchor="middle" font-size="' + (compact ? 8 : 8.8) + '" font-weight="700" fill="' + pal.muted + '">' + esc(m.short) + '</text>');
    });

    /* 글로벌유배당 잔고 (잔여 해약환급금 B 합계) */
    const gStart = meta.firstConv == null ? null : Math.max(xMin, meta.firstConv);
    if (gStart != null && gStart <= xMax) {
      const solidPts = [], dashPts = [];
      for (let a = gStart; a <= xMax; a++) {
        const v = globAt(a);
        if (a <= solidCap) solidPts.push([a, v]);
        if (a >= solidCap) dashPts.push([a, v]);
      }
      const polyPts = solidPts.concat(dashPts.filter((p) => p[0] > solidCap));
      const gArea = "M " + sx(gStart).toFixed(1) + " " + y0t + " L " + polyPts.map((p) => sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join(" L ") + " L " + sx(xMax).toFixed(1) + " " + y0t + " Z";
      out.push('<path d="' + gArea + '" fill="' + pal.gFill + '"/>');
      if (solidPts.length) {
        const d1 = solidPts.map((p, i) => (i ? " L " : "M ") + sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join("");
        out.push('<path d="' + d1 + '" fill="none" stroke="' + pal.g + '" stroke-width="' + (compact ? 2.4 : 3) + '" stroke-linejoin="round" stroke-linecap="round"/>');
      }
      if (dashPts.length > 1) {
        const d2 = dashPts.map((p, i) => (i ? " L " : "M ") + sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join("");
        out.push('<path d="' + d2 + '" fill="none" stroke="' + pal.g + '" stroke-width="' + (compact ? 2.4 : 3) + '" stroke-dasharray="6 4" stroke-linejoin="round" stroke-linecap="round"/>');
      }
      out.push('<circle cx="' + sx(gStart).toFixed(1) + '" cy="' + sy(globAt(gStart)).toFixed(1) + '" r="3" fill="' + pal.g + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
    }

    /* 국내 2대연금 잔고 — 연금기준액에서 매년 연금연액만큼 감소 */
    const domPts = [];
    for (let a = xMin; a <= xMax; a++) domPts.push([a, domAt(a)]);
    if (domPts.length) {
      const domLine = domPts.map((p, i) => (i ? " L " : "M ") + sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join("");
      const domArea = "M " + sx(xMin).toFixed(1) + " " + y0t + " L " + domPts.map((p) => sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join(" L ") + " L " + sx(xMax).toFixed(1) + " " + y0t + " Z";
      out.push('<path d="' + domArea + '" fill="' + pal.ibkFill + '"/>');
      out.push('<path d="' + domLine + '" fill="none" stroke="' + pal.ibk + '" stroke-width="' + (compact ? 2.2 : 2.8) + '" stroke-linejoin="round" stroke-linecap="round"/>');
      const bx = sx(xMin), by = sy(base);
      out.push('<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="3.4" fill="' + pal.ibk + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
      const domLb = (simple ? "국내 잔고 시작 " : "국내 연금기준액 ") + eokTxt(base, simple ? 1 : 2);
      if ((y0 - by) >= fsL + 14) {
        out.push('<text x="' + (bx + 6).toFixed(1) + '" y="' + (by - 9).toFixed(1) + '" font-size="' + fsL + '" font-weight="800" fill="' + pal.ibk + '">' + esc(domLb) + '</text>');
      } else {
        /* 잔고 높이가 낮아 곡선과 겹칠 때는 왼쪽 위 빈 공간에 라벨 */
        out.push('<text x="' + (ml + 4).toFixed(1) + '" y="' + (mt + (compact ? 10 : 12)).toFixed(1) + '" font-size="' + fsL + '" font-weight="800" fill="' + pal.ibk + '">' + esc(domLb) + '</text>');
      }
    }

    /* 국내 잔고 0원 소진 지점 */
    if (zeroAge != null && zeroAge >= xMin && zeroAge <= xMax) {
      const zx = sx(zeroAge);
      const zAge = Math.round(zeroAge);
      out.push('<line x1="' + zx.toFixed(1) + '" y1="' + mt + '" x2="' + zx.toFixed(1) + '" y2="' + y0t + '" stroke="' + pal.ibk + '" stroke-width="1.2" stroke-dasharray="3 3" opacity=".65"/>');
      out.push('<circle cx="' + zx.toFixed(1) + '" cy="' + y0t + '" r="3.8" fill="' + pal.ibk + '" stroke="' + pal.ring + '" stroke-width="1.2"/>');
      const c1 = (simple ? "국내 잔고 0원" : "국내 잔고 0원 소진") + " · 자녀 " + zAge + "세";
      const c2 = simple ? "0원이 된 뒤에도 연금은 평생 계속" : null;
      const cfs1 = compact ? 8.8 : (simple ? 11 : 9.5);
      const cfs2 = compact ? 8 : 9.2;
      const lh1 = cfs1 + 3.5, lh2 = c2 ? cfs2 + 3 : 0;
      const bw = Math.max(estTextW(c1, cfs1), c2 ? estTextW(c2, cfs2) : 0) + 14;
      const bh = 8 + lh1 + lh2;
      let cx = zx + 8;
      if (cx + bw > W - mr) cx = Math.max(ml, zx - 8 - bw);
      const cy = Math.max(mt + 2, y0 - bh - 4);
      out.push('<rect x="' + cx.toFixed(1) + '" y="' + cy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="5" fill="' + pal.calloutBg + '" stroke="' + pal.calloutLine + '"/>');
      out.push('<text x="' + (cx + 7).toFixed(1) + '" y="' + (cy + 4 + cfs1).toFixed(1) + '" font-size="' + cfs1 + '" font-weight="800" fill="' + pal.calloutTx + '">' + esc(c1) + '</text>');
      if (c2) out.push('<text x="' + (cx + 7).toFixed(1) + '" y="' + (cy + 4 + lh1 + cfs2).toFixed(1) + '" font-size="' + cfs2 + '" font-weight="600" fill="' + pal.calloutTx + '">' + esc(c2) + '</text>');
    }

    /* 글로벌 잔고 라벨 */
    if (simple) {
      ["mom100", "child100"].forEach((key) => {
        const m = common.milestones.filter((x) => x.key === key)[0];
        if (!m || m.beforeBirth || m.childAge < xMin || m.childAge > xMax) return;
        const v = globAt(m.childAge);
        const x = sx(m.childAge), y = sy(v);
        out.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.6" fill="' + pal.g + '" stroke="' + pal.ring + '" stroke-width="1.2"/>');
        const lbTxt = m.label + " " + eokTxt(v, 1);
        const lbFs = compact ? 9 : 10.5;
        const lbW = estTextW(lbTxt, lbFs) + 8;
        let lbX = x - lbW / 2;
        if (lbX < ml) lbX = ml;
        if (lbX + lbW > W - mr) lbX = W - mr - lbW;
        out.push('<rect x="' + lbX.toFixed(1) + '" y="' + (y - lbFs - 11).toFixed(1) + '" width="' + lbW.toFixed(1) + '" height="' + (lbFs + 4).toFixed(1) + '" rx="3" fill="' + pal.ring + '" opacity=".82"/>');
        out.push('<text x="' + (lbX + lbW / 2).toFixed(1) + '" y="' + (y - 8).toFixed(1) + '" text-anchor="middle" font-size="' + lbFs + '" font-weight="800" fill="' + pal.g + '">' + esc(lbTxt) + '</text>');
      });
    } else if (gStart != null && gStart <= xMax) {
      const endV = globAt(xMax);
      const extTxt = solidCap < xMax ? " (추정)" : "";
      out.push('<text x="' + (W - mr) + '" y="' + Math.max(mt + 10, sy(endV) - 8).toFixed(1) + '" text-anchor="end" font-size="' + (compact ? 9 : 10.2) + '" font-weight="800" fill="' + pal.g + '">글로벌유배당 잔고 ' + esc(eokTxt(endV, 2)) + '원' + extTxt + '</text>');
      common.milestones.forEach((m) => {
        if (m.beforeBirth || m.childAge < xMin || m.childAge > xMax) return;
        const v = globAt(m.childAge);
        out.push('<circle cx="' + sx(m.childAge).toFixed(1) + '" cy="' + sy(v).toFixed(1) + '" r="3.1" fill="' + pal.g + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
      });
    }

    /* X축 */
    const ticks = [xMin];
    for (let a = 20; a <= xMax; a += compact ? 40 : 20) if (a > xMin + 2) ticks.push(a);
    if (ticks.indexOf(xMax) < 0) ticks.push(xMax);
    ticks.forEach((a) => {
      const x = sx(a);
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + y0t + '" x2="' + x.toFixed(1) + '" y2="' + (y0 + 4).toFixed(1) + '" stroke="' + pal.grid + '" stroke-width="1.2"/>');
      out.push('<text x="' + x.toFixed(1) + '" y="' + (y0 + 17).toFixed(1) + '" text-anchor="middle" font-size="' + (compact ? 9 : 10) + '" font-weight="700" fill="' + pal.text + '">' + a + '세</text>');
      if (!simple) out.push('<text x="' + x.toFixed(1) + '" y="' + (y0 + 29).toFixed(1) + '" text-anchor="middle" font-size="' + (compact ? 8 : 9) + '" fill="' + pal.muted + '">(' + (a + common.gap) + ')</text>');
    });
    out.push('<text x="' + (W - mr) + '" y="' + (H - 2) + '" text-anchor="end" font-size="8.5" fill="' + pal.muted + '">' + (simple ? '가로축 = 자녀 나이 (100세까지)' : '자녀 나이 · 괄호 = 엄마 나이 · 가로축 100세까지') + '</text>');

    out.push('</svg>');
    return out.join("");
  }

  function balanceLegendHtml(simple) {
    return [
      '<span><i style="background:#a4661f"></i>' + (simple ? "국내 연금 잔고 — 쓰면 줄어서 0원" : "국내 2대연금 계좌 잔고 — 연금기준액에서 매년 연금연액만큼 줄어 0원") + '</span>',
      '<span><i style="background:#3f7a9e"></i>' + (simple ? "글로벌유배당 잔고 — 쓰고도 계속 늘어남" : "글로벌유배당 계좌 잔고(잔여 해약환급금 B) — 받고도 계속 증가") + '</span>',
      '<span><i style="width:16px;height:0;border-radius:0;background:none;border-top:2px dashed #3f7a9e"></i>' +
        (simple ? "80년차 이후는 복리 6.5% 가정(연 인출 차감 후 계속 성장 추정)" : "80년차 초과 구간: 복리 6.5% 가정(연 인출 차감 후 계속 성장 추정)") + '</span>'
    ].join("");
  }

  function balanceNoteHtml(common, ibk, g) {
    const zeroAge = domesticZeroAge(ibk);
    const meta = globalBalanceMeta(g);
    const zTxt = zeroAge == null ? "" : " 자녀 " + Math.round(zeroAge) + "세에 0원이 됩니다.";
    const b120 = globalBalanceAt(g, common.fx, 120), b140 = globalBalanceAt(g, common.fx, 140);
    return "국내 연금기준액 기준 · 예시 잔고 소진 추이 — 국내 2대연금 잔고는 연금기준액 <b>" + won(ibk.pensionBase) + "</b>에서 매년 연금연액 <b>" + won(ibk.annual) + "</b>씩 줄어들어" + zTxt +
      " <b>평생보증으로 잔액이 0원이 된 뒤에도 연금 수령은 계속됩니다.</b> 글로벌유배당 잔고는 백데이터 해약환급금(B, 1/5 환산) 합계이며" +
      (meta.solidUntil != null && meta.solidUntil < 140 ? " 보험연도 80년차를 넘는 구간(점선)은 연 인출액을 차감한 뒤 매년 복리 6.5%로 성장한다고 가정한 추정입니다." : " 입니다.") +
      " 그래프 가로축은 자녀 100세까지 표시하며, 그 이후 추정 잔고는 자녀 120세 <b>" + eokTxt(b120, 1) + "원</b> · 자녀 140세 <b>" + eokTxt(b140, 1) + "원</b>입니다.";
  }

  /* ── 공통 렌더 도우미 ────────────────────────────────────────── */
  function agePair(m) {
    if (m.beforeBirth) return "엄마 " + m.momAge + "세 · 자녀 출생 전";
    return "엄마 " + m.momAge + "세 · 자녀 " + m.childAge + "세";
  }
  function statCell(k, v, sub, cls) {
    return '<div class="tg-stat' + (cls ? " " + cls : "") + '"><span class="tg-stat-k">' + k + '</span><span class="tg-stat-v">' + v + '</span><span class="tg-stat-sub">' + (sub || "") + '</span></div>';
  }
  function setVal(sel, v) {
    const n = $(sel);
    if (n && document.activeElement !== n) n.value = v;
  }
  function estTag(isExt, isInterp) {
    if (isExt) return '<span class="cmp-tag is-est">추정 · 복리 6.5%</span>';
    if (isInterp) return '<span class="cmp-tag is-est">보간</span>';
    return '<span class="cmp-tag is-data">백데이터</span>';
  }
  function blockTag(b) {
    if (b.manual) return '<span class="cmp-tag is-est">추정 · 수동 입력</span>';
    if (b.bTag === "pdf") return '<span class="cmp-tag is-data">백데이터</span>';
    if (b.bTag === "interp") return '<span class="cmp-tag is-est">보간</span>';
    if (b.bTag === "ext") return '<span class="cmp-tag is-est">추정 · 복리 6.5%</span>';
    return "";
  }
  function matchLabel(matchMode) {
    if (matchMode === "auto") return "경과년수 자동 매칭";
    if (matchMode === "manual") return "사용자 직접 입력";
    return "고정 플랜";
  }

  /* ── 화면 렌더 ──────────────────────────────────────────────── */
  function render() {
    const panel = $("#calcPanelCompare");
    if (!panel) return;
    const common = computeCommon();
    const ibk = computeIbk(common);
    ibk.ms = ibkMilestones(common, ibk);
    const g = computeGlobal(common);

    /* 공통 */
    setVal("#cmpMomAge", state.momAge);
    setVal("#cmpChildAge", state.childAge);
    setVal("#cmpFx", state.fx);
    const hint = $("#cmpCommonHint");
    if (hint) {
      hint.innerHTML = common.valid
        ? "👩 엄마 <b>" + common.momAge + "세</b> · 👶 자녀 <b>" + common.childAge + "세</b> · 나이 차이 <b>" + common.gap + "세</b> · 환율 <b>" + comma(common.fx) + "원/USD</b> — 모든 마일스톤에 엄마·자녀 나이를 함께 표시합니다."
        : "⚠️ " + esc(common.reasons.join(" / "));
      hint.classList.toggle("is-warn", !common.valid);
    }

    renderIbkPanel(common, ibk);
    renderGlobalPanel(common, g);
    renderCompare(common, ibk, g);
    renderReport(common, ibk, g);
  }

  function renderIbkPanel(common, ibk) {
    setVal("#cmpIbkMonthly", state.ibkMonthly);
    setVal("#cmpIbkStartAge", state.ibkStartAge);
    $$("#cmpIbkPay [data-pay]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.pay) === Number(state.ibkPayYears)));
    $$("#cmpIbkGender [data-gender]").forEach((b) => b.classList.toggle("is-active", b.dataset.gender === state.ibkGender));

    const warn = $("#cmpIbkWarn");
    if (warn) {
      if (ibk.valid) { warn.hidden = true; warn.textContent = ""; }
      else { warn.hidden = false; warn.textContent = "국내 변액연금 자동 산출 불가 — " + ibk.reasons.join(" / ") + (ibk.isOverride ? " (수동 입력 연금연액으로 표시 중)" : ""); }
    }

    setVal("#cmpIbkAnnual", ibk.isOverride ? Math.round(ibk.annual) : Math.round(ibk.autoAnnual));
    const badge = $("#cmpIbkAnnualBadge");
    if (badge) {
      badge.textContent = ibk.isOverride ? "수동 입력" : "자동 산출";
      badge.classList.toggle("is-manual", ibk.isOverride);
    }
    const reset = $("#cmpIbkAnnualReset");
    if (reset) reset.disabled = !ibk.isOverride;
    const note = $("#cmpIbkAutoNote");
    if (note) {
      if (ibk.valid) {
        note.innerHTML = "자동 산출 <b>" + won(ibk.autoAnnual) + "</b> = 연금기준액 " + won(ibk.pensionBase) + " × 적용지급률 " + pct(ibk.effRate, 4) +
          " <small>(기본 " + pct(ibk.baseRate, 2) + " · " + ibk.gender + " · " + ibk.ageRow.minAge + "~" + ibk.ageRow.maxAge + "세 × 장기유지보너스 +" + ibk.bonusPct + "%)</small>" +
          (ibk.isOverride ? ' <span class="cmp-note-warn">→ 수동 입력값 ' + won(ibk.annual) + ' 적용 중</span>' : "");
      } else {
        note.innerHTML = "입력 조건을 충족하면 국내 변액연금 요율식으로 연금연액을 자동 산출합니다. 직접 입력한 연금연액으로도 계산할 수 있어요.";
      }
    }

    const stats = $("#cmpIbkStats");
    if (stats) {
      stats.innerHTML = [
        statCell("총 납입원금", won(ibk.principal), "월 " + comma(ibk.monthly) + "원 × 12 × " + ibk.payYears + "년"),
        statCell("연금 개시", "자녀 " + ibk.startAge + "세", "엄마 " + ibk.startMomAge + "세 · 총 " + ibk.totalYears + "년(납입 " + ibk.payYears + "년 + 거치 " + ibk.deferYears + "년)"),
        statCell("연금기준액", won(ibk.pensionBase), "원금 대비 " + pct(ibk.accumRate, 1) + " · 단리 부리(" + ibk.d1 + "년@8.0% + " + ibk.d2 + "년@5.0%)"),
        statCell("적용 지급률", ibk.valid ? pct(ibk.effRate, 2) : "—", ibk.valid ? "기본 " + pct(ibk.baseRate, 2) + " × 장기유지보너스 +" + ibk.bonusPct + "%" : "조건 확인 필요"),
        statCell("연금연액 (연)", won(ibk.annual), ibk.isOverride ? "수동 입력값" : "자동 산출값 · 매년 동일 보증연금액"),
        statCell("월 환산 수령액", won(ibk.monthlyPay), "연간 ÷ 12 × 월 환산계수 " + IBK.monthlyFactor)
      ].join("");
    }

    const table = $("#cmpIbkTable");
    if (table) {
      const rows = ibk.ms.map((m) => {
        const zero = m.years <= 0 || m.beforeBirth;
        return '<tr' + (m.key.indexOf("mom") === 0 ? ' class="is-key"' : '') + '>' +
          '<td class="cmp-td-name" data-label="시점"><b>' + esc(m.label) + '</b><small>' + esc(agePair(m)) + '</small></td>' +
          '<td data-label="수령 기간">' + (zero ? "0년" : m.years + "년") + '</td>' +
          '<td class="num" data-label="누적 수령액">' + (zero ? "—" : won(m.cum)) + '</td>' +
          '<td class="num" data-label="납입원금 대비"><b>' + (zero ? "—" : multTxt(m.multiple)) + '</b><small>' + (zero ? "수령 전" : retTxt(m.multiple)) + '</small></td>' +
          '</tr>';
      }).join("");
      table.innerHTML =
        '<thead><tr><th>시점</th><th>수령 기간</th><th>누적 수령액</th><th>납입원금 대비</th></tr></thead><tbody>' + rows + '</tbody>';
    }
  }

  function renderGlobalPanel(common, g) {
    setVal("#cmpItaMonthly", state.gMonthly);
    setVal("#cmpItaStartAge", state.gStartAge);
    setVal("#cmpManualStart", state.gManualStart);
    setVal("#cmpManualAnnual", state.gManualAnnual);
    const mm = $("#cmpMatchMode");
    if (mm && mm.value !== g.matchMode) mm.value = g.matchMode;
    $$("#cmpItaQuick [data-glob-monthly]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.globMonthly) === Number(state.gMonthly)));
    $$("#cmpItaScenario [data-scenario]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.scenario) === Number(state.gScenario)));
    $$("#cmpGlobBasis [data-basis]").forEach((b) => {
      const on = b.dataset.basis === g.basisKey;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#cmpItaMode [data-itamode]").forEach((b) => {
      const on = b.dataset.itamode === state.gMode;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const manualBox = $("#cmpMatchManual");
    if (manualBox) manualBox.hidden = g.matchMode !== "manual";

    /* 상품 라벨 (기준표에 따라 문구·숫자 갱신) */
    const label = $("#cmpGlobLabel");
    if (label) label.textContent = "글로벌유배당전환플랜 (2년납 · " + g.basis.short + (g.basisKey === "prepaid" ? " 기본" : "") + " · 1/5 환산)";
    const paidHint = $("#cmpGlobPaid");
    if (paidHint) {
      paidHint.innerHTML = "전환 1개($20,000) 기준 실납입액 <b>" + usd(g.paidPerUnit) + "</b> (기준표 $" + g.basis.paidUSD.toLocaleString("en-US") + " ÷ 5)" +
        (g.basis.discountPct > 0 ? " · 선납 할인 <b>" + g.basis.discountPct + "%</b> 반영" : " · 할인 없음") +
        " · 원화 <b>" + won(g.paidPerUnit * common.fx) + "</b>" +
        (g.units > 0 ? " · 전환 " + g.units + "개 합계 <b>" + usd(g.paidTotal) + "</b> (" + won(g.paidTotal * common.fx) + ")" : "");
    }

    const mkrw = $("#cmpItaMonthlyKrw");
    if (mkrw) mkrw.innerHTML = "월 <b>" + fmtUsdFull(g.monthly) + "</b> = <b>" + won(g.monthly * common.fx) + "</b> · 15년(180개월) 총 납입 <b>" + fmtUsdFull(g.principalUSD) + "</b> (<b>" + won(g.principalKRW) + "</b>)";
    const uktw = $("#cmpItaUnitKrw");
    if (uktw) uktw.textContent = "1개 ≈ " + won(g.unitKRW) + " (환율 " + comma(common.fx) + "원 기준)";

    /* 만기 금액 표 */
    const mat = $("#cmpItaMaturity");
    if (mat) {
      const rows = SCENARIOS.map((p) => {
        const usdVal = g.principalUSD * p / 100;
        const cnt = Math.floor(usdVal / g.unitUSD + 1e-9);
        const on = p === g.scenario;
        return '<tr' + (on ? ' class="is-selected"' : '') + ' data-scenario-row="' + p + '">' +
          '<td class="cmp-td-name" data-label="시나리오"><b>' + p + '%</b>' + (p === 140 ? '<small>최저보증</small>' : '<small>만기 후 예상</small>') + '</td>' +
          '<td class="num" data-label="만기 금액(USD)">' + fmtUsdFull(usdVal) + '</td>' +
          '<td class="num" data-label="원화">' + won(usdVal * common.fx) + '</td>' +
          '<td class="num" data-label="전환 가능 개수"><b>' + cnt + '개</b><small>잔여 ' + fmtUsdFull(Math.max(0, usdVal - cnt * g.unitUSD)) + '</small></td>' +
          '</tr>';
      }).join("");
      mat.innerHTML = '<thead><tr><th>만기 시나리오</th><th>만기 금액 (USD)</th><th>원화</th><th>전환 가능 (' + fmtUsdFull(g.unitUSD) + ' 단위)</th></tr></thead><tbody>' + rows + '</tbody>';
    }

    /* 전환 개수 입력 */
    setVal("#cmpItaUnits", g.isUnitsOverride ? g.units : g.autoUnits);
    const ubadge = $("#cmpItaUnitsBadge");
    if (ubadge) {
      ubadge.textContent = g.isUnitsOverride ? "수동 입력" : "자동 " + g.autoUnits + "개";
      ubadge.classList.toggle("is-manual", g.isUnitsOverride);
    }
    const ureset = $("#cmpItaUnitsReset");
    if (ureset) ureset.disabled = !g.isUnitsOverride;

    const sched = $("#cmpItaSchedule");
    if (sched) {
      let txt = "전환 " + g.units + "개 — " + scheduleText(common, g);
      if (g.units > 0) {
        txt += " · 전환금액 " + fmtUsdFull(g.convertedUSD) + (g.remainderUSD >= 0 ? " · 미전환 잔액 " + fmtUsdFull(g.remainderUSD) : "");
      }
      if (g.waiting > 0) txt += " · " + g.waiting + "개 블록은 인출 개시 전 구간 도달까지 대기";
      if (g.isUnitsOverride && g.units > g.autoUnits) {
        txt += " ⚠️ 자동 산출(" + g.autoUnits + "개)보다 많아 만기 금액을 초과해요.";
      }
      sched.textContent = txt;
      sched.classList.toggle("is-warn", g.isUnitsOverride && g.units > g.autoUnits);
    }

    /* 계산 방식·추정 안내 */
    const bal = $("#cmpItaBalance");
    if (bal) {
      let html = "";
      html += '<p><b>전환 규칙</b>: 글로벌유배당저축플랜 15년 적립 기간에 만기 금액을 $20,000 단위로 나눠, 금액이 쌓이는 시점마다 바로 글로벌유배당전환플랜(2년납)으로 전환합니다(전환 연차 = ⌈k × 15 ÷ 전환 개수⌉).</p>';
      html += '<p><b>경과년수 자동 매칭</b>: 블록별 경과년수 = (인출 개시 자녀 나이 − 전환 시 자녀 나이)로 계산해 5·10·15·20·25년차 인출 구간 중 <b>경과년수 이하의 가장 큰 구간</b>에 자동 매칭합니다. 경과년수가 5년 미만이면 5년차에 도달할 때까지 대기합니다.</p>';
      html += '<p class="cmp-bal-note">백데이터가 보험연도 80년차까지 제공되므로, 80년차를 넘는 구간은 ① 연 인출액은 같은 금액으로 계속 수령, ② 해약환급금(B)은 80년차 말 잔액에서 매년 <b>복리 6.5%</b> 성장 후 연 인출액을 차감하는 것으로 연장하고 표에 <b>추정</b> 배지를 붙입니다. 구간 사이 연도는 선형 보간합니다. 실제 유배당 성과·환율·수수료·세금에 따라 달라질 수 있으며 <b>보증이 아닌 예시</b>입니다.</p>';
      html += '<p class="cmp-bal-note">기준표(선납 적용 / 가입설계서 / 미선납)에 따라 1개 실납입액과 환급률이 달라집니다 — 전환 후 계약의 실납입액 기준으로 환급률을 표시합니다.</p>';
      bal.innerHTML = html;
    }

    /* 핵심 지표 */
    const m100 = g.milestones.filter((m) => m.key === "child100")[0];
    const stats = $("#cmpItaStats");
    if (stats) {
      const tierList = g.blocks.map((b) => b.tierStart).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => b - a);
      stats.innerHTML = [
        statCell("전환 1개 실납입액", usd(g.paidPerUnit), g.basis.short + " · 기준표 $" + g.basis.paidUSD.toLocaleString("en-US") + " ÷ 5 = " + won(g.paidPerUnit * common.fx)),
        statCell("전환 개수", g.units + "개", fmtUsdFull(g.unitUSD) + " × " + g.units + " = " + fmtUsdFull(g.convertedUSD) + (g.isUnitsOverride ? " (수동)" : " (자동)") + " · 미전환 " + fmtUsdFull(Math.max(0, g.remainderUSD))),
        statCell("개시 연 수령액", usd(g.initialAnnualUSD), "자녀 " + g.startAge + "세 · " + (tierList.length ? tierList.slice().reverse().map((s) => s + "년차").join("·") + " 매칭" : "블록 없음") + " · " + won(g.initialAnnualKRW)),
        statCell("10년 늦게 인출 시", usd(g.delayedAnnualUSD), "자녀 " + g.delayedStartAge + "세 · 기본 대비 ×" + (g.delayRatio || 0).toFixed(2) + " · " + won(g.delayedAnnualKRW)),
        statCell("자녀 100세 누적 인출(A)", m100.zero ? "—" : usd(m100.cumUSD), m100.zero ? "계산 불가" : won(m100.cumKRW) + " · 80년차 초과 구간은 추정"),
        statCell("총 가치 (자녀 100세, A+B)", m100.zero ? "—" : usd(m100.totalUSD), m100.zero ? "계산 불가" : "잔여 해약환급금 포함 · " + won(m100.totalKRW) + " · 추정")
      ].join("");
    }

    /* 전환 블록별 상세표 */
    const btable = $("#cmpGlobBlocks");
    if (btable) {
      if (!g.blocks.length) {
        btable.innerHTML = '<tbody><tr><td class="cmp-td-name" data-label="전환 블록">전환된 블록이 없습니다 — 만기 금액이 $20,000보다 작거나 전환 개수가 0개예요.</td></tr></tbody>';
      } else {
        const rows = g.blocks.map((b, i) => {
          const momConv = b.convAge + common.gap, momStart = b.withdrawStartAge + common.gap;
          const src = g.matchMode === "auto" ? "경과년수 자동 매칭" : (g.matchMode === "manual" ? "사용자 직접 입력" : "고정 플랜 선택");
          const per = usd(b.annualUnit);
          const bTxt = b.bAtStart == null ? "—" : usd(b.bAtStart);
          const bSub = b.bAtStart == null
            ? (b.manual ? "직접 입력 구간은 해약환급금 백데이터 없음" : "해당 연차 백데이터 없음")
            : "A+B " + usd(b.totalAtStart) + (b.pctAtStart != null ? " · 환급률 " + comma(b.pctAtStart) + "%" : "") + (b.count > 1 ? " · " + b.count + "개 합계 B " + usd(b.bAtStart * b.count) : "");
          return '<tr' + (b.wait ? ' class="is-wait"' : '') + '>' +
            '<td class="cmp-td-name" data-label="전환 블록"><b>' + (i + 1) + '번 블록 · ' + b.year + '년차 전환</b><small>' + b.count + '개 블록 · 자녀 ' + b.convAge + '세</small></td>' +
            '<td data-label="전환 시 나이">자녀 ' + b.convAge + '세<small>엄마 ' + momConv + '세</small></td>' +
            '<td data-label="인출 개시 자녀 나이"><b>자녀 ' + b.withdrawStartAge + '세</b><small>엄마 ' + momStart + '세' + (b.wait ? ' · 대기 후 개시' : '') + '</small></td>' +
            '<td data-label="경과년수"><b>' + b.elapsed + '년</b><small>' + (b.wait ? b.tierStart + '년차 도달까지 대기' : '개시 나이 − 전환 나이') + '</small></td>' +
            '<td data-label="매칭 인출 구간"><b>' + b.tierStart + '년차 말부터</b><small>' + src + '</small></td>' +
            '<td class="num" data-label="연 인출액"><b>' + per + ' / 년</b><small>' + won(b.annualUnit * common.fx) + (b.count > 1 ? ' × ' + b.count + '개 = ' + usd(b.annualUnit * b.count) : '') + '</small></td>' +
            '<td class="num" data-label="잔여 해약환급금(B) 참고"><b>' + bTxt + '</b><small>' + bSub + '</small>' + blockTag(b) + '</td>' +
            '</tr>';
        }).join("");
        btable.innerHTML = '<thead><tr><th>전환 블록</th><th>전환 시 나이</th><th>인출 개시 (자녀)</th><th>경과년수</th><th>매칭 인출 구간</th><th>연 인출액 (1개)</th><th>잔여 해약환급금(B) · 참고</th></tr></thead><tbody>' + rows + '</tbody>';
      }
    }

    /* 10년 늦게 인출 callout */
    const call = $("#cmpItaDelayed");
    if (call) call.innerHTML = delayedHtml(g);

    /* 5대 시점 표 */
    const table = $("#cmpItaTable");
    if (table) {
      const rows = g.milestones.map((m) => {
        const zero = m.zero;
        const tag = zero ? "" : (m.ext ? '<span class="cmp-tag is-est">추정</span>' : (m.interp ? '<span class="cmp-tag is-est">보간</span>' : ""));
        return '<tr' + (m.key.indexOf("mom") === 0 ? ' class="is-key"' : '') + '>' +
          '<td class="cmp-td-name" data-label="시점"><b>' + esc(m.label) + '</b><small>' + esc(agePair(m)) + '</small></td>' +
          '<td class="num" data-label="연 수령액 (해당 시점)">' + (zero || m.years <= 0 ? "—" : usd(m.annualUSD) + '<small>' + won(m.annualKRW) + '</small>') + '</td>' +
          '<td data-label="수령 기간">' + (zero ? "0년" : m.years + "년") + '</td>' +
          '<td class="num" data-label="누적 인출 (A)">' + (zero ? "—" : '<b>' + usd(m.cumUSD) + '</b><small>' + won(m.cumKRW) + '</small>') + (zero?"":'') + '</td>' +
          '<td class="num" data-label="잔여 해약환급금 (B)">' + (zero ? "—" : usd(m.bUSD) + tag + '<small>' + won(m.bKRW) + '</small>') + '</td>' +
          '<td class="num" data-label="총 가치 (A+B)">' + (zero ? "—" : '<b>' + usd(m.totalUSD) + '</b>' + tag + '<small>' + won(m.totalKRW) + '</small>') + '</td>' +
          '<td class="num" data-label="총 가치 ÷ 실납입액">' + (zero || !(m.valueMultiple > 0) ? "—" : '<b>' + multTxt(m.valueMultiple) + '</b><small>' + retTxt(m.valueMultiple) + '</small>') + '</td>' +
          '</tr>';
      }).join("");
      table.innerHTML = '<thead><tr><th>시점</th><th>연 수령액 (해당 시점)</th><th>수령 기간</th><th>누적 인출 (A)</th><th>잔여 해약환급금 (B)</th><th>총 가치 (A+B)</th><th>총 가치 ÷ 실납입액</th></tr></thead><tbody>' + rows + '</tbody>';
    }
    const pdfSummary = $("#cmpGlobPdfSummary");
    if (pdfSummary) pdfSummary.textContent = "📑 글로벌유배당전환플랜 백데이터 원표 보기 (1개 $20,000 기준 1/5 환산 · " + g.basis.short + " · 34행)";

    /* 백데이터 원표 */
    const raw = $("#cmpGlobPdf");
    if (raw) {
      let rows = "";
      GLOBAL_PLAN.tiers.forEach((t) => {
        t.rows.forEach((r) => {
          const y = r[0];
          const a = unitA(t, y);
          const b = r[1] / GLOBAL_PLAN.divisor;
          const p = g.paidPerUnit > 0 ? Math.round((a + b) / g.paidPerUnit * 100) : null;
          rows += '<tr>' +
            '<td class="cmp-td-name" data-label="인출 구간"><b>' + t.start + '년차 말부터</b><small>연 ' + usd(t.annual / GLOBAL_PLAN.divisor) + '</small></td>' +
            '<td data-label="보험연도 말">' + y + '년차</td>' +
            '<td data-label="수령 기간">' + (y - t.start + 1) + '년</td>' +
            '<td class="num" data-label="연 인출액">' + usd(t.annual / GLOBAL_PLAN.divisor) + '</td>' +
            '<td class="num" data-label="인출총액(A)">' + usd(a) + '</td>' +
            '<td class="num" data-label="해약환급금(B)">' + usd(b) + '</td>' +
            '<td class="num" data-label="총 가치(A+B)"><b>' + usd(a + b) + '</b></td>' +
            '<td class="num" data-label="환급률">' + (p == null ? "—" : comma(p) + "%") + '</td>' +
            '</tr>';
        });
      });
      raw.innerHTML = '<thead><tr><th>인출 구간</th><th>보험연도 말</th><th>수령 기간</th><th>연 인출액</th><th>인출총액 (A)</th><th>해약환급금 (B)</th><th>총 가치 (A+B)</th><th>환급률 (' + esc(g.basis.short) + ')</th></tr></thead><tbody>' + rows + '</tbody>';
    }
  }

  function delayedHtml(g) {
    const proof = [
      { from: 10, to: 20, key: true },
      { from: 5, to: 15, key: false },
      { from: 15, to: 25, key: false }
    ];
    const rows = proof.map((p) => {
      const a = tierByStart(p.from).annual / GLOBAL_PLAN.divisor;
      const b = tierByStart(p.to).annual / GLOBAL_PLAN.divisor;
      return '<div class="cmp-proof-row' + (p.key ? ' is-key' : '') + '">' +
        '<span>' + p.from + '년차 말부터</span><b>' + usd(a) + ' / 년</b>' +
        '<i>→</i><span>' + p.to + '년차 말부터</span><b>' + usd(b) + ' / 년</b>' +
        '<em>' + (p.key ? '정확히 ' : '') + '×' + (b / a).toFixed(2) + '</em></div>';
    }).join("");
    const curNote = g.units > 0
      ? ' 현재 설정(자녀 ' + g.startAge + '세 → ' + g.delayedStartAge + '세): ' + usd(g.initialAnnualUSD) + ' → ' + usd(g.delayedAnnualUSD) +
        ' (×' + (g.delayRatio || 0).toFixed(2) + (g.delayRatio <= 1.0001 ? ' · 각 블록 최고 구간 상한' : '') + ').'
      : '';
    return '<p class="cmp-callout-big">“10년 늦게 인출 시 인출액은 2배로 증가”</p>' +
      '<div class="cmp-proof">' + rows + '</div>' +
      '<p class="cmp-callout-note">백데이터 실제 인출금액(1/5 환산) 증명 — 10년차 $10,000 → 20년차 $20,000을 ÷5 하면 <b>$2,000 → $4,000 (정확히 ×2.00)</b>.' + curNote + '</p>';
  }

  function renderCompare(common, ibk, g) {
    const table = $("#cmpCompareTable");
    const cmp = $("#cmpCompareHint");
    let gWin = 0, ibkWin = 0;
    const rows = common.milestones.map((m, i) => {
      const b = ibk.ms[i], t = g.milestones[i];
      const diff = (t.cumKRW || 0) - (b.cum || 0);
      if (diff > 0) gWin++; else if (diff < 0) ibkWin++;
      let diffHtml = "—";
      if (!m.beforeBirth) {
        diffHtml = '<b class="' + (diff > 0 ? "cmp-plus" : diff < 0 ? "cmp-minus" : "") + '">' + signedWon(diff) + '</b>';
      }
      return '<tr>' +
        '<td class="cmp-td-name" data-label="시점"><b>' + esc(m.label) + '</b><small>' + esc(agePair(m)) + '</small></td>' +
        '<td class="num" data-label="2대연금 누적"><b>' + (m.beforeBirth ? "—" : won(b.cum)) + '</b><small>' + (m.beforeBirth ? "" : multTxt(b.multiple) + " · " + retTxt(b.multiple)) + '</small></td>' +
        '<td class="num" data-label="글로벌유배당 누적 인출"><b>' + (m.beforeBirth ? "—" : won(t.cumKRW)) + '</b><small>' + (m.beforeBirth ? "" : multTxt(t.multiple) + " · " + retTxt(t.multiple)) + '</small></td>' +
        '<td class="num" data-label="차이(글로벌−2대연금)">' + diffHtml + '</td>' +
        '</tr>';
    }).join("");
    if (table) {
      table.innerHTML = '<thead><tr><th>시점</th><th>2대연금 (국내 변액연금) 누적 · 수익률</th><th>글로벌유배당 누적 인출(A) · 수익률</th><th>차이 (글로벌 − 2대연금)</th></tr></thead><tbody>' + rows + '</tbody>';
    }
    if (cmp) {
      cmp.innerHTML = "납입원금 · 2대연금 <b>" + won(ibk.principal) + "</b> (" + comma(ibk.monthly) + "원 × " + ibk.payYears + "년) · 글로벌유배당저축플랜 <b>" + won(g.principalKRW) + "</b> (" + fmtUsdFull(g.principalUSD) + ") — 5개 시점 중 <b>글로벌유배당 " + gWin + "곳</b> · 2대연금 " + ibkWin + "곳</b>에서 높음 (비교는 누적 인출 A 기준, 잔여 해약환급금 B 제외)";
    }
    const chart = $("#cmpChart");
    if (chart) {
      const small = (window.innerWidth || 1000) < 640;
      chart.innerHTML = chartSvg(common, ibk, g, PAL_SCREEN, small ? { w: 400, h: 310, compact: true } : { w: 620, h: 340 });
    }
    const legend = $("#cmpLegend");
    if (legend) legend.innerHTML = legendHtml();

    /* 계좌 잔고 추이 그래프 (기본 표시) */
    const balBox = $("#cmpBalanceChart");
    if (balBox) {
      const small = (window.innerWidth || 1000) < 640;
      balBox.innerHTML = balanceChartSvg(common, ibk, g, PAL_SCREEN, small ? { w: 400, h: 330, compact: true } : { w: 620, h: 380 });
    }
    const balLegend = $("#cmpBalanceLegend");
    if (balLegend) balLegend.innerHTML = balanceLegendHtml(false);
    const balNote = $("#cmpBalanceNote");
    if (balNote) balNote.innerHTML = balanceNoteHtml(common, ibk, g);
    $$("#cmpChartTabs [data-charttab]").forEach((b) => {
      const on = b.dataset.charttab === chartTab;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const paneBal = $("#cmpChartPaneBalance"), paneCum = $("#cmpChartPaneCum");
    if (paneBal) paneBal.hidden = chartTab !== "balance";
    if (paneCum) paneCum.hidden = chartTab !== "cum";
  }

  /* ── A4 리포트 HTML ─────────────────────────────────────────── */
  function reportHtml(common, ibk, g) {
    const today = ymd(new Date());
    const ibkAnnualSrc = ibk.isOverride ? "수동 입력" : "자동 산출";
    const gModeTxt = g.mode === "sequential" ? "5년 간격 순차 인출" : "동시 인출";
    const gMatchTxt = g.matchMode === "auto" ? "경과년수 자동 매칭"
      : (g.matchMode === "manual" ? "사용자 직접 입력 (" + g.manualStart + "년차 · " + usd(g.manualAnnual) + "/년)" : "고정 플랜 " + g.matchMode.replace("fixed", "") + "년차");
    const basisTxt = "글로벌유배당전환플랜 (2년납 · " + g.basis.short + (g.basisKey === "prepaid" ? " 기본" : "") + " · 1/5 환산)";

    const matRows = SCENARIOS.map((p) => {
      const usdVal = g.principalUSD * p / 100;
      const cnt = Math.floor(usdVal / g.unitUSD + 1e-9);
      const on = p === g.scenario;
      return '<tr' + (on ? ' class="is-key"' : '') + '><th>' + p + '%' + (p === 140 ? " (최저보증)" : "") + (on ? " ★" : "") + '</th>' +
        '<td class="num">' + fmtUsdFull(usdVal) + '</td><td class="num">' + won(usdVal * common.fx) + '</td>' +
        '<td class="num"><b>' + cnt + '개</b></td><td class="num">' + fmtUsdFull(Math.max(0, usdVal - cnt * g.unitUSD)) + '</td></tr>';
    }).join("");

    const blockRows = g.blocks.length ? g.blocks.map((b, i) => {
      const src = g.matchMode === "auto" ? "자동" : (g.matchMode === "manual" ? "수동" : "고정");
      return '<tr' + (b.wait ? ' class="is-key"' : '') + '><th>' + (i + 1) + '번 · ' + b.year + '년차 전환' + (b.count > 1 ? ' ×' + b.count : '') + '</th>' +
        '<td>자녀 ' + b.convAge + '세</td>' +
        '<td>자녀 ' + b.withdrawStartAge + '세' + (b.wait ? ' (대기)' : '') + '</td>' +
        '<td class="num"><b>' + b.elapsed + '년</b></td>' +
        '<td>' + b.tierStart + '년차 말부터 <small>(' + src + ')</small></td>' +
        '<td class="num"><b>' + usd(b.annualUnit) + '</b>' + (b.count > 1 ? ' <small>×' + b.count + ' = ' + usd(b.annualUnit * b.count) + '</small>' : '') + '<br><small>' + won(b.annualUnit * common.fx) + '</small></td>' +
        '<td class="num">' + (b.bAtStart == null ? "—" : usd(b.bAtStart) + ' <small>(A+B ' + usd(b.totalAtStart) + ' · ' + comma(b.pctAtStart) + '%)</small>') + '</td></tr>';
    }).join("") : '<tr><th colspan="7" class="tgr-none">전환된 블록이 없습니다.</th></tr>';

    const cmpRows = common.milestones.map((m, i) => {
      const b = ibk.ms[i], t = g.milestones[i];
      const diff = (t.cumKRW || 0) - (b.cum || 0);
      if (m.beforeBirth) {
        return '<tr><th>' + esc(m.label) + '</th><td>' + m.momAge + ' / —</td><td colspan="5">자녀 출생 전</td></tr>';
      }
      const tag = t.zero ? "" : (t.ext ? ' <small>추정</small>' : (t.interp ? ' <small>보간</small>' : ""));
      return '<tr' + (m.key.indexOf("mom") === 0 ? ' class="is-key"' : '') + '><th>' + esc(m.label) + '</th>' +
        '<td>' + m.momAge + ' / ' + m.childAge + '</td>' +
        '<td class="num">' + won(b.cum) + ' <small>(' + multTxt(b.multiple) + ')</small></td>' +
        '<td class="num">' + won(t.cumKRW) + ' <small>(' + multTxt(t.multiple) + ')</small></td>' +
        '<td class="num">' + (t.zero ? "—" : usd(t.bUSD) + tag) + '</td>' +
        '<td class="num"><b>' + (t.zero ? "—" : usd(t.totalUSD)) + '</b>' + tag + '</td>' +
        '<td class="num"><b>' + signedWon(diff) + '</b></td></tr>';
    }).join("");

    const kpis = [
      { k: "2대연금 연금연액 (연)", b: won(ibk.annual), s: ibkAnnualSrc + " · 자녀 " + ibk.startAge + "세 개시", cls: " tgr-kpi--accent" },
      { k: "2대연금 총 납입원금", b: won(ibk.principal), s: comma(ibk.monthly) + "원 × " + ibk.payYears + "년", cls: "" },
      { k: "글로벌유배당 만기 (" + g.scenario + "%)", b: fmtUsdFull(g.maturityUSD), s: won(g.maturityKRW) + " · 전환 " + g.units + "개", cls: "" },
      { k: "글로벌유배당 개시 연 수령액", b: usd(g.initialAnnualUSD), s: won(g.initialAnnualKRW) + " · 자녀 " + g.startAge + "세 (" + gModeTxt + ")", cls: "" }
    ].map((x) => '<div class="tgr-kpi' + x.cls + '"><span>' + x.k + '</span><b>' + esc(x.b) + '</b><small>' + esc(x.s) + '</small></div>').join("");

    const notes = [
      "2대연금은 <b>국내 변액연금(30세 개시 가능 상품 기준)</b> 요율식(2026년 11월 기준)으로 산출한 <b>상담용 추정치</b>입니다. <b>KDB생명, iM라이프는 30세에 연금 시작이 불가능합니다</b> — 30세 개시가 가능한 국내 변액연금 상품 기준으로 비교했습니다. 실제 가입 금액은 보험사 가입설계서·약관으로 확정해야 합니다.",
      "2대연금 누적 수령액 = 연금개시나이 연도부터 매년 연금연액(개시나이 포함). 납입원금 대비 배수 = 누적 ÷ 총 납입원금, 수익률 = (배수 − 1) × 100.",
      "글로벌유배당저축플랜 만기(140% 최저보증 / 180·200·220% 만기 후 예상)는 15년(180개월) 납입 원금 기준 시나리오이며 180% 이상은 <b>보증이 아닌 예상치</b>입니다. 전환 개수 = 만기 금액 ÷ " + fmtUsdFull(g.unitUSD) + " 내림, 미전환 잔액 별도.",
      "글로벌유배당전환플랜(2년납)은 해외 유배당 보험 백데이터(2026년 4분기, 가입 40세·연 $50,000 × 2년납 = 총 $100,000 표의 1/5 환산) 기준입니다. 기준표(선납 적용/가입설계서/미선납)에 따라 1개 실납입액(" + usd(GLOBAL_PLAN.bases.prepaid.paidUSD / 5) + " / " + usd(GLOBAL_PLAN.bases.design.paidUSD / 5) + " / " + usd(GLOBAL_PLAN.bases.noprepaid.paidUSD / 5) + ")과 환급률이 달라지며, 이 리포트는 <b>" + esc(g.basis.short) + "</b> 기준입니다.",
      "전환은 15년 적립기간에 전환 개수를 균등 배분해 금액이 쌓이는 즉시 전환(전환 연차 = ⌈k × 15 ÷ N⌉)합니다. 블록별 경과년수 = (인출 개시 자녀 나이 − 전환 시 자녀 나이) 이하의 가장 큰 인출 구간(5·10·15·20·25년차)에 자동 매칭하며, 5년 미만은 5년차 도달까지 대기합니다.",
      "백데이터가 보험연도 80년차까지 제공되므로 80년차 초과 구간은 ① 연 인출액은 같은 금액으로 계속 수령, ② 해약환급금(B)은 80년차 말 잔액에서 매년 <b>복리 6.5%</b> 성장 후 연 인출액을 차감하는 것으로 연장하고 표에 <b>추정</b>으로 표시했습니다. 구간 사이 연도는 선형 보간했습니다. 실제 유배당 성과·환율·수수료·세금에 따라 달라집니다.",
      "“10년 늦게 인출 시 인출액은 2배로 증가”는 백데이터의 10년차 " + usd(2000) + " → 20년차 " + usd(4000) + "(1/5 환산)에서 <b>정확히 ×2.00</b>으로 확인됩니다(5→15년차 ×2.50, 15→25년차 ×1.60). 현재 설정(자녀 " + g.startAge + "세 → " + g.delayedStartAge + "세)은 " + usd(g.initialAnnualUSD) + " → " + usd(g.delayedAnnualUSD) + " (×" + (g.delayRatio || 0).toFixed(2) + ")입니다.",
      "계좌에 남아 있는 해지환급금은 원할 때 원하는 방식으로 자녀에게 상속 및 증여가 가능하며, 분할상속도 가능합니다. ※ 실제 세무·상속·증여 조건은 계약 구조 및 관련 세법에 따라 달라질 수 있습니다.",
      "원화 환산은 입력 환율 " + comma(common.fx) + "원/USD 고정입니다(환율 변동·환차손익, 사업비·위험보험료·세금·중도해지 손실 미반영). 이 리포트는 비교 상담용 참고자료이며 특정 상품의 가입 권유나 수익 보장을 의미하지 않습니다."
    ].map((t) => "<li>" + t + "</li>").join("");

    return '' +
      '<div class="tgr-screen-head"><span>📄 A4 리포트 미리보기</span><small>아래 시트가 그대로 A4(1~2장)로 인쇄 · PDF 저장돼요</small></div>' +
      '<header class="tgr-head">' +
        '<div class="tgr-brandline"><span class="tgr-logo">든든한 금융파트너스</span><span class="tgr-tag">2대연금 vs 글로벌유배당 비교 리포트</span></div>' +
        '<h2 class="tgr-title">2대연금(국내 변액연금) vs 글로벌유배당저축플랜</h2>' +
        '<p class="tgr-sub">엄마(계약자)가 납입하고 자녀(피보험자)가 연금을 받는 2대연금과, 글로벌유배당저축플랜 15년 적립 후 $20,000 단위 글로벌유배당전환플랜(2년납) 전환·인출을 같은 시점으로 비교한 상담용 자료 · 2대연금은 연금저축 아님</p>' +
      '</header>' +
      '<div class="tgr-meta"><span>작성일 <b>' + esc(today) + '</b></span><span>공통 조건 <b>엄마 ' + common.momAge + '세 · 자녀 ' + common.childAge + '세 · 환율 ' + comma(common.fx) + '원/USD</b></span></div>' +

      '<section class="tgr-sec">' +
        '<h3>1. 비교 조건 요약</h3>' +
        '<div class="tgr-kpis">' + kpis + '</div>' +
        '<table class="tgr-grid-table cmp-grid-table" style="margin-top:7px"><tbody>' +
          '<tr><th>공통</th><td>엄마 ' + common.momAge + '세 · 자녀 ' + common.childAge + '세 (차이 ' + common.gap + '세)</td><th>적용 환율</th><td>' + comma(common.fx) + '원/USD</td></tr>' +
          '<tr><th>2대연금 상품</th><td>국내 변액연금(30세 개시 가능 상품 기준) · 연금저축 아님</td><th>납입 · 성별</th><td>월 ' + comma(ibk.monthly) + '원 × ' + ibk.payYears + '년 = ' + won(ibk.principal) + ' · 자녀 ' + ibk.gender + '</td></tr>' +
          '<tr><th>2대연금 개시</th><td>자녀 ' + ibk.startAge + '세 (엄마 ' + ibk.startMomAge + '세)</td><th>연금연액 (연)</th><td>' + won(ibk.annual) + ' (' + ibkAnnualSrc + ')</td></tr>' +
          '<tr><th>30세 개시 안내</th><td colspan="3"><b>KDB생명, iM라이프는 30세에 연금 시작이 불가능합니다.</b> → 30세 개시가 가능한 국내 변액연금 상품 기준으로 비교했습니다.</td></tr>' +
          '<tr><th>글로벌유배당저축플랜</th><td>월 ' + fmtUsdFull(g.monthly) + ' (' + won(g.monthly * common.fx) + ') × 15년 = ' + fmtUsdFull(g.principalUSD) + ' (' + won(g.principalKRW) + ')</td><th>만기 시나리오</th><td>' + g.scenario + '% → ' + fmtUsdFull(g.maturityUSD) + ' (' + won(g.maturityKRW) + ')</td></tr>' +
          '<tr><th>글로벌유배당전환플랜</th><td>' + esc(basisTxt) + ' · 1개 실납입액 ' + usd(g.paidPerUnit) + '</td><th>전환 · 매칭</th><td>' + fmtUsdFull(g.unitUSD) + '당 1개 → ' + g.units + '개 (' + esc(scheduleText(common, g)) + ') · ' + esc(gMatchTxt) + '</td></tr>' +
        '</tbody></table>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>2. 글로벌유배당저축플랜 15년 만기 금액 &amp; $20,000 전환 개수</h3>' +
        '<div class="tgr-table-wrap"><table class="tgr-table cmp-rpt-table">' +
          '<thead><tr><th>만기 시나리오</th><th>만기 금액 (USD)</th><th>원화 (' + comma(common.fx) + '원/USD)</th><th>전환 개수</th><th>미전환 잔액</th></tr></thead>' +
          '<tbody>' + matRows + '</tbody>' +
        '</table></div>' +
        '<p class="tgr-footnote">★ 현재 선택한 시나리오. 전환 1개 = ' + fmtUsdFull(g.unitUSD) + ' (약 ' + compactWon(g.unitKRW) + '원). 전환 개수 = 만기 금액 ÷ ' + fmtUsdFull(g.unitUSD) + ' 내림. 전환된 블록은 금액이 쌓이는 $20,000 단위 시점마다 즉시 전환됩니다.</p>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>3. 전환 블록별 매칭 상세 — 경과년수 자동 매칭 · ' + esc(g.basis.short) + '</h3>' +
        '<div class="tgr-table-wrap"><table class="tgr-table cmp-rpt-table cmp-rpt-blocks">' +
          '<thead><tr><th>전환 블록</th><th>전환 시 자녀</th><th>인출 개시 자녀</th><th>경과년수</th><th>매칭 구간</th><th>연 인출액 (1개)</th><th>잔여 해약환급금(B) · A+B(개시 시점)</th></tr></thead>' +
          '<tbody>' + blockRows + '</tbody>' +
        '</table></div>' +
        '<p class="tgr-footnote">경과년수 = 인출 개시 자녀 나이 − 전환 시 자녀 나이. 경과년수 이하의 가장 큰 백데이터 인출 구간(5·10·15·20·25년차)에 자동 매칭. 전환 1개 실납입액 ' + usd(g.paidPerUnit) + ' 기준 환급률 = (A+B) ÷ 실납입액. ' + (g.waiting > 0 ? "경과년수가 구간보다 짧은 " + g.waiting + "개 블록은 구간 도달까지 대기 후 개시합니다. " : "") + '</p>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>4. 5대 시점 비교 — 2대연금 vs 글로벌유배당 누적 인출 &amp; 잔여 해약환급금</h3>' +
        '<div class="tgr-table-wrap"><table class="tgr-table cmp-rpt-table cmp-rpt-ms">' +
          '<thead><tr><th>시점</th><th>엄마 / 자녀</th><th>2대연금 누적 (배수)</th><th>글로벌유배당 누적 인출 A (배수)</th><th>잔여 해약환급금 B</th><th>총 가치 A+B</th><th>차이 (글로벌−2대연금)</th></tr></thead>' +
          '<tbody>' + cmpRows + '</tbody>' +
        '</table></div>' +
        '<p class="tgr-footnote">2대연금 = 연금연액 ' + won(ibk.annual) + ' × 수령 기간. 글로벌유배당 = 블록별 연 인출액 × 수령 년수 합(백데이터 1/5 환산, 80년차 초과는 추정). 차이는 누적 인출 기준. 배수 = 누적 ÷ 각 납입원금(2대연금 ' + won(ibk.principal) + ' · 글로벌 ' + won(g.principalKRW) + ').</p>' +
        '<div class="cmp-rpt-inherit"><b>“계좌에 남아 있는 해지환급금은 원할 때 원하는 방식으로 자녀에게 상속 및 증여가 가능하며, 분할상속도 가능합니다.”</b><small>※ 실제 세무·상속·증여 조건은 계약 구조 및 관련 세법에 따라 달라질 수 있습니다.</small></div>' +
      '</section>' +

      '<section class="tgr-sec tgr-chart-sec">' +
        '<h3>5. 계좌 잔고 추이 — 국내 2대연금은 줄고, 글로벌유배당은 늘고</h3>' +
        '<div class="tgr-chart tgr-chart--bal">' + balanceChartSvg(common, ibk, g, PAL_REPORT, { w: 760, h: 300 }) + '</div>' +
        '<div class="tg-legend cmp-bal-legend cmp-bal-legend--report">' + balanceLegendHtml(false) + '</div>' +
        '<p class="tgr-footnote">국내 연금기준액 기준 · 예시 잔고 소진 추이 — 국내 잔고 = 연금기준액 − 누적 수령액(0 미만은 0, 소진 후에도 평생보증 연금은 계속 지급) · 글로벌유배당 잔고 = 전환 블록별 잔여 해약환급금(B, 1/5 환산) 합계 · 보험연도 80년차 초과 구간(점선)은 복리 6.5% 가정(연 인출 차감 후 계속 성장 추정) · 가로축은 자녀 100세까지(이후는 추정 잔고: 자녀 120세 ' + eokTxt(globalBalanceAt(g, common.fx, 120), 1) + '원 · 자녀 140세 ' + eokTxt(globalBalanceAt(g, common.fx, 140), 1) + '원).</p>' +
      '</section>' +

      '<section class="tgr-sec tgr-chart-sec">' +
        '<h3>6. 누적 수령액 라이프사이클 그래프</h3>' +
        '<div class="tgr-chart">' + chartSvg(common, ibk, g, PAL_REPORT, { w: 720, h: 330 }) + '</div>' +
        '<p class="tgr-footnote">가로축 = 자녀 나이(괄호 = 엄마 나이) · 세로축 = 누적 수령액(원) · 점선 = 엄마 100·110세 / 자녀 100·120·140세. 글로벌유배당 곡선은 백데이터(1/5 환산) 기반 누적 인출액이며 80년차 초과 구간은 추정입니다.</p>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>7. 글로벌유배당전환플랜 인출 플랜 &amp; 늦게 인출 시</h3>' +
        '<div class="cmp-rpt-callout">' + delayedHtml(g) + '</div>' +
        '<p class="tgr-footnote">표는 백데이터의 5개 인출 구간(5·10·15·20·25년차 말부터)을 1/5 환산한 연 인출액입니다. 80년차 초과 구간은 같은 연 인출액을 계속 수령하고 해약환급금(B)은 매년 복리 6.5% 성장 후 연 인출액을 차감한 추정입니다.</p>' +
      '</section>' +

      '<section class="tgr-sec tgr-notes">' +
        '<h3>8. 유의사항</h3>' +
        '<ul>' + notes + '</ul>' +
      '</section>' +

      '<footer class="tgr-foot">' +
        '<div class="tgr-kakao">' +
          '<img class="tgr-qr" src="assets/kakao-channel-qr.png" alt="카카오톡 채널 든든한 금융파트너스 QR 코드" width="92" height="92">' +
          '<div class="tgr-kakao-txt">' +
            '<span>카카오톡 채널</span>' +
            '<b>든든한 금융파트너스</b>' +
            '<a class="tgr-link" href="' + KAKAO_URL + '">' + KAKAO_URL + '</a>' +
            '<small>QR 스캔 또는 링크로 채널을 추가하고 1:1 상담하세요</small>' +
          '</div>' +
        '</div>' +
        '<p class="tgr-sign">든든한 금융파트너스 · 2대연금 vs 글로벌유배당 비교 리포트</p>' +
      '</footer>';
  }

  /* ── ✨ 고객용 리포트 (중간형 · A4 2장) ───────────────────────────── */
  function simpleReportHtml(common, ibk, g) {
    const today = ymd(new Date());
    const zeroAge = domesticZeroAge(ibk);
    const zAge = zeroAge == null ? null : Math.round(zeroAge);
    const ms = {};
    g.milestones.forEach((m) => { ms[m.key] = m; });
    const ims = {};
    ibk.ms.forEach((m) => { ims[m.key] = m; });
    const domLeft = (k) => {
      const b = ims[k];
      return Math.max(0, (ibk.pensionBase || 0) - (b ? b.cum : 0));
    };
    const domRecv = (k) => (ims[k] ? ims[k].cum : 0);

    /* ── 시점별 비교표 (5개 시점) ── */
    const tableKeys = ["mom100", "mom110", "child100", "child120", "child140"];
    const rows = tableKeys.map((k) => {
      const m = ms[k];
      if (!m) return "";
      if (m.beforeBirth) {
        return '<tr><td class="tgs-when"><b>' + esc(m.label) + '</b><small>' + esc(agePair(m)) + '</small></td><td colspan="4" class="tgs-empty">자녀 출생 전</td></tr>';
      }
      const zero = m.zero || (m.years <= 0);
      const est = !zero && m.ext ? ' <small class="tgs-est">추정</small>' : '';
      return '<tr' + (k === "child100" ? ' class="tgs-key"' : '') + '>' +
        '<td class="tgs-when"><b>' + esc(m.label) + '</b><small>엄마 ' + m.momAge + '세 · 자녀 ' + m.childAge + '세</small></td>' +
        '<td class="tgs-num tgs-dom" data-label="2대연금 누적액">' + (zero ? (domRecv(k) > 0 ? wonDetail(domRecv(k)) : "—") : wonDetail(domRecv(k))) + '</td>' +
        '<td class="tgs-num tgs-dom" data-label="2대연금 계좌잔고">' + wonDetail(domLeft(k)) + '</td>' +
        '<td class="tgs-num tgs-glob" data-label="글로벌유배당 연금누적액">' + (zero ? "—" : wonDetail(m.cumKRW) + '<small class="tgs-usd">' + usd(m.cumUSD) + '</small>') + '</td>' +
        '<td class="tgs-num tgs-glob" data-label="자산가치(계좌잔고)">' + (zero ? "—" : '<b>' + wonDetail(m.bKRW) + '</b>' + est + '<small class="tgs-usd">' + usd(m.bUSD) + '</small>') + '</td>' +
        '</tr>';
    }).join("");

    /* ── 전환 블록 요약 strip ── */
    const blkLimit = 4;
    const blkRows = g.blocks.slice(0, blkLimit).map((b, i) => {
      const amtUSD = b.annualUnit * b.count;
      return '<div class="tgs-conv-row">' +
        '<span class="tgs-conv-blk"><b>' + (i + 1) + '번 블록</b><small>$20,000' + (b.count > 1 ? ' × ' + b.count + '개' : '') + '</small></span>' +
        '<span class="tgs-conv-mid"><b>' + b.year + '년차 전환</b> (자녀 ' + b.convAge + '세)<small>경과 ' + b.elapsed + '년 → ' + b.tierStart + '년차 구간 매칭</small></span>' +
        '<span class="tgs-conv-amt"><b>연 ' + esc(usd(amtUSD)) + '</b><small>' + esc(wonDetail(amtUSD * common.fx)) + ' · 자녀 ' + b.withdrawStartAge + '세부터</small></span>' +
        '</div>';
    }).join("");
    const blkMore = g.blocks.length > blkLimit ? '<p class="tgs-mini">외 ' + (g.blocks.length - blkLimit) + '개 블록 더 — 전체 블록은 화면의 전환 블록별 상세 참고</p>' : "";
    const convStrip = g.units > 0
      ? '<section class="tgs-conv">' +
          '<h3 class="tgs-h3">🔁 $20,000 전환 블록 ' + g.units + '개 — 이렇게 매년 연금으로 바뀌어요</h3>' +
          '<div class="tgs-conv-list">' + blkRows + '</div>' + blkMore +
          '<p class="tgs-conv-total">합계 <b>연 ' + esc(usd(g.initialAnnualUSD)) + ' (' + esc(wonDetail(g.initialAnnualKRW)) + ')</b> · 자녀 ' + g.startAge + '세부터 매년 평생 수령</p>' +
        '</section>'
      : '';

    const t10 = tierByStart(10), t20 = tierByStart(20);
    const a10 = t10 ? wonDetail(t10.annual / GLOBAL_PLAN.divisor * common.fx) : "—";
    const a20 = t20 ? wonDetail(t20.annual / GLOBAL_PLAN.divisor * common.fx) : "—";

    const domMonthly = wonDetail(ibk.monthly);
    const domTotal = wonDetail(ibk.principal);
    const globMonthlyKrw = wonDetail(g.monthly * common.fx);
    const globTotalKrw = wonDetail(g.principalKRW);
    const globMonthlyUsd = fmtUsdFull(g.monthly);
    const globTotalUsd = fmtUsdFull(g.principalUSD);
    const domAnnual = wonDetail(ibk.annual);
    const globAnnual = wonDetail(g.initialAnnualKRW);
    const globAnnualUsd = fmtUsdFull(g.initialAnnualUSD);
    const annualRatio = (ibk.annual > 0 && g.initialAnnualKRW > 0) ? (g.initialAnnualKRW / ibk.annual) : 0;
    const gMeta = globalBalanceMeta(g);
    const gStartBal = gMeta.firstConv == null ? 0 : globalBalanceAt(g, common.fx, gMeta.firstConv);
    const gChild100Bal = (ms.child100 && !ms.child100.zero) ? ms.child100.bKRW : 0;
    const domYears = ibk.payYears || 15;
    const sameStart = ibk.startAge === g.startAge;
    const startLine = sameStart
      ? "자녀 <b>" + ibk.startAge + "세</b>부터 평생 매년 받아요"
      : "국내 <b>자녀 " + ibk.startAge + "세</b> · 글로벌 <b>자녀 " + g.startAge + "세</b>부터";
    const b120 = globalBalanceAt(g, common.fx, 120), b140 = globalBalanceAt(g, common.fx, 140);

    return '' +
      '<div class="tgr-screen-head"><span>✨ 고객용 리포트 미리보기 (중간형 · A4 2장)</span><small>아래 시트가 그대로 A4 2장으로 인쇄 · PDF 저장돼요</small></div>' +
      '<header class="tgs-head">' +
        '<div class="tgs-brand"><span>든든한 금융파트너스</span><em>고객용 비교 리포트</em></div>' +
        '<h2 class="tgs-title">같은 돈으로 준비하는 우리 아이 평생 연금</h2>' +
        '<p class="tgs-sub"><span>엄마 <b>' + common.momAge + '세</b> · 자녀 <b>' + common.childAge + '세</b> 기준 비교 리포트</span><span class="tgs-date">' + esc(today) + '</span></p>' +
      '</header>' +

      '<section class="tgs-cards">' +
        '<div class="tgs-card">' +
          '<div class="tgs-card-h"><span class="tgs-ico">💰</span>매월·총 납입액</div>' +
          '<p class="tgs-line"><i class="tgs-dot tgs-dot--dom"></i><span>국내 <b>월 ' + esc(domMonthly) + '</b> × ' + domYears + '년 = 총 <b>' + esc(domTotal) + '</b></span></p>' +
          '<p class="tgs-line"><i class="tgs-dot tgs-dot--glob"></i><span>글로벌 <b>월 ' + esc(globMonthlyUsd) + '</b> (' + esc(globMonthlyKrw) + ') × 15년 = 총 <b>' + esc(globTotalUsd) + '</b> (' + esc(globTotalKrw) + ')</span></p>' +
        '</div>' +
        '<div class="tgs-card">' +
          '<div class="tgs-card-h"><span class="tgs-ico">📅</span>개시 시점 연 수령액</div>' +
          '<p class="tgs-line"><span>' + startLine + '</span></p>' +
          '<p class="tgs-line"><i class="tgs-dot tgs-dot--dom"></i><span>국내 <b>연 ' + esc(domAnnual) + '</b></span></p>' +
          '<p class="tgs-line"><i class="tgs-dot tgs-dot--glob"></i><span>글로벌 <b>연 ' + esc(globAnnual) + '</b> (' + esc(globAnnualUsd) + ')</span></p>' +
          (annualRatio > 0 ? '<p class="tgs-mini">같은 나이에 시작해도 글로벌이 약 ' + esc((Math.round(annualRatio * 10) / 10).toLocaleString("ko-KR")) + '배 많이 받아요</p>' : '') +
        '</div>' +
        '<div class="tgs-card">' +
          '<div class="tgs-card-h"><span class="tgs-ico">🏦</span>계좌 잔고 흐름</div>' +
          '<p class="tgs-line"><i class="tgs-dot tgs-dot--dom"></i><span>국내 <b>' + esc(wonDetail(ibk.pensionBase)) + '</b> → ' + (zAge != null ? '자녀 <b>' + zAge + '세</b> <b>0원</b> (이후에도 평생 지급)' : '계속 감소') + '</span></p>' +
          '<p class="tgs-line"><i class="tgs-dot tgs-dot--glob"></i><span>글로벌 ' + (gStartBal > 0 ? '자녀 ' + gMeta.firstConv + '세 <b>' + esc(wonDetail(gStartBal)) + '</b> → ' : '') + '자녀 100세 <b>' + esc(wonDetail(gChild100Bal)) + '</b> (계속 증가)</span></p>' +
          '<p class="tgs-mini">80년차 이후는 복리 6.5% 가정(연 인출 차감 후 계속 성장 추정)</p>' +
        '</div>' +
      '</section>' +

      '<section class="tgs-table-sec">' +
        '<h3 class="tgs-h3">📊 시점별 비교 — 받은 연금과 남은 잔고</h3>' +
        '<table class="tgs-table" aria-label="시점별 2대연금·글로벌유배당 비교">' +
          '<thead><tr><th>시점</th><th>2대연금 누적액</th><th>2대연금 계좌잔고</th><th>글로벌유배당 연금누적액</th><th>자산가치(계좌잔고)</th></tr></thead>' +
          '<tbody>' + rows + '</tbody>' +
        '</table>' +
        '<p class="tgs-mini tgs-table-note">※ 국내 2대연금 계좌잔고는 맡겨둔 돈을 다 받으면 0원이 되고, 그 뒤에도 평생보증으로 연금을 계속 받아요. 글로벌유배당 자산가치(계좌잔고)는 80년차 이후 복리 6.5% 가정으로 추정한 참고 수치예요.</p>' +
      '</section>' +

      convStrip +

      '<div class="tgs-page2">' +
        '<p class="tgs-pb-note">— 여기부터 2페이지 —</p>' +
        '<section class="tgs-chart-sec">' +
          '<h3 class="tgs-h3">🏦 계좌 잔고 추이 — 국내는 줄고, 글로벌은 계속 우상향</h3>' +
          '<div class="tg-legend cmp-bal-legend tgs-legend">' + balanceLegendHtml(true) + '</div>' +
          '<div class="tgs-chart">' + balanceChartSvg(common, ibk, g, PAL_REPORT, { w: 760, h: 350, simple: true }) + '</div>' +
          '<p class="tgs-chart-note">국내는 쓰면 줄어서 <b>0원</b>이 되지만(0원이 된 뒤에도 연금은 평생 계속), 글로벌유배당은 받고도 잔고가 계속 늘어나요. 80년차 이후는 복리 6.5% 가정(연 인출 차감 후 계속 성장 추정) — 자녀 120세 ' + esc(eokTxt(b120, 1)) + '원 · 자녀 140세 ' + esc(eokTxt(b140, 1)) + '원.</p>' +
        '</section>' +
        '<section class="tgs-chart-sec">' +
          '<h3 class="tgs-h3">📈 누적 연금 수령액 비교 — 지금까지 받은 돈을 모두 더하면</h3>' +
          '<div class="tgs-chart">' + chartSvg(common, ibk, g, PAL_REPORT, { w: 760, h: 330 }) + '</div>' +
          '<div class="tg-legend tgs-legend">' + legendHtml() + '</div>' +
          '<p class="tgs-chart-note">가로축 = 자녀 나이(괄호 = 엄마 나이) · 세로축 = 누적 수령액 · 점선 = 엄마 100·110세 / 자녀 100·120·140세. 글로벌유배당은 받은 돈을 모두 합한 금액이 5개 시점 모두 2대연금보다 커요.</p>' +
        '</section>' +
        '<section class="tgs-highlights">' +
          '<div class="tgs-hl tgs-hl--gold"><b>⏱️ 10년 늦게 시작하면, 매년 받는 돈이 2배로 커져요!</b><span>글로벌유배당 인출: 10년차 연 ' + esc(a10) + ' → 20년차 연 ' + esc(a20) + ' (실제 백데이터 기준 · 10년차 $10,000 → 20년차 $20,000의 1/5 환산)</span></div>' +
          '<div class="tgs-hl tgs-hl--green"><b>🎁 남아 있는 해지환급금은 원할 때 원하는 방식으로 자녀에게 상속 및 증여가 가능하며, 분할상속도 가능합니다.</b><span>※ 실제 세무·상속·증여 조건은 계약 구조 및 관련 세법에 따라 달라질 수 있습니다.</span></div>' +
        '</section>' +
        '<footer class="tgs-foot">' +
          '<div class="tgs-kakao">' +
            '<img class="tgs-qr" src="assets/kakao-channel-qr.png" alt="카카오톡 채널 든든한 금융파트너스 QR 코드" width="72" height="72">' +
            '<div class="tgs-kakao-txt"><span>카카오톡 채널</span><b>든든한 금융파트너스</b><a href="' + KAKAO_URL + '">' + KAKAO_URL + '</a><small>궁금하신 점은 QR 스캔 또는 링크로 편하게 문의하세요</small></div>' +
          '</div>' +
          '<div class="tgs-disc">' +
            '<p>KDB생명, iM라이프는 30세에 연금 시작이 불가능합니다.</p>' +
            '<p>※ 80년차 이후 자산가치는 복리 6.5% 가정으로 추정한 참고 수치이며, 환율·세법·계약 조건에 따라 달라질 수 있습니다.</p>' +
          '</div>' +
        '</footer>' +
      '</div>';
  }

  function renderReport(common, ibk, g) {
    const box = $("#compareReport");
    if (box) box.innerHTML = reportHtml(common, ibk, g);
    const simple = $("#compareReportSimple");
    if (simple) simple.innerHTML = simpleReportHtml(common, ibk, g);
  }

  /* ── 이벤트 ─────────────────────────────────────────────────── */
  function bind() {
    const panel = $("#calcPanelCompare");
    if (!panel) return;

    panel.addEventListener("input", (e) => {
      const id = e.target.id;
      if (id === "cmpMomAge") { state.momAge = clamp(Math.round(parseNum(e.target.value)), 0, 120); saveState(); render(); }
      else if (id === "cmpChildAge") { state.childAge = clamp(Math.round(parseNum(e.target.value)), 0, 120); saveState(); render(); }
      else if (id === "cmpFx") { state.fx = clamp(Math.round(parseNum(e.target.value)), 500, 5000); saveState(); render(); }
      else if (id === "cmpIbkMonthly") { state.ibkMonthly = clamp(Math.round(parseNum(e.target.value)), 0, 50000000); saveState(); render(); }
      else if (id === "cmpIbkStartAge") { state.ibkStartAge = clamp(Math.round(parseNum(e.target.value)), 30, 80); saveState(); render(); }
      else if (id === "cmpIbkAnnual") {
        if (String(e.target.value).trim() === "") state.ibkAnnualOverride = null;
        else state.ibkAnnualOverride = Math.max(0, Math.round(parseNum(e.target.value)));
        saveState(); render();
      } else if (id === "cmpItaMonthly") {
        const raw = Math.round(parseNum(e.target.value));
        state.gMonthly = raw > 0 ? clamp(raw, 200, 50000) : 200;
        saveState(); render();
      } else if (id === "cmpItaUnits") {
        if (String(e.target.value).trim() === "") state.gUnitsOverride = null;
        else state.gUnitsOverride = clamp(Math.floor(parseNum(e.target.value)), 0, 500);
        saveState(); render();
      } else if (id === "cmpItaStartAge") { state.gStartAge = clamp(Math.round(parseNum(e.target.value)), 0, 120); saveState(); render(); }
      else if (id === "cmpManualStart") { state.gManualStart = clamp(Math.round(parseNum(e.target.value)), 1, 80); saveState(); render(); }
      else if (id === "cmpManualAnnual") { state.gManualAnnual = clamp(Math.round(parseNum(e.target.value)), 0, 100000); saveState(); render(); }
    });

    panel.addEventListener("change", (e) => {
      if (e.target.id === "cmpMatchMode") {
        const v = e.target.value;
        state.gMatch = MATCH_MODES.indexOf(v) >= 0 ? v : "auto";
        saveState(); render();
      }
    });

    panel.addEventListener("click", (e) => {
      const pay = e.target.closest("#cmpIbkPay [data-pay]");
      if (pay) { state.ibkPayYears = Number(pay.dataset.pay) || 15; saveState(); render(); return; }
      const gen = e.target.closest("#cmpIbkGender [data-gender]");
      if (gen) { state.ibkGender = gen.dataset.gender === "여" ? "여" : "남"; saveState(); render(); return; }
      if (e.target.closest("#cmpIbkAnnualReset")) { state.ibkAnnualOverride = null; saveState(); render(); return; }
      if (e.target.closest("#cmpItaUnitsReset")) { state.gUnitsOverride = null; saveState(); render(); return; }
      const q = e.target.closest("#cmpItaQuick [data-glob-monthly]");
      if (q) { state.gMonthly = Number(q.dataset.globMonthly) || 200; saveState(); render(); return; }
      const sc = e.target.closest("#cmpItaScenario [data-scenario]");
      if (sc) { state.gScenario = Number(sc.dataset.scenario) || 180; saveState(); render(); return; }
      const bs = e.target.closest("#cmpGlobBasis [data-basis]");
      if (bs) { state.gBasis = GLOBAL_PLAN.bases[bs.dataset.basis] ? bs.dataset.basis : "prepaid"; saveState(); render(); return; }
      const md = e.target.closest("#cmpItaMode [data-itamode]");
      if (md) { state.gMode = md.dataset.itamode === "sequential" ? "sequential" : "together"; saveState(); render(); return; }
      const ct = e.target.closest("#cmpChartTabs [data-charttab]");
      if (ct) { chartTab = ct.dataset.charttab === "cum" ? "cum" : "balance"; render(); return; }
    });

    const printBtn = $("#cmpPrint");
    if (printBtn) {
      printBtn.addEventListener("click", () => {
        document.body.classList.remove("print-compare-simple");
        document.body.classList.add("print-compare");
        render();
        window.print();
      });
    }
    const printSimpleBtn = $("#cmpPrintSimple");
    if (printSimpleBtn) {
      printSimpleBtn.addEventListener("click", () => {
        document.body.classList.remove("print-compare");
        document.body.classList.add("print-compare-simple");
        render();
        window.print();
      });
    }
    window.addEventListener("afterprint", () => {
      document.body.classList.remove("print-compare");
      document.body.classList.remove("print-compare-simple");
    });

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { render(); }, 180);
    });
  }

  /* ── 바깥(app.js)에서 부르는 진입점 ─────────────────────────── */
  function init() {
    if (!$("#calcPanelCompare")) return;
    if (!initialized) { loadState(); initialized = true; }
    if (!bound) { bind(); bound = true; }
    render();
  }

  function snapshot() {
    const common = computeCommon();
    const ibk = computeIbk(common);
    ibk.ms = ibkMilestones(common, ibk);
    const g = computeGlobal(common);
    const zeroAge = domesticZeroAge(ibk);
    const bmeta = globalBalanceMeta(g);
    const balAt = {};
    common.milestones.forEach((m) => {
      if (m.beforeBirth) return;
      balAt[m.key] = {
        domestic: domesticBalanceAt(ibk, m.childAge),
        global: globalBalanceAt(g, common.fx, m.childAge)
      };
    });
    return {
      common: {
        momAge: common.momAge, childAge: common.childAge, fx: common.fx, gap: common.gap,
        milestones: common.milestones.map((m) => Object.assign({}, m))
      },
      ibk: {
        valid: ibk.valid, reasons: ibk.reasons.slice(), monthly: ibk.monthly, payYears: ibk.payYears,
        startAge: ibk.startAge, gender: ibk.gender, principal: ibk.principal, pensionBase: ibk.pensionBase,
        baseRate: ibk.baseRate, bonusPct: ibk.bonusPct, effRate: ibk.effRate, autoAnnual: ibk.autoAnnual,
        annual: ibk.annual, isOverride: ibk.isOverride, monthlyPay: ibk.monthlyPay,
        milestones: ibk.ms.map((m) => Object.assign({}, m))
      },
      chubb: {
        monthly: g.monthly, principalUSD: g.principalUSD, principalKRW: g.principalKRW,
        scenario: g.scenario, maturityUSD: g.maturityUSD, maturityKRW: g.maturityKRW,
        unitUSD: g.unitUSD, unitKRW: g.unitKRW, autoUnits: g.autoUnits, units: g.units, isUnitsOverride: g.isUnitsOverride,
        basisKey: g.basisKey, paidPerUnit: g.paidPerUnit, paidTotal: g.paidTotal,
        startAge: g.startAge, mode: g.mode, matchMode: g.matchMode, manualStart: g.manualStart, manualAnnual: g.manualAnnual,
        schedule: g.schedule.slice(), cohorts: g.cohorts.map((c) => Object.assign({}, c)),
        blocks: g.blocks.map((b) => ({
          year: b.year, count: b.count, convAge: b.convAge, targetStartAge: b.targetStartAge,
          elapsed: b.elapsed, tierStart: b.tierStart, wait: b.wait, withdrawStartAge: b.withdrawStartAge,
          annualUnit: b.annualUnit, bAtStart: b.bAtStart, totalAtStart: b.totalAtStart,
          pctAtStart: b.pctAtStart, bTag: b.bTag, manual: b.manual
        })),
        convertedUSD: g.convertedUSD, remainderUSD: g.remainderUSD, waiting: g.waiting,
        initialAnnualUSD: g.initialAnnualUSD, initialAnnualKRW: g.initialAnnualKRW,
        delayedStartAge: g.delayedStartAge, delayedAnnualUSD: g.delayedAnnualUSD, delayedAnnualKRW: g.delayedAnnualKRW,
        delayRatio: g.delayRatio,
        milestones: g.milestones.map((m) => Object.assign({}, m))
      },
      balance: {
        domesticBase: ibk.pensionBase,
        domesticAnnual: ibk.annual,
        zeroAge: zeroAge,
        zeroAgeRound: zeroAge == null ? null : Math.round(zeroAge),
        globalStartAge: bmeta.firstConv,
        globalSolidUntil: bmeta.solidUntil,
        globalEnd: globalBalanceAt(g, common.fx, 140),
        chartTab: chartTab,
        at: balAt
      }
    };
  }

  window.CmpVsIta = {
    init: init,
    render: render,
    refresh: function () { render(); }
  };
  window.__cmpVsIta = {
    state: function () { return Object.assign({}, state); },
    setState: function (patch) {
      Object.assign(state, patch || {});
      saveState(); render();
      return snapshot();
    },
    snapshot: snapshot,
    /* 검증용: 자녀 나이 구간별 국내·글로벌 잔고 시계열 */
    balanceSeries: function (from, to) {
      const common = computeCommon();
      const ibk = computeIbk(common);
      const g = computeGlobal(common);
      const out = [];
      for (let a = (from == null ? 0 : from); a <= (to == null ? 140 : to); a++) {
        out.push({ age: a, domestic: domesticBalanceAt(ibk, a), global: globalBalanceAt(g, common.fx, a) });
      }
      return out;
    },
    chartTab: function () { return chartTab; },
    setChartTab: function (tab) {
      chartTab = tab === "cum" ? "cum" : "balance";
      render();
      return chartTab;
    },
    reset: function () {
      state = Object.assign({}, DEFAULTS);
      chartTab = "balance";
      saveState(); render();
      return snapshot();
    }
  };
})();
