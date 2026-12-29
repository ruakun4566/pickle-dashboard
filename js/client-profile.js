/* =========================================================
   🔗 고객 통합 파이프라인 (공통 고객 프로필 · 단계 바 · 전/후 비교 · 은퇴 연동 · 통합 최종 리포트) · 2026-12-29
   - 재무진단(js/fincheck.js) · 보장분석(js/coverage.js) · 고객리포트 5장(js/coverage-report.js)이
     "한 명의 고객 정보"를 함께 쓰도록 묶는 공통 저장소.
   - 저장 키: localStorage "pickle-daily-client-profile-v1" (이 브라우저 전용 · 서버·외부 전송 없음)
   - 단위
       · 소득·지출·저축·자산·부채·은퇴생활비·공적연금 = 만원 (월 기준, 소득은 월 소득)
       · 보험료 3종(monthlyPremium · proposedBase · proposedDown) = 원  (고객리포트·보장분석이 원 단위)
   - 흐름
       ① 재무진단 → ② 보장분석 → ③ 고객리포트(5장) → ④ 전/후 & 은퇴 연동
       어느 화면에서 값을 고쳐도 window 이벤트(pickle-client-profile-change)로 나머지 모듈에 즉시 반영.
   - 공개 API: window.PickleClientProfile
       get() · update(patch, src) · onChange(src, fn) · ageOf(p) · proposedOf(p)
       beforeAfterModel(p) · retireInputs(p) · retireUrl(p) · renderFinal() · printFinal()
   ========================================================= */
(function () {
  "use strict";

  var root = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this);
  if (typeof document === "undefined") return;   // 테스트(quickjs 등)에서는 저장소 코어만 필요 없음

  var LS_KEY = "pickle-daily-client-profile-v1";
  var EVT = "pickle-client-profile-change";
  var RETIRE_URL = "https://ruakun4566.github.io/retirement-calculator/";
  var RETIRE_SUMMARY_KEY = "pickle-retire-calc-summary-v1";
  var FC_KEY = "pickle-daily-fincheck-v1";
  var COV_KEY = "pickle-daily-coverage-v1";
  var REP_KEY = "pickle-daily-coverage-report-v1";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, d) {
    if (v === null || v === undefined || v === "") return d === undefined ? 0 : d;
    var n = Number(String(v).replace(/,/g, "").trim());
    return isFinite(n) ? n : (d === undefined ? 0 : d);
  }
  function round1(n) { return Math.round(n * 10) / 10; }
  function readJSON(k) {
    try { var raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }

  /* ── 숫자 표시 도우미 (만원 · 원) ─────────────────────── */
  function comma(n) { return Math.round(num(n)).toLocaleString("ko-KR"); }
  function manTxt(n) {
    // 만원 단위 숫자 → "2,500만원" / "1억 2,000만원"
    var v = Math.round(num(n));
    var neg = v < 0; v = Math.abs(v);
    var out;
    if (v >= 10000) {
      var eok = Math.floor(v / 10000), man = v % 10000;
      out = eok + "억" + (man ? " " + man.toLocaleString("ko-KR") + "만원" : "만원");
    } else out = v.toLocaleString("ko-KR") + "만원";
    return (neg ? "-" : "") + out;
  }
  function wonTxt(n) { return Math.round(num(n)).toLocaleString("ko-KR") + "원"; }
  function premManTxt(won) {   // 원 → "8만 1,156원" / "55만원"
    var v = Math.round(num(won));
    var man = Math.floor(v / 10000), won = v % 10000;
    if (man && won) return man.toLocaleString("ko-KR") + "만 " + won.toLocaleString("ko-KR") + "원";
    if (man) return man.toLocaleString("ko-KR") + "만원";
    return won.toLocaleString("ko-KR") + "원";
  }
  function signedMan(d) {   // 만원 단위 차이
    var v = Math.round(num(d));
    if (v === 0) return "변화 없음";
    return (v > 0 ? "+" : "−") + Math.abs(v).toLocaleString("ko-KR") + "만원";
  }
  function signedWon(d) {
    var v = Math.round(num(d));
    if (v === 0) return "변화 없음";
    return (v > 0 ? "+" : "−") + Math.abs(v).toLocaleString("ko-KR") + "원";
  }

  /* ── 프로필 기본값 ────────────────────────────────────── */
  function defaultProfile() {
    return {
      v: 1,
      updatedAt: 0,
      src: "",
      name: "",
      birthYear: null,
      gender: "",
      job: "",
      ageBand: "30",        // 출생연도가 없을 때 나이 계산용 (fincheck 20~60대 구간)
      income: 0,            // 월 소득 (만원)
      expense: 0,           // 월 지출 (만원)
      saving: 0,            // 월 저축·투자 여력 (만원)
      financialAssets: 0,   // 금융자산 (만원)
      retirementAssets: 0,  // 연금·퇴직자산 (만원)
      loanBalance: 0,       // 부채 (만원)
      monthlyPremium: 0,    // 기존 월 보험료 (원)
      proposedBase: 0,      // 변경안 · 추천안 월 보험료 (원)
      proposedDown: 0,      // 변경안 · 한 단계 낮춘 안 월 보험료 (원)
      proposedMode: "base", // "base" | "down"
      retireAge: 65,
      retireMonthly: 250,   // 은퇴 후 월 희망 생활비 (만원)
      publicPension: 100,   // 예상 공적연금 월 수령액 (만원)
      household: "single",
      silson: "unknown",
      _seen: { fincheck: 0, coverage: 0, report: 0 }
    };
  }

  function loadProfile() {
    var o = readJSON(LS_KEY);
    if (!o || typeof o !== "object") return null;
    var p = defaultProfile();
    Object.keys(p).forEach(function (k) { if (o[k] !== undefined && o[k] !== null || k === "birthYear") p[k] = o[k]; });
    p._seen = (o._seen && typeof o._seen === "object") ? o._seen : { fincheck: 0, coverage: 0, report: 0 };
    p.updatedAt = num(o.updatedAt, 0);
    return p;
  }

  /* ── 첫 실행 마이그레이션: 기존 저장소(fincheck·coverage·report)에 있는 값을 하나로 모은다 ── */
  function migrate() {
    var p = defaultProfile();
    var fc = readJSON(FC_KEY);
    var cov = readJSON(COV_KEY);
    var rep = readJSON(REP_KEY);
    var has = false;

    /* 고객리포트 저장분 → 보험료·이름 */
    if (rep && Array.isArray(rep.insurers)) {
      var premBefore = num(rep.s2 && rep.s2.premBefore, 0);
      var added = 0, reduced = 0;
      rep.insurers.forEach(function (ins) {
        (ins.items || []).forEach(function (it) {
          var pr = num(it.premium, 0);
          added += pr;
          var d = it.down || {};
          if (d.on) reduced += (d.mode === "reduce" ? Math.max(0, pr - num(d.reduce, 0)) : 0);
          else reduced += pr;
        });
      });
      if (premBefore > 0) { p.monthlyPremium = Math.round(premBefore); has = true; }
      if (premBefore > 0 || added > 0) {
        p.proposedBase = Math.round(premBefore + added);
        p.proposedDown = Math.round(premBefore + reduced);
        has = true;
      }
      if (rep.custName && !/샘플/.test(String(rep.custName))) { p.name = String(rep.custName); has = true; }
    }

    /* 보장분석 저장분 → 이름·출생연도·성별·실손 */
    if (cov && Array.isArray(cov.customers) && cov.customers.length) {
      var c = cov.customers.filter(function (x) { return x && x.id === cov.activeId; })[0] || cov.customers[0];
      if (c && !/샘플/.test(String(c.name || ""))) {
        if (c.name) { p.name = String(c.name); has = true; }
        if (c.birthYear) { p.birthYear = num(c.birthYear, null); has = true; }
        if (c.gender === "F" || c.gender === "M") { p.gender = c.gender; has = true; }
        if (c.silson) { p.silson = String(c.silson); has = true; }
      }
    }

    /* 재무진단 초안 → 이름·나이·소득·지출·저축·자산·보험료 … (가장 구체적이라 덮어쓴다) */
    if (fc && fc.draft && fc.draft.answers) {
      var a = fc.draft.answers;
      if (a.alias) { p.name = String(a.alias); has = true; }
      if (a.birthYear) { p.birthYear = num(a.birthYear, null); has = true; }
      if (a.ageBand) p.ageBand = String(a.ageBand);
      if (a.annualIncome !== undefined) { p.income = Math.round(num(a.annualIncome, 0) / 12); has = true; }
      if (a.monthlyExpense !== undefined) { p.expense = num(a.monthlyExpense, 0); has = true; }
      if (a.monthlySaving !== undefined) { p.saving = num(a.monthlySaving, 0); has = true; }
      if (a.financialAssets !== undefined) { p.financialAssets = num(a.financialAssets, 0); has = true; }
      if (a.retirementAssets !== undefined) { p.retirementAssets = num(a.retirementAssets, 0); has = true; }
      if (a.loanBalance !== undefined) { p.loanBalance = num(a.loanBalance, 0); has = true; }
      if (a.monthlyPremium !== undefined && !p.monthlyPremium) { p.monthlyPremium = Math.round(num(a.monthlyPremium, 0) * 10000); has = true; }
      if (a.retireAge) p.retireAge = num(a.retireAge, 65);
      if (a.retireMonthly !== undefined) p.retireMonthly = num(a.retireMonthly, 250);
      if (a.publicPension !== undefined) p.publicPension = num(a.publicPension, 100);
      if (a.silson) p.silson = String(a.silson);
      if (a.household) p.household = String(a.household);
      has = true;
    }

    p.updatedAt = Date.now();
    p.src = "migrate";
    p._seen = { fincheck: p.updatedAt, coverage: p.updatedAt, report: p.updatedAt };
    writeJSON(LS_KEY, p);
    return has ? p : p;
  }

  var profile = loadProfile() || migrate();

  function get() { return profile; }

  function saveProfile() { writeJSON(LS_KEY, profile); }

  var handlers = {};   // src → [fn]

  function emit(source, patch) {
    try {
      window.dispatchEvent(new CustomEvent(EVT, { detail: { source: source, patch: patch, profile: profile } }));
    } catch (e) { /* ignore */ }
    Object.keys(handlers).forEach(function (src) {
      if (src === source) return;
      handlers[src].forEach(function (fn) { try { fn(profile, patch, source); } catch (e) { /* ignore */ } });
    });
  }

  /* patch에 실제로 바뀐 키만 남겨 반환 */
  function changedKeys(patch) {
    var out = {};
    Object.keys(patch || {}).forEach(function (k) {
      if (k === "_seen" || k === "updatedAt" || k === "src") return;
      var v = patch[k];
      if (v === undefined) return;
      if (typeof v === "number" && isNaN(v)) return;
      if (profile[k] === v) return;
      out[k] = v;
    });
    return out;
  }

  function update(patch, source) {
    var ch = changedKeys(patch);
    var keys = Object.keys(ch);
    if (!keys.length) return false;
    keys.forEach(function (k) { profile[k] = ch[k]; });
    profile.updatedAt = Math.max(Date.now(), (profile.updatedAt || 0) + 1);
    profile.src = source || "bar";
    if (source === "fincheck" || source === "coverage" || source === "report") profile._seen[source] = profile.updatedAt;
    saveProfile();
    emit(source || "bar", ch);
    rerenderAll(source);
    return true;
  }

  function onChange(src, fn) {
    if (typeof fn !== "function") return;
    if (!handlers[src]) handlers[src] = [];
    handlers[src].push(fn);
  }

  /* ── 파생값 ──────────────────────────────────────────── */
  var AGE_BANDS = { "20": 25, "30": 35, "40": 45, "50": 55, "60": 65 };
  function ageOf(p) {
    p = p || profile;
    if (p.birthYear) return Math.max(19, Math.min(90, 2026 - num(p.birthYear, 1985)));
    return AGE_BANDS[String(p.ageBand)] || 45;
  }
  function proposedOf(p) {
    p = p || profile;
    var v = p.proposedMode === "down" ? num(p.proposedDown, 0) : num(p.proposedBase, 0);
    return Math.max(0, Math.round(v));
  }

  /* 기존 → 변경안 비교 모델 (만원 단위) */
  function beforeAfterModel(p) {
    p = p || profile;
    var income = num(p.income, 0);
    var expense = num(p.expense, 0);
    var saving0 = num(p.saving, 0);
    var premBeforeWon = Math.max(0, Math.round(num(p.monthlyPremium, 0)));
    var premAfterWon = proposedOf(p);
    var hasAfter = premAfterWon > 0;
    var premB = premBeforeWon / 10000;                  // 만원
    var premA = (hasAfter ? premAfterWon : premBeforeWon) / 10000;
    var dPrem = premA - premB;                          // +면 보험료 증가
    var savingB = saving0;
    var savingA = Math.max(0, saving0 - dPrem);         // 보험료가 줄면 그만큼 저축여력 ↑
    var cashB = Math.max(0, income - expense - premB); // 보험료 내고 남는 월 현금
    var cashA = Math.max(0, income - expense - premA);
    var ratioB = income > 0 ? (premB / income) * 100 : 0;
    var ratioA = income > 0 ? (premA / income) * 100 : 0;
    var fixB = income > 0 ? ((expense + premB) / income) * 100 : 0;
    var fixA = income > 0 ? ((expense + premA) / income) * 100 : 0;
    var age = ageOf(p);
    var yearsToRetire = Math.max(0, num(p.retireAge, 65) - age);
    return {
      name: p.name || "상담 고객",
      hasAfter: hasAfter,
      mode: p.proposedMode === "down" ? "down" : "base",
      income: income, expense: expense,
      premBeforeWon: premBeforeWon, premAfterWon: hasAfter ? premAfterWon : premBeforeWon,
      premBefore: premB, premAfter: premA, dPrem: dPrem,
      savingBefore: savingB, savingAfter: savingA, dSaving: savingA - savingB,
      cashBefore: cashB, cashAfter: cashA, dCash: cashA - cashB,
      ratioBefore: ratioB, ratioAfter: ratioA, dRatio: ratioA - ratioB,
      fixBefore: fixB, fixAfter: fixA, dFix: fixA - fixB,
      annualBefore: premB * 12, annualAfter: premA * 12, dAnnual: (premA - premB) * 12,
      yearsToRetire: yearsToRetire,
      cumSaving: (premB - premA) * 12 * yearsToRetire
    };
  }

  /* ── 은퇴자산계산기 자동 입력 (URL 쿼리 · 숫자만) ─────── */
  function retireInputs(p, basis) {
    p = p || profile;
    var m = beforeAfterModel(p);
    var useAfter = (basis === "after") ? m.hasAfter : (m.hasAfter && m.mode === "base" ? true : m.hasAfter);
    // 기본은 변경안이 있으면 변경안(절감분을 저축여력에 반영), 없으면 기존
    var saving = m.hasAfter ? m.savingAfter : m.savingBefore;
    var assets = num(p.retirementAssets, 0) + num(p.financialAssets, 0);
    return {
      age: ageOf(p),
      retireAge: Math.max(ageOf(p) + 1, num(p.retireAge, 65)),
      lifeAge: 90,
      assets: Math.max(0, Math.round(assets)),
      saving: Math.max(0, Math.round(saving)),
      living: Math.max(0, Math.round(num(p.retireMonthly, 250))),
      npMonthly: Math.max(0, Math.round(num(p.publicPension, 100))),
      npStart: 65
    };
  }
  function retireUrl(p) {
    var q = retireInputs(p);
    var sp = new URLSearchParams();
    sp.set("mode", "pro");
    ["age", "retireAge", "lifeAge", "assets", "saving", "living", "npMonthly", "npStart"].forEach(function (k) {
      sp.set(k, String(q[k]));
    });
    /* 계산기 정밀 모드의 기본 퇴직연금·개인연금(6,000/35 · 2,500/20)을 0으로 맞춰
       피클 데일리 내장 엔진과 같은 입력이 되게 한다 (연금자산은 assets 로 이미 반영) */
    sp.set("irpBalance", "0"); sp.set("irpMonthly", "0");
    sp.set("penBalance", "0"); sp.set("penMonthly", "0");
    return RETIRE_URL + "?" + sp.toString();
  }
  function retireSummary(p) {
    var q = retireInputs(p);
    var eng = root.PickleRetireEngine;
    if (!eng) return null;
    var s = Object.assign({}, q, { irpBalance: 0, irpMonthly: 0, penBalance: 0, penMonthly: 0, useHouse: false, divOn: false });
    try {
      var r = eng.simulateClient(s);
      r.inputs = q;
      return r;
    } catch (e) { return null; }
  }

  /* 현재 화면(보장분석 서브탭 포함)에 맞춰 스텝 바 활성 표시를 맞춘다 */
  function syncSteps() {
    function mark(viewId, active) {
      var view = document.getElementById(viewId);
      if (!view) return;
      var bar = view.querySelector(".cp-steps");
      if (!bar) return;
      $$(".cp-step", bar).forEach(function (b) {
        var on = Number(b.dataset.cpStep) === active;
        b.classList.toggle("is-active", on);
        if (on) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      });
    }
    var app = root.PickleApp;
    var v = app && app.currentView ? app.currentView() : "";
    var cov = document.getElementById("viewCoverage");
    if (v === "fincheck") mark("viewFincheck", 1);
    else if (v === "coverage") mark("viewCoverage", (cov && cov.classList.contains("crp-on")) ? 3 : 2);
    else if (v === "final") mark("viewFinal", 4);
  }

  /* ── 스텝 바 ─────────────────────────────────────────── */
  var STEPS = [
    { n: 1, id: "fincheck", label: "재무진단", short: "재무진단" },
    { n: 2, id: "coverage", label: "보장분석", short: "보장분석" },
    { n: 3, id: "report", label: "고객리포트 5장", short: "고객리포트" },
    { n: 4, id: "final", label: "전/후 & 은퇴 연동", short: "전/후·은퇴" }
  ];

  function goStep(n) {
    var app = root.PickleApp;
    if (n === 1) {
      if (app && app.setView) app.setView("fincheck");
    } else if (n === 2) {
      if (app && app.setView) app.setView("coverage");
      if (root.PickleCoverageReport && root.PickleCoverageReport.setTab) root.PickleCoverageReport.setTab("original");
    } else if (n === 3) {
      if (app && app.setView) app.setView("coverage");
      if (root.PickleCoverageReport && root.PickleCoverageReport.setTab) root.PickleCoverageReport.setTab("report");
    } else if (n === 4) {
      if (app && app.setView) app.setView("final");
    }
  }

  function stepBarHtml(active) {
    var h = '<nav class="cp-steps" aria-label="고객 상담 단계">';
    STEPS.forEach(function (s, i) {
      h += '<button type="button" class="cp-step' + (s.n === active ? " is-active" : "") + '" data-cp-step="' + s.n + '"' + (s.n === active ? ' aria-current="step"' : "") + '>' +
        '<span class="cp-step-n">' + s.n + '</span>' +
        '<span class="cp-step-l"><span class="vl">' + esc(s.label) + '</span><span class="vs">' + esc(s.short) + '</span></span>' +
        '</button>';
      if (i < STEPS.length - 1) h += '<span class="cp-step-arrow" aria-hidden="true">→</span>';
    });
    h += '</nav>';
    return h;
  }

  function ensureSteps(viewId, active) {
    var view = document.getElementById(viewId);
    if (!view) return;
    var bar = view.querySelector(".cp-steps");
    var hero = view.querySelector(".hero-card");
    if (!bar) {
      var box = document.createElement("div");
      box.innerHTML = stepBarHtml(active);
      bar = box.firstChild;
      bar.dataset.cpBound = "1";
      bar.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("[data-cp-step]") : null;
        if (b) goStep(Number(b.dataset.cpStep));
      });
      if (hero && hero.parentNode) hero.parentNode.insertBefore(bar, hero.nextSibling);
      else view.insertBefore(bar, view.firstChild);
    } else if (active) {
      $$(".cp-step", bar).forEach(function (b) {
        var on = Number(b.dataset.cpStep) === active;
        b.classList.toggle("is-active", on);
        if (on) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      });
    }
  }

  /* ── 공통 고객 프로필 바 ─────────────────────────────── */
  var BAR_OPEN_KEY = "pickle-daily-cp-bar-open";

  function barSummaryText(p) {
    var age = ageOf(p);
    var pr = proposedOf(p);
    var bits = [];
    bits.push(p.name ? esc(p.name) : "이름 미입력");
    bits.push("만 " + age + "세");
    bits.push("월 소득 " + comma(p.income) + "만");
    bits.push("보험료 " + premManTxt(p.monthlyPremium) + (pr ? " → " + premManTxt(pr) : ""));
    return bits.join(" · ");
  }

  function barBodyHtml(p) {
    function fld(label, key, value, attrs) {
      return '<label class="cp-f"><span>' + label + '</span><input ' + (attrs || 'type="text" inputmode="numeric"') +
        ' autocomplete="off" data-cp="' + key + '" value="' + esc(value) + '"></label>';
    }
    var age = ageOf(p);
    var m = beforeAfterModel(p);
    return '<div class="cp-bar-grid">' +
      '<label class="cp-f"><span>이름</span><input type="text" autocomplete="off" data-cp="name" value="' + esc(p.name) + '" placeholder="상담 고객"></label>' +
      fld("생년월일 (연도)", "birthYear", p.birthYear || "", 'type="number" inputmode="numeric" placeholder="예: 1980"') +
      '<label class="cp-f"><span>성별</span><select data-cp="gender">' +
        '<option value=""' + (!p.gender ? " selected" : "") + '>선택 안 함</option>' +
        '<option value="M"' + (p.gender === "M" ? " selected" : "") + '>남</option>' +
        '<option value="F"' + (p.gender === "F" ? " selected" : "") + '>여</option></select></label>' +
      '<label class="cp-f"><span>직업</span><input type="text" autocomplete="off" data-cp="job" value="' + esc(p.job) + '" placeholder="예: 회사원"></label>' +
      fld("월 소득 (만원)", "income", p.income) +
      fld("월 지출 (만원)", "expense", p.expense) +
      fld("월 저축·투자 여력 (만원)", "saving", p.saving) +
      fld("금융자산 (만원)", "financialAssets", p.financialAssets) +
      fld("연금·퇴직자산 (만원)", "retirementAssets", p.retirementAssets) +
      fld("부채 (만원)", "loanBalance", p.loanBalance) +
      '<label class="cp-f"><span>기존 월 보험료 (만원)</span><input type="number" inputmode="decimal" step="0.1" data-cp="monthlyPremiumMan" value="' + esc(round1(p.monthlyPremium / 10000)) + '"></label>' +
      '<label class="cp-f"><span>변경 월 보험료 (자동)</span><input type="text" readonly data-cp-ro="proposed" value="' + (proposedOf(p) ? premManTxt(proposedOf(p)) : "—") + '"></label>' +
      '<label class="cp-f"><span>목표 은퇴 나이</span><select data-cp="retireAge">' +
        [55, 60, 65, 70].map(function (a) { return '<option value="' + a + '"' + (Number(p.retireAge) === a ? " selected" : "") + '>' + a + '세</option>'; }).join("") +
      '</select></label>' +
      fld("은퇴 후 희망 생활비 (만원/월)", "retireMonthly", p.retireMonthly) +
      fld("예상 공적연금 (만원/월)", "publicPension", p.publicPension) +
      '</div>' +
      '<p class="cp-der" data-cp-derived>' + derivedLine(p) + '</p>';
  }

  function derivedLine(p) {
    var m = beforeAfterModel(p);
    return '만 ' + ageOf(p) + '세 · 월 저축여력 ' + manTxt(p.saving) + ' · 보험료/소득 ' +
      round1(m.ratioBefore) + '%' + (m.hasAfter ? ' → ' + round1(m.ratioAfter) + '%' : '') +
      (m.hasAfter ? ' · 월 현금흐름 ' + manTxt(m.cashBefore) + ' → ' + manTxt(m.cashAfter) : '');
  }

  function ensureProfileBar(view) {
    var bar = view.querySelector(".cp-bar");
    if (bar) return bar;
    var host = document.createElement("details");
    host.className = "cp-bar";
    var opened = false;
    try { opened = localStorage.getItem(BAR_OPEN_KEY) === "1"; } catch (e) { opened = false; }
    if (opened) host.setAttribute("open", "");
    host.innerHTML =
      '<summary class="cp-bar-sum"><span class="cp-bar-ico" aria-hidden="true">👤</span>' +
      '<span class="cp-bar-t">공통 고객 프로필</span>' +
      '<span class="cp-bar-v" data-cp-summary>' + barSummaryText(profile) + '</span>' +
      '<span class="cp-bar-hint">한 명의 정보가 재무진단 · 보장분석 · 고객리포트에 함께 쓰여요</span></summary>' +
      '<div class="cp-bar-body" data-cp-body>' + barBodyHtml(profile) + '</div>';

    host.addEventListener("toggle", function () {
      try { localStorage.setItem(BAR_OPEN_KEY, host.open ? "1" : "0"); } catch (e) { /* ignore */ }
    });
    host.addEventListener("input", function (e) {
      var el = e.target;
      if (!el || !el.dataset || !el.dataset.cp) return;
      if (el.tagName === "SELECT") return;   // select 는 change 에서
      applyBarField(el);
    });
    host.addEventListener("change", function (e) {
      var el = e.target;
      if (!el || !el.dataset || !el.dataset.cp) return;
      if (el.tagName === "SELECT" || el.type === "number") applyBarField(el);
    });
    var steps = view.querySelector(".cp-steps");
    if (steps && steps.parentNode === view) view.insertBefore(host, steps.nextSibling);
    else view.appendChild(host);
    return host;
  }

  var barTimer = null;
  function applyBarField(el) {
    var key = el.dataset.cp;
    var v = el.value;
    var patch = {};
    if (key === "name") patch.name = String(v).trim().slice(0, 30);
    else if (key === "birthYear") { var by = v === "" ? null : Math.round(num(v, 0)); if (v !== "" && (by < 1930 || by > 2020)) return; patch.birthYear = by; if (by) patch.ageBand = (by >= 1987) ? "30" : (by >= 1977 ? "40" : by >= 1967 ? "50" : "60"); }
    else if (key === "gender") patch.gender = v === "M" || v === "F" ? v : "";
    else if (key === "job") patch.job = String(v).trim().slice(0, 24);
    else if (key === "monthlyPremiumMan") { var w = Math.round(num(v, 0) * 10000); patch.monthlyPremium = Math.max(0, w); }
    else if (key === "retireAge") patch.retireAge = num(v, 65);
    else if (key === "income" || key === "expense" || key === "saving" || key === "financialAssets" || key === "retirementAssets" || key === "loanBalance" || key === "retireMonthly" || key === "publicPension") {
      var n = Math.max(0, Math.round(num(v, 0)));
      patch[key] = n;
      if (key === "retireMonthly") patch.retireMonthly = Math.min(2000, n);
      if (key === "publicPension") patch.publicPension = Math.min(2000, n);
      if (key === "expense") patch.expense = Math.min(5000, n);
      if (key === "saving") patch.saving = Math.min(2000, n);
      if (key === "loanBalance") patch.loanBalance = Math.min(300000, n);
      if (key === "income") patch.income = Math.min(8000, n);
    } else return;
    update(patch, "bar");
  }

  /* 프로필이 바뀌면 모든 화면의 바·카드 갱신 */
  function rerenderAll(source) {
    if (barTimer) clearTimeout(barTimer);
    barTimer = setTimeout(function () { barTimer = null; paint(); }, source === "bar" ? 220 : 0);
  }

  function paint() {
    var views = ["viewFincheck", "viewCoverage", "viewFinal"];
    views.forEach(function (id) {
      var view = document.getElementById(id);
      if (!view) return;
      var bar = view.querySelector(".cp-bar");
      if (bar) {
        var sum = bar.querySelector("[data-cp-summary]");
        if (sum) sum.innerHTML = barSummaryText(profile);
        var body = bar.querySelector("[data-cp-body]");
        var active = document.activeElement;
        if (body && !(active && body.contains(active))) body.innerHTML = barBodyHtml(profile);
        else if (body) {
          var der = body.querySelector("[data-cp-derived]");
          if (der) der.innerHTML = derivedLine(profile);
          var ro = body.querySelector('[data-cp-ro="proposed"]');
          if (ro) ro.value = proposedOf(profile) ? premManTxt(proposedOf(profile)) : "—";
        }
      }
    });
    renderBeforeAfter();
    renderFinal();
  }

  function renderBeforeAfter() {
    var box = document.getElementById("fcBeforeAfter");
    if (box) box.innerHTML = beforeAfterHtml();
  }

  /* ── 「기존 → 변경안」 카드/표 HTML ────────────────────── */
  function beforeAfterHtml() {
    var p = profile;
    var m = beforeAfterModel(p);
    var h = '<section class="cp-ba-card" aria-label="기존 → 변경안 비교">';
    h += '<div class="cp-ba-head"><h3>🔁 기존 → 변경안</h3>' +
      '<div class="cp-ba-mode" role="group" aria-label="변경안 선택">' +
      '<button type="button" class="cp-mode-btn' + (m.mode === "base" ? " is-on" : "") + '" data-cp-mode="base"' + (m.mode === "base" ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>추천안</button>' +
      '<button type="button" class="cp-mode-btn' + (m.mode === "down" ? " is-on" : "") + '" data-cp-mode="down"' + (m.mode === "down" ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>한 단계 낮춘 안</button>' +
      '</div></div>';
    if (!m.hasAfter) {
      h += '<p class="cp-ba-empty">아직 변경안 보험료가 없어요. <b>③ 고객리포트</b>에서 설계안(PDF·이미지)을 업로드하거나 보장분석 입력을 불러오면 변경 월 보험료가 자동으로 채워집니다.</p>';
    }
    h += '<div class="cp-ba-scroll"><table class="cp-ba-table"><thead><tr><th>항목</th><th>기존</th><th>변경안</th><th>차이</th></tr></thead><tbody>';
    h += baRow("월 보험료", premManTxt(m.premBeforeWon), m.hasAfter ? premManTxt(m.premAfterWon) : "—", m.hasAfter ? signedWon(m.premAfterWon - m.premBeforeWon) : "—", m.dPrem < 0 ? "good" : (m.dPrem > 0 ? "warn" : ""));
    h += baRow("월 저축·투자 여력", manTxt(m.savingBefore), m.hasAfter ? manTxt(m.savingAfter) : "—", m.hasAfter ? signedMan(m.dSaving) : "—", m.dSaving > 0 ? "good" : (m.dSaving < 0 ? "warn" : ""));
    h += baRow("월 가용 현금 (소득−생활비−보험료)", manTxt(m.cashBefore), m.hasAfter ? manTxt(m.cashAfter) : "—", m.hasAfter ? signedMan(m.dCash) : "—", m.dCash > 0 ? "good" : (m.dCash < 0 ? "warn" : ""));
    h += baRow("보험료 / 소득 비중", round1(m.ratioBefore) + "%", m.hasAfter ? round1(m.ratioAfter) + "%" : "—", m.hasAfter ? (m.dRatio === 0 ? "변화 없음" : (m.dRatio > 0 ? "+" : "−") + Math.abs(round1(m.dRatio)) + "%p") : "—", m.dRatio < 0 ? "good" : (m.dRatio > 0 ? "warn" : ""));
    h += baRow("생활비+보험료 / 소득 비중", round1(m.fixBefore) + "%", m.hasAfter ? round1(m.fixAfter) + "%" : "—", m.hasAfter ? (m.dFix === 0 ? "변화 없음" : (m.dFix > 0 ? "+" : "−") + Math.abs(round1(m.dFix)) + "%p") : "—", m.dFix < 0 ? "good" : (m.dFix > 0 ? "warn" : ""));
    h += baRow("연 보험료", manTxt(m.annualBefore), m.hasAfter ? manTxt(m.annualAfter) : "—", m.hasAfter ? signedMan(m.dAnnual) : "—", m.dAnnual < 0 ? "good" : (m.dAnnual > 0 ? "warn" : ""));
    h += baRow("은퇴까지 " + m.yearsToRetire + "년 단순 절감 누적", "—", "—", m.hasAfter ? signedMan(m.cumSaving) : "—", m.cumSaving > 0 ? "good" : (m.cumSaving < 0 ? "warn" : ""));
    h += '</tbody></table></div>';
    h += '<p class="cp-ba-note">🔒 보험료는 <b>고객리포트(③)</b>의 기존 월 보험료 · 변경 월 보험료(추천안 / 한 단계 낮춘 안)에서 자동으로 가져와요. ' +
      '보험료가 줄면 줄어든 만큼을 ‘월 저축·투자 여력’에 더한 가정이며, 은퇴자산계산기 자동 입력에도 이 값이 쓰입니다.</p>';
    h += '</section>';
    return h;
  }
  function baRow(label, b, a, d, tone) {
    return '<tr><th>' + esc(label) + '</th><td>' + esc(b) + '</td><td>' + esc(a) + '</td>' +
      '<td class="cp-ba-d' + (tone ? " is-" + tone : "") + '">' + esc(d) + '</td></tr>';
  }

  /* ── 통합 최종 (④) 화면 ──────────────────────────────── */
  function retireKpisHtml(sum) {
    if (!sum) return '<p class="cp-empty">은퇴자산계산기 엔진(js/retire-engine.js)을 불러오지 못했어요.</p>';
    var prep = isFinite(sum.prepRatio) ? Math.min(999, Math.round(sum.prepRatio * 100)) : 100;
    var depleted = sum.depletedAge !== null && sum.depletedAge !== undefined;
    var gap = sum.atStable.real.gap;
    function k(lb, vl, sub, tone) {
      return '<div class="cp-kpi' + (tone ? " is-" + tone : "") + '"><span>' + esc(lb) + '</span><b>' + esc(vl) + '</b><i>' + sub + '</i></div>';
    }
    var h = '<div class="cp-kpis">';
    h += k("은퇴 시점 예상자산 (" + sum.retireAge + "세)", manTxt(sum.retireNominal), "현재가치 <b>" + manTxt(sum.retireReal) + "</b> · 필요 은퇴자금 <b>" + manTxt(sum.requiredCorpus) + "</b>", "accent");
    h += k("준비율", prep + "%", "은퇴자산 ÷ 필요 은퇴자금");
    h += k("은퇴 후 월 부족자금", gap > 0 ? manTxt(gap) : "부족 없음", gap > 0 ? ("연금 커버율 <b>" + Math.round(sum.coverPct) + "%</b> · 현재가치") : ("월 <b>" + manTxt(-gap) + "</b> 여유"), gap > 0 ? "warn" : "good");
    h += k("자산 소진 나이", depleted ? Math.floor(sum.depletedAge) + "세" : "소진 없음", depleted ? "이 나이에 자산이 바닥나요" : ("90세 잔여자산 <b>" + manTxt(sum.finalReal) + "</b> (현재가치)"), depleted ? "bad" : "good");
    h += k("목표 달성 월 추가 저축", sum.extraSaving === null || sum.extraSaving === undefined ? "—" : (sum.extraSaving < 0.5 ? "없음" : "+" + manTxt(sum.extraSaving)), "지금 저축으로 90세까지 유지하려면");
    h += '</div>';
    return h;
  }

  function retireCondHtml(q) {
    return '<div class="cp-cond">' +
      '<span>현재 나이 <b>' + q.age + '세</b></span>' +
      '<span>목표 은퇴 <b>' + q.retireAge + '세</b></span>' +
      '<span>기대 수명 <b>' + q.lifeAge + '세</b></span>' +
      '<span>은퇴자산 <b>' + manTxt(q.assets) + '</b></span>' +
      '<span>월 추가 저축 <b>' + manTxt(q.saving) + '</b></span>' +
      '<span>은퇴 후 생활비 <b>' + manTxt(q.living) + '</b></span>' +
      '<span>국민연금 <b>' + manTxt(q.npMonthly) + '</b> (' + q.npStart + '세~)</span>' +
      '</div>';
  }

  function storedRetireSummary() {
    var s = readJSON(RETIRE_SUMMARY_KEY);
    if (!s || typeof s !== "object" || !s.at) return null;
    return s;
  }

  function renderFinal() {
    var host = document.getElementById("finRoot");
    if (!host) return;
    var q = retireInputs(profile);
    var sum = retireSummary(profile);
    var m = beforeAfterModel(profile);
    var stored = storedRetireSummary();
    var cr = root.PickleCoverageReport;
    var st = cr && cr.getState ? cr.getState() : null;
    var premBefore = st ? Math.round(num(st.s2 && st.s2.premBefore, 0)) : 0;
    var added = 0, red = 0;
    if (st && st.insurers) st.insurers.forEach(function (ins) {
      (ins.items || []).forEach(function (it) {
        var pr = num(it.premium, 0); added += pr;
        var d = it.down || {};
        if (d.on) red += (d.mode === "reduce" ? Math.max(0, pr - num(d.reduce, 0)) : 0); else red += pr;
      });
    });

    var h = '';
    h += '<section class="cp-final-sec"><h3><span class="cp-n">①</span> 재무진단 · 기존 → 변경안</h3>' + beforeAfterHtml() + '</section>';

    h += '<section class="cp-final-sec"><h3><span class="cp-n">②</span> 고객리포트 5장</h3>' +
      '<p class="cp-final-p">1장 추천 담보 총괄 · 2장 요약 비교표 · 3장 뇌·심장·수술·사고 · 4장 암과 여성 질환 · 5장 한 단계 낮춘 안<br>' +
      '고객명 <b>' + esc((st && st.custName) || profile.name || "—") + '</b> · 기존 월 보험료 <b>' + (premBefore ? wonTxt(premBefore) : "—") + '</b> · 새로 더하는 보험료 <b>' + wonTxt(added) + '</b></p>' +
      '<div class="cp-final-btns">' +
      '<button type="button" class="cp-btn" data-cp-go="3">📊 고객리포트 편집 · 인쇄 →</button>' +
      '</div></section>';

    h += '<section class="cp-final-sec"><h3><span class="cp-n">③</span> 은퇴자산계산기 연동</h3>' +
      '<p class="cp-final-p">재무진단 · 변경안의 값을 숫자만 계산기 주소에 담아 자동 입력합니다. (이름 · 생년월일은 주소에 넣지 않아요)</p>' +
      retireCondHtml(q) +
      retireKpisHtml(sum) +
      (stored ? '<p class="cp-stored">🧮 은퇴자산계산기에서 마지막 계산(' + esc(stored.atText || "") + ') · 준비율 <b>' + Math.round(num(stored.prepRatio, 0) * 100) + '%</b> · 은퇴 시점 예상자산 <b>' + manTxt(stored.retireNominal) + '</b></p>' : '') +
      '<div class="cp-final-btns">' +
      '<a class="cp-btn is-accent" href="' + esc(retireUrl(profile)) + '" target="_blank" rel="noopener noreferrer" data-cp-retire-link>🧮 은퇴자산계산기 자동 입력 ↗</a>' +
      '<span class="cp-url">' + esc(retireUrl(profile).replace(RETIRE_URL, "…/retirement-calculator/")) + '</span>' +
      '</div></section>';

    h += '<div class="cp-final-cta">' +
      '<button type="button" class="cp-btn is-primary cp-print-btn" data-cp-print>🖨️ 통합 최종 리포트 인쇄 / PDF 저장</button>' +
      '<span class="cp-final-hint">① 전/후 요약 + ② 고객리포트 5장 + ③ 은퇴자산계산기 요약을 한 문서로 묶어 인쇄합니다</span>' +
      '</div>';

    host.innerHTML = h;
  }

  /* ── 통합 최종 리포트 (인쇄 / PDF) ─────────────────────── */
  function finHeadHtml() {
    var p = profile;
    var d = new Date();
    var date = d.getFullYear() + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + String(d.getDate()).padStart(2, "0");
    return '<div class="fin-head">' +
      '<div class="fin-head-l"><span class="fin-brand">든든파트너스</span> <span class="fin-kind">통합 고객 리포트</span></div>' +
      '<div class="fin-head-r">' + esc(p.name || "상담 고객") + ' 님 · ' + date + '</div>' +
      '</div>';
  }

  function finFincheckHtml() {
    var core = root.PickleFincheckCore;
    var fc = root.PickleFincheck;
    var ans = fc && fc.getState ? fc.getState().answers : null;
    if (!core || !ans) return '<p class="fin-empty">재무진단 데이터가 없어요.</p>';
    var res = core.compute(ans);
    var m = beforeAfterModel(profile);
    var h = '<div class="fin-metrics">';
    res.metrics.forEach(function (mt) {
      h += '<div class="fin-metric"><span class="fin-m-ico">' + mt.icon + '</span><div><i>' + esc(mt.title) + '</i><b>' + esc(mt.big) + '</b><small>' + esc(mt.headline) + '</small></div></div>';
    });
    h += '</div>';
    h += '<div class="fin-sec-t">1. 기존 → 변경안 비교</div>';
    h += '<table class="fin-ba"><thead><tr><th>항목</th><th>기존</th><th>변경안</th><th>차이</th></tr></thead><tbody>' +
      '<tr><th>월 보험료</th><td>' + esc(premManTxt(m.premBeforeWon)) + '</td><td>' + esc(m.hasAfter ? premManTxt(m.premAfterWon) : "—") + '</td><td>' + esc(m.hasAfter ? signedWon(m.premAfterWon - m.premBeforeWon) : "—") + '</td></tr>' +
      '<tr><th>월 저축·투자 여력</th><td>' + esc(manTxt(m.savingBefore)) + '</td><td>' + esc(m.hasAfter ? manTxt(m.savingAfter) : "—") + '</td><td>' + esc(m.hasAfter ? signedMan(m.dSaving) : "—") + '</td></tr>' +
      '<tr><th>월 가용 현금</th><td>' + esc(manTxt(m.cashBefore)) + '</td><td>' + esc(m.hasAfter ? manTxt(m.cashAfter) : "—") + '</td><td>' + esc(m.hasAfter ? signedMan(m.dCash) : "—") + '</td></tr>' +
      '<tr><th>보험료 / 소득 비중</th><td>' + round1(m.ratioBefore) + '%</td><td>' + (m.hasAfter ? round1(m.ratioAfter) + '%' : "—") + '</td><td>' + esc(m.hasAfter ? ((m.dRatio === 0) ? "변화 없음" : (m.dRatio > 0 ? "+" : "−") + Math.abs(round1(m.dRatio)) + "%p") : "—") + '</td></tr>' +
      '<tr><th>연 보험료</th><td>' + esc(manTxt(m.annualBefore)) + '</td><td>' + esc(m.hasAfter ? manTxt(m.annualAfter) : "—") + '</td><td>' + esc(m.hasAfter ? signedMan(m.dAnnual) : "—") + '</td></tr>' +
      '</tbody></table>';
    h += '<div class="fin-sec-t">2. 재무진단 핵심 지표</div>';
    h += '<table class="fin-prio"><thead><tr><th>우선</th><th>영역</th><th>진단</th><th>먼저 할 일</th></tr></thead><tbody>';
    res.priorities.forEach(function (pr) {
      h += '<tr><td>' + pr.rank + '</td><td>' + esc(pr.title) + '</td><td><b>' + esc(pr.headline) + '</b><br><small>' + esc(pr.reason) + '</small></td><td>' + esc(pr.action) + '</td></tr>';
    });
    h += '</tbody></table>';
    h += '<div class="fin-sec-t">3. 기본 정보</div>';
    h += '<div class="fin-info">' +
      '<span>이름 <b>' + esc(ans.alias) + '</b></span>' +
      '<span>나이 <b>만 ' + res.age + '세</b></span>' +
      '<span>가구 <b>' + esc(res.householdLabel) + '</b></span>' +
      '<span>월 소득 <b>' + manTxt(m.income) + '</b></span>' +
      '<span>월 지출 <b>' + manTxt(m.expense) + '</b></span>' +
      '<span>월 저축여력 <b>' + manTxt(profile.saving) + '</b></span>' +
      '<span>금융자산 <b>' + manTxt(profile.financialAssets) + '</b></span>' +
      '<span>연금·퇴직자산 <b>' + manTxt(profile.retirementAssets) + '</b></span>' +
      '<span>부채 <b>' + manTxt(profile.loanBalance) + '</b></span>' +
      '<span>목표 은퇴 <b>' + profile.retireAge + '세</b></span>' +
      '</div>';
    h += '<p class="fin-note">※ 위 수치는 상담 정리를 위한 간이 기준의 참고 자료이며 보험 가입 권유·세무 자문이 아닙니다.</p>';
    return h;
  }

  function finRetireHtml() {
    var q = retireInputs(profile);
    var sum = retireSummary(profile);
    var h = retireCondHtml(q);
    h += retireKpisHtml(sum);
    h += '<p class="fin-note">※ 은퇴자산계산기(retirement-calculator)와 같은 계산 엔진으로 계산한 값입니다 · 은퇴 전 수익률 5% · 은퇴 후 3.5% · 물가 2.5% · 국민연금 65세 개시 기본 조건. 실제 결과는 은퇴자산계산기에서 조정해 확인하세요.</p>';
    return h;
  }

  function buildFinalReportHtml() {
    var cr = root.PickleCoverageReport;
    var slides = (cr && cr.slidesHtml) ? cr.slidesHtml() : "";
    var out = '';
    out += '<section class="fin-page fin-page-1">' + finHeadHtml() +
      '<div class="fin-sec-t fin-t1">① 재무진단 · 기존 → 변경안 요약</div>' + finFincheckHtml() + '</section>';
    out += '<div class="crp-root fin-slides">' + slides + '</div>';
    out += '<section class="fin-page fin-page-last">' + finHeadHtml() +
      '<div class="fin-sec-t fin-t1">③ 은퇴자산계산기 시뮬레이션 요약</div>' + finRetireHtml() + '</section>';
    return out;
  }

  var printTimer = null;
  function printFinal() {
    var art = document.getElementById("finReport");
    if (!art) return;
    art.innerHTML = buildFinalReportHtml();
    art.hidden = false;
    document.body.classList.add("print-final");
    var cleanup = function () {
      document.body.classList.remove("print-final");
      if (printTimer) { clearTimeout(printTimer); printTimer = null; }
      art.hidden = true;
    };
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (e) { /* ignore */ }
    printTimer = setTimeout(cleanup, 4000);
  }

  /* ── 화면에 주입 & 이벤트 ─────────────────────────────── */
  function mountAll() {
    ensureSteps("viewFincheck", 1);
    ensureSteps("viewCoverage", null);
    ensureSteps("viewFinal", 4);
    ["viewFincheck", "viewCoverage", "viewFinal"].forEach(function (id) {
      var view = document.getElementById(id);
      if (view) ensureProfileBar(view);
    });
    renderBeforeAfter();
    renderFinal();
    /* 보장분석 안에서 서브탭(보장분석 ↔ 고객리포트)에 따라 스텝 바 활성 표시 */
  }

  function bindGlobal() {
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var mb = t.closest("[data-cp-mode]");
      if (mb) {
        update({ proposedMode: mb.dataset.cpMode === "down" ? "down" : "base" }, "bar");
        return;
      }
      var gb = t.closest("[data-cp-go]");
      if (gb) { goStep(Number(gb.dataset.cpGo)); return; }
      var pb = t.closest("[data-cp-print]");
      if (pb) { printFinal(); return; }
    });
    /* 보장분석 화면의 서브탭 전환 시 스텝 바 표시 갱신 */
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var b = t.closest("[data-crp-tab]");
      if (!b) return;
      var bar = document.querySelector("#viewCoverage .cp-steps");
      if (!bar) return;
      var want = b.dataset.crpTab === "report" ? 3 : 2;
      $$(".cp-step", bar).forEach(function (x) {
        var on = Number(x.dataset.cpStep) === want;
        x.classList.toggle("is-active", on);
        if (on) x.setAttribute("aria-current", "step"); else x.removeAttribute("aria-current");
      });
    });
  }

  window.PickleClientProfile = {
    LS_KEY: LS_KEY,
    get: get,
    update: update,
    onChange: onChange,
    ageOf: ageOf,
    proposedOf: proposedOf,
    beforeAfterModel: beforeAfterModel,
    retireInputs: retireInputs,
    retireUrl: retireUrl,
    retireSummary: retireSummary,
    renderFinal: renderFinal,
    printFinal: printFinal,
    syncSteps: syncSteps,
    buildFinalReportHtml: buildFinalReportHtml,
    refresh: paint,
    _migrate: migrate
  };

  mountAll();
  bindGlobal();
  setTimeout(syncSteps, 0);
})();
