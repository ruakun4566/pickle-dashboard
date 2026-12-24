/* =========================================================
   ⚖️ 2대연금 vs ITA 비교 계산기 · A4 리포트
   · 2대연금: IBK 연금액 평생보증받는 변액연금보험2611 (연금저축 아님 · 변액연금보험·최저연금보증)
     요율·계산식은 js/twogen.js · work/pension-comparison-app/monthly.js 와 동일.
   · ITA: 15년(180개월) 적립 → 만기 140/180/200/220% → $20,000 단위 유배당 전환 → 인출 플랜
     (전환 5·10·15년차 배분, 복리 6.5% 가정, 인출률 10% 가정 — 모두 가정치·비보증 시뮬레이션)
   · 입력값은 이 기기 localStorage 에만 저장(공유 모드에서는 pickle-daily-share- 키로 분리).
   ========================================================= */
(function () {
  "use strict";

  /* ── IBK 요율 데이터 (js/twogen.js 와 동일 원본) ───────────────────── */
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

  const ITA_SCENARIOS = [140, 180, 200, 220];
  const KAKAO_URL = "http://pf.kakao.com/_QZdWX";
  const STORE_KEY = "pickle-daily-2gen-vs-ita-v1";
  const SHARE_PREFIX = "pickle-daily-share-";

  const DEFAULTS = {
    momAge: 42,
    childAge: 0,
    fx: 1500,
    /* 2대연금 (IBK) */
    ibkMonthly: 300000,
    ibkPayYears: 15,
    ibkGender: "남",
    ibkStartAge: 30,
    ibkAnnualOverride: null,
    /* ITA */
    itaMonthly: 200,
    itaScenario: 180,
    itaUnit: 20000,
    itaUnitsOverride: null,
    itaGrowth: 6.5,
    itaWithdrawRate: 10,
    itaStartAge: 30,
    itaMode: "together"
  };

  let state = Object.assign({}, DEFAULTS);
  let initialized = false;
  let bound = false;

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
  function loadState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(storageKey()) || "null"); } catch (e) { saved = null; }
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
    s.itaMonthly = Math.max(200, Math.round(parseNum(s.itaMonthly) / 100) * 100 || 200);
    s.itaScenario = ITA_SCENARIOS.indexOf(Number(s.itaScenario)) >= 0 ? Number(s.itaScenario) : 180;
    s.itaUnit = clamp(Math.round(parseNum(s.itaUnit)), 1000, 500000);
    s.itaUnitsOverride = (s.itaUnitsOverride != null && isFinite(Number(s.itaUnitsOverride)) && Number(s.itaUnitsOverride) >= 0)
      ? Math.min(500, Math.floor(Number(s.itaUnitsOverride))) : null;
    s.itaGrowth = clamp(parseNum(s.itaGrowth), 0, 30);
    s.itaWithdrawRate = clamp(parseNum(s.itaWithdrawRate), 0, 100);
    s.itaStartAge = clamp(Math.round(parseNum(s.itaStartAge)), 0, 120);
    s.itaMode = s.itaMode === "sequential" ? "sequential" : "together";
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

  /* ── 2대연금 (IBK) 계산 — twogen.js calc() 와 동일 공식 ───────── */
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

  /* ── ITA 계산 ───────────────────────────────────────────────── */
  function computeIta(common) {
    const fx = common.fx;
    const monthly = Math.max(0, state.itaMonthly);
    const principalUSD = monthly * 180; // 15년 = 180개월 고정
    const principalKRW = principalUSD * fx;
    const scenario = ITA_SCENARIOS.indexOf(Number(state.itaScenario)) >= 0 ? Number(state.itaScenario) : 180;
    const maturityUSD = principalUSD * scenario / 100;
    const maturityKRW = maturityUSD * fx;
    const unitUSD = Math.max(1, state.itaUnit || 20000);
    const unitKRW = unitUSD * fx;
    const autoUnits = Math.max(0, Math.floor(maturityUSD / unitUSD + 1e-9));
    const override = (state.itaUnitsOverride != null && isFinite(state.itaUnitsOverride)) ? Math.floor(state.itaUnitsOverride) : null;
    const isUnitsOverride = override != null;
    const units = clamp(isUnitsOverride ? override : autoUnits, 0, 500);
    const growth = clamp(state.itaGrowth, 0, 30);
    const wRate = clamp(state.itaWithdrawRate, 0, 100);
    const startAge = clamp(Math.round(state.itaStartAge), 0, 120);
    const mode = state.itaMode === "sequential" ? "sequential" : "together";

    /* 전환 스케줄: 15년 적립기간에 전환 개수를 균등 배분 (200$·3개 → 5·10·15년차) */
    const schedule = [];
    for (let k = 1; k <= units; k++) schedule.push(Math.ceil(k * 15 / units - 1e-9));
    const gmap = {};
    schedule.forEach((y) => { gmap[y] = (gmap[y] || 0) + 1; });
    const groups = Object.keys(gmap).map(Number).sort((a, b) => a - b).map((y) => ({ year: y, age: common.childAge + y, count: gmap[y] }));

    const convertedUSD = units * unitUSD;
    const remainderUSD = maturityUSD - convertedUSD;
    const sustainRate = growth > 0 ? (growth / 100) / (1 + growth / 100) * 100 : 0; // 잔액 비감소 최대 인출률
    const decayFactor = (1 - wRate / 100) * (1 + growth / 100);

    const ita = {
      monthly, principalUSD, principalKRW, scenario, maturityUSD, maturityKRW,
      unitUSD, unitKRW, autoUnits, isUnitsOverride, units, growth, wRate, startAge, mode,
      schedule, groups, convertedUSD, remainderUSD,
      sustainRate, decayFactor
    };

    ita.payout = simulateIta(common, ita, 0);
    ita.payoutDelayed = simulateIta(common, ita, 10);
    ita.firstAge = startAge;
    ita.initialUSD = ita.payout[startAge] || 0;
    ita.initialKRW = ita.initialUSD * fx;
    ita.delayedAge = startAge + 10;
    ita.delayedUSD = ita.payoutDelayed[ita.delayedAge] || 0;
    ita.delayedKRW = ita.delayedUSD * fx;
    ita.delayRatio = ita.initialUSD > 0 ? ita.delayedUSD / ita.initialUSD : 0;

    ita.milestones = common.milestones.map((m) => {
      const ca = m.childAge;
      const years = (!m.beforeBirth && units > 0 && wRate > 0 && ca >= startAge) ? ca - startAge + 1 : 0;
      const cumUSD = m.beforeBirth ? 0 : cumAt(ita.payout, ca);
      const annUSD = m.beforeBirth ? 0 : (ita.payout[ca] || 0);
      return Object.assign({}, m, {
        years,
        annualUSD: annUSD, annualKRW: annUSD * fx,
        cumUSD, cumKRW: cumUSD * fx,
        multiple: principalUSD > 0 ? cumUSD / principalUSD : 0
      });
    });
    return ita;
  }

  function simulateIta(common, ita, startShift) {
    const payout = {};
    const g = ita.growth / 100, w = ita.wRate / 100;
    if (ita.units <= 0 || w <= 0) return payout;
    const maxAge = common.maxAge;
    const cohortIdx = {};
    ita.groups.forEach((gr, i) => { cohortIdx[gr.year] = i; });
    for (let k = 0; k < ita.schedule.length; k++) {
      const y = ita.schedule[k];
      const convAge = common.childAge + y;
      let sAge = ita.startAge + startShift;
      if (ita.mode === "sequential") sAge += 5 * (cohortIdx[y] || 0);
      if (sAge > maxAge) continue;
      let B = ita.unitUSD * Math.pow(1 + g, Math.max(0, sAge - convAge));
      for (let a = sAge; a <= maxAge; a++) {
        if (B <= 0.0001) break;
        const W = B * w;
        payout[a] = (payout[a] || 0) + W;
        B = (B - W) * (1 + g);
      }
    }
    return payout;
  }

  function cumAt(payout, age) {
    let s = 0;
    for (const k in payout) { if (Object.prototype.hasOwnProperty.call(payout, k) && Number(k) <= age) s += payout[k]; }
    return s;
  }
  function itaCumAt(ita, age) { return cumAt(ita.payout, age); }

  function itaScheduleText(common, ita) {
    if (ita.units <= 0) return "전환 0개 — 만기 금액이 전환 단위보다 작거나 전환 개수가 0이에요.";
    const gs = ita.groups;
    if (gs.length <= 5) {
      const allOne = gs.every((g) => g.count === 1);
      return gs.map((g) => g.year + "년차(자녀 " + g.age + "세)").join(" · ") + (allOne ? " 각 1개" : " (" + gs.map((g) => g.count + "개").join("·") + ")");
    }
    return gs[0].year + "~" + gs[gs.length - 1].year + "년차에 걸쳐 총 " + ita.units + "개 (1차 " + gs[0].year + "년차 → 마지막 " + gs[gs.length - 1].year + "년차)";
  }

  /* ── SVG 라이프사이클 그래프 ─────────────────────────────────── */
  const PAL_SCREEN = {
    bg: "none", text: "var(--ink-2)", muted: "var(--muted)", grid: "var(--line)",
    ibk: "#a4661f", ibkFill: "rgba(164,102,31,.10)",
    ita: "#3f7a9e", itaFill: "rgba(63,122,158,.10)",
    mark: "var(--line-strong)", ring: "#ffffff"
  };
  const PAL_REPORT = {
    bg: "#ffffff", text: "#3a332b", muted: "#7a7166", grid: "#e6e0d6",
    ibk: "#a4661f", ibkFill: "rgba(164,102,31,.09)",
    ita: "#3f7a9e", itaFill: "rgba(63,122,158,.09)",
    mark: "#cfc6b8", ring: "#ffffff"
  };

  function chartSvg(common, ibk, ita, pal, opts) {
    const W = (opts && opts.w) || 560, H = (opts && opts.h) || 340;
    const compact = Boolean(opts && opts.compact);
    const ml = compact ? 42 : 50, mr = 12, mt = 36, mb = compact ? 40 : 44;
    const xMin = Math.max(0, Math.min(common.childAge, 140));
    const xMax = 140;
    const plotW = W - ml - mr, plotH = H - mt - mb;
    const sx = (a) => ml + (Math.min(xMax, Math.max(xMin, a)) - xMin) / (xMax - xMin) * plotW;

    const ibkAt = (a) => (!ibk.valid && !ibk.isOverride) || a < ibk.startAge ? 0 : ibk.annual * (a - ibk.startAge + 1);
    const itaAt = (a) => itaCumAt(ita, a) * common.fx;
    const topVal = Math.max(ibkAt(xMax), itaAt(xMax), 1);
    const yMax = topVal * 1.08;
    const sy = (v) => mt + plotH - (Math.max(0, v) / yMax) * plotH;

    const out = [];
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2대연금과 ITA 누적 수령액 비교 그래프" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto">');
    out.push('<title>2대연금과 ITA 누적 수령액 비교 그래프</title>');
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

    /* ITA 곡선 */
    let itaLine = "", itaArea = "";
    let firstI = null;
    for (let a = xMin; a <= xMax; a++) {
      const v = itaAt(a);
      const px = sx(a).toFixed(1), py = sy(v).toFixed(1);
      if (firstI === null) firstI = { x: px, y: py };
      itaLine += (itaLine ? " L " : "M ") + px + " " + py;
    }
    const y0 = sy(0).toFixed(1);
    itaArea = "M " + sx(xMin).toFixed(1) + " " + y0 + " L " + itaLine.slice(1) + " L " + sx(xMax).toFixed(1) + " " + y0 + " Z";
    out.push('<path d="' + itaArea + '" fill="' + pal.itaFill + '"/>');
    out.push('<path d="' + itaLine + '" fill="none" stroke="' + pal.ita + '" stroke-width="' + (compact ? 2.2 : 2.6) + '" stroke-linejoin="round" stroke-linecap="round"/>');

    /* IBK 곡선 */
    const xSt = sx(ibk.startAge);
    let ibkLine = "M " + sx(xMin).toFixed(1) + " " + y0 + " L " + xSt.toFixed(1) + " " + y0 + " L " + xSt.toFixed(1) + " " + sy(ibk.annual).toFixed(1) + " L " + sx(xMax).toFixed(1) + " " + sy(ibkAt(xMax)).toFixed(1);
    let ibkArea = ibkLine + " L " + sx(xMax).toFixed(1) + " " + y0 + " L " + sx(xMin).toFixed(1) + " " + y0 + " Z";
    out.push('<path d="' + ibkArea + '" fill="' + pal.ibkFill + '"/>');
    out.push('<path d="' + ibkLine + '" fill="none" stroke="' + pal.ibk + '" stroke-width="' + (compact ? 2.2 : 2.6) + '" stroke-linejoin="round" stroke-linecap="round"/>');

    /* 마일스톤 점 (두 곡선) */
    common.milestones.forEach((m) => {
      if (m.beforeBirth || m.childAge < xMin || m.childAge > xMax) return;
      const x = sx(m.childAge);
      const yi = sy(itaAt(m.childAge)), yb = sy(ibkAt(m.childAge));
      out.push('<circle cx="' + x.toFixed(1) + '" cy="' + yi.toFixed(1) + '" r="3.1" fill="' + pal.ita + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
      out.push('<circle cx="' + x.toFixed(1) + '" cy="' + yb.toFixed(1) + '" r="3.1" fill="' + pal.ibk + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
    });

    /* 끝값 라벨 */
    const endIta = itaAt(xMax), endIbk = ibkAt(xMax);
    const labelIbk = "2대연금 " + compactWon(endIbk) + "원", labelIta = "ITA " + compactWon(endIta) + "원";
    const yIta = sy(endIta), yIbk = sy(endIbk);
    const itaAbove = yIta <= yIbk;
    out.push('<text x="' + (W - mr) + '" y="' + (Math.max(mt + 10, yIta + (itaAbove ? 16 : -7))).toFixed(1) + '" text-anchor="end" font-size="' + (compact ? 9 : 10) + '" font-weight="800" fill="' + pal.ita + '">' + esc(labelIta) + '</text>');
    out.push('<text x="' + (W - mr) + '" y="' + (Math.max(mt + 10, yIbk + (itaAbove ? -6 : 16))).toFixed(1) + '" text-anchor="end" font-size="' + (compact ? 9 : 10) + '" font-weight="800" fill="' + pal.ibk + '">' + esc(labelIbk) + '</text>');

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
      '<span><i style="background:#a4661f"></i>2대연금(IBK) 누적 수령액</span>',
      '<span><i style="background:#3f7a9e"></i>ITA 누적 수령액 (복리 ' + esc(String(state.itaGrowth)) + '% 가정)</span>',
      '<span><i style="width:16px;height:0;border-radius:0;border-top:2px dashed #948a7d;background:none"></i>5대 비교 시점</span>'
    ].join("");
  }

  /* ── 화면 렌더 ──────────────────────────────────────────────── */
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

  function render() {
    const panel = $("#calcPanelCompare");
    if (!panel) return;
    const common = computeCommon();
    const ibk = computeIbk(common);
    ibk.ms = ibkMilestones(common, ibk);
    const ita = computeIta(common);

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
    renderItaPanel(common, ita);
    renderCompare(common, ibk, ita);
    renderReport(common, ibk, ita);
  }

  function renderIbkPanel(common, ibk) {
    setVal("#cmpIbkMonthly", state.ibkMonthly);
    setVal("#cmpIbkStartAge", state.ibkStartAge);
    $$("#cmpIbkPay [data-pay]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.pay) === Number(state.ibkPayYears)));
    $$("#cmpIbkGender [data-gender]").forEach((b) => b.classList.toggle("is-active", b.dataset.gender === state.ibkGender));

    const warn = $("#cmpIbkWarn");
    if (warn) {
      if (ibk.valid) { warn.hidden = true; warn.textContent = ""; }
      else { warn.hidden = false; warn.textContent = "IBK 자동 산출 불가 — " + ibk.reasons.join(" / ") + (ibk.isOverride ? " (수동 입력 연금연액으로 표시 중)" : ""); }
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
        note.innerHTML = "입력 조건을 충족하면 IBK 요율표로 연금연액을 자동 산출합니다. 직접 입력한 연금연액으로도 계산할 수 있어요.";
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

  function renderItaPanel(common, ita) {
    setVal("#cmpItaMonthly", state.itaMonthly);
    setVal("#cmpItaUnit", state.itaUnit);
    setVal("#cmpItaGrowth", state.itaGrowth);
    setVal("#cmpItaRate", state.itaWithdrawRate);
    setVal("#cmpItaStartAge", state.itaStartAge);
    $$("#cmpItaQuick [data-ita-monthly]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.itaMonthly) === Number(state.itaMonthly)));
    $$("#cmpItaScenario [data-scenario]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.scenario) === Number(state.itaScenario)));
    $$("#cmpItaMode [data-itamode]").forEach((b) => {
      const on = b.dataset.itamode === state.itaMode;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });

    const mkrw = $("#cmpItaMonthlyKrw");
    if (mkrw) mkrw.innerHTML = "월 <b>" + fmtUsdFull(ita.monthly) + "</b> = <b>" + won(ita.monthly * common.fx) + "</b> · 15년(180개월) 총 납입 <b>" + fmtUsdFull(ita.principalUSD) + "</b> (<b>" + won(ita.principalKRW) + "</b>)";
    const uktw = $("#cmpItaUnitKrw");
    if (uktw) uktw.textContent = "≈ " + won(ita.unitKRW) + " (환율 " + comma(common.fx) + "원 기준)";

    /* 만기 금액 표 */
    const mat = $("#cmpItaMaturity");
    if (mat) {
      const rows = ITA_SCENARIOS.map((p) => {
        const usd = ita.principalUSD * p / 100;
        const cnt = Math.floor(usd / ita.unitUSD + 1e-9);
        const on = p === ita.scenario;
        return '<tr' + (on ? ' class="is-selected"' : '') + ' data-scenario-row="' + p + '">' +
          '<td class="cmp-td-name" data-label="시나리오"><b>' + p + '%</b>' + (p === 140 ? '<small>최저보증</small>' : '<small>만기 후 예상</small>') + '</td>' +
          '<td class="num" data-label="만기 금액(USD)">' + fmtUsdFull(usd) + '</td>' +
          '<td class="num" data-label="원화">' + won(usd * common.fx) + '</td>' +
          '<td class="num" data-label="전환 가능 개수"><b>' + cnt + '개</b><small>잔여 ' + fmtUsdFull(Math.max(0, usd - cnt * ita.unitUSD)) + '</small></td>' +
          '</tr>';
      }).join("");
      mat.innerHTML = '<thead><tr><th>만기 시나리오</th><th>만기 금액 (USD)</th><th>원화</th><th>전환 가능 (' + fmtUsdFull(ita.unitUSD) + ' 단위)</th></tr></thead><tbody>' + rows + '</tbody>';
    }

    /* 전환 개수 입력 */
    setVal("#cmpItaUnits", ita.isUnitsOverride ? ita.units : ita.autoUnits);
    const ubadge = $("#cmpItaUnitsBadge");
    if (ubadge) {
      ubadge.textContent = ita.isUnitsOverride ? "수동 입력" : "자동 " + ita.autoUnits + "개";
      ubadge.classList.toggle("is-manual", ita.isUnitsOverride);
    }
    const ureset = $("#cmpItaUnitsReset");
    if (ureset) ureset.disabled = !ita.isUnitsOverride;

    const sched = $("#cmpItaSchedule");
    if (sched) {
      let txt = "전환 " + ita.units + "개 — " + itaScheduleText(common, ita);
      if (ita.units > 0) {
        txt += " · 전환금액 " + fmtUsdFull(ita.convertedUSD) + (ita.remainderUSD >= 0 ? " · 미전환 잔액 " + fmtUsdFull(ita.remainderUSD) : "");
      }
      if (ita.isUnitsOverride && ita.units > ita.autoUnits) {
        txt += " ⚠️ 자동 산출(" + ita.autoUnits + "개)보다 많아 만기 금액을 초과해요.";
      }
      sched.textContent = txt;
      sched.classList.toggle("is-warn", ita.isUnitsOverride && ita.units > ita.autoUnits);
    }

    /* 잔액 점검 */
    const bal = $("#cmpItaBalance");
    if (bal) {
      const w = ita.wRate, g = ita.growth, sus = ita.sustainRate;
      let html = "";
      if (w <= 0) {
        html += '<p>인출률이 0%라 인출액이 없습니다.</p>';
      } else if (w <= sus + 1e-9) {
        html += '<p class="cmp-bal-ok">✅ 인출률 <b>' + w + '%</b> ≤ 원금 보존선 <b>' + pct(sus, 2) + '</b> (복리 ' + g + '% 기준) → 잔액이 줄지 않아 연 수령액이 유지·증가하는 구조로 계산했어요.</p>';
      } else {
        const decay = (1 - ita.decayFactor) * 100;
        html += '<p class="cmp-bal-warn">⚠️ 인출률 <b>' + w + '%</b> &gt; 원금 보존선 <b>' + pct(sus, 2) + '</b> (복리 ' + g + '% 기준) → 잔액이 매년 약 <b>' + decay.toFixed(2) + '%</b>씩 줄어 연 수령액도 매년 감소해요. 원금이 줄지 않게 하려면 인출률을 <b>' + pct(sus, 1) + ' 이하</b>로 낮추세요.</p>';
      }
      html += '<p class="cmp-bal-note">계산 방식: 전환된 ' + fmtUsdFull(ita.unitUSD) + ' 1개가 전환 시점부터 인출 개시까지 연 ' + g + '% 복리로 불어난 금액의 ' + w + '%를 매년 인출하고, 남은 잔액은 다시 연 ' + g + '% 복리로 운용한다고 가정했어요. <b>가정치 · 비보증 시뮬레이션</b>입니다.</p>';
      bal.innerHTML = html;
    }

    /* ITA 핵심 지표 */
    const stats = $("#cmpItaStats");
    if (stats) {
      stats.innerHTML = [
        statCell("만기 금액 (" + ita.scenario + "%)", fmtUsdFull(ita.maturityUSD), won(ita.maturityKRW) + " · 납입원금의 " + ita.scenario + "%"),
        statCell("전환 개수", ita.units + "개", fmtUsdFull(ita.unitUSD) + " × " + ita.units + " = " + fmtUsdFull(ita.convertedUSD) + (ita.isUnitsOverride ? " (수동)" : " (자동)")),
        statCell("개시 연 수령액", fmtUsdFull(ita.initialUSD), won(ita.initialKRW) + " · 자녀 " + ita.startAge + "세 " + (ita.mode === "sequential" ? "순차 인출" : "동시 인출") + " · 인출률 " + ita.wRate + "%"),
        statCell("10년 늦게 인출 시", fmtUsdFull(ita.delayedUSD), won(ita.delayedKRW) + " · 자녀 " + ita.delayedAge + "세 · 기본 대비 ×" + ita.delayRatio.toFixed(2)),
        statCell("적용 복리 수익률", pct(ita.growth, 1), "전환 상품 유배당 가정 · 비보증"),
        statCell("원금 보존선 인출률", pct(ita.sustainRate, 2), "복리 " + ita.growth + "% 기준 잔액이 줄지 않는 최대 인출률")
      ].join("");
    }

    /* 10년 늦게 인출 callout */
    const call = $("#cmpItaDelayed");
    if (call) {
      call.innerHTML =
        '<p class="cmp-callout-big">“10년 늦게 인출 시 인출액은 2배로 증가”</p>' +
        '<div class="cmp-delay-row">' +
          '<div class="cmp-delay-cell"><span>자녀 ' + ita.startAge + '세 인출 개시 (기본)</span><b>' + fmtUsdFull(ita.initialUSD) + ' / 년</b><small>' + won(ita.initialKRW) + '</small></div>' +
          '<div class="cmp-delay-arrow">→</div>' +
          '<div class="cmp-delay-cell is-late"><span>자녀 ' + ita.delayedAge + '세 인출 개시 (10년 늦게)</span><b>' + fmtUsdFull(ita.delayedUSD) + ' / 년</b><small>' + won(ita.delayedKRW) + ' · 기본 대비 ×' + ita.delayRatio.toFixed(2) + '</small></div>' +
        '</div>' +
        '<p class="cmp-callout-note">전환 상품의 유배당 복리 ' + ita.growth + '% 가정 시 (1 + ' + (ita.growth / 100).toFixed(3) + ')<sup>10</sup> = ×' + ita.delayRatio.toFixed(2) + ' → 약 2배. 실제 유배당률은 보증되지 않습니다. (인출 개시만 10년 늦추고 전환 시점·개수·인출률은 같다고 가정)</p>';
    }

    /* ITA 마일스톤 표 */
    const table = $("#cmpItaTable");
    if (table) {
      const rows = ita.milestones.map((m) => {
        const zero = m.years <= 0 || m.beforeBirth;
        return '<tr' + (m.key.indexOf("mom") === 0 ? ' class="is-key"' : '') + '>' +
          '<td class="cmp-td-name" data-label="시점"><b>' + esc(m.label) + '</b><small>' + esc(agePair(m)) + '</small></td>' +
          '<td class="num" data-label="연 수령액(해당 시점)">' + (zero ? "—" : fmtUsdFull(m.annualUSD) + '<small>' + won(m.annualKRW) + '</small>') + '</td>' +
          '<td data-label="수령 기간">' + (zero ? "0년" : m.years + "년") + '</td>' +
          '<td class="num" data-label="누적 수령액">' + (zero ? "—" : fmtUsdFull(m.cumUSD) + '<small>' + won(m.cumKRW) + '</small>') + '</td>' +
          '<td class="num" data-label="납입원금 대비"><b>' + (zero ? "—" : multTxt(m.multiple)) + '</b><small>' + (zero ? "수령 전" : retTxt(m.multiple)) + '</small></td>' +
          '</tr>';
      }).join("");
      table.innerHTML = '<thead><tr><th>시점</th><th>연 수령액 (해당 시점)</th><th>수령 기간</th><th>누적 수령액</th><th>납입원금 대비</th></tr></thead><tbody>' + rows + '</tbody>';
    }
  }

  function renderCompare(common, ibk, ita) {
    const table = $("#cmpCompareTable");
    const cmp = $("#cmpCompareHint");
    let itaWin = 0, ibkWin = 0;
    const rows = common.milestones.map((m, i) => {
      const b = ibk.ms[i], t = ita.milestones[i];
      const diff = (t.cumKRW || 0) - (b.cum || 0);
      if (diff > 0) itaWin++; else if (diff < 0) ibkWin++;
      let diffHtml = "—";
      if (!m.beforeBirth) {
        diffHtml = '<b class="' + (diff > 0 ? "cmp-plus" : diff < 0 ? "cmp-minus" : "") + '">' + signedWon(diff) + '</b>';
      }
      return '<tr>' +
        '<td class="cmp-td-name" data-label="시점"><b>' + esc(m.label) + '</b><small>' + esc(agePair(m)) + '</small></td>' +
        '<td class="num" data-label="2대연금 누적"><b>' + (m.beforeBirth ? "—" : won(b.cum)) + '</b><small>' + (m.beforeBirth ? "" : multTxt(b.multiple) + " · " + retTxt(b.multiple)) + '</small></td>' +
        '<td class="num" data-label="ITA 누적"><b>' + (m.beforeBirth ? "—" : won(t.cumKRW)) + '</b><small>' + (m.beforeBirth ? "" : multTxt(t.multiple) + " · " + retTxt(t.multiple)) + '</small></td>' +
        '<td class="num" data-label="차이(ITA−2대연금)">' + diffHtml + '</td>' +
        '</tr>';
    }).join("");
    if (table) {
      table.innerHTML = '<thead><tr><th>시점</th><th>2대연금 (IBK) 누적 · 수익률</th><th>ITA 누적 · 수익률</th><th>차이 (ITA − 2대연금)</th></tr></thead><tbody>' + rows + '</tbody>';
    }
    if (cmp) {
      const total = common.milestones.length;
      cmp.innerHTML = "납입원금 · 2대연금 <b>" + won(ibk.principal) + "</b> (" + comma(ibk.monthly) + "원 × " + ibk.payYears + "년) · ITA <b>" + won(ita.principalKRW) + "</b> (" + fmtUsdFull(ita.principalUSD) + ") — 5개 시점 중 <b>ITA " + itaWin + "곳</b> · 2대연금 " + ibkWin + "곳</b>에서 높음";
    }
    const chart = $("#cmpChart");
    if (chart) {
      const small = (window.innerWidth || 1000) < 640;
      chart.innerHTML = chartSvg(common, ibk, ita, PAL_SCREEN, small ? { w: 400, h: 310, compact: true } : { w: 620, h: 340 });
    }
    const legend = $("#cmpLegend");
    if (legend) legend.innerHTML = legendHtml();
  }

  /* ── A4 리포트 HTML ─────────────────────────────────────────── */
  function reportHtml(common, ibk, ita) {
    const today = ymd(new Date());
    const ibkAnnualSrc = ibk.isOverride ? "수동 입력" : "자동 산출";
    const itaModeTxt = ita.mode === "sequential" ? "5년 간격 순차 인출" : "동시 인출";

    const matRows = ITA_SCENARIOS.map((p) => {
      const usd = ita.principalUSD * p / 100;
      const cnt = Math.floor(usd / ita.unitUSD + 1e-9);
      const on = p === ita.scenario;
      return '<tr' + (on ? ' class="is-key"' : '') + '><th>' + p + '%' + (p === 140 ? " (최저보증)" : "") + (on ? " ★" : "") + '</th>' +
        '<td class="num">' + fmtUsdFull(usd) + '</td><td class="num">' + won(usd * common.fx) + '</td>' +
        '<td class="num"><b>' + cnt + '개</b></td><td class="num">' + fmtUsdFull(Math.max(0, usd - cnt * ita.unitUSD)) + '</td></tr>';
    }).join("");

    const cmpRows = common.milestones.map((m, i) => {
      const b = ibk.ms[i], t = ita.milestones[i];
      const diff = (t.cumKRW || 0) - (b.cum || 0);
      if (m.beforeBirth) {
        return '<tr><th>' + esc(m.label) + '</th><td>' + m.momAge + ' / —</td><td colspan="4">자녀 출생 전</td></tr>';
      }
      return '<tr' + (m.key.indexOf("mom") === 0 ? ' class="is-key"' : '') + '><th>' + esc(m.label) + '</th>' +
        '<td>' + m.momAge + ' / ' + m.childAge + '</td>' +
        '<td class="num">' + won(b.cum) + ' <small>(' + multTxt(b.multiple) + ')</small></td>' +
        '<td class="num">' + won(t.cumKRW) + ' <small>(' + multTxt(t.multiple) + ')</small></td>' +
        '<td class="num"><b>' + signedWon(diff) + '</b></td></tr>';
    }).join("");

    const kpis = [
      { k: "2대연금 연금연액 (연)", b: won(ibk.annual), s: ibkAnnualSrc + " · 자녀 " + ibk.startAge + "세 개시", cls: " tgr-kpi--accent" },
      { k: "2대연금 총 납입원금", b: won(ibk.principal), s: comma(ibk.monthly) + "원 × " + ibk.payYears + "년", cls: "" },
      { k: "ITA 만기 금액 (" + ita.scenario + "%)", b: fmtUsdFull(ita.maturityUSD), s: won(ita.maturityKRW) + " · 전환 " + ita.units + "개", cls: "" },
      { k: "ITA 개시 연 수령액", b: fmtUsdFull(ita.initialUSD), s: won(ita.initialKRW) + " · 자녀 " + ita.startAge + "세 (" + itaModeTxt + ")", cls: "" }
    ].map((x) => '<div class="tgr-kpi' + x.cls + '"><span>' + x.k + '</span><b>' + esc(x.b) + '</b><small>' + esc(x.s) + '</small></div>').join("");

    const notes = [
      "2대연금은 <b>IBK 연금액 평생보증받는 변액연금보험2611</b>(변액연금보험·최저연금보증, <b>연금저축 아님</b>) 요율표(2026년 11월 기준, pension-comparison-app)로 산출한 <b>상담용 추정치</b>입니다. 실제 가입 금액은 보험사 가입설계서·약관으로 확정해야 합니다.",
      "2대연금 누적 수령액은 연금개시나이 연도부터 해당 나이까지 매년 연금연액을 받는 것으로 계산했습니다(개시나이 포함, 예: 30세 개시 → 자녀 100세까지 71회). 납입원금 대비 배수 = 누적 수령액 ÷ 총 납입원금, 수익률 = (배수 − 1) × 100.",
      "ITA 만기 금액(140% 최저보증 / 180·200·220% 만기 후 예상)은 15년(180개월) 납입 원금에 대한 시나리오이며, 180% 이상은 <b>보증이 아닌 예상치</b>입니다. 전환 개수는 만기 금액을 " + fmtUsdFull(ita.unitUSD) + " 단위로 내림한 값이고 미전환 잔액은 별도로 남습니다.",
      "ITA 전환·인출 플랜은 ① 전환금을 15년 적립기간에 균등 배분(전환 시점부터 인출 개시까지 연 " + ita.growth + "% 복리), ② 인출 시작 후 매년 잔액의 " + ita.wRate + "%를 인출, ③ 남은 잔액은 다시 연 " + ita.growth + "% 복리 운용 — 이라는 <b>가정치·비보증 시뮬레이션</b>입니다. 실제 유배당률·환율·수수료·세금에 따라 달라집니다.",
      "인출률이 원금 보존선(복리 " + ita.growth + "% 기준 " + pct(ita.sustainRate, 2) + ")보다 높으면 잔액과 연 수령액이 매년 감소합니다. 인출률 " + ita.wRate + "% 기준 잔액 감소율은 연 약 " + ((1 - ita.decayFactor) * 100).toFixed(2) + "%입니다.",
      "원화 환산은 모두 입력 환율 " + comma(common.fx) + "원/USD로 고정 계산했으며(환율 변동·환차손익 미반영), 사업비·위험보험료·세금(연금소득세 등)·중도해지 손실은 반영하지 않았습니다.",
      "이 리포트는 비교 상담용 참고자료이며, 특정 상품의 가입 권유나 수익 보장을 의미하지 않습니다."
    ].map((t) => "<li>" + t + "</li>").join("");

    return '' +
      '<div class="tgr-screen-head"><span>📄 A4 리포트 미리보기</span><small>아래 시트가 그대로 A4(1~2장)로 인쇄 · PDF 저장돼요</small></div>' +
      '<header class="tgr-head">' +
        '<div class="tgr-brandline"><span class="tgr-logo">든든한 금융파트너스</span><span class="tgr-tag">2대연금 vs ITA 비교 리포트</span></div>' +
        '<h2 class="tgr-title">2대연금(IBK 변액연금) vs ITA 해외 저축 플랜</h2>' +
        '<p class="tgr-sub">엄마(계약자)가 납입하고 자녀(피보험자)가 연금을 받는 2대연금과, ITA 15년 적립 후 유배당 전환·인출 플랜을 같은 시점으로 비교한 상담용 자료 · 2대연금은 연금저축 아님</p>' +
      '</header>' +
      '<div class="tgr-meta"><span>작성일 <b>' + esc(today) + '</b></span><span>공통 조건 <b>엄마 ' + common.momAge + '세 · 자녀 ' + common.childAge + '세 · 환율 ' + comma(common.fx) + '원/USD</b></span></div>' +

      '<section class="tgr-sec">' +
        '<h3>1. 비교 조건 요약</h3>' +
        '<div class="tgr-kpis">' + kpis + '</div>' +
        '<table class="tgr-grid-table cmp-grid-table" style="margin-top:7px"><tbody>' +
          '<tr><th>공통</th><td>엄마 ' + common.momAge + '세 · 자녀 ' + common.childAge + '세 (차이 ' + common.gap + '세)</td><th>적용 환율</th><td>' + comma(common.fx) + '원/USD</td></tr>' +
          '<tr><th>2대연금 상품</th><td>IBK 연금액 평생보증받는 변액연금보험2611 (연금저축 아님)</td><th>납입 · 성별</th><td>월 ' + comma(ibk.monthly) + '원 × ' + ibk.payYears + '년 = ' + won(ibk.principal) + ' · 자녀 ' + ibk.gender + '</td></tr>' +
          '<tr><th>2대연금 개시</th><td>자녀 ' + ibk.startAge + '세 (엄마 ' + ibk.startMomAge + '세)</td><th>연금연액 (연)</th><td>' + won(ibk.annual) + ' (' + ibkAnnualSrc + ')</td></tr>' +
          '<tr><th>ITA 납입</th><td>월 ' + fmtUsdFull(ita.monthly) + ' (' + won(ita.monthly * common.fx) + ') × 15년 = ' + fmtUsdFull(ita.principalUSD) + ' (' + won(ita.principalKRW) + ')</td><th>만기 시나리오</th><td>' + ita.scenario + '% → ' + fmtUsdFull(ita.maturityUSD) + ' (' + won(ita.maturityKRW) + ')</td></tr>' +
          '<tr><th>ITA 전환</th><td>' + fmtUsdFull(ita.unitUSD) + '당 1개 → ' + ita.units + '개 (' + esc(itaScheduleText(common, ita)) + ')</td><th>인출 플랜</th><td>복리 ' + ita.growth + '% 가정 · 인출률 ' + ita.wRate + '% · 자녀 ' + ita.startAge + '세 ' + itaModeTxt + '</td></tr>' +
        '</tbody></table>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>2. ITA 15년 만기 금액 &amp; $20,000 전환 개수</h3>' +
        '<div class="tgr-table-wrap"><table class="tgr-table cmp-rpt-table">' +
          '<thead><tr><th>만기 시나리오</th><th>만기 금액 (USD)</th><th>원화 (' + comma(common.fx) + '원/USD)</th><th>전환 개수</th><th>미전환 잔액</th></tr></thead>' +
          '<tbody>' + matRows + '</tbody>' +
        '</table></div>' +
        '<p class="tgr-footnote">★ 현재 선택한 시나리오. 전환 1개 = ' + fmtUsdFull(ita.unitUSD) + ' (약 ' + compactWon(ita.unitKRW) + '원). 전환 개수 = 만기 금액 ÷ ' + fmtUsdFull(ita.unitUSD) + ' 내림.</p>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>3. 5대 시점 비교 — 2대연금 vs ITA 누적 수령액</h3>' +
        '<div class="tgr-table-wrap"><table class="tgr-table cmp-rpt-table">' +
          '<thead><tr><th>시점</th><th>엄마 / 자녀</th><th>2대연금 누적 (배수)</th><th>ITA 누적 (배수)</th><th>차이 (ITA − 2대연금)</th></tr></thead>' +
          '<tbody>' + cmpRows + '</tbody>' +
        '</table></div>' +
        '<p class="tgr-footnote">2대연금 = 연금연액 ' + won(ibk.annual) + ' × 수령 기간. ITA = 가정 복리 ' + ita.growth + '%·인출률 ' + ita.wRate + '% 시뮬레이션 누적액(해당 시점 연 수령액은 잔액의 ' + ita.wRate + '%로 매년 재계산). 배수 = 누적 수령액 ÷ 총 납입원금.</p>' +
      '</section>' +

      '<section class="tgr-sec tgr-chart-sec">' +
        '<h3>4. 누적 수령액 라이프사이클 그래프</h3>' +
        '<div class="tgr-chart">' + chartSvg(common, ibk, ita, PAL_REPORT, { w: 720, h: 330 }) + '</div>' +
        '<p class="tgr-footnote">가로축 = 자녀 나이(괄호 = 엄마 나이) · 세로축 = 누적 수령액(원) · 점선 = 엄마 100·110세 / 자녀 100·120·140세. ITA 곡선은 복리 ' + ita.growth + '%·인출률 ' + ita.wRate + '% 가정 시뮬레이션입니다.</p>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>5. ITA 인출 플랜 &amp; 늦게 인출 시</h3>' +
        '<div class="cmp-rpt-callout">' +
          '<p class="cmp-callout-big">“10년 늦게 인출 시 인출액은 2배로 증가”</p>' +
          '<div class="cmp-delay-row">' +
            '<div class="cmp-delay-cell"><span>자녀 ' + ita.startAge + '세 인출 개시 (기본)</span><b>' + fmtUsdFull(ita.initialUSD) + ' / 년</b><small>' + won(ita.initialKRW) + '</small></div>' +
            '<div class="cmp-delay-arrow">→</div>' +
            '<div class="cmp-delay-cell is-late"><span>자녀 ' + ita.delayedAge + '세 인출 개시 (10년 늦게)</span><b>' + fmtUsdFull(ita.delayedUSD) + ' / 년</b><small>' + won(ita.delayedKRW) + ' · 기본 대비 ×' + ita.delayRatio.toFixed(2) + '</small></div>' +
          '</div>' +
          '<p class="cmp-callout-note">인출 개시만 10년 늦춘 경우입니다(전환 시점·개수·인출률 동일). 복리 ' + ita.growth + '% 가정 시 (1 + ' + (ita.growth / 100).toFixed(3) + ')<sup>10</sup> = ×' + ita.delayRatio.toFixed(2) + ' → 약 2배.</p>' +
        '</div>' +
        '<p class="tgr-footnote">원금 보존선(잔액 비감소 최대 인출률) = ' + pct(ita.sustainRate, 2) + '. 현재 인출률 ' + ita.wRate + '% 기준 잔액은 매년 약 ' + ((1 - ita.decayFactor) * 100).toFixed(2) + '%씩 감소하는 가정입니다.</p>' +
      '</section>' +

      '<section class="tgr-sec tgr-notes">' +
        '<h3>6. 유의사항</h3>' +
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
        '<p class="tgr-sign">든든한 금융파트너스 · 2대연금 vs ITA 비교 리포트</p>' +
      '</footer>';
  }

  function renderReport(common, ibk, ita) {
    const box = $("#compareReport");
    if (!box) return;
    box.innerHTML = reportHtml(common, ibk, ita);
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
        state.itaMonthly = raw > 0 ? clamp(raw, 200, 50000) : 200;
        saveState(); render();
      } else if (id === "cmpItaUnit") { state.itaUnit = clamp(Math.round(parseNum(e.target.value)), 1000, 500000); saveState(); render(); }
      else if (id === "cmpItaUnits") {
        if (String(e.target.value).trim() === "") state.itaUnitsOverride = null;
        else state.itaUnitsOverride = clamp(Math.floor(parseNum(e.target.value)), 0, 500);
        saveState(); render();
      } else if (id === "cmpItaGrowth") { state.itaGrowth = clamp(parseNum(e.target.value), 0, 30); saveState(); render(); }
      else if (id === "cmpItaRate") { state.itaWithdrawRate = clamp(parseNum(e.target.value), 0, 100); saveState(); render(); }
      else if (id === "cmpItaStartAge") { state.itaStartAge = clamp(Math.round(parseNum(e.target.value)), 0, 120); saveState(); render(); }
    });

    panel.addEventListener("click", (e) => {
      const pay = e.target.closest("#cmpIbkPay [data-pay]");
      if (pay) { state.ibkPayYears = Number(pay.dataset.pay) || 15; saveState(); render(); return; }
      const gen = e.target.closest("#cmpIbkGender [data-gender]");
      if (gen) { state.ibkGender = gen.dataset.gender === "여" ? "여" : "남"; saveState(); render(); return; }
      if (e.target.closest("#cmpIbkAnnualReset")) { state.ibkAnnualOverride = null; saveState(); render(); return; }
      if (e.target.closest("#cmpItaUnitsReset")) { state.itaUnitsOverride = null; saveState(); render(); return; }
      const q = e.target.closest("#cmpItaQuick [data-ita-monthly]");
      if (q) { state.itaMonthly = Number(q.dataset.itaMonthly) || 200; saveState(); render(); return; }
      const sc = e.target.closest("#cmpItaScenario [data-scenario]");
      if (sc) { state.itaScenario = Number(sc.dataset.scenario) || 180; saveState(); render(); return; }
      const md = e.target.closest("#cmpItaMode [data-itamode]");
      if (md) { state.itaMode = md.dataset.itamode === "sequential" ? "sequential" : "together"; saveState(); render(); return; }
    });

    const printBtn = $("#cmpPrint");
    if (printBtn) {
      printBtn.addEventListener("click", () => {
        document.body.classList.add("print-compare");
        render();
        window.print();
      });
    }
    window.addEventListener("afterprint", () => {
      document.body.classList.remove("print-compare");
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
    const ita = computeIta(common);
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
      ita: {
        monthly: ita.monthly, principalUSD: ita.principalUSD, principalKRW: ita.principalKRW,
        scenario: ita.scenario, maturityUSD: ita.maturityUSD, maturityKRW: ita.maturityKRW,
        unitUSD: ita.unitUSD, autoUnits: ita.autoUnits, units: ita.units, isUnitsOverride: ita.isUnitsOverride,
        growth: ita.growth, wRate: ita.wRate, startAge: ita.startAge, mode: ita.mode,
        schedule: ita.schedule.slice(), groups: ita.groups.map((g) => Object.assign({}, g)),
        convertedUSD: ita.convertedUSD, remainderUSD: ita.remainderUSD,
        initialUSD: ita.initialUSD, initialKRW: ita.initialKRW,
        delayedUSD: ita.delayedUSD, delayedKRW: ita.delayedKRW, delayRatio: ita.delayRatio,
        sustainRate: ita.sustainRate, decayFactor: ita.decayFactor,
        milestones: ita.milestones.map((m) => Object.assign({}, m))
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
    reset: function () {
      state = Object.assign({}, DEFAULTS);
      saveState(); render();
      return snapshot();
    }
  };
})();
