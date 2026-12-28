/* =========================================================
   🧭 1분 재무진단 (독자적 대화형 6스텝 재무·보장 진단 탭) · 2026-12-28
   - 버튼·슬라이더 위주 6스텝 초간단 마법사 → 한 장 요약 상담카드
   - 비상금·부채 건전성 / 보장 점검 / 은퇴 부족자금 / 간이 상속세 어림값
   - 우선순위 TOP 3 · 오늘 바로 챙길 1가지 · 카톡 5줄 요약 · A4 인쇄(PDF) · 🛡️ 보장분석 탭 연동
   - 🔒 모든 입력·진단 결과는 브라우저 localStorage(pickle-daily-fincheck-v1) 전용 (서버·외부 API 없음)
   - 독자 설계·자체 간이 기준 (외부 서비스/양식 비참고·비접속)
   - app.js 의 setView("fincheck") → window.PickleFincheck.render() 로 호출된다.
   - 순수 계산부는 DOM 없이도 실행되어 quickjs 단위 테스트가 가능하다 (PickleFincheckCore)
   ========================================================= */
(function () {
  "use strict";

  const root = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this);
  const LS_KEY = "pickle-daily-fincheck-v1";
  const HANDOFF_KEY = "pickle-daily-fincheck-handoff-v1";
  const VIEW_ID = "viewFincheck";
  const MAX_RECORDS = 20;

  /* ── 선택지 정의 ────────────────────────────────────── */
  const AGE_BANDS = {
    "20": { label: "20대", age: 25 },
    "30": { label: "30대", age: 35 },
    "40": { label: "40대", age: 45 },
    "50": { label: "50대", age: 55 },
    "60": { label: "60대+", age: 65 },
  };
  const HOUSEHOLDS = {
    single: { label: "미혼", death: 5000, short: "미혼" },
    married_no_kids: { label: "기혼 · 자녀 없음", death: 10000, short: "기혼·자녀 없음" },
    married_kids: { label: "기혼 · 자녀 있음", death: 30000, short: "기혼·자녀 있음" },
    retiring: { label: "은퇴 준비", death: 3000, short: "은퇴 준비" },
  };
  const EMERGENCY_OPTS = [
    { val: 0.5, label: "1개월 미만" },
    { val: 1.5, label: "1~3개월" },
    { val: 3, label: "3~6개월" },
    { val: 6, label: "6개월 이상" },
  ];
  const SILSON = {
    none: { label: "없음", score: 0 },
    "1": { label: "1세대", score: 100 },
    "2": { label: "2세대", score: 100 },
    "3": { label: "3세대", score: 100 },
    "4": { label: "4세대", score: 100 },
    "5": { label: "5세대", score: 100 },
    unknown: { label: "모름", score: 35 },
  };
  const DX3 = {
    none: { label: "없음", score: 0 },
    low: { label: "부족", score: 40 },
    normal: { label: "보통", score: 75 },
    enough: { label: "충분", score: 100 },
  };
  const DX3_GUIDE = {
    "20": { cancer: 3000, brain: 2000, heart: 2000 },
    "30": { cancer: 3000, brain: 2000, heart: 2000 },
    "40": { cancer: 3000, brain: 2000, heart: 2000 },
    "50": { cancer: 3000, brain: 2000, heart: 2000 },
    "60": { cancer: 2000, brain: 1500, heart: 1500 },
  };
  const NET_WORTH_BANDS = {
    lt5: { label: "5억 미만", value: 30000 },
    "5to10": { label: "5~10억", value: 75000 },
    "10to20": { label: "10~20억", value: 150000 },
    "20plus": { label: "20억 이상", value: 250000 },
  };
  const RETIRE_AGES = [55, 60, 65, 70];
  const END_AGE = 90;

  const DEFAULTS = {
    alias: "상담 고객",
    memo: "",
    ageBand: "30",
    birthYear: null,
    household: "single",
    annualIncome: 5000,     // 만원 / 년
    monthlyExpense: 250,    // 만원 / 월
    monthlySaving: 50,      // 만원 / 월 (저축여력)
    loanBalance: 0,         // 만원
    emergencyMonths: 3,     // 개월 (0.5 / 1.5 / 3 / 6)
    silson: "unknown",      // none | 1~5 | unknown
    dx3: "low",             // none | low | normal | enough
    monthlyPremium: 15,     // 만원 / 월
    retireAge: 65,
    retireMonthly: 250,     // 만원 / 월
    publicPension: 100,     // 만원 / 월
    retirementAssets: 5000, // 만원 (일시금)
    netWorthBand: "lt5",
    spouse: false,
  };

  /* ── 숫자·문자 도우미 ───────────────────────────────── */
  function num(v, d) {
    const n = Number(v);
    return isFinite(n) ? n : (d != null ? d : 0);
  }
  function clamp(n, lo, hi) {
    n = Number(n);
    if (!isFinite(n)) n = lo;
    return Math.max(lo, Math.min(hi, n));
  }
  function comma(n) {
    return String(Math.round(Math.abs(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  /* 만원 단위 → "1억 2,300만원" / "750만원" / "0만원" */
  function fmtMan(n) {
    n = Math.round(Number(n) || 0);
    const sign = n < 0 ? "-" : "";
    const abs = Math.abs(n);
    if (abs >= 10000) {
      const eok = Math.floor(abs / 10000);
      const man = abs % 10000;
      if (!man) return sign + comma(eok) + "억원";
      return sign + comma(eok) + "억 " + comma(man) + "만원";
    }
    return sign + comma(abs) + "만원";
  }
  function fmtMonths(m) {
    m = Number(m) || 0;
    if (m < 1) return "1개월 미만";
    return (Math.round(m * 10) / 10) + "개월";
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function todayISO() {
    const d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function uid(prefix) {
    return (prefix || "f") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ── 입력 정규화 ────────────────────────────────────── */
  function normalizeAnswers(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const a = {};
    Object.keys(DEFAULTS).forEach((k) => { a[k] = src[k] !== undefined ? src[k] : DEFAULTS[k]; });
    if (!AGE_BANDS[a.ageBand]) a.ageBand = "30";
    if (a.birthYear === null || a.birthYear === undefined || a.birthYear === "") a.birthYear = null;
    else {
      const by = Math.round(Number(a.birthYear));
      a.birthYear = (by >= 1936 && by <= 2012) ? by : null;
    }
    if (!HOUSEHOLDS[a.household]) a.household = "single";
    a.annualIncome = Math.round(clamp(a.annualIncome, 0, 100000));
    a.monthlyExpense = Math.round(clamp(a.monthlyExpense, 0, 5000));
    a.monthlySaving = Math.round(clamp(a.monthlySaving, 0, 2000));
    a.loanBalance = Math.round(clamp(a.loanBalance, 0, 300000));
    a.emergencyMonths = [0.5, 1.5, 3, 6].indexOf(Number(a.emergencyMonths)) >= 0 ? Number(a.emergencyMonths) : 3;
    if (!SILSON[a.silson]) a.silson = "unknown";
    if (!DX3[a.dx3]) a.dx3 = "low";
    a.monthlyPremium = Math.round(clamp(a.monthlyPremium, 0, 500));
    a.retireAge = RETIRE_AGES.indexOf(Number(a.retireAge)) >= 0 ? Number(a.retireAge) : 65;
    a.retireMonthly = Math.round(clamp(a.retireMonthly, 0, 2000));
    a.publicPension = Math.round(clamp(a.publicPension, 0, 2000));
    a.retirementAssets = Math.round(clamp(a.retirementAssets, 0, 500000));
    if (!NET_WORTH_BANDS[a.netWorthBand]) a.netWorthBand = "lt5";
    a.spouse = !!a.spouse;
    a.alias = String(a.alias == null ? "" : a.alias).trim().slice(0, 24) || "상담 고객";
    a.memo = String(a.memo == null ? "" : a.memo).trim().slice(0, 120);
    return a;
  }

  function ageOf(a) {
    if (a.birthYear) return clamp(2026 - a.birthYear, 19, 90);
    return (AGE_BANDS[a.ageBand] || AGE_BANDS["30"]).age;
  }
  function bandKeyOfAge(age) {
    if (age < 30) return "20";
    if (age < 40) return "30";
    if (age < 50) return "40";
    if (age < 60) return "50";
    return "60";
  }
  function bandKeyOf(a) {
    return bandKeyOfAge(ageOf(a));
  }
  function birthYearOf(a) {
    return a.birthYear || (2026 - (AGE_BANDS[a.ageBand] || AGE_BANDS["30"]).age);
  }

  /* ── 간이 상속세 (현행 누진세율, 만원 단위) ──────────── */
  function calcInheritanceTax(taxable) {
    taxable = Math.max(0, Math.round(Number(taxable) || 0));
    if (taxable <= 0) return 0;
    let rate, deduction;
    if (taxable <= 10000) { rate = 0.10; deduction = 0; }
    else if (taxable <= 50000) { rate = 0.20; deduction = 1000; }
    else if (taxable <= 100000) { rate = 0.30; deduction = 6000; }
    else if (taxable <= 300000) { rate = 0.40; deduction = 16000; }
    else { rate = 0.50; deduction = 46000; }
    return Math.max(0, Math.round(taxable * rate - deduction));
  }

  /* ── 중간 파생값 (마법사 실시간 미리보기용) ─────────── */
  function preview(a) {
    a = normalizeAnswers(a);
    const monthlyIncome = Math.round(a.annualIncome / 12);
    const living = a.monthlyExpense > 0 ? a.monthlyExpense : Math.max(50, Math.round(monthlyIncome * 0.5));
    const savingRate = monthlyIncome > 0 ? Math.round((a.monthlySaving / monthlyIncome) * 1000) / 10 : 0;
    const debtRatio = a.annualIncome > 0 ? Math.round((a.loanBalance / a.annualIncome) * 100) / 100 : (a.loanBalance > 0 ? 99 : 0);
    const monthlyRepay = Math.round((a.loanBalance * 0.12) / 12);
    const debtBurdenPct = monthlyIncome > 0 ? Math.round((monthlyRepay / monthlyIncome) * 1000) / 10 : (a.loanBalance > 0 ? 99 : 0);
    const premiumRatio = monthlyIncome > 0 ? Math.round((a.monthlyPremium / monthlyIncome) * 1000) / 10 : 0;
    const retirementYears = Math.max(1, END_AGE - a.retireAge);
    const monthlyGap = Math.max(0, a.retireMonthly - a.publicPension);
    const retirementNeed = monthlyGap * 12 * retirementYears;
    const retirementShortfall = Math.max(0, retirementNeed - a.retirementAssets);
    const readiness = retirementNeed > 0 ? Math.min(100, Math.round((a.retirementAssets / retirementNeed) * 100)) : 100;
    return {
      monthlyIncome: monthlyIncome, living: living, savingRate: savingRate,
      debtRatio: debtRatio, monthlyRepay: monthlyRepay, debtBurdenPct: debtBurdenPct,
      premiumRatio: premiumRatio, retirementYears: retirementYears, monthlyGap: monthlyGap,
      retirementNeed: retirementNeed, retirementShortfall: retirementShortfall, readiness: readiness,
    };
  }

  /* ── 핵심 진단 계산 ─────────────────────────────────── */
  function compute(raw) {
    const a = normalizeAnswers(raw);
    const p = preview(a);
    const age = ageOf(a);
    const bandKey = bandKeyOf(a);
    const household = HOUSEHOLDS[a.household];
    const ageLabel = AGE_BANDS[a.ageBand] ? AGE_BANDS[a.ageBand].label : bandKey + "0대";

    /* 1) 비상금·부채 건전성 */
    const recEmerMin = p.living * 3;
    const recEmerMax = p.living * 6;
    const emMonths = a.emergencyMonths;
    const emergencyScore = clamp((emMonths / 3) * 100, 0, 100);          // 3개월 = 100
    const shortMonths = Math.max(0, Math.round((3 - emMonths) * 10) / 10);
    const emergencyShortfall = Math.round(shortMonths * p.living);
    let debtScore = 100;
    if (p.debtRatio > 5) debtScore = 15;
    else if (p.debtRatio > 3) debtScore = 35;
    else if (p.debtRatio > 2) debtScore = 60;
    else if (p.debtRatio > 1) debtScore = 80;
    const savingsScore = clamp((p.savingRate / 20) * 100, 0, 100);        // 20% = 100
    const cashScore = Math.round(emergencyScore * 0.4 + debtScore * 0.4 + savingsScore * 0.2);
    const cashTone = cashScore >= 70 ? "ok" : cashScore >= 45 ? "warn" : "bad";

    let emSev = 0;
    if (emMonths < 3) emSev = Math.round(50 + 45 * ((3 - emMonths) / 3)); // 1.5 → 73 · 0.5 → 88
    else if (emMonths < 6) emSev = 15;
    let debtSev = 0;
    if (p.debtRatio > 5) debtSev = 95;
    else if (p.debtRatio > 3) debtSev = 80;
    else if (p.debtRatio > 2) debtSev = 55;
    else if (p.debtRatio > 1) debtSev = 30;
    if (p.debtBurdenPct > 30) debtSev = Math.max(debtSev, 70);
    const savSev = p.savingRate >= 20 ? 0 : p.savingRate >= 10 ? 20 : p.savingRate > 0 ? 45 : 70;
    const cashSev = Math.max(emSev, debtSev, savSev);

    let cashAction;
    if (emMonths < 3) {
      cashAction = "비상금 통장에 생활비 3개월치(" + fmtMan(recEmerMin) + ") 중 부족분 " + fmtMan(emergencyShortfall) + "부터 채우기";
    } else if (p.debtRatio > 2) {
      cashAction = "대출 잔액 " + fmtMan(a.loanBalance) + "·금리 확인 후 고금리 대출부터 상환 순서 정하기";
    } else if (p.savingRate < 10) {
      cashAction = "월급날 자동이체로 저축여력 월 " + fmtMan(Math.max(10, Math.round(p.monthlyIncome * 0.1))) + " 이상 모으기";
    } else {
      cashAction = "비상금 " + fmtMonths(emMonths) + "·부채 연소득 " + p.debtRatio + "배 유지 — 분기 1회 점검";
    }
    const cash = {
      key: "cash", icon: "💰", title: "현금흐름 · 비상금/부채",
      score: cashScore, tone: cashTone, sev: cashSev,
      emergencyMonths: emMonths, emergencyLabel: fmtMonths(emMonths),
      recommendedMin: recEmerMin, recommendedMax: recEmerMax,
      shortfall: emergencyShortfall, shortMonths: shortMonths,
      debtRatio: p.debtRatio, debtBurdenPct: p.debtBurdenPct, monthlyRepay: p.monthlyRepay,
      savingRate: p.savingRate, living: p.living, monthlyIncome: p.monthlyIncome, annualIncome: a.annualIncome,
      loanBalance: a.loanBalance,
      debtScore: debtScore, emergencyScore: Math.round(emergencyScore), savingsScore: Math.round(savingsScore),
      big: "비상금 " + fmtMonths(emMonths) + " · 부채 연소득 " + p.debtRatio + "배",
      reason: "비상금 " + fmtMonths(emMonths) + " (권장 3~6개월 " + fmtMan(recEmerMin) + "~" + fmtMan(recEmerMax) + ")" +
        (emergencyShortfall > 0 ? " · 부족 " + fmtMan(emergencyShortfall) : "") +
        " · 부채 연소득 " + p.debtRatio + "배(추정 월 상환 " + fmtMan(p.monthlyRepay) + ", 소득의 " + p.debtBurdenPct + "%) · 저축률 " + p.savingRate + "%",
      action: cashAction,
      formula: "권장 비상금 = 월 생활비 × 3~6개월 · 부채 연상환 추정 = 대출잔액 × 12%(10년 균등 가정) · 종합점수 = 비상금 40% + 부채 40% + 저축률 20%(20%=100)",
      shortLine: (emMonths < 3 || p.debtRatio > 2)
        ? "현금흐름: 비상금 " + fmtMonths(emMonths) + " · 부채 연소득 " + p.debtRatio + "배 → " + (emMonths < 3 ? "비상금 3개월(" + fmtMan(recEmerMin) + ")부터" : "고금리 대출부터 상환")
        : "현금흐름: 비상금 " + fmtMonths(emMonths) + " · 부채 " + p.debtRatio + "배 · 저축률 " + p.savingRate + "% → 양호",
    };

    /* 2) 보장 점검 (권장 vs 체감) */
    const sil = SILSON[a.silson] || SILSON.unknown;
    const dx = DX3[a.dx3] || DX3.low;
    const guide = DX3_GUIDE[bandKey] || DX3_GUIDE["40"];
    const recDeath = household.death;
    const covScore = Math.round(sil.score * 0.4 + dx.score * 0.6);
    const covTone = covScore >= 75 ? "ok" : covScore >= 50 ? "warn" : "bad";
    const premiumHeavy = p.premiumRatio > 12;
    let covSev = Math.round((100 - covScore) * 0.9);
    if (a.silson === "none") covSev = Math.max(covSev, 70);
    if (premiumHeavy) covSev = Math.max(covSev, 65);
    if (covScore >= 100 && !premiumHeavy) covSev = 0;

    let covAction;
    if (a.silson === "none") covAction = "실손의료비 가입 여부 확인 — 보장분석 탭에서 세대별 보장 비교하기";
    else if (a.silson === "unknown") covAction = "실손보험 증권에서 가입 세대(1~5세대) 확인하기";
    else if (a.dx3 === "none" || a.dx3 === "low") covAction = "3대 진단비 가입액 확인 — 권장 암 " + fmtMan(guide.cancer) + "·뇌 " + fmtMan(guide.brain) + "·심 " + fmtMan(guide.heart) + " 기준과 비교";
    else if (premiumHeavy) covAction = "월 보험료 " + fmtMan(a.monthlyPremium) + "(소득의 " + p.premiumRatio + "%) — 불필요 담보 점검(보장분석 탭)";
    else covAction = "실손 " + sil.label + "·3대 진단비 " + dx.label + " 유지 — 갱신 시점·보험료 확인";

    const coverage = {
      key: "coverage", icon: "🛡️", title: "실손 · 3대 보장",
      score: covScore, tone: covTone, sev: covSev,
      silsonKey: a.silson, silsonLabel: sil.label, silsonScore: sil.score,
      dx3Key: a.dx3, dx3Label: dx.label, dx3Score: dx.score,
      recDeath: recDeath, recCancer: guide.cancer, recBrain: guide.brain, recHeart: guide.heart,
      premium: a.monthlyPremium, premiumRatio: p.premiumRatio, premiumHeavy: premiumHeavy,
      big: "실손 " + sil.label + " · 3대 진단비 " + dx.label,
      reason: "실손 " + sil.label + " · 3대 진단비 " + dx.label + " · 권장 사망·장해 " + fmtMan(recDeath) + " · 암 " + fmtMan(guide.cancer) + " / 뇌 " + fmtMan(guide.brain) + " / 심 " + fmtMan(guide.heart) + " · 월 보험료 소득의 " + p.premiumRatio + "%",
      action: covAction,
      formula: "실손 40% + 3대 진단비 60%(체감: 없음 0 / 부족 40 / 보통 75 / 충분 100) · 권장금액은 일반적 재무설계 가이드라인을 참고한 자체 간이 기준(연령대·가구별) · 실제 보장은 증권으로 확인",
      shortLine: "보장: 실손 " + sil.label + " · 3대 진단비 " + dx.label + " → " +
        ((a.silson === "none" || a.silson === "unknown") ? "실손 가입 세대 확인"
          : (a.dx3 === "none" || a.dx3 === "low") ? "암 " + fmtMan(guide.cancer) + "·뇌 " + fmtMan(guide.brain) + "·심 " + fmtMan(guide.heart) + " 권장 확인"
            : premiumHeavy ? "보험료 과부담 — 불필요 담보 점검" : "현 수준 유지 점검"),
    };

    /* 3) 은퇴 부족자금 */
    const yearsToRetire = Math.max(0, a.retireAge - age);
    const retireShortfall = p.retirementShortfall;
    const readiness = p.readiness;
    const retTone = readiness >= 70 ? "ok" : readiness >= 40 ? "warn" : "bad";
    const monthlySavingNeeded = retireShortfall > 0
      ? Math.ceil(retireShortfall / Math.max(1, yearsToRetire * 12))
      : 0;
    let retSev = p.retirementNeed > 0 ? Math.round((100 - readiness) * 0.9) : 0;
    if (retSev > 0 && yearsToRetire <= 10) retSev = Math.min(100, retSev + 8);
    if (retireShortfall <= 0) retSev = 0;

    const retAction = retireShortfall > 0
      ? (yearsToRetire > 0
        ? "은퇴까지 월 " + fmtMan(monthlySavingNeeded) + " 저축 계획 — 공적연금·퇴직연금 확인 후 부족분은 일반·변액 연금보험으로 점검"
        : "이미 은퇴 나이 — 공적연금·연금보험 수령액과 생활비 부족분 우선 점검")
      : "은퇴 준비율 " + readiness + "% — 연금 수령 시기·방식 점검";

    const retirement = {
      key: "retirement", icon: "🌇", title: "은퇴 부족자금",
      score: readiness, tone: retTone, sev: retSev,
      retireAge: a.retireAge, retireYears: p.retirementYears, yearsToRetire: yearsToRetire,
      retireMonthly: a.retireMonthly, publicPension: a.publicPension, monthlyGap: p.monthlyGap,
      need: p.retirementNeed, assets: a.retirementAssets, shortfall: retireShortfall,
      readiness: readiness, monthlySavingNeeded: monthlySavingNeeded,
      big: retireShortfall > 0 ? "부족 " + fmtMan(retireShortfall) : "부족 없음 · 준비 충분",
      reason: a.retireAge + "세 은퇴 시 필요 " + fmtMan(p.retirementNeed) + " · 준비 " + fmtMan(a.retirementAssets) + " → 부족 " + fmtMan(retireShortfall) + " (준비율 " + readiness + "%)" +
        (monthlySavingNeeded > 0 ? " · 은퇴까지 월 " + fmtMan(monthlySavingNeeded) + " 필요" : ""),
      action: retAction,
      formula: "(월 희망 생활비 − 예상 공적연금) × 12 × 은퇴기간(90세까지) − 보유 연금·퇴직자산 · 물가·운용수익 미반영 단순 어림 · 연금 안내는 공적·퇴직연금과 일반·변액 연금보험 기준",
      shortLine: retireShortfall > 0
        ? "은퇴: " + a.retireAge + "세 은퇴 시 부족 " + fmtMan(retireShortfall) + (monthlySavingNeeded > 0 ? " → 은퇴까지 월 " + fmtMan(monthlySavingNeeded) + " 준비" : "") + " (준비율 " + readiness + "%)"
        : "은퇴: " + a.retireAge + "세 은퇴 준비 충분(준비율 " + readiness + "%)",
    };

    /* 4) 간이 상속세 어림값 */
    const nwBand = NET_WORTH_BANDS[a.netWorthBand];
    const netWorth = nwBand.value;
    const spouseDed = a.spouse ? 50000 : 0;
    const deduction = 50000 + spouseDed;
    const taxable = Math.max(0, netWorth - deduction);
    const inhTax = calcInheritanceTax(taxable);
    const inhEff = netWorth > 0 ? Math.round((inhTax / netWorth) * 1000) / 10 : 0;
    const inhGauge = clamp(Math.round((inhEff / 30) * 100), 0, 100);
    const inhTone = inhTax <= 0 ? "ok" : (inhTax >= 10000 || inhEff >= 15) ? "bad" : "warn";
    let inhSev = 0;
    if (taxable > 0) {
      if (inhTax < 1000) inhSev = 30;
      else if (inhTax < 3000) inhSev = 45;
      else if (inhTax < 6000) inhSev = 58;
      else if (inhTax < 10000) inhSev = 68;
      else if (inhTax < 30000) inhSev = 80;
      else if (inhTax < 50000) inhSev = 90;
      else inhSev = 95;
    }
    const inhAction = inhTax > 0
      ? "상속·증여 공제 한도 점검 — 세무 상담 1회 예약(간이 예상 세액 " + fmtMan(inhTax) + ")"
      : "과세표준 없음 — 10년 단위 증여 계획은 여유 있게 검토";

    const inheritance = {
      key: "inheritance", icon: "🏠", title: "상속 · 자산이전",
      score: inhGauge, tone: inhTone, sev: inhSev,
      netWorth: netWorth, bandLabel: nwBand.label, spouse: a.spouse,
      deduction: deduction, spouseDeduction: spouseDed, taxable: taxable, tax: inhTax,
      effectivePct: inhEff, gauge: inhGauge,
      big: inhTax > 0 ? "약 " + fmtMan(inhTax) + " (실효 " + inhEff + "%)" : "과세표준 없음 (약 0만원)",
      reason: "순자산 " + nwBand.label + " 가정(중간값 " + fmtMan(netWorth) + ") · 공제 " + fmtMan(deduction) + " · 과세표준 " + fmtMan(taxable) + " · 간이 세액 약 " + fmtMan(inhTax) + " (실효 " + inhEff + "%)",
      action: inhAction,
      formula: "과세표준 = 순자산 구간 중간값 − (일괄공제 5억 + 배우자 있으면 5억) · 현행 상속세율 10~50% 누진(누진공제 반영) · 금융재산공제·배우자 실제 지분·10년 증여 합산·채무 미반영 · 세무 상담 참고용으로 실제 세액과 다름",
      shortLine: inhTax > 0
        ? "상속: 순자산 구간 가정 간이 세액 약 " + fmtMan(inhTax) + " (세무 상담 참고용)"
        : "상속: 순자산 구간 가정 과세표준 없음 (공제 이내)",
    };

    /* 우선순위 TOP 3 */
    const order = { cash: 0, coverage: 1, retirement: 2, inheritance: 3 };
    const all = [cash, coverage, retirement, inheritance];
    const sorted = all.slice().sort((x, y) => (y.sev - x.sev) || (order[x.key] - order[y.key]));
    const priorities = sorted.slice(0, 3).map((it, i) => ({
      key: it.key, rank: i + 1, icon: it.icon, title: it.title, sev: it.sev,
      sevLabel: sevLabel(it.sev), tone: it.sev >= 70 ? "bad" : it.sev >= 45 ? "warn" : it.sev >= 20 ? "muted" : "ok",
      reason: it.reason, action: it.action,
    }));
    // 4순위는 참고로 함께 돌려준다 (결과 화면 하단 '다음 순위' 표시용)
    const nextItem = sorted[3];

    /* 오늘 바로 챙길 1가지 체크리스트 */
    const todayActions = [];
    function addAction(t) { if (t && todayActions.indexOf(t) < 0 && todayActions.length < 4) todayActions.push(t); }
    addAction(priorities[0].action);
    if (emMonths < 3) addAction("비상금 통장을 생활비와 분리해 3개월치(" + fmtMan(recEmerMin) + ") 모으기");
    if (a.silson === "none" || a.silson === "unknown") addAction("실손보험 증권으로 가입 세대·갱신 보험료 확인하기");
    if (a.dx3 === "none" || a.dx3 === "low") addAction("암·뇌·심 진단비 가입액을 한 장에 적어오기");
    if (retireShortfall > 0) addAction("국민연금 예상 수령액 조회 후 은퇴 필요자금 재확인");
    if (inhTax > 0) addAction("배우자·자녀 증여 공제 한도 메모하고 세무 상담 일정 잡기");
    if (todayActions.length < 2) addAction("3개월 뒤 이 진단을 다시 돌려 변화 확인하기");

    /* 카톡 발송용 5줄 요약 */
    const kakaoLines = [
      "① " + cash.shortLine,
      "② " + coverage.shortLine,
      "③ " + retirement.shortLine,
      "④ " + inheritance.shortLine,
      "⑤ 오늘 바로: " + todayActions[0],
    ];
    const kakao = kakaoLines.join("\n");

    return {
      answers: a, date: todayISO(),
      age: age, ageLabel: ageLabel, bandKey: bandKey, birthYear: birthYearOf(a),
      householdLabel: household.label, spouseLabel: a.spouse ? "배우자 있음" : "배우자 없음",
      cash: cash, coverage: coverage, retirement: retirement, inheritance: inheritance,
      metrics: [cash, coverage, retirement, inheritance],
      priorities: priorities, next: nextItem,
      todayActions: todayActions,
      kakao: kakao, kakaoLines: kakaoLines,
      summaryLine: household.label + " · " + ageLabel + "(만 " + age + "세 가정) · 연소득 " + fmtMan(a.annualIncome) + " · 순자산 " + nwBand.label,
    };
  }

  function sevLabel(sev) {
    if (sev >= 70) return "긴급";
    if (sev >= 45) return "주의";
    if (sev >= 20) return "점검";
    return "양호";
  }

  /* ── 저장소 (localStorage 전용) ─────────────────────── */
  function emptyStore() {
    return { version: 1, draft: null, records: [] };
  }
  function loadStore() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && typeof o === "object") {
          const recs = Array.isArray(o.records) ? o.records.slice(0, MAX_RECORDS) : [];
          return { version: 1, draft: o.draft && typeof o.draft === "object" ? o.draft : null, records: recs };
        }
      }
    } catch (e) { /* ignore */ }
    return emptyStore();
  }
  function saveStore(store) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        version: 1,
        draft: store.draft || null,
        records: (store.records || []).slice(0, MAX_RECORDS),
      }));
    } catch (e) { /* 저장 공간 부족 등은 무시 */ }
  }

  /* ── 공개 코어 (DOM 없이도 사용 가능) ───────────────── */
  root.PickleFincheckCore = {
    LS_KEY: LS_KEY, HANDOFF_KEY: HANDOFF_KEY,
    DEFAULTS: DEFAULTS, AGE_BANDS: AGE_BANDS, HOUSEHOLDS: HOUSEHOLDS,
    SILSON: SILSON, DX3: DX3, NET_WORTH_BANDS: NET_WORTH_BANDS,
    normalizeAnswers: normalizeAnswers, compute: compute, preview: preview,
    calcInheritanceTax: calcInheritanceTax, fmtMan: fmtMan, fmtMonths: fmtMonths,
    ageOf: ageOf, birthYearOf: birthYearOf, sevLabel: sevLabel,
  };

  /* =========================================================
     이하 DOM UI (브라우저에서만 동작)
     ========================================================= */
  if (typeof document === "undefined") return;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const STEPS = ["나이·가족", "소득·지출", "부채·비상금", "보장", "은퇴·연금", "자산·세무"];

  const state = {
    screen: "wizard",     // "wizard" | "result"
    step: 0,
    answers: normalizeAnswers({}),
    result: null,
    recordId: null,
    previewOpen: false,
    checked: {},
    store: null,
    bound: false,
    toastTimer: null,
  };

  /* 슬라이더 설정 (마법사 + 실시간 표시) */
  const SLIDERS = {
    annualIncome: { min: 600, max: 30000, step: 100, aria: "연소득", fmt: (v) => fmtMan(v) + " / 년",
      presets: [3000, 5000, 7000, 10000, 15000], plabel: (v) => (v >= 10000 ? (v / 10000) + "억" : comma(v) + "만") },
    monthlyExpense: { min: 50, max: 1500, step: 10, aria: "월 생활비", fmt: (v) => fmtMan(v) + " / 월",
      presets: [150, 250, 350, 500, 700], plabel: (v) => comma(v) + "만" },
    monthlySaving: { min: 0, max: 1000, step: 10, aria: "월 저축여력", fmt: (v) => fmtMan(v) + " / 월",
      presets: [0, 50, 100, 200, 300], plabel: (v) => (v === 0 ? "0" : comma(v) + "만") },
    loanBalance: { min: 0, max: 50000, step: 500, aria: "대출 잔액", fmt: (v) => (v === 0 ? "없음" : fmtMan(v)),
      presets: [0, 3000, 5000, 10000, 20000, 30000], plabel: (v) => (v === 0 ? "없음" : v === 30000 ? "3억+" : (v >= 10000 ? (v / 10000) + "억" : comma(v) + "만")) },
    monthlyPremium: { min: 0, max: 100, step: 1, aria: "월 보험료", fmt: (v) => fmtMan(v) + " / 월",
      presets: [0, 10, 20, 30, 50, 70], plabel: (v) => (v === 0 ? "0" : comma(v) + "만") },
    retireMonthly: { min: 100, max: 600, step: 10, aria: "은퇴 후 월 희망 생활비", fmt: (v) => fmtMan(v) + " / 월",
      presets: [150, 200, 250, 300, 400], plabel: (v) => comma(v) + "만" },
    publicPension: { min: 0, max: 300, step: 10, aria: "예상 공적연금 월 수령액", fmt: (v) => fmtMan(v) + " / 월",
      presets: [0, 50, 100, 150, 200], plabel: (v) => (v === 0 ? "0" : comma(v) + "만") },
    retirementAssets: { min: 0, max: 100000, step: 1000, aria: "준비된 연금·퇴직자산", fmt: (v) => (v === 0 ? "0" : fmtMan(v)),
      presets: [0, 3000, 5000, 10000, 20000], plabel: (v) => (v === 0 ? "0" : v >= 10000 ? (v / 10000) + "억" : comma(v) + "만") },
  };

  /* ── 작은 HTML 조각 ─────────────────────────────────── */
  function chipHtml(key, value, opts) {
    return '<div class="fc-chips" role="radiogroup">' + opts.map((o) => {
      const on = String(o.val) === String(value);
      return '<button type="button" class="fc-chip' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + (on ? "true" : "false") +
        '" data-act="pick" data-key="' + key + '" data-val="' + esc(String(o.val)) + '">' + esc(o.label) + "</button>";
    }).join("") + "</div>";
  }
  function sliderHtml(key, value) {
    const cfg = SLIDERS[key];
    const presets = cfg.presets || [];
    return '<div class="fc-slide">' +
      '<div class="fc-slide-top">' +
      '<input type="range" class="fc-range" data-range="' + key + '" min="' + cfg.min + '" max="' + cfg.max + '" step="' + cfg.step +
      '" value="' + num(value, cfg.min) + '" aria-label="' + esc(cfg.aria) + '">' +
      '<output class="fc-slide-val" data-out="' + key + '">' + esc(cfg.fmt(num(value, cfg.min))) + "</output>" +
      "</div>" +
      (presets.length ? '<div class="fc-presets">' + presets.map((p) => {
        const on = Number(value) === p;
        return '<button type="button" class="fc-preset' + (on ? " is-on" : "") + '" data-act="set" data-key="' + key + '" data-val="' + p + '">' + esc(cfg.plabel(p)) + "</button>";
      }).join("") + "</div>" : "") +
      "</div>";
  }
  function sliderOut(key, v) {
    const cfg = SLIDERS[key];
    return cfg ? cfg.fmt(num(v, cfg.min)) : String(v);
  }
  function derivedMap() {
    const a = state.answers;
    const p = preview(a);
    return {
      q2: "월 소득 약 " + fmtMan(p.monthlyIncome) + " · 저축률 " + p.savingRate + "% · 월 저축여력 " + fmtMan(a.monthlySaving),
      q3: "총부채 연소득의 " + p.debtRatio + "배 · 추정 월 상환부담 " + fmtMan(p.monthlyRepay) + " (소득의 " + p.debtBurdenPct + "%)",
      q4: "월 보험료 소득의 " + p.premiumRatio + "% · 연 " + fmtMan(a.monthlyPremium * 12),
      q5: "은퇴 준비율 " + p.readiness + "% · 부족자금 " + fmtMan(p.retirementShortfall) + " (" + a.retireAge + "세→90세 " + p.retirementYears + "년)",
    };
  }
  function updateDerived() {
    const d = derivedMap();
    $$("#fcRoot [data-derived]").forEach((n) => {
      const k = n.dataset.derived;
      if (d[k] !== undefined) n.textContent = d[k];
    });
  }
  function syncPresets(key) {
    const v = Number(state.answers[key]);
    $$('#fcRoot .fc-preset[data-key="' + key + '"]').forEach((b) => {
      b.classList.toggle("is-on", Number(b.dataset.val) === v);
    });
  }

  /* ── 마법사 6스텝 ───────────────────────────────────── */
  function wizardHtml() {
    const a = state.answers;
    const i = state.step;
    const pct = Math.round(((i + 1) / STEPS.length) * 100);
    const dots = STEPS.map((s, idx) =>
      '<li class="fc-dot' + (idx === i ? " is-on" : idx < i ? " is-done" : "") + '"><span>' + (idx + 1) + "</span><b>" + esc(s) + "</b></li>"
    ).join("");
    let body = "";
    if (i === 0) {
      body =
        '<p class="fc-qnum">Q1</p><h3 class="fc-q">나이와 가족 구성은 어떻게 되세요?</h3>' +
        '<p class="fc-qsub">연령대 버튼 하나면 충분해요. 출생연도는 선택이에요.</p>' +
        '<div class="fc-field"><p class="fc-label">연령대</p>' +
          chipHtml("ageBand", a.ageBand, [
            { val: "20", label: "20대" }, { val: "30", label: "30대" }, { val: "40", label: "40대" },
            { val: "50", label: "50대" }, { val: "60", label: "60대+" },
          ]) +
          '<label class="fc-inline-input"><span>출생연도 (선택)</span><input type="number" inputmode="numeric" min="1936" max="2012" placeholder="예: 1985" data-text="birthYear" value="' + (a.birthYear || "") + '" autocomplete="off"></label>' +
        "</div>" +
        '<div class="fc-field"><p class="fc-label">가구 형태</p>' +
          chipHtml("household", a.household, [
            { val: "single", label: "미혼" }, { val: "married_no_kids", label: "기혼 · 자녀 없음" },
            { val: "married_kids", label: "기혼 · 자녀 있음" }, { val: "retiring", label: "은퇴 준비" },
          ]) +
        "</div>";
    } else if (i === 1) {
      body =
        '<p class="fc-qnum">Q2</p><h3 class="fc-q">소득과 월 고정지출은 어느 정도인가요?</h3>' +
        '<p class="fc-qsub">슬라이더를 밀거나 프리셋 버튼을 눌러 주세요.</p>' +
        '<div class="fc-field"><p class="fc-label">연소득 (세전)</p>' + sliderHtml("annualIncome", a.annualIncome) + "</div>" +
        '<div class="fc-field"><p class="fc-label">월 생활비 · 고정지출</p>' + sliderHtml("monthlyExpense", a.monthlyExpense) + "</div>" +
        '<div class="fc-field"><p class="fc-label">월 저축여력 (모을 수 있는 금액)</p>' + sliderHtml("monthlySaving", a.monthlySaving) + "</div>" +
        '<p class="fc-derived" data-derived="q2">' + esc(derivedMap().q2) + "</p>";
    } else if (i === 2) {
      body =
        '<p class="fc-qnum">Q3</p><h3 class="fc-q">부채와 비상금은 어느 정도인가요?</h3>' +
        '<p class="fc-qsub">주담대·신용대출 등 대출 잔액을 합쳐서 골라 주세요.</p>' +
        '<div class="fc-field"><p class="fc-label">대출 잔액 (전체 합계)</p>' + sliderHtml("loanBalance", a.loanBalance) + "</div>" +
        '<div class="fc-field"><p class="fc-label">비상금 보유 월수 (생활비 몇 개월을 버틸 현금이 있나요?)</p>' +
          chipHtml("emergencyMonths", a.emergencyMonths, EMERGENCY_OPTS) + "</div>" +
        '<p class="fc-derived" data-derived="q3">' + esc(derivedMap().q3) + "</p>";
    } else if (i === 3) {
      body =
        '<p class="fc-qnum">Q4</p><h3 class="fc-q">지금 보장은 어느 정도라고 느끼시나요?</h3>' +
        '<p class="fc-qsub">증권을 안 찾아봐도 기억나는 대로 고르면 돼요.</p>' +
        '<div class="fc-field"><p class="fc-label">실손의료비 가입 세대</p>' +
          chipHtml("silson", a.silson, [
            { val: "none", label: "없음" }, { val: "1", label: "1세대" }, { val: "2", label: "2세대" },
            { val: "3", label: "3세대" }, { val: "4", label: "4세대" }, { val: "5", label: "5세대" }, { val: "unknown", label: "모름" },
          ]) + "</div>" +
        '<div class="fc-field"><p class="fc-label">3대 진단비 (암·뇌·심) 체감 상태</p>' +
          chipHtml("dx3", a.dx3, [
            { val: "none", label: "없음" }, { val: "low", label: "부족" }, { val: "normal", label: "보통" }, { val: "enough", label: "충분" },
          ]) + "</div>" +
        '<div class="fc-field"><p class="fc-label">월 보험료 (전체 합계)</p>' + sliderHtml("monthlyPremium", a.monthlyPremium) + "</div>" +
        '<p class="fc-derived" data-derived="q4">' + esc(derivedMap().q4) + "</p>";
    } else if (i === 4) {
      body =
        '<p class="fc-qnum">Q5</p><h3 class="fc-q">은퇴와 연금 준비는 어느 정도인가요?</h3>' +
        '<p class="fc-qsub">공적연금·퇴직연금과 일반·변액 연금보험 적립금을 합쳐서 생각해 주세요.</p>' +
        '<div class="fc-field"><p class="fc-label">희망 은퇴나이</p>' +
          chipHtml("retireAge", a.retireAge, RETIRE_AGES.map((v) => ({ val: v, label: v + "세" }))) + "</div>" +
        '<div class="fc-field"><p class="fc-label">은퇴 후 월 희망 생활비</p>' + sliderHtml("retireMonthly", a.retireMonthly) + "</div>" +
        '<div class="fc-field"><p class="fc-label">예상 공적연금 (월) — 국민연금·공무원연금 등</p>' + sliderHtml("publicPension", a.publicPension) + "</div>" +
        '<div class="fc-field"><p class="fc-label">준비된 연금·퇴직자산 (일시금) — 퇴직연금·연금보험 적립금</p>' + sliderHtml("retirementAssets", a.retirementAssets) + "</div>" +
        '<p class="fc-derived" data-derived="q5">' + esc(derivedMap().q5) + "</p>";
    } else {
      body =
        '<p class="fc-qnum">Q6</p><h3 class="fc-q">마지막으로 순자산과 배우자 유무예요</h3>' +
        '<p class="fc-qsub">실명은 쓰지 않아도 돼요. 입력값은 이 브라우저에만 저장돼요.</p>' +
        '<div class="fc-field"><p class="fc-label">총 순자산 구간 (부동산 + 금융자산 − 부채)</p>' +
          chipHtml("netWorthBand", a.netWorthBand, [
            { val: "lt5", label: "5억 미만" }, { val: "5to10", label: "5~10억" },
            { val: "10to20", label: "10~20억" }, { val: "20plus", label: "20억 이상" },
          ]) + "</div>" +
        '<div class="fc-field"><p class="fc-label">배우자 유무 (간이 상속세 공제용)</p>' +
          chipHtml("spouse", a.spouse ? "1" : "0", [{ val: "0", label: "없음" }, { val: "1", label: "있음" }]) + "</div>" +
        '<div class="fc-field fc-opt">' +
          '<label class="fc-text"><span>고객 별칭 (선택 · 기본 "상담 고객")</span><input type="text" maxlength="24" placeholder="예: 김○○ 고객" data-text="alias" value="' + esc(a.alias === "상담 고객" ? "" : a.alias) + '" autocomplete="off"></label>' +
          '<label class="fc-text"><span>상담 메모 한 줄 (선택)</span><input type="text" maxlength="120" placeholder="예: 자녀 2명 · 주담대 변동금리" data-text="memo" value="' + esc(a.memo) + '" autocomplete="off"></label>' +
        "</div>";
    }
    return '<div class="fc-wizard">' +
      '<div class="fc-progress">' +
        '<div class="fc-progress-top"><span>STEP ' + (i + 1) + " / " + STEPS.length + "</span><b>" + esc(STEPS[i]) + "</b><em>" + pct + "%</em></div>" +
        '<div class="fc-progress-bar"><i style="width:' + pct + '%"></i></div>' +
        '<ol class="fc-dots">' + dots + "</ol>" +
      "</div>" +
      '<div class="fc-step" data-step="' + i + '">' + body + "</div>" +
      '<div class="fc-nav">' +
        '<button type="button" class="fc-btn fc-btn--wide" data-act="prev"' + (i === 0 ? " disabled" : "") + ">← 이전</button>" +
        (i === STEPS.length - 1
          ? '<button type="button" class="fc-btn fc-btn--wide is-primary" data-act="finish">✅ 진단 결과 보기</button>'
          : '<button type="button" class="fc-btn fc-btn--wide is-primary" data-act="next">다음 →</button>') +
      "</div>" +
      recordsHtml() +
      "</div>";
  }

  /* ── 결과 상담카드 ──────────────────────────────────── */
  function gaugeHtml(pct, tone) {
    const w = clamp(Math.round(pct), 0, 100);
    return '<div class="fc-gauge fc-tone-' + tone + '" role="img" aria-label="' + w + '%"><i style="width:' + w + '%"></i></div>';
  }
  function metricCardHtml(m) {
    const v = m.key === "cash"
      ? '<ul class="fc-metric-rows">' +
          '<li><span>권장 비상금</span><b>3~6개월 (' + fmtMan(m.recommendedMin) + "~" + fmtMan(m.recommendedMax) + ")</b></li>" +
          "<li><span>현재 비상금</span><b>" + esc(m.emergencyLabel) + (m.shortfall > 0 ? " · 부족 " + fmtMan(m.shortfall) : " · 충족") + "</b></li>" +
          "<li><span>총부채</span><b>" + fmtMan(m.loanBalance) + " · 연소득의 " + m.debtRatio + "배</b></li>" +
          "<li><span>추정 월 상환부담</span><b>" + fmtMan(m.monthlyRepay) + " (소득의 " + m.debtBurdenPct + "%) · 저축률 " + m.savingRate + "%</b></li>" +
        "</ul>"
      : m.key === "coverage"
      ? '<ul class="fc-metric-rows">' +
          "<li><span>실손의료비</span><b>" + esc(m.silsonLabel) + (m.silsonKey === "unknown" ? " (증권 확인 필요)" : "") + "</b></li>" +
          "<li><span>3대 진단비 체감</span><b>" + esc(m.dx3Label) + "</b></li>" +
          "<li><span>권장 사망·장해</span><b>" + fmtMan(m.recDeath) + "</b></li>" +
          "<li><span>3대 권장금액</span><b>암 " + fmtMan(m.recCancer) + " · 뇌 " + fmtMan(m.recBrain) + " · 심 " + fmtMan(m.recHeart) + "</b></li>" +
          "<li><span>월 보험료</span><b>" + fmtMan(m.premium) + " (월소득의 " + m.premiumRatio + "%)</b></li>" +
        "</ul>"
      : m.key === "retirement"
      ? '<ul class="fc-metric-rows">' +
          "<li><span>희망 은퇴나이</span><b>" + m.retireAge + "세 · 은퇴기간 " + m.retireYears + "년(90세까지)</b></li>" +
          "<li><span>월 희망생활비 − 공적연금</span><b>" + fmtMan(m.retireMonthly) + " − " + fmtMan(m.publicPension) + " = " + fmtMan(m.monthlyGap) + "</b></li>" +
          "<li><span>필요자금</span><b>" + fmtMan(m.need) + "</b></li>" +
          "<li><span>준비 연금·퇴직자산</span><b>" + fmtMan(m.assets) + " (준비율 " + m.readiness + "%)</b></li>" +
          (m.monthlySavingNeeded > 0
            ? "<li><span>은퇴까지 " + m.yearsToRetire + "년</span><b>월 " + fmtMan(m.monthlySavingNeeded) + " 필요</b></li>"
            : "<li><span>은퇴까지</span><b>" + m.yearsToRetire + "년 남음</b></li>") +
        "</ul>"
      : '<ul class="fc-metric-rows">' +
          "<li><span>순자산 구간</span><b>" + esc(m.bandLabel) + " (중간값 " + fmtMan(m.netWorth) + " 가정)</b></li>" +
          "<li><span>공제</span><b>일괄 5억" + (m.spouseDeduction ? " + 배우자 5억" : "") + " = " + fmtMan(m.deduction) + "</b></li>" +
          "<li><span>과세표준</span><b>" + fmtMan(m.taxable) + "</b></li>" +
          "<li><span>간이 예상 세액</span><b>약 " + fmtMan(m.tax) + " (실효 " + m.effectivePct + "%)</b></li>" +
        "</ul>";
    return '<article class="fc-metric fc-tone-' + m.tone + '">' +
      '<div class="fc-metric-head"><span class="fc-metric-ico" aria-hidden="true">' + m.icon + "</span><h4>" + esc(m.title) + "</h4>" +
      '<b class="fc-metric-score">' + (m.key === "inheritance" ? m.effectivePct + "%" : m.score) + "</b></div>" +
      '<p class="fc-metric-big">' + esc(m.big) + "</p>" +
      gaugeHtml(m.key === "inheritance" ? m.gauge : m.score, m.tone) +
      '<p class="fc-gauge-cap">' + (m.key === "inheritance" ? "예상 세부담률 (게이지 30% 기준)" : m.key === "retirement" ? "은퇴 준비율" : m.key === "coverage" ? "보장 점검 점수 (100점)" : "건전성 점수 (100점)") + "</p>" +
      v +
      '<p class="fc-formula">산식: ' + esc(m.formula) + "</p>" +
      "</article>";
  }

  function recordsHtml() {
    const recs = state.store && state.store.records ? state.store.records : [];
    if (!recs.length) {
      return '<div class="fc-records"><h4>🗂 최근 진단 기록 <span>최대 20건 · 이 브라우저에만 저장</span></h4>' +
        '<p class="fc-rec-empty">아직 저장된 진단이 없어요. 6스텝을 마치면 자동으로 여기에 보관돼요.</p></div>';
    }
    const items = recs.map((r) => {
      const res = compute(r.answers);
      const top = res.priorities[0];
      const cur = r.id === state.recordId;
      return '<li class="fc-rec' + (cur ? " is-current" : "") + '">' +
        '<div class="fc-rec-main"><b>' + esc(r.alias || "상담 고객") + (cur ? ' <em>보는 중</em>' : "") + "</b>" +
        "<span>" + esc(r.date || "") + " · " + esc(top.title) + " · " + esc(top.sevLabel) + "</span></div>" +
        '<div class="fc-rec-acts">' +
          '<button type="button" class="fc-btn fc-btn--sm" data-act="rec-load" data-id="' + esc(r.id) + '">불러오기</button>' +
          '<button type="button" class="fc-btn fc-btn--sm is-danger" data-act="rec-del" data-id="' + esc(r.id) + '">삭제</button>' +
        "</div></li>";
    }).join("");
    return '<div class="fc-records"><h4>🗂 최근 진단 기록 <span>최대 20건 · 이 브라우저에만 저장</span></h4><ul class="fc-rec-list">' + items + "</ul></div>";
  }

  function resultHtml() {
    const res = state.result || compute(state.answers);
    const a = res.answers;
    const top3 = res.priorities.map((it) =>
      '<li class="fc-top3-item fc-sev-' + it.tone + '">' +
        '<span class="fc-rank" aria-hidden="true">' + it.rank + "</span>" +
        '<div class="fc-top3-body">' +
          '<div class="fc-top3-title"><span class="fc-top3-ico" aria-hidden="true">' + it.icon + "</span>" + esc(it.title) +
            '<span class="fc-sev">' + esc(it.sevLabel) + "</span></div>" +
          '<p class="fc-top3-reason">' + esc(it.reason) + "</p>" +
          '<p class="fc-top3-action"><b>지금 바로:</b> ' + esc(it.action) + "</p>" +
        "</div></li>"
    ).join("");
    const metrics = res.metrics.map((m) => metricCardHtml(m)).join("");
    const checks = res.todayActions.map((t, idx) => {
      const on = !!state.checked[idx];
      return '<button type="button" class="fc-check' + (on ? " is-done" : "") + '" role="checkbox" aria-checked="' + (on ? "true" : "false") + '" data-act="chk" data-idx="' + idx + '">' +
        '<span class="fc-check-box" aria-hidden="true">' + (on ? "✓" : "") + "</span><span>" + esc(t) + "</span></button>";
    }).join("");
    const next = res.next
      ? '<p class="fc-next">다음 순위: ' + res.next.icon + " <b>" + esc(res.next.title) + "</b> · " + esc(sevLabel(res.next.sev)) + " — " + esc(res.next.action) + "</p>"
      : "";
    const prevHidden = state.previewOpen ? "" : " hidden";
    return '<div class="fc-result">' +
      '<div class="fc-res-head">' +
        '<div class="fc-res-head-main">' +
          '<p class="fc-res-eyebrow">🧭 1분 재무진단 결과 · ' + esc(res.date) + "</p>" +
          '<h3 class="fc-res-title">' + esc(a.alias) + "</h3>" +
          '<p class="fc-res-sub">' + esc(res.summaryLine) + "</p>" +
          (a.memo ? '<p class="fc-res-memo">📝 ' + esc(a.memo) + "</p>" : "") +
        "</div>" +
        '<div class="fc-res-head-actions">' +
          '<button type="button" class="fc-btn fc-btn--sm" data-act="edit">✏️ 입력 수정</button>' +
          '<button type="button" class="fc-btn fc-btn--sm" data-act="restart">🔁 새 진단</button>' +
        "</div>" +
      "</div>" +

      '<section class="fc-top3">' +
        '<div class="fc-sec-head"><h4>🎯 지금 가장 먼저 볼 TOP 3</h4><span>점수·부족도 기반 자동 정렬</span></div>' +
        '<ol class="fc-top3-list">' + top3 + "</ol>" +
        next +
      "</section>" +

      '<section class="fc-metrics-sec">' +
        '<div class="fc-sec-head"><h4>📊 4대 핵심 지표</h4><span>참고용 어림값 · 산식은 카드 하단</span></div>' +
        '<div class="fc-metrics">' + metrics + "</div>" +
      "</section>" +

      '<section class="fc-today">' +
        '<div class="fc-sec-head"><h4>✅ 오늘 바로 챙길 1가지</h4><span>눌러서 체크</span></div>' +
        '<div class="fc-checks">' + checks + "</div>" +
      "</section>" +

      '<section class="fc-actions-sec">' +
        '<div class="fc-actions">' +
          '<button type="button" class="fc-btn is-primary" data-act="copy-kakao">📋 카톡 발송용 5줄 요약 복사</button>' +
          '<button type="button" class="fc-btn" data-act="toggle-preview" aria-expanded="' + (state.previewOpen ? "true" : "false") + '">👀 요약 미리보기</button>' +
          '<button type="button" class="fc-btn" data-act="print">🖨️ A4 한 장 리포트 인쇄/PDF</button>' +
          '<button type="button" class="fc-btn is-accent" data-act="handoff">🛡️ 보장분석 탭으로 이어가기</button>' +
        "</div>" +
        '<pre class="fc-kakao-preview" id="fcKakaoPreview"' + prevHidden + ">" + esc(res.kakao) + "</pre>" +
        '<p class="fc-note">🛡️ 이어가기: 보장분석 탭에 ‘' + esc(a.alias) + "’ 고객(나이·실손 세대·메모)으로 불러와요. 같은 이름·출생연도 고객이 있으면 그 고객을 업데이트해요. · 📋 복사는 고객에게 보내기 전 내용을 꼭 확인해 주세요.</p>" +
      "</section>" +

      recordsHtml() +
      "</div>";
  }

  /* ── A4 한 장 리포트 (인쇄/PDF 전용) ───────────────── */
  function buildReportHtml(res) {
    const a = res.answers;
    const top = res.priorities.map((it) =>
      '<li><b>' + it.rank + ". " + esc(it.title) + "</b> <span class=\"fcr-sev\">[" + esc(it.sevLabel) + "]</span> " + esc(it.reason) +
      '<em>→ 지금 바로: ' + esc(it.action) + "</em></li>"
    ).join("");
    const kpis = res.metrics.map((m) =>
      '<div class="fcr-kpi">' +
        "<span>" + m.icon + " " + esc(m.title) + "</span>" +
        "<b>" + esc(m.big) + "</b>" +
        '<div class="fcr-gauge fc-tone-' + m.tone + '"><i style="width:' + clamp(Math.round(m.key === "inheritance" ? m.gauge : m.score), 0, 100) + '%"></i></div>' +
        "<small>" + esc(m.key === "inheritance" ? "실효 " + m.effectivePct + "% · 과세표준 " + fmtMan(m.taxable) : m.key === "retirement" ? "준비율 " + m.readiness + "%" : "점수 " + m.score + " / 100") + "</small>" +
      "</div>"
    ).join("");
    const todo = res.todayActions.map((t) => "<li>" + esc(t) + "</li>").join("");
    const inputRows = [
      ["나이·가구", esc(res.ageLabel) + " · " + esc(res.householdLabel)],
      ["연소득 / 월 생활비", fmtMan(a.annualIncome) + "(월 " + fmtMan(Math.round(a.annualIncome / 12)) + ") / " + fmtMan(a.monthlyExpense)],
      ["월 저축여력", fmtMan(a.monthlySaving)],
      ["대출 잔액 / 비상금", fmtMan(a.loanBalance) + " / " + fmtMonths(a.emergencyMonths)],
      ["실손 / 3대 진단비", res.coverage.silsonLabel + " / " + res.coverage.dx3Label + " · 월 보험료 " + fmtMan(a.monthlyPremium)],
      ["은퇴나이 / 월 희망생활비", a.retireAge + "세 / " + fmtMan(a.retireMonthly)],
      ["예상 공적연금 / 연금·퇴직자산", fmtMan(a.publicPension) + " / " + fmtMan(a.retirementAssets)],
      ["순자산 구간 / 배우자", NET_WORTH_BANDS[a.netWorthBand].label + " / " + (a.spouse ? "있음" : "없음")],
    ].map((r) => "<tr><th>" + r[0] + "</th><td>" + r[1] + "</td></tr>").join("");

    return '<div class="fcr-sheet">' +
      '<header class="fcr-head">' +
        '<div><p class="fcr-brand">든든한금융파트너스 · 1분 재무진단</p><h1 class="fcr-title">1분 재무·보장 진단 요약카드</h1></div>' +
        '<div class="fcr-meta"><b>' + esc(a.alias) + "</b><span>진단일 " + esc(res.date) + "</span></div>" +
      "</header>" +
      '<p class="fcr-lead">' + esc(res.summaryLine) + (a.memo ? " · " + esc(a.memo) : "") + "</p>" +
      '<div class="fcr-kpis">' + kpis + "</div>" +
      '<section class="fcr-sec"><h2>1. 우선순위 TOP 3</h2><ol class="fcr-top3">' + top + "</ol></section>" +
      '<section class="fcr-sec"><h2>2. 오늘 바로 챙길 1가지</h2><ul class="fcr-todo">' + todo + "</ul></section>" +
      '<section class="fcr-sec"><h2>3. 입력 요약</h2><table class="fcr-table">' + inputRows + "</table></section>" +
      '<footer class="fcr-foot">' +
        '<p>※ 본 자료는 상담 정리를 위한 참고용 간이 어림값이며 보험 가입 권유·세무 자문이 아닙니다. 권장 보장금액은 일반적 재무설계 가이드라인을 참고한 자체 간이 기준이고, 은퇴 부족자금은 물가·운용수익을 반영하지 않은 단순 계산이며, 간이 상속세는 순자산 구간 중간값과 일괄공제 5억(배우자 있으면 +5억)만 반영한 어림값으로 실제 세액과 다릅니다. 실제 보장·세액은 증권과 세무 상담으로 확인하세요. 연금 안내는 공적·퇴직연금 및 일반·변액 연금보험 기준입니다. 이 리포트는 브라우저에만 저장된 입력값으로 만들었습니다.</p>' +
        '<div class="fcr-sign"><span>상담 설계사 <i></i></span><span>고객 확인 <i></i></span><span>날짜 <i></i></span></div>' +
      "</footer>" +
      "</div>";
  }

  /* ── 토스트 ─────────────────────────────────────────── */
  function toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* ── 복사 / 인쇄 / 보장분석 연동 ────────────────────── */
  function fallbackCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand && document.execCommand("copy");
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  function copyText(text, cb) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => cb(true), () => cb(fallbackCopy(text)));
        return;
      }
    } catch (e) { /* fall through */ }
    cb(fallbackCopy(text));
  }

  let printTimer = null;
  function doPrint() {
    const res = state.result || compute(state.answers);
    const art = document.getElementById("fcReport");
    if (!art) return;
    art.innerHTML = buildReportHtml(res);
    art.hidden = false;
    document.body.classList.add("print-fincheck");
    const cleanup = () => {
      document.body.classList.remove("print-fincheck");
      if (printTimer) { clearTimeout(printTimer); printTimer = null; }
    };
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (e) { /* ignore */ }
    printTimer = setTimeout(cleanup, 4000);
  }

  function doHandoff() {
    const res = state.result;
    if (!res) return;
    const a = res.answers;
    const payload = {
      name: a.alias || "상담 고객",
      birthYear: res.birthYear,
      silson: a.silson === "unknown" ? null : a.silson,
      memo: "1분 재무진단 연동" + (a.memo ? " · " + a.memo : "") + " · 진단일 " + res.date,
      at: Date.now(),
    };
    try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(payload)); } catch (e) { /* ignore */ }
    // 🛡️ 보장분석 탭으로 전환 (app.js 의 서브탭 클릭 핸들러가 setView("coverage") 를 호출)
    const btn = document.querySelector('#subSwitch .subswitch-btn[data-view="coverage"]');
    if (btn) btn.click();
    let applied = false;
    try {
      if (root.PickleCoverage && typeof root.PickleCoverage.handoff === "function") {
        applied = !!root.PickleCoverage.handoff(payload);
      }
    } catch (e) { applied = false; }
    if (applied) {
      try { localStorage.removeItem(HANDOFF_KEY); } catch (e) { /* ignore */ }
      toast("🛡️ 보장분석 탭으로 이동 · ‘" + payload.name + "’ 고객으로 불러왔어요");
    } else {
      toast("🛡️ 보장분석 탭으로 이동했어요 · 고객 추가에서 ‘" + payload.name + "’를 불러올 수 있어요");
    }
  }

  /* ── 상태 저장(초안) ────────────────────────────────── */
  function persistDraft() {
    if (!state.store) state.store = emptyStore();
    state.store.draft = { answers: state.answers, step: state.step, screen: state.screen, at: Date.now() };
    saveStore(state.store);
  }
  function saveRecord() {
    const res = state.result;
    if (!res) return;
    if (!state.store) state.store = emptyStore();
    const rec = {
      id: uid("fc"),
      date: res.date,
      at: Date.now(),
      alias: res.answers.alias,
      memo: res.answers.memo,
      answers: res.answers,
    };
    state.store.records = [rec].concat((state.store.records || []).filter((r) => r && r.id)).slice(0, MAX_RECORDS);
    state.recordId = rec.id;
    state.store.draft = { answers: state.answers, step: state.step, screen: "result", recordId: rec.id, at: Date.now() };
    saveStore(state.store);
  }

  /* ── 이벤트 ─────────────────────────────────────────── */
  function finishDiagnosis() {
    state.result = compute(state.answers);
    state.screen = "result";
    state.previewOpen = false;
    state.checked = {};
    saveRecord();
    render();
    toast("진단 완료 · 최근 진단 기록에 저장했어요");
    const host = document.getElementById("fcRoot");
    if (host && host.scrollIntoView) { try { host.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* ignore */ } }
  }

  function onClick(e) {
    const btn = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === "pick") {
      const key = btn.dataset.key;
      const raw = btn.dataset.val;
      if (key === "spouse") state.answers.spouse = raw === "1";
      else if (key === "emergencyMonths" || key === "retireAge") state.answers[key] = Number(raw);
      else state.answers[key] = raw;
      state.answers = normalizeAnswers(state.answers);
      persistDraft();
      render();
    } else if (act === "set") {
      const key = btn.dataset.key;
      state.answers[key] = Number(btn.dataset.val);
      state.answers = normalizeAnswers(state.answers);
      persistDraft();
      render();
    } else if (act === "next") {
      if (state.step < STEPS.length - 1) { state.step += 1; persistDraft(); render(); }
    } else if (act === "prev") {
      if (state.step > 0) { state.step -= 1; persistDraft(); render(); }
    } else if (act === "finish") {
      finishDiagnosis();
    } else if (act === "edit") {
      state.screen = "wizard"; state.step = 0; state.previewOpen = false;
      persistDraft(); render();
    } else if (act === "restart") {
      state.answers = normalizeAnswers({});
      state.step = 0; state.screen = "wizard"; state.result = null; state.recordId = null;
      state.previewOpen = false; state.checked = {};
      persistDraft(); render();
    } else if (act === "toggle-preview") {
      state.previewOpen = !state.previewOpen;
      const pv = document.getElementById("fcKakaoPreview");
      if (pv) pv.hidden = !state.previewOpen;
      btn.setAttribute("aria-expanded", state.previewOpen ? "true" : "false");
    } else if (act === "copy-kakao") {
      const res = state.result;
      if (!res) return;
      copyText(res.kakao, (ok) => {
        toast(ok ? "📋 카톡 5줄 요약을 복사했어요 · 카톡에 붙여넣으세요" : "복사가 막혔어요 · 미리보기를 길게 눌러 복사해 주세요");
        if (ok) { state.previewOpen = true; const pv = document.getElementById("fcKakaoPreview"); if (pv) pv.hidden = false; }
      });
    } else if (act === "print") {
      doPrint();
    } else if (act === "handoff") {
      doHandoff();
    } else if (act === "chk") {
      const idx = Number(btn.dataset.idx);
      state.checked[idx] = !state.checked[idx];
      btn.classList.toggle("is-done", !!state.checked[idx]);
      btn.setAttribute("aria-checked", state.checked[idx] ? "true" : "false");
      const box = btn.querySelector(".fc-check-box");
      if (box) box.textContent = state.checked[idx] ? "✓" : "";
    } else if (act === "rec-load") {
      const id = btn.dataset.id;
      const rec = (state.store.records || []).filter((r) => r.id === id)[0];
      if (!rec) return;
      state.answers = normalizeAnswers(rec.answers);
      state.result = compute(state.answers);
      if (rec.date) state.result.date = rec.date;
      state.screen = "result";
      state.recordId = rec.id;
      state.previewOpen = false;
      state.checked = {};
      persistDraft();
      render();
      toast("진단 기록을 불러왔어요 · " + (rec.alias || "상담 고객"));
    } else if (act === "rec-del") {
      const id = btn.dataset.id;
      state.store.records = (state.store.records || []).filter((r) => r.id !== id);
      if (state.recordId === id) state.recordId = null;
      saveStore(state.store);
      render();
      toast("진단 기록을 삭제했어요");
    }
  }

  function onInput(e) {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (t.dataset.range) {
      const key = t.dataset.range;
      state.answers[key] = Number(t.value);
      state.answers = normalizeAnswers(state.answers);
      const out = document.querySelector('#fcRoot [data-out="' + key + '"]');
      if (out) out.textContent = sliderOut(key, state.answers[key]);
      updateDerived();
      syncPresets(key);
      persistDraft();
    } else if (t.dataset.text) {
      const key = t.dataset.text;
      if (key === "birthYear") {
        const v = t.value.trim();
        state.answers.birthYear = v ? Number(v) : null;
      } else if (key === "alias") {
        state.answers.alias = t.value || "상담 고객";
      } else if (key === "memo") {
        state.answers.memo = t.value;
      }
    }
  }

  function onChange(e) {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (t.dataset.range || t.dataset.text) {
      state.answers = normalizeAnswers(state.answers);
      persistDraft();
      if (t.dataset.text === "birthYear") render(); // 만 나이 파생값 표시 갱신
    }
  }

  function bind() {
    if (state.bound) return;
    const section = document.getElementById(VIEW_ID);
    if (!section) return;
    state.bound = true;
    section.addEventListener("click", onClick);
    section.addEventListener("input", onInput);
    section.addEventListener("change", onChange);
  }

  /* ── 초기화 & 렌더 ──────────────────────────────────── */
  function init() {
    state.store = loadStore();
    const d = state.store.draft;
    if (d && d.answers) {
      state.answers = normalizeAnswers(d.answers);
      state.step = clamp(Number(d.step) || 0, 0, STEPS.length - 1);
      state.screen = d.screen === "result" ? "result" : "wizard";
      state.recordId = d.recordId || null;
      if (state.screen === "result") state.result = compute(state.answers);
    }
  }

  function render() {
    init0();
    bind();
    const host = document.getElementById("fcRoot");
    if (!host) return;
    const art = document.getElementById("fcReport");
    if (art && !document.body.classList.contains("print-fincheck")) art.hidden = true;
    host.innerHTML = state.screen === "result" && state.result ? resultHtml() : wizardHtml();
  }

  let inited = false;
  function init0() {
    if (inited) return;
    inited = true;
    init();
  }

  window.PickleFincheck = {
    render: render,
    storeKey: LS_KEY,
    handoffKey: HANDOFF_KEY,
    compute: compute,
    getState: () => state,
  };
})();
