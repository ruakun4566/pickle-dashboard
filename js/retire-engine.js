/* =========================================================
   🧮 은퇴자산계산기 계산 엔진 (pickle-dashboard 내장 미러) · 2026-12-29
   - work/retirement-calculator/index.html 의 「1. 계산 엔진」 블록과 같은 코드를 그대로 복사한 것.
   - 왜 복사했나: 피클 데일리 통합 최종 리포트에서 은퇴자산계산기와 "같은 공식"으로
     은퇴 시점 예상자산 · 준비율 · 자산 소진 나이 · 은퇴 후 월 부족자금을 보여주기 위해.
     (계산기는 별도 저장소·별도 페이지라 화면 없이 부를 수 있게 엔진만 가져온다)
   - 원본과 달라지면 work/retirement-calculator 쪽 엔진도 함께 맞춰 주세요.
   - 공개 API: window.PickleRetireEngine = { DEFAULTS, sanitize, toModel, simulate, solveSaving, ... , simulateClient }
   ========================================================= */
(function () {
  'use strict';
  var root = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : this);
  /* ==================================================================
     1. 계산 엔진 (DOM과 분리)
     ================================================================== */

  var DEFAULTS = {
    age: 46, retireAge: 60, lifeAge: 90,
    assets: 12000, saving: 120, living: 340,
    npMonthly: 150, npStart: 65,
    irpBalance: 6000, irpMonthly: 35, irpMode: 'annuity', irpYears: 20,
    penBalance: 2500, penMonthly: 20, penTax: 'taxed',
    houseEok: 4, useHouse: false, houseStart: 70,
    preReturn: 5, postReturn: 3.5, inflation: 2.5, taxOn: true,
    divOn: false, divBalance: 0, divMonthly: 0, divReturn: 5, divStart: 65, divWithdraw: 0
  };

  var SCENARIOS = [
    { id: 'base',   label: '기본' },
    { id: 'noinfl', label: '물가 미반영' },
    { id: 'house',  label: '주택연금 활용' },
    { id: 'plus50', label: '연금 +50만' },
    { id: 'stress', label: '수익률 -1%p' }
  ];

  /* 주택연금 근사 월지급금 (만원 / 주택 1억원, 부부 중 연소자, 종신지급·정액형)
     한국주택금융공사 공시 예시(2025.3) 기반: 55세 14.7 · 60세 20.0 · 65세 24.2 · 70세 29.7 · 75세 37.1 · 80세 47.4 */
  var HOUSE_TABLE = [[55, 14.7], [60, 20.0], [65, 24.2], [70, 29.7], [75, 37.1], [80, 47.4], [85, 62.0], [90, 83.0]];

  function num(v, fb) {
    var n = typeof v === 'string' ? parseFloat(String(v).replace(/,/g, '')) : v;
    return (typeof n === 'number' && isFinite(n)) ? n : fb;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function houseRate(age) {
    var a = clamp(age, 55, 90);
    for (var i = 0; i < HOUSE_TABLE.length - 1; i++) {
      var lo = HOUSE_TABLE[i], hi = HOUSE_TABLE[i + 1];
      if (a <= hi[0]) {
        var t = (a - lo[0]) / (hi[0] - lo[0]);
        return lo[1] + (hi[1] - lo[1]) * t;
      }
    }
    return HOUSE_TABLE[HOUSE_TABLE.length - 1][1];
  }

  /** 만원/월 · 주택가격(억) · 가입 나이 */
  function housePensionMonthly(priceEok, age) {
    var pe = Math.min(priceEok, 9) + Math.max(0, priceEok - 9) * 0.02; // 9억 초과 구간은 한도 적용 근사
    return houseRate(age) * Math.max(0, pe);
  }

  /** 연금소득세율(%) — 만 70세 미만 5.5, 70대 4.4, 80세 이상 3.3 */
  function pensionTaxRate(age) {
    if (age < 70) return 5.5;
    if (age < 80) return 4.4;
    return 3.3;
  }

  function sanitize(s) {
    s = s || {};
    var o = {};
    var age = Math.round(clamp(num(s.age, DEFAULTS.age), 20, 75));
    var retireAge = Math.round(clamp(num(s.retireAge, DEFAULTS.retireAge), age + 1, 80));
    var lifeAge = Math.round(clamp(num(s.lifeAge, DEFAULTS.lifeAge), retireAge + 1, 100));
    o.age = age; o.retireAge = retireAge; o.lifeAge = lifeAge;
    o.assets = clamp(num(s.assets, DEFAULTS.assets), 0, 300000);
    o.saving = clamp(num(s.saving, DEFAULTS.saving), 0, 2000);
    o.living = clamp(num(s.living, DEFAULTS.living), 0, 2000);
    o.npMonthly = clamp(num(s.npMonthly, DEFAULTS.npMonthly), 0, 600);
    o.npStart = Math.round(clamp(num(s.npStart, DEFAULTS.npStart), 55, 85));
    o.irpBalance = clamp(num(s.irpBalance, DEFAULTS.irpBalance), 0, 100000);
    o.irpMonthly = clamp(num(s.irpMonthly, DEFAULTS.irpMonthly), 0, 500);
    o.irpMode = s.irpMode === 'lump' ? 'lump' : 'annuity';
    o.irpYears = s.irpYears === 'life' ? 'life' : String(clamp(Math.round(num(s.irpYears, 20)), 5, 40));
    o.penBalance = clamp(num(s.penBalance, DEFAULTS.penBalance), 0, 100000);
    o.penMonthly = clamp(num(s.penMonthly, DEFAULTS.penMonthly), 0, 500);
    o.penTax = s.penTax === 'free' ? 'free' : 'taxed';
    o.houseEok = clamp(num(s.houseEok, DEFAULTS.houseEok), 0, 12);
    o.useHouse = !!s.useHouse;
    o.houseStart = Math.round(clamp(num(s.houseStart, DEFAULTS.houseStart), 55, 90));
    o.divOn = !!s.divOn;
    o.divBalance = clamp(num(s.divBalance, DEFAULTS.divBalance), 0, 100000);
    o.divMonthly = clamp(num(s.divMonthly, DEFAULTS.divMonthly), 0, 1000);
    o.divReturn = clamp(num(s.divReturn, DEFAULTS.divReturn), -5, 20);
    o.divStart = Math.round(clamp(num(s.divStart, DEFAULTS.divStart), Math.max(age + 1, retireAge), lifeAge));
    o.divWithdraw = clamp(num(s.divWithdraw, DEFAULTS.divWithdraw), 0, 20000);
    o.preReturn = clamp(num(s.preReturn, DEFAULTS.preReturn), -5, 20);
    o.postReturn = clamp(num(s.postReturn, DEFAULTS.postReturn), -5, 20);
    o.inflation = clamp(num(s.inflation, DEFAULTS.inflation), 0, 10);
    o.taxOn = s.taxOn !== false;
    return o;
  }

  function toModel(s) {
    var q = sanitize(s);
    q.preReturn = q.preReturn / 100;
    q.postReturn = q.postReturn / 100;
    q.inflation = q.inflation / 100;
    q.divReturn = q.divReturn / 100;
    q.extraAnnuity = clamp(num(s.extraAnnuity, 0), 0, 500); // 시나리오: 추가 종신연금(만원/월, 명목)
    return q;
  }

  function applyScenario(p, id) {
    var q = {};
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) q[k] = p[k];
    q.extraAnnuity = 0;
    if (id === 'noinfl') q.inflation = 0;
    else if (id === 'house') { q.useHouse = true; if (!q.houseEok) q.houseEok = 3; }
    else if (id === 'plus50') q.extraAnnuity = 50;
    else if (id === 'stress') { q.preReturn -= 0.01; q.postReturn -= 0.01; }
    return q;
  }

  /** 적립금을 n개월 동안 나눠 받는 월 수령액 (잔액은 월 복리로 운용) */
  function annuityPayment(balance, annualRate, months) {
    if (!(balance > 0) || !(months > 0)) return 0;
    var r = Math.pow(1 + annualRate, 1 / 12) - 1;
    if (Math.abs(r) < 1e-12) return balance / months;
    return balance * r / (1 - Math.pow(1 + r, -months));
  }

  function simulate(p) {
    var months = Math.round((p.lifeAge - p.age) * 12);
    var retireM = Math.round((p.retireAge - p.age) * 12);
    var npM = Math.round((p.npStart - p.age) * 12);
    var houseM = Math.round((p.houseStart - p.age) * 12);
    var rPre = Math.pow(1 + p.preReturn, 1 / 12) - 1;
    var rPost = Math.pow(1 + p.postReturn, 1 / 12) - 1;
    var gM = Math.pow(1 + p.inflation, 1 / 12);

    var A = p.assets, IRP = p.irpBalance, PEN = p.penBalance;
    var inflF = 1, disc = 1;
    var corpus = 0, depletedAge = null;
    var irpAtRetire = IRP, penAtRetire = PEN;
    var retireTotal = A + IRP + PEN, inflAtRetire = 1;
    var irpMonths = 0, irpPayGross = 0, penPayGross = 0;
    var houseGross = (p.useHouse && p.houseEok > 0) ? housePensionMonthly(p.houseEok, p.houseStart) : 0;
    var series = [{ age: p.age, nominal: A + IRP + PEN, real: A + IRP + PEN }];

    function setPayouts() {
      irpMonths = 0;
      if (p.irpMode === 'annuity' && irpAtRetire > 0) {
        irpMonths = (p.irpYears === 'life')
          ? Math.max(1, Math.round((p.lifeAge - p.retireAge) * 12))
          : Math.round(clamp(parseInt(p.irpYears, 10) || 20, 5, 40) * 12);
      }
      irpPayGross = annuityPayment(irpAtRetire, p.postReturn, irpMonths);
      penPayGross = annuityPayment(penAtRetire, p.postReturn, Math.max(1, Math.round((p.lifeAge - p.retireAge) * 12)));
    }
    if (retireM <= 0) setPayouts();

    for (var m = 1; m <= months; m++) {
      inflF *= gM;
      var ageNow = p.age + m / 12;

      if (m <= retireM) {
        /* 적립 단계 */
        A *= (1 + rPre); A += p.saving * inflF;
        IRP *= (1 + rPre); IRP += p.irpMonthly * inflF;
        PEN *= (1 + rPre); PEN += p.penMonthly * inflF;
        if (m === retireM) {
          irpAtRetire = IRP; penAtRetire = PEN;
          retireTotal = A + IRP + PEN; inflAtRetire = inflF;
          setPayouts();
        }
      } else {
        /* 인출 단계 */
        var post = m - retireM;
        var irpP = (irpMonths > 0 && post <= irpMonths && IRP > 0) ? irpPayGross : 0;
        var penP = PEN > 0 ? penPayGross : 0;
        var npG = (m >= npM) ? p.npMonthly * inflF : 0;
        var houseG = (houseGross > 0 && m >= houseM) ? houseGross : 0;
        var extraG = p.extraAnnuity > 0 ? p.extraAnnuity : 0;
        var livingNom = p.living * inflF;

        var rate = p.taxOn ? pensionTaxRate(ageNow) : 0;
        var tax = (npG + irpP + extraG) * rate / 100 + (p.penTax === 'free' ? 0 : penP * rate / 100);

        var netIn = npG + irpP + penP + houseG + extraG - tax;
        corpus += (livingNom - (npG + houseG) + tax) * disc;
        disc /= (1 + rPost);

        A = A * (1 + rPost) + netIn - livingNom;
        if (irpP > 0) IRP = Math.max(0, IRP * (1 + rPost) - irpP);
        if (penP > 0) PEN = Math.max(0, PEN * (1 + rPost) - penP);

        if (A < 0) {
          if (netIn < livingNom && depletedAge === null) depletedAge = ageNow;
          A = 0;
        }
      }

      if (m % 12 === 0 || m === months) {
        var tot = A + IRP + PEN;
        var pt = { age: p.age + m / 12, nominal: tot, real: tot / inflF };
        if (series.length && Math.abs(series[series.length - 1].age - pt.age) < 1e-9) series[series.length - 1] = pt;
        else series.push(pt);
      }
    }

    var inflEnd = Math.pow(1 + p.inflation, months / 12);
    var totalEnd = A + IRP + PEN;

    function phase(age) {
      var infl = Math.pow(1 + p.inflation, age - p.age);
      var np = age >= p.npStart ? p.npMonthly * infl : 0;
      var irp = (irpMonths > 0 && age >= p.retireAge && age < p.retireAge + irpMonths / 12) ? irpPayGross : 0;
      var pen = age >= p.retireAge ? penPayGross : 0;
      var house = (houseGross > 0 && age >= p.houseStart) ? houseGross : 0;
      var extra = p.extraAnnuity > 0 ? p.extraAnnuity : 0;
      var living = p.living * infl;
      var rate = p.taxOn ? pensionTaxRate(age) : 0;
      var tax = (np + irp + extra) * rate / 100 + (p.penTax === 'free' ? 0 : pen * rate / 100);
      var gross = np + irp + pen + house + extra;
      var net = gross - tax;
      var defl = infl;
      return {
        age: age, living: living, np: np, irp: irp, pen: pen, house: house, extra: extra,
        gross: gross, tax: tax, net: net, gap: living - net, rate: rate,
        real: {
          living: living / defl, np: np / defl, irp: irp / defl, pen: pen / defl,
          house: house / defl, extra: extra / defl, gross: gross / defl,
          tax: tax / defl, net: net / defl, gap: (living - net) / defl
        }
      };
    }

    var stableAge = Math.max(p.retireAge, p.npStart);
    var atRetire = phase(p.retireAge);
    var atStable = phase(stableAge);

    var gapYears = Math.max(0, p.npStart - p.retireAge);

    return {
      params: p,
      months: months,
      series: series,
      retireNominal: retireTotal,
      retireReal: retireTotal / inflAtRetire,
      requiredCorpus: corpus,
      prepRatio: corpus > 0 ? (retireTotal / corpus) : (retireTotal > 0 ? 9.99 : 1),
      depletedAge: depletedAge,
      finalNominal: totalEnd,
      finalReal: totalEnd / inflEnd,
      irpAtRetire: irpAtRetire,
      penAtRetire: penAtRetire,
      irpPayGross: irpPayGross,
      penPayGross: penPayGross,
      irpMonths: irpMonths,
      houseGross: houseGross,
      atRetire: atRetire,
      atStable: atStable,
      stableAge: stableAge,
      gapYears: gapYears,
      gapShortReal: Math.max(0, atRetire.living - atRetire.net),
      coverPct: atStable.living > 0 ? clamp(atStable.net / atStable.living * 100, 0, 200) : 0
    };
  }

  /** 해외 유배당 저축 — 인출 시작 전 적립, 이후 매월 인출, 남은 잔고는 수익률로 복리 운용 */
  function simulateDividend(p) {
    var out = {
      on: false, series: [], yearly: [], startAge: p.divStart,
      valueAtStart: 0, realAtStart: 0,
      annualWithdraw: 0, monthlyWithdraw: 0, withdrawToday: p.divWithdraw,
      endBalance: 0, endReal: 0, depletedAge: null,
      contributed: 0, paidIn: p.divBalance, returnPct: p.divReturn * 100
    };
    if (!p.divOn || !(p.divBalance > 0 || p.divMonthly > 0)) return out;
    out.on = true;

    var months = Math.round((p.lifeAge - p.age) * 12);
    var startM = Math.round((p.divStart - p.age) * 12);
    if (startM < 0) startM = 0;
    var rM = Math.pow(1 + p.divReturn, 1 / 12) - 1;
    var gM = Math.pow(1 + p.inflation, 1 / 12);

    var bal = p.divBalance;
    var inflF = 1;
    var yStart = bal, yWithdraw = 0, yContrib = 0;

    out.series.push({ age: p.age, balance: bal });
    if (startM === 0) {
      out.valueAtStart = bal;
      out.realAtStart = bal;
      out.annualWithdraw = p.divWithdraw;
      out.monthlyWithdraw = p.divWithdraw / 12;
    }

    for (var m = 1; m <= months; m++) {
      inflF *= gM;
      bal *= (1 + rM);

      if (m <= startM) {
        var add = p.divMonthly * inflF;
        bal += add;
        out.contributed += add;
        yContrib += add;
        if (m === startM) {
          out.valueAtStart = bal;
          out.realAtStart = bal / inflF;
          out.annualWithdraw = p.divWithdraw * inflF;
          out.monthlyWithdraw = out.annualWithdraw / 12;
        }
      } else {
        var w = p.divWithdraw * inflF / 12;
        yWithdraw += w;
        bal -= w;
        if (bal <= 0) {
          bal = 0;
          if (out.depletedAge === null && p.divWithdraw > 0) out.depletedAge = p.age + m / 12;
        }
      }

      if (m % 12 === 0) {
        out.series.push({ age: p.age + m / 12, balance: bal });
        out.yearly.push({
          age: p.age + m / 12, start: yStart, end: bal,
          withdraw: yWithdraw, contrib: yContrib,
          yoy: yStart > 0 ? (bal - yStart) / yStart : null,
          draw: m > startM
        });
        yStart = bal; yWithdraw = 0; yContrib = 0;
      }
    }

    out.endBalance = bal;
    out.endReal = bal / Math.pow(1 + p.inflation, months / 12);
    return out;
  }

  function lastsTo(p, overrides) {
    var q = {};
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) q[k] = p[k];
    for (var k2 in overrides) if (Object.prototype.hasOwnProperty.call(overrides, k2)) q[k2] = overrides[k2];
    var r = simulate(q);
    return r.depletedAge === null || r.depletedAge >= p.lifeAge - 1e-6;
  }

  function solveSaving(p) {
    if (p.retireAge <= p.age) return { feasible: false, required: null, reason: 'retired' };
    if (lastsTo(p, { saving: 0 })) return { feasible: true, required: 0 };
    var hi = Math.max(100, p.saving);
    var i;
    for (i = 0; i < 14 && !lastsTo(p, { saving: hi }); i++) hi *= 2;
    if (!lastsTo(p, { saving: hi })) return { feasible: false, required: null, reason: 'cap' };
    var lo = 0;
    for (i = 0; i < 40; i++) {
      var mid = (lo + hi) / 2;
      if (lastsTo(p, { saving: mid })) hi = mid; else lo = mid;
    }
    return { feasible: true, required: hi };
  }

  function solveMaxLiving(p) {
    var test = function (x) { return lastsTo(p, { living: x }); };
    var hi = Math.max(p.living * 2, p.living + 200);
    var i;
    for (i = 0; i < 10 && test(hi); i++) hi *= 1.6;
    if (test(hi)) return null;
    var lo = p.living;
    for (i = 0; i < 40; i++) {
      var mid = (lo + hi) / 2;
      if (test(mid)) lo = mid; else hi = mid;
    }
    return lo;
  }

  var API = {
    DEFAULTS: DEFAULTS, SCENARIOS: SCENARIOS,
    sanitize: sanitize, toModel: toModel, applyScenario: applyScenario,
    simulate: simulate, solveSaving: solveSaving, solveMaxLiving: solveMaxLiving,
    housePensionMonthly: housePensionMonthly, pensionTaxRate: pensionTaxRate,
    simulateDividend: simulateDividend
  };

  /* ── 피클 데일리용 얇은 래퍼: 만원 단위 입력 그대로 받아 요약 지표를 돌려준다 ── */
  function simulateClient(s) {
    var p = toModel(s || {});
    var r = simulate(p);
    var solved = solveSaving(p);
    var depleted = r.depletedAge !== null && r.depletedAge < p.lifeAge - 0.01;
    var extra = (solved.feasible && solved.required !== null) ? Math.max(0, solved.required - p.saving) : null;
    return {
      params: p,
      retireAge: p.retireAge,
      retireNominal: r.retireNominal,
      retireReal: r.retireReal,
      requiredCorpus: r.requiredCorpus,
      prepRatio: r.prepRatio,
      depletedAge: depleted ? r.depletedAge : null,
      finalReal: r.finalReal,
      atRetire: r.atRetire,
      atStable: r.atStable,
      stableAge: r.stableAge,
      gapYears: r.gapYears,
      coverPct: r.coverPct,
      extraSaving: extra,
      solved: solved
    };
  }

  API.simulateClient = simulateClient;
  root.PickleRetireEngine = API;
})();
