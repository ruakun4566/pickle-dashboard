/* =========================================================
   👨‍👧 2대연금 계산기 · A4 리포트
   · 상품: IBK 연금액 평생보증받는 변액연금보험2611 (연금저축 아님 · 변액연금보험·최저연금보증)
   · 요율·지급률·보너스·계산식은 work/pension-comparison-app/monthly.js · data/monthly-data.js
     (IBK 실제 백데이터)와 100% 동일하게 이식했다.
   · 부모(계약자)가 납입하고 자녀(피보험자)가 연금을 받는 2대연금 설계용 계산기.
   · 입력값은 이 기기 localStorage 에만 저장(공유 모드에서는 pickle-daily-share- 키로 분리).
   ========================================================= */
(function () {
  "use strict";

  /* ── IBK 실제 요율 데이터 (monthly-data.js 원본과 동일) ───────────── */
  const IBK = {
    id: "ibk",
    productType: "변액",
    name: "IBK",
    productName: "IBK 연금액 평생보증받는 변액연금보험2611",
    r1: 8.0, r2: 5.0, r1Limit: 20,
    monthlyFactor: 1.011536,
    maxStartAge: 80,
    minMonthly: 100000,
    minTotalYears: 12,
    minDeferYears: 5,
    allowedPayYears: [5, 7, 10, 12, 15, 20],
    is85Allowed: false,
    deathBaseType: "base",
    deathBenefit: "연금기준액 (연금개시 후 기수령 연금액 차감)",
    bondRatio: "채권비율 50% 이상",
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

  const KAKAO_URL = "http://pf.kakao.com/_QZdWX";
  const STORE_KEY = "pickle-daily-twogen-v1";
  const SHARE_PREFIX = "pickle-daily-share-";

  const DEFAULTS = {
    ownerMode: "dob",           // dob | age
    childMode: "dob",           // dob | age
    ownerDob: "1980-01-01",     // 일반 예시 생년월일(개인정보 아님)
    childDob: "2020-01-01",     // 일반 예시 생년월일(개인정보 아님)
    ownerAgeInput: 47,
    childAgeInput: 7,
    gender: "남",
    monthly: 300000,
    payYears: 10,
    startAge: 30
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

  /* ── 나이 계산 (pension-comparison-app monthly.js 와 동일) ─────────
     보험나이: 생일 기준 6개월 초과 시 +1세 */
  function insuranceAge(dobStr, refDate) {
    if (!dobStr) return null;
    const dob = new Date(dobStr + "T00:00:00");
    if (isNaN(dob.getTime())) return null;
    let years = refDate.getFullYear() - dob.getFullYear();
    let months = refDate.getMonth() - dob.getMonth();
    const days = refDate.getDate() - dob.getDate();
    if (days < 0) months -= 1;
    if (months < 0) { years -= 1; months += 12; }
    return Math.max(0, months >= 6 ? years + 1 : years);
  }
  function fullAge(dobStr, refDate) {
    if (!dobStr) return null;
    const dob = new Date(dobStr + "T00:00:00");
    if (isNaN(dob.getTime())) return null;
    let years = refDate.getFullYear() - dob.getFullYear();
    const rm = refDate.getMonth() - dob.getMonth();
    if (rm < 0 || (rm === 0 && refDate.getDate() < dob.getDate())) years -= 1;
    return years;
  }
  function personAge(mode, dob, ageInput, ref) {
    if (mode === "age") {
      const a = Math.round(Number(ageInput));
      if (!isFinite(a) || a < 0 || a > 120) return { ok: false, age: null, full: null, reason: "나이는 0~120세로 입력하세요" };
      return { ok: true, age: a, full: a };
    }
    if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return { ok: false, age: null, full: null, reason: "생년월일을 입력하세요" };
    const d = new Date(dob + "T00:00:00");
    if (isNaN(d.getTime())) return { ok: false, age: null, full: null, reason: "생년월일을 확인하세요" };
    const today0 = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
    if (d > today0) return { ok: false, age: null, full: null, reason: "생년월일이 오늘보다 미래입니다" };
    const age = insuranceAge(dob, ref);
    const full = fullAge(dob, ref);
    if (age == null) return { ok: false, age: null, full: null, reason: "생년월일을 확인하세요" };
    return { ok: true, age: age, full: full };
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
        if (saved[k] !== undefined && saved[k] !== null) s[k] = saved[k];
      });
    }
    s.ownerMode = s.ownerMode === "age" ? "age" : "dob";
    s.childMode = s.childMode === "age" ? "age" : "dob";
    s.gender = s.gender === "여" ? "여" : "남";
    s.monthly = clamp(Math.round(parseNum(s.monthly)), 0, 50000000);
    s.payYears = IBK.allowedPayYears.indexOf(Number(s.payYears)) >= 0 ? Number(s.payYears) : 10;
    s.startAge = clamp(Math.round(parseNum(s.startAge)), 30, 80);
    s.ownerAgeInput = clamp(Math.round(parseNum(s.ownerAgeInput)), 0, 120);
    s.childAgeInput = clamp(Math.round(parseNum(s.childAgeInput)), 0, 120);
    state = s;
  }
  function saveState() {
    try { localStorage.setItem(storageKey(), JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  /* ── 계산 (monthly.js calc() 의 IBK 계산을 그대로 이식) ───────── */
  function compute(refDate) {
    const ref = refDate || new Date();
    const owner = personAge(state.ownerMode, state.ownerDob, state.ownerAgeInput, ref);
    const child = personAge(state.childMode, state.childDob, state.childAgeInput, ref);

    const out = {
      ref: ref,
      valid: false, reasons: [],
      ownerAge: owner.age, childAge: child.age,
      ownerFull: owner.full, childFull: child.full,
      ownerValid: owner.ok, childValid: child.ok,
      gap: (owner.ok && child.ok) ? (owner.age - child.age) : null,
      gender: state.gender, monthly: state.monthly, payYears: state.payYears, startAge: state.startAge
    };

    const reasons = [];
    if (!owner.ok) reasons.push("계약자: " + (owner.reason || "생년월일/나이를 확인하세요"));
    if (!child.ok) reasons.push("피보험자: " + (child.reason || "생년월일/나이를 확인하세요"));
    if (owner.ok && child.ok && owner.age < child.age) reasons.push("계약자 나이가 피보험자보다 어립니다");

    const p = {
      gender: state.gender === "여" ? "여자" : "남자",
      monthly: state.monthly,
      payYears: state.payYears,
      startAge: state.startAge,
      currentAge: child.ok ? child.age : 0
    };

    const totalYears = p.startAge - p.currentAge;
    const deferYears = totalYears - p.payYears;
    const principal = p.monthly * 12 * p.payYears;

    const r1 = IBK.r1 / 100;
    const r2 = IBK.r2 / 100;
    const intDuringPay = p.monthly * r1 * p.payYears * (12 * p.payYears + 1) / 2;
    const afterPayBase = principal + intDuringPay;

    const limit = IBK.r1Limit;
    const d1 = Math.max(0, Math.min(deferYears, limit - p.payYears));
    const d2 = Math.max(0, deferYears - d1);
    const pensionBase = afterPayBase + principal * r1 * d1 + principal * r2 * d2;
    const accumRate = principal > 0 ? (pensionBase / principal) * 100 : 0;

    const minStartAge = IBK.rates[0].minAge;
    let ageRow = null;
    for (let i = 0; i < IBK.rates.length; i++) {
      if (p.startAge >= IBK.rates[i].minAge && p.startAge <= IBK.rates[i].maxAge) { ageRow = IBK.rates[i]; break; }
    }
    const condStartAge = Boolean(ageRow) && p.startAge >= minStartAge && p.startAge <= IBK.maxStartAge;
    const condPeriod = totalYears >= IBK.minTotalYears;
    const condDefer = deferYears >= IBK.minDeferYears;
    const condMinPay = p.monthly >= IBK.minMonthly;
    const condPayYears = IBK.allowedPayYears.indexOf(p.payYears) >= 0;

    let bonusPct = 0;
    for (let b = 0; b < IBK.bonuses.length; b++) {
      if (totalYears >= IBK.bonuses[b].minY && totalYears <= IBK.bonuses[b].maxY) { bonusPct = IBK.bonuses[b].pct; break; }
    }

    if (child.ok) {
      if (totalYears <= 0 || deferYears < 0) reasons.push("기간오류");
      if (!condPayYears) reasons.push(IBK.allowedPayYears.join("·") + "년납만 가능");
      if (!condStartAge) reasons.push("개시연령(" + minStartAge + "~" + IBK.maxStartAge + "세)");
      if (!condPeriod) reasons.push("최소유지 " + IBK.minTotalYears + "년");
      if (!condDefer) reasons.push("최소거치 " + IBK.minDeferYears + "년");
      if (!condMinPay) reasons.push("최저 " + comma(IBK.minMonthly) + "원");
    }

    Object.assign(out, {
      totalYears: totalYears, deferYears: deferYears, d1: d1, d2: d2,
      principal: principal, intDuringPay: intDuringPay, afterPayBase: afterPayBase,
      pensionBase: pensionBase, accumRate: accumRate, bonusPct: bonusPct,
      ageRow: ageRow,
      condStartAge: condStartAge, condPeriod: condPeriod, condDefer: condDefer,
      condMinPay: condMinPay, condPayYears: condPayYears,
      reasons: reasons,
      valid: reasons.length === 0
    });
    if (!out.valid) return out;

    const baseRate = p.gender === "남자" ? ageRow.male : ageRow.female;
    const effRate = baseRate * (1 + bonusPct / 100);
    const annual = pensionBase * (effRate / 100);
    const monthlyPay = (annual / 12) * IBK.monthlyFactor;
    const recoverYears = annual > 0 ? Math.ceil(principal / annual) : null;

    out.baseRate = baseRate;
    out.effRate = effRate;
    out.annual = annual;
    out.monthlyPay = monthlyPay;
    out.recoverYears = recoverYears;
    out.recoverAge = recoverYears ? p.startAge + recoverYears : null;
    out.recoverTotal = recoverYears ? annual * recoverYears : null;
    out.breakEvenAge = annual > 0 ? p.startAge - 1 + principal / annual : null;
    out.cum140 = annual * (140 - p.startAge + 1);
    out.milestones = milestoneRows(out);
    return out;
  }

  /* 시점별 마일스톤 — 누적 수령액은 monthly.js 의 cum80/cum100 과 같은 방식
     (개시나이 연도 포함: annual × (나이 − 개시나이 + 1)) */
  function milestoneRows(r) {
    const gap = r.gap;
    const defs = [
      { key: "start", label: "연금 개시", cls: "is-pay", childAge: r.startAge, ownerAge: r.startAge + gap, note: "첫 해 수령(1회차) 기준" },
      { key: "owner100", label: "계약자 100세", cls: "is-owner", childAge: 100 - gap, ownerAge: 100 },
      { key: "owner110", label: "계약자 110세", cls: "is-owner", childAge: 110 - gap, ownerAge: 110 },
      { key: "child100", label: "피보험자 100세", cls: "", childAge: 100, ownerAge: 100 + gap },
      { key: "child110", label: "피보험자 110세", cls: "", childAge: 110, ownerAge: 110 + gap },
      { key: "child120", label: "피보험자 120세", cls: "", childAge: 120, ownerAge: 120 + gap },
      { key: "child130", label: "피보험자 130세", cls: "", childAge: 130, ownerAge: 130 + gap },
      { key: "child140", label: "피보험자 140세", cls: "", childAge: 140, ownerAge: 140 + gap }
    ];
    defs.forEach((m) => {
      m.na = m.childAge < 0;
      m.preStart = !m.na && m.childAge < r.startAge;
      m.cum = m.preStart || m.na ? 0 : r.annual * (m.childAge - r.startAge + 1);
      m.multiple = (!m.preStart && !m.na && r.principal > 0) ? m.cum / r.principal : 0;
    });
    return defs;
  }

  /* ── SVG 라이프사이클 그래프 ─────────────────────────────────── */
  const PAL_SCREEN = {
    bg: "none",
    text: "var(--ink-2)", muted: "var(--muted)", grid: "var(--line)",
    pay: "var(--accent-soft)", defer: "var(--blue-soft)", receive: "var(--green-soft)",
    curve: "#8a5416", fill: "rgba(164,102,31,.12)", baseline: "#b45309",
    owner: "#a4661f", child: "#4f8163", dot: "#8a5416", ring: "#ffffff"
  };
  const PAL_REPORT = {
    bg: "#ffffff",
    text: "#3a332b", muted: "#7a7166", grid: "#e6e0d6",
    pay: "#f6e9d4", defer: "#e9f1f6", receive: "#e8f1ea",
    curve: "#8a5416", fill: "rgba(164,102,31,.10)", baseline: "#b45309",
    owner: "#a4661f", child: "#4f8163", dot: "#8a5416", ring: "#ffffff"
  };

  function chartSvg(r, pal, opts) {
    if (!r.valid) {
      return '<div class="tg-empty">조건을 충족하면 라이프사이클 그래프가 표시됩니다.</div>';
    }
    const W = (opts && opts.w) || 560, H = (opts && opts.h) || 340;
    const ml = 46, mr = 14, mt = 40, mb = H < 330 ? 44 : 48;
    const xMin = Math.max(0, r.childAge);
    const xMax = 140;
    const plotW = W - ml - mr;
    const plotH = H - mt - mb;
    const sx = (a) => ml + (Math.min(xMax, Math.max(xMin, a)) - xMin) / (xMax - xMin) * plotW;
    const topVal = Math.max(r.annual * (xMax - r.startAge + 1), r.principal) * 1.08;
    const sy = (v) => mt + plotH - (Math.max(0, v) / topVal) * plotH;

    const out = [];
    out.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2대연금 라이프사이클 누적 수령액 그래프" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto">');
    out.push('<title>2대연금 라이프사이클 누적 수령액 그래프</title>');
    if (pal.bg !== "none") out.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="' + pal.bg + '"/>');

    /* 구간 배경: 납입 → 거치 → 연금 수령 */
    const payEnd = Math.min(xMax, r.childAge + r.payYears);
    const xPay0 = sx(xMin), xPay1 = sx(payEnd), xSt = sx(r.startAge), xEnd = sx(xMax);
    if (xPay1 > xPay0) out.push('<rect x="' + xPay0.toFixed(1) + '" y="' + mt + '" width="' + (xPay1 - xPay0).toFixed(1) + '" height="' + plotH + '" fill="' + pal.pay + '"/>');
    if (xSt > xPay1) out.push('<rect x="' + xPay1.toFixed(1) + '" y="' + mt + '" width="' + (xSt - xPay1).toFixed(1) + '" height="' + plotH + '" fill="' + pal.defer + '"/>');
    if (xEnd > xSt) out.push('<rect x="' + xSt.toFixed(1) + '" y="' + mt + '" width="' + (xEnd - xSt).toFixed(1) + '" height="' + plotH + '" fill="' + pal.receive + '"/>');

    /* 구간 이름 */
    const bandLabel = (x0, x1, txt, minW) => {
      if (x1 - x0 < (minW || 24)) return "";
      return '<text x="' + ((x0 + x1) / 2).toFixed(1) + '" y="' + (mt + 12) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + pal.muted + '">' + esc(txt) + '</text>';
    };
    out.push(bandLabel(xPay0, xPay1, "납입", 18));
    out.push(bandLabel(xPay1, xSt, "거치", 18));
    out.push(bandLabel(xSt, xEnd, "연금 수령", 50));

    /* 가로 격자 + y 라벨 */
    const gridVals = [0, r.principal, topVal / 1.08];
    gridVals.forEach((v, i) => {
      const y = sy(v);
      out.push('<line x1="' + ml + '" y1="' + y.toFixed(1) + '" x2="' + (W - mr) + '" y2="' + y.toFixed(1) + '" stroke="' + pal.grid + '" stroke-width="1"' + (i === 0 ? '' : ' stroke-dasharray="2 3"') + '/>');
      out.push('<text x="' + (ml - 5) + '" y="' + (y + 3.2).toFixed(1) + '" text-anchor="end" font-size="9.5" fill="' + pal.muted + '">' + esc(compactWon(v)) + '</text>');
    });
    out.push('<text x="' + ml + '" y="14" font-size="10" font-weight="700" fill="' + pal.muted + '">누적 수령액</text>');

    /* 총 납입원금 기준선 */
    const yPr = sy(r.principal);
    out.push('<line x1="' + ml + '" y1="' + yPr.toFixed(1) + '" x2="' + (W - mr) + '" y2="' + yPr.toFixed(1) + '" stroke="' + pal.baseline + '" stroke-width="1.4" stroke-dasharray="6 4"/>');
    out.push('<text x="' + (W - mr) + '" y="' + (yPr - 5).toFixed(1) + '" text-anchor="end" font-size="9.5" font-weight="700" fill="' + pal.baseline + '">총 납입원금 ' + esc(compactWon(r.principal)) + '원</text>');

    /* 누적 수령액 곡선 + 영역 */
    const xS = sx(r.startAge);
    const cumEnd = r.annual * (xMax - r.startAge + 1);
    const area = 'M ' + sx(xMin).toFixed(1) + ' ' + sy(0).toFixed(1) +
      ' L ' + xS.toFixed(1) + ' ' + sy(0).toFixed(1) +
      ' L ' + xS.toFixed(1) + ' ' + sy(r.annual).toFixed(1) +
      ' L ' + sx(xMax).toFixed(1) + ' ' + sy(cumEnd).toFixed(1) +
      ' L ' + sx(xMax).toFixed(1) + ' ' + sy(0).toFixed(1) + ' Z';
    out.push('<path d="' + area + '" fill="' + pal.fill + '"/>');
    const line = 'M ' + sx(xMin).toFixed(1) + ' ' + sy(0).toFixed(1) +
      ' L ' + xS.toFixed(1) + ' ' + sy(0).toFixed(1) +
      ' L ' + xS.toFixed(1) + ' ' + sy(r.annual).toFixed(1) +
      ' L ' + sx(xMax).toFixed(1) + ' ' + sy(cumEnd).toFixed(1);
    out.push('<path d="' + line + '" fill="none" stroke="' + pal.curve + '" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>');

    /* 피보험자 100~140세 마커(점선 + 점) */
    r.milestones.filter((m) => m.key.indexOf("child") === 0 && !m.na).forEach((m) => {
      if (m.childAge < xMin || m.childAge > xMax) return;
      const x = sx(m.childAge), y = sy(m.cum);
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + sy(0).toFixed(1) + '" stroke="' + pal.child + '" stroke-width="1" stroke-dasharray="2 3" opacity=".55"/>');
      out.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.4" fill="' + pal.child + '" stroke="' + pal.ring + '" stroke-width="1.2"/>');
    });

    /* 계약자 100·110세 세로선 + 라벨 (두 라벨이 겹치지 않게 바깥쪽으로 정렬) */
    const ownerMarks = [
      { age: 100, childAge: 100 - r.gap, anchor: "end", dx: -4 },
      { age: 110, childAge: 110 - r.gap, anchor: "start", dx: 4 }
    ];
    ownerMarks.forEach((o) => {
      if (o.childAge <= xMin || o.childAge > xMax) return;
      const x = sx(o.childAge);
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + mt + '" x2="' + x.toFixed(1) + '" y2="' + sy(0).toFixed(1) + '" stroke="' + pal.owner + '" stroke-width="1.3" stroke-dasharray="4 3"/>');
      out.push('<text x="' + (x + o.dx).toFixed(1) + '" y="' + (mt - 14) + '" text-anchor="' + o.anchor + '" font-size="10.5" font-weight="800" fill="' + pal.owner + '">계약자 ' + o.age + '세</text>');
      out.push('<text x="' + (x + o.dx).toFixed(1) + '" y="' + (mt - 3) + '" text-anchor="' + o.anchor + '" font-size="9.5" fill="' + pal.muted + '">(자녀 ' + o.childAge + '세)</text>');
      if (o.childAge >= r.startAge) {
        const y = sy(r.annual * (o.childAge - r.startAge + 1));
        out.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.6" fill="' + pal.owner + '" stroke="' + pal.ring + '" stroke-width="1.2"/>');
      }
    });

    /* 원금 회수 1배 마커 */
    if (r.breakEvenAge != null && r.breakEvenAge >= xMin && r.breakEvenAge <= xMax) {
      const bx = sx(r.breakEvenAge), by = sy(r.principal);
      out.push('<path d="M ' + bx.toFixed(1) + ' ' + (by - 5).toFixed(1) + ' L ' + (bx + 5).toFixed(1) + ' ' + by.toFixed(1) + ' L ' + bx.toFixed(1) + ' ' + (by + 5).toFixed(1) + ' L ' + (bx - 5).toFixed(1) + ' ' + by.toFixed(1) + ' Z" fill="' + pal.baseline + '" stroke="' + pal.ring + '" stroke-width="1.1"/>');
      out.push('<text x="' + (bx + 9).toFixed(1) + '" y="' + (by + 15).toFixed(1) + '" font-size="10" font-weight="800" fill="' + pal.baseline + '">원금 회수 1배 (' + r.recoverYears + '년차)</text>');
    }

    /* X축 눈금: 피보험자 나이 + (계약자 나이) */
    const ticks = [xMin];
    for (let a = 20; a <= 140; a += 20) if (a > xMin + 2) ticks.push(a);
    if (ticks[ticks.length - 1] !== 140) ticks.push(140);
    const yAxis = sy(0);
    ticks.forEach((a) => {
      const x = sx(a);
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + yAxis.toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + (yAxis + 4).toFixed(1) + '" stroke="' + pal.grid + '" stroke-width="1.2"/>');
      out.push('<text x="' + x.toFixed(1) + '" y="' + (yAxis + 16).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + pal.text + '">' + (a === xMin && !(opts && opts.compact) ? "가입 " : "") + a + '세</text>');
      out.push('<text x="' + x.toFixed(1) + '" y="' + (yAxis + 28).toFixed(1) + '" text-anchor="middle" font-size="9" fill="' + pal.muted + '">(' + (a + r.gap) + ')</text>');
    });
    out.push('<text x="' + (W - mr) + '" y="' + (H - 3) + '" text-anchor="end" font-size="8.5" fill="' + pal.muted + '">피보험자 나이 · 괄호 = 계약자 나이</text>');

    out.push('</svg>');
    return out.join("");
  }

  function legendHtml() {
    return [
      '<span><i style="background:var(--accent-soft)"></i>납입기간</span>',
      '<span><i style="background:var(--blue-soft)"></i>거치기간</span>',
      '<span><i style="background:var(--green-soft)"></i>연금 수령</span>',
      '<span><i style="background:#8a5416"></i>누적 수령액</span>',
      '<span><i style="width:16px;height:0;border-radius:0;border-top:2px dashed #b45309;background:none"></i>총 납입원금</span>',
      '<span><i style="background:#b45309;border-radius:50%"></i>원금 회수 1배</span>',
      '<span><i style="background:var(--amber)"></i>계약자 100·110세</span>',
      '<span><i style="background:var(--green);border-radius:50%"></i>피보험자 100~140세</span>'
    ].join("");
  }

  /* ── 화면 렌더 ──────────────────────────────────────────────── */
  function ageNote(who, info) {
    if (!info.ok) return info.reason || "생년월일을 입력하세요";
    if (who === "owner") {
      if (state.ownerMode === "age") return "보험나이 " + info.age + "세 기준";
      return "만 " + info.full + "세 · 보험나이 " + info.age + "세";
    }
    if (state.childMode === "age") return "보험나이 " + info.age + "세 기준";
    return "만 " + info.full + "세 · 보험나이 " + info.age + "세";
  }

  function statCell(k, v, sub) {
    return '<div class="tg-stat"><span class="tg-stat-k">' + k + '</span><span class="tg-stat-v">' + v + '</span><span class="tg-stat-sub">' + (sub || "") + '</span></div>';
  }

  function render() {
    const panel = $("#calcPanelTwoGen");
    if (!panel) return;
    const r = compute();
    const today = r.ref;

    /* 나이 안내 문구 */
    const ownerInfo = personAge(state.ownerMode, state.ownerDob, state.ownerAgeInput, today);
    const childInfo = personAge(state.childMode, state.childDob, state.childAgeInput, today);
    const on = $("#tgOwnerAgeNote");
    if (on) on.textContent = ageNote("owner", ownerInfo);
    const cn = $("#tgChildAgeNote");
    if (cn) cn.textContent = ageNote("child", childInfo);

    const warn = $("#tgWarn");
    const res = $("#tgResult");

    if (!r.valid) {
      if (warn) {
        warn.hidden = false;
        warn.textContent = "가입/개시 불가 — " + r.reasons.join(" / ");
      }
      if (res) res.hidden = true;
    } else {
      if (warn) { warn.hidden = true; warn.textContent = ""; }
      if (res) res.hidden = false;

      const startOwnerAge = r.startAge + r.gap;
      const annualEl = $("#tgAnnual");
      if (annualEl) annualEl.textContent = won(r.annual);
      const subEl = $("#tgAnnualSub");
      if (subEl) {
        subEl.textContent = "피보험자 " + r.startAge + "세 개시 · 계약자 " + startOwnerAge + "세 · 매년(연 1회) 동일 보증연금액";
      }
      const stats = $("#tgStats");
      if (stats) {
        stats.innerHTML = [
          statCell("연금개시 시점", "피보험자 " + r.startAge + "세", "계약자 " + startOwnerAge + "세 · 총 " + r.totalYears + "년(납입 " + r.payYears + "년 + 거치 " + r.deferYears + "년)"),
          statCell("총 납입원금", won(r.principal), "월 " + comma(r.monthly) + "원 × 12 × " + r.payYears + "년"),
          statCell("연금기준액", won(r.pensionBase), "원금 대비 " + pct(r.accumRate, 1) + " · 단리 부리(" + r.d1 + "년@8.0% + " + r.d2 + "년@5.0%)"),
          statCell("적용 지급률", pct(r.effRate, 2), "기본 " + pct(r.baseRate, 2) + "(" + (state.gender === "여" ? "여" : "남") + "·" + r.ageRow.minAge + "~" + r.ageRow.maxAge + "세) × 장기유지보너스 +" + r.bonusPct + "%"),
          statCell("월 환산 수령액", won(r.monthlyPay), "연간 ÷ 12 × 월 환산계수 " + IBK.monthlyFactor),
          statCell("원금 회수 1배", r.recoverYears + "년차 · " + r.recoverAge + "세", "1배 도달 누적 " + won(r.recoverTotal) + " (개시 후 " + r.recoverYears + "회차)")
        ].join("");
      }
    }

    /* 마일스톤 카드 */
    const msBox = $("#tgMilestones");
    if (msBox) {
      if (!r.valid) {
        msBox.innerHTML = '<div class="tg-empty">가입/개시 조건을 충족하면 주요 시점별 누적 수령액이 표시됩니다.</div>';
      } else {
        msBox.innerHTML = r.milestones.map((m) => {
          const ages = m.na ? "피보험자 — · 계약자 " + m.ownerAge + "세" : "피보험자 " + m.childAge + "세 · 계약자 " + m.ownerAge + "세";
          let cumTxt, multTxt;
          if (m.na || m.preStart) { cumTxt = "연금 개시 전"; multTxt = "—"; }
          else { cumTxt = won(m.cum); multTxt = m.multiple.toFixed(1) + "배"; }
          return '<div class="tg-ms ' + m.cls + '">' +
            '<div class="tg-ms-head"><span class="tg-ms-title">' + esc(m.label) + '</span><span class="tg-ms-ages">' + esc(ages) + '</span></div>' +
            '<div class="tg-ms-cum">' + esc(cumTxt) + '</div>' +
            '<div class="tg-ms-foot"><span>납입원금 대비</span><b>' + esc(multTxt) + '</b>' + (m.note ? '<em>' + esc(m.note) + '</em>' : '') + '</div>' +
            '</div>';
        }).join("");
      }
    }

    /* 차트 */
    const chart = $("#tgChart");
    if (chart) {
      const small = (window.innerWidth || 1000) < 640;
      chart.innerHTML = chartSvg(r, PAL_SCREEN, small ? { w: 400, h: 310, compact: true } : { w: 560, h: 340 });
    }
    const legend = $("#tgLegend");
    if (legend) legend.innerHTML = legendHtml();

    /* 상품·계산 기준 */
    const basis = $("#tgBasis");
    if (basis) basis.innerHTML = basisHtml(r);

    renderReport(r);
  }

  function basisHtml(r) {
    const rows = [
      "상품: <b>IBK 연금액 평생보증받는 변액연금보험2611</b> · 변액연금보험(최저연금보증) · <b>연금저축 아님(세액공제 대상 아님)</b>",
      "연금기준액 = 원금 + 납입 중 단리이자(제1금리 <b>" + IBK.r1.toFixed(1) + "%</b>) + 거치 단리이자(납입 후 " + IBK.r1Limit + "년까지 제1금리 " + IBK.r1.toFixed(1) + "% · 이후 제2금리 <b>" + IBK.r2.toFixed(1) + "%</b>)",
      "연간 연금 = 연금기준액 × (개시나이 구간 기본지급률(남/여) × (1 + 장기유지보너스%)) · 월 환산 = 연간 ÷ 12 × <b>" + IBK.monthlyFactor + "</b>",
      "장기유지보너스: 20~24년 +20.2% · 25~29년 +25.2% · 30~34년 +30.2% · 35~39년 +32.2% · 40년 이상 +42.2% (총 경과년수 = 연금개시나이 − 가입 시 보험나이)",
      "가입 조건: 최소 유지 <b>" + IBK.minTotalYears + "년</b> · 완납 후 최소거치 <b>" + IBK.minDeferYears + "년</b> · 최저 월 <b>" + comma(IBK.minMonthly) + "원</b> · 가능 납기 <b>" + IBK.allowedPayYears.join("·") + "년</b> · 연금개시 <b>30~80세</b>",
      "보험나이: 생일 기준 6개월 초과 시 +1세(pension-comparison-app 과 동일) · 요율표 기준: 2026년 11월"
    ];
    let extra = "";
    if (r.valid) {
      extra = '<p class="tg-basis-now">지금 적용: 총 경과 ' + r.totalYears + '년 → 장기유지보너스 <b>+' + r.bonusPct + '%</b> · ' +
        (state.gender === "여" ? "여" : "남") + ' ' + r.ageRow.minAge + '~' + r.ageRow.maxAge + '세 기본지급률 <b>' + pct(r.baseRate, 2) + '</b> → 적용 <b>' + pct(r.effRate, 4) + '</b></p>';
    }
    return '<ul>' + rows.map((t) => "<li>" + t + "</li>").join("") + "</ul>" + extra;
  }

  /* ── A4 리포트 HTML ─────────────────────────────────────────── */
  function reportHtml(r) {
    const today = ymd(r.ref);
    const gap = r.gap;
    const ownerTxt = r.ownerValid
      ? (state.ownerMode === "age" ? "보험나이 " + r.ownerAge + "세 (나이 입력)" : state.ownerDob + " · 만 " + r.ownerFull + "세 · 보험나이 " + r.ownerAge + "세")
      : "—";
    const childTxt = r.childValid
      ? (state.childMode === "age" ? "보험나이 " + r.childAge + "세 (나이 입력)" : state.childDob + " · 만 " + r.childFull + "세 · 보험나이 " + r.childAge + "세")
      : "—";

    const v = (fn, d) => r.valid ? fn() : (d || "—");

    const kpis = [
      { k: "연금개시", b: v(() => "피보험자 " + r.startAge + "세"), s: v(() => "계약자 " + (r.startAge + gap) + "세"), cls: "" },
      { k: "연간 수령액 (매년)", b: v(() => won(r.annual)), s: "매년 동일 보증연금액", cls: " tgr-kpi--accent" },
      { k: "월 환산 수령액", b: v(() => won(r.monthlyPay)), s: "연간 ÷ 12 × " + IBK.monthlyFactor, cls: "" },
      { k: "원금 회수 1배", b: v(() => (r.recoverAge != null ? r.recoverAge + "세 · " + r.recoverYears + "년차" : "—")), s: v(() => "누적 " + won(r.recoverTotal)), cls: "" }
    ].map((x) => '<div class="tgr-kpi' + x.cls + '"><span>' + x.k + '</span><b>' + esc(x.b) + '</b><small>' + esc(x.s) + '</small></div>').join("");

    const msRows = r.valid
      ? r.milestones.map((m) => {
        const pre = m.na || m.preStart;
        return '<tr' + (m.key === "start" || m.key.indexOf("owner") === 0 ? ' class="is-key"' : '') + '>' +
          '<th>' + esc(m.label) + '</th>' +
          '<td>' + (m.na ? "—" : m.childAge + "세") + '</td>' +
          '<td>' + m.ownerAge + '세</td>' +
          '<td class="num">' + (pre ? "연금 개시 전" : won(m.cum)) + '</td>' +
          '<td class="num"><b>' + (pre ? "—" : m.multiple.toFixed(1) + "배") + '</b></td>' +
          '</tr>';
      }).join("")
      : '<tr><td colspan="5" class="tgr-none">가입/개시 불가 — ' + esc(r.reasons.join(" / ")) + '</td></tr>';

    const notes = [
      "본 자료는 IBK 연금액 평생보증받는 변액연금보험2611의 요율표(2026년 11월 기준, pension-comparison-app)로 산출한 <b>상담용 추정치</b>입니다. 실제 가입 금액은 보험사 가입설계서·약관으로 확정해야 합니다.",
      "변액연금보험은 운용실적에 따라 연금액이 달라질 수 있으며, 이 계산은 <b>최저연금보증 기준(제1금리 8.0%·제2금리 5.0% 단리 부리 + 장기유지보너스)</b> 가정입니다.",
      "사업비·위험보험료·해약환급금·세법(연금소득세 등)은 반영하지 않았으며, 가입 시점의 가입설계서·약관을 반드시 확인하세요.",
      "이 상품은 <b>연금저축이 아닌 변액연금보험</b>입니다(세액공제 대상 아님). 연금저축 상품은 설계에서 제외했습니다.",
      "연금은 피보험자 생존 시 약정 기간(종신) 동안 지급되며, 중도 해지 시 원금 손실이 발생할 수 있습니다."
    ].map((t) => "<li>" + t + "</li>").join("");

    return '' +
      '<div class="tgr-screen-head"><span>📄 A4 리포트 미리보기</span><small>아래 시트가 그대로 A4(1~2장)로 인쇄 · PDF 저장돼요</small></div>' +
      '<header class="tgr-head">' +
        '<div class="tgr-brandline"><span class="tgr-logo">든든한 금융파트너스</span><span class="tgr-tag">2대연금 설계 리포트</span></div>' +
        '<h2 class="tgr-title">IBK 연금액 평생보증받는 변액연금보험2611</h2>' +
        '<p class="tgr-sub">부모(계약자)가 납입하고 자녀(피보험자)가 평생 연금을 수령하는 2대연금 설계 · 변액연금보험(최저연금보증) · 연금저축 아님</p>' +
      '</header>' +
      '<div class="tgr-meta"><span>작성일 <b>' + esc(today) + '</b></span><span>기준 <b>pension-comparison-app 요율표 (2026.11)</b></span></div>' +

      '<section class="tgr-sec">' +
        '<h3>1. 설계 조건</h3>' +
        '<table class="tgr-grid-table"><tbody>' +
          '<tr><th>계약자(부모)</th><td>' + esc(ownerTxt) + '</td><th>피보험자(자녀)</th><td>' + esc(childTxt) + '</td></tr>' +
          '<tr><th>피보험자 성별</th><td>' + esc(state.gender) + '</td><th>월 납입보험료</th><td>' + (r.valid ? won(r.monthly) : comma(state.monthly) + "원") + '</td></tr>' +
          '<tr><th>납입기간</th><td>' + state.payYears + '년납</td><th>연금개시나이</th><td>피보험자 ' + state.startAge + '세</td></tr>' +
          '<tr><th>총 납입원금</th><td>' + (r.valid ? won(r.principal) : "—") + '</td><th>연금기준액</th><td>' + (r.valid ? won(r.pensionBase) : "—") + '</td></tr>' +
          '<tr><th>원금대비 적립률</th><td>' + (r.valid ? pct(r.accumRate, 1) : "—") + '</td><th>적용 지급률</th><td>' + (r.valid ? pct(r.effRate, 2) + ' <small>(기본 ' + pct(r.baseRate, 2) + ' × 보너스 +' + r.bonusPct + '%)</small>' : "—") + '</td></tr>' +
        '</tbody></table>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>2. 연금개시 시점 요약</h3>' +
        '<div class="tgr-kpis">' + kpis + '</div>' +
      '</section>' +

      '<section class="tgr-sec tgr-chart-sec">' +
        '<h3>3. 라이프사이클 그래프</h3>' +
        '<div class="tgr-chart">' + chartSvg(r, PAL_REPORT, { w: 720 }) + '</div>' +
      '</section>' +

      '<section class="tgr-sec">' +
        '<h3>4. 주요 시점별 누적 수령액</h3>' +
        '<div class="tgr-table-wrap"><table class="tgr-table">' +
          '<thead><tr><th>시점</th><th>피보험자</th><th>계약자</th><th>누적 수령액</th><th>납입원금 대비</th></tr></thead>' +
          '<tbody>' + msRows + '</tbody>' +
        '</table></div>' +
        '<p class="tgr-footnote">※ 누적 수령액은 연금개시나이 연도부터 해당 나이까지 매년 연금액(연간 수령액)을 받는 것으로 계산했습니다(개시나이 포함, 예: 30세 개시 → 100세까지 71회). 납입원금 대비 배수 = 누적 수령액 ÷ 총 납입원금. 계약자 100·110세 시점은 계약자 나이 기준으로 환산한 피보험자 나이입니다.</p>' +
      '</section>' +

      '<section class="tgr-sec tgr-notes">' +
        '<h3>5. 유의사항</h3>' +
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
        '<p class="tgr-sign">든든한 금융파트너스 · 2대연금 설계 리포트</p>' +
      '</footer>';
  }

  function renderReport(r) {
    const box = $("#twoGenReport");
    if (!box) return;
    const rr = r || compute();
    box.innerHTML = reportHtml(rr);
  }

  /* ── 입력 동기화 · 이벤트 ───────────────────────────────────── */
  function syncInputs() {
    const setv = (sel, v) => { const n = $(sel); if (n) n.value = v; };
    setv("#tgOwnerDob", state.ownerDob);
    setv("#tgChildDob", state.childDob);
    setv("#tgOwnerAge", state.ownerAgeInput);
    setv("#tgChildAge", state.childAgeInput);
    setv("#tgMonthly", state.monthly);
    setv("#tgMonthlyRange", clamp(state.monthly, 100000, 1000000));
    setv("#tgStartAge", state.startAge);
    setv("#tgStartRange", state.startAge);

    $$("#calcPanelTwoGen [data-tgmode]").forEach((b) => {
      const active = b.dataset.mode === (b.dataset.tgmode === "owner" ? state.ownerMode : state.childMode);
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const od = $("#tgOwnerDobWrap"), oa = $("#tgOwnerAgeWrap");
    if (od) od.hidden = state.ownerMode !== "dob";
    if (oa) oa.hidden = state.ownerMode !== "age";
    const cd = $("#tgChildDobWrap"), ca = $("#tgChildAgeWrap");
    if (cd) cd.hidden = state.childMode !== "dob";
    if (ca) ca.hidden = state.childMode !== "age";

    $$("#tgGender [data-gender]").forEach((b) => b.classList.toggle("is-active", b.dataset.gender === state.gender));
    $$("#tgPayYears [data-pay]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.pay) === Number(state.payYears)));
    $$("#tgMonthlyQuick [data-monthly]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.monthly) === Number(state.monthly)));
    $$("#tgStartQuick [data-start]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.start) === Number(state.startAge)));
  }

  function currentDobAge(who) {
    const ref = new Date();
    if (who === "owner") return state.ownerMode === "dob" ? insuranceAge(state.ownerDob, ref) : state.ownerAgeInput;
    return state.childMode === "dob" ? insuranceAge(state.childDob, ref) : state.childAgeInput;
  }

  function bind() {
    const panel = $("#calcPanelTwoGen");
    if (!panel) return;

    panel.addEventListener("input", (e) => {
      const id = e.target.id;
      if (id === "tgOwnerDob") { state.ownerDob = e.target.value || ""; saveState(); render(); }
      else if (id === "tgChildDob") { state.childDob = e.target.value || ""; saveState(); render(); }
      else if (id === "tgOwnerAge") { state.ownerAgeInput = clamp(Math.round(parseNum(e.target.value)), 0, 120); saveState(); render(); }
      else if (id === "tgChildAge") { state.childAgeInput = clamp(Math.round(parseNum(e.target.value)), 0, 120); saveState(); render(); }
      else if (id === "tgMonthly") {
        const n = clamp(Math.round(parseNum(e.target.value)), 0, 50000000);
        state.monthly = n;
        const rg = $("#tgMonthlyRange"); if (rg) rg.value = String(clamp(n, 100000, 1000000));
        saveState(); render();
      } else if (id === "tgMonthlyRange") {
        state.monthly = clamp(parseNum(e.target.value), 100000, 1000000);
        const inp = $("#tgMonthly"); if (inp) inp.value = String(state.monthly);
        saveState(); render();
      } else if (id === "tgStartAge") {
        state.startAge = clamp(Math.round(parseNum(e.target.value)), 30, 80);
        const rg = $("#tgStartRange"); if (rg) rg.value = String(state.startAge);
        saveState(); render();
      } else if (id === "tgStartRange") {
        state.startAge = clamp(parseNum(e.target.value), 30, 80);
        const inp = $("#tgStartAge"); if (inp) inp.value = String(state.startAge);
        saveState(); render();
      }
    });

    panel.addEventListener("click", (e) => {
      const modeBtn = e.target.closest("[data-tgmode]");
      if (modeBtn) {
        const who = modeBtn.dataset.tgmode === "owner" ? "owner" : "child";
        const mode = modeBtn.dataset.mode === "age" ? "age" : "dob";
        if (who === "owner") {
          if (mode === "age" && state.ownerMode !== "age") {
            const a = currentDobAge("owner");
            if (a != null) state.ownerAgeInput = a;
          }
          state.ownerMode = mode;
        } else {
          if (mode === "age" && state.childMode !== "age") {
            const a = currentDobAge("child");
            if (a != null) state.childAgeInput = a;
          }
          state.childMode = mode;
        }
        saveState(); syncInputs(); render(); return;
      }
      const g = e.target.closest("#tgGender [data-gender]");
      if (g) { state.gender = g.dataset.gender === "여" ? "여" : "남"; saveState(); syncInputs(); render(); return; }
      const qm = e.target.closest("#tgMonthlyQuick [data-monthly]");
      if (qm) { state.monthly = Number(qm.dataset.monthly) || 300000; saveState(); syncInputs(); render(); return; }
      const pb = e.target.closest("#tgPayYears [data-pay]");
      if (pb) { state.payYears = Number(pb.dataset.pay) || 10; saveState(); syncInputs(); render(); return; }
      const qs = e.target.closest("#tgStartQuick [data-start]");
      if (qs) { state.startAge = Number(qs.dataset.start) || 30; saveState(); syncInputs(); render(); return; }
    });

    const printBtn = $("#tgPrint");
    if (printBtn) printBtn.addEventListener("click", () => { document.body.classList.remove("print-compare", "print-compare-simple"); render(); window.print(); });

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { render(); }, 180);
    });
  }

  /* ── 바깥( app.js )에서 부르는 진입점 ─────────────────────────── */
  function init() {
    if (!$("#calcPanelTwoGen")) return;
    if (!initialized) { loadState(); initialized = true; }
    syncInputs();
    if (!bound) { bind(); bound = true; }
    render();
  }

  function snapshot(r) {
    if (!r) r = compute();
    return {
      valid: r.valid, reasons: r.reasons.slice(),
      ownerAge: r.ownerAge, childAge: r.childAge, ownerFull: r.ownerFull, childFull: r.childFull,
      gap: r.gap, totalYears: r.totalYears, deferYears: r.deferYears, d1: r.d1, d2: r.d2,
      principal: r.principal, intDuringPay: r.intDuringPay, afterPayBase: r.afterPayBase,
      pensionBase: r.pensionBase, accumRate: r.accumRate, bonusPct: r.bonusPct,
      baseRate: r.baseRate, effRate: r.effRate, annual: r.annual, monthlyPay: r.monthlyPay,
      recoverYears: r.recoverYears, recoverAge: r.recoverAge, recoverTotal: r.recoverTotal,
      breakEvenAge: r.breakEvenAge, startAge: r.startAge, payYears: r.payYears, monthly: r.monthly,
      gender: r.gender, ownerMode: state.ownerMode, childMode: state.childMode,
      ownerDob: state.ownerDob, childDob: state.childDob,
      milestones: r.milestones ? r.milestones.map((m) => Object.assign({}, m)) : []
    };
  }

  window.TwoGen = { init: init, render: render, refresh: function () { syncInputs(); render(); } };
  window.__twoGen = {
    state: function () { return Object.assign({}, state); },
    setState: function (patch) {
      Object.assign(state, patch || {});
      syncInputs(); render();
      return snapshot(compute());
    },
    compute: function (ref) { return snapshot(compute(ref)); },
    milestones: function () { const r = compute(); return r.valid ? r.milestones.map((m) => Object.assign({}, m)) : []; },
    ibk: IBK
  };
})();
