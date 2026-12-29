/* =========================================================
   📊 고객 리포트 (보장분석 5장 고객용 리포트) · 2026-12-29
   - 🛡️ 보장분석 탭 안의 새 서브탭 「📊 고객 리포트」
   - 1장 추천 담보 총괄 · 2장 요약 비교표(전/후) · 3장 뇌·심장·수술·사고 상세
     4장 암과 여성 질환 상세 · 5장 한 단계 낮춘 안(예산 시뮬레이션)
   - 2026-12-29 21:53 R 님 텔레그램 지시로 「보장 집 다이어그램」였던 3장 슬라이드를 제거.
     (s3 데이터가 남은 예전 백업 JSON·localStorage도 normalizeState에서 조용히 무시한다)
   - 🔒 모든 입력은 이 브라우저 localStorage(pickle-daily-coverage-report-v1)에만 저장.
     서버·외부로 보내지 않는다. 공개 저장소(pickle-dashboard)에는 가상 샘플만 들어간다.
   - 기존 보장분석 데이터(localStorage pickle-daily-coverage-v1)는 읽기만 하고 절대 고치지 않는다.
   ========================================================= */
(function () {
  "use strict";

  const LS_KEY = "pickle-daily-coverage-report-v1";
  const COVERAGE_LS_KEY = "pickle-daily-coverage-v1";
  const VIEW_ID = "viewCoverage";
  const COLORS = ["#2B6CB0", "#D96B27", "#2F855A"];

  /* ── 도우미 ─────────────────────────────────────────── */
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => Array.from((root || document).querySelectorAll(s));
  const esc = (s) => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]
  ));
  const str = (v) => (v === null || v === undefined ? "" : String(v));
  function num(v) {
    if (v === null || v === undefined || v === "") return 0;
    const n = Number(String(v).replace(/,/g, "").trim());
    return isFinite(n) ? n : 0;
  }
  function uid(p) { return p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function won(n) { return Math.round(num(n)).toLocaleString("ko-KR") + "원"; }
  function wonNum(n) { return Math.round(num(n)).toLocaleString("ko-KR"); }
  function nl2br(s) { return esc(s).replace(/\n/g, "<br>"); }
  function josaGa(s) {
    const t = String(s || "").trim();
    if (!t) return "가";
    const c = t.charCodeAt(t.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return "가";
    return (c - 0xAC00) % 28 > 0 ? "이" : "가";
  }
  /* 만원 단위 숫자 → "1억 800만원" · "8,700만원" */
  function fmtMan(v) {
    v = Math.round(num(v));
    const neg = v < 0;
    v = Math.abs(v);
    let out;
    if (v >= 10000) {
      const eok = Math.floor(v / 10000);
      const man = v % 10000;
      out = eok + "억" + (man ? " " + man.toLocaleString("ko-KR") + "만원" : "만원");
    } else {
      out = v.toLocaleString("ko-KR") + "만원";
    }
    return (neg ? "-" : "") + out;
  }
  /* 원 → "8만 8천원" (roundTo: 1000 이면 천원 자리, 10000 이면 만원 자리 반올림) */
  function koreanWon(v, roundTo) {
    roundTo = roundTo || 1000;
    const r = Math.round(num(v) / roundTo) * roundTo;
    if (r <= 0) return "0원";
    let man = Math.floor(r / 10000);
    let cheon = Math.round((r % 10000) / 1000);
    if (cheon >= 10) { man += 1; cheon = 0; }
    let out = "";
    if (man) out += man.toLocaleString("ko-KR") + "만";
    if (cheon) out += (out ? " " : "") + cheon + "천";
    return out + "원";
  }

  /* ── 샘플 데이터 (전부 가상 예시 · 실제 고객 아님) ────── */
  function mkItem(id, name, amount, premium, down) {
    const d = down || {};
    return {
      id: id, name: name, amount: amount, premium: num(premium), note: "",
      down: {
        on: !!d.on,
        mode: d.mode === "reduce" ? "reduce" : "remove",
        to: d.to !== undefined ? d.to : "없음",
        reduce: num(d.reduce),
      },
    };
  }

  function defaultState() {
    const samsung = {
      id: "ins_samsung", name: "삼성화재", color: COLORS[0],
      items: [
        mkItem("sam_1", "뇌혈관·심장 진단비", "뇌 1,000만 · 심장 1,000만\n부정맥 1,000만 · 심부전 등 500만", 30110),
        mkItem("sam_2", "아파서 수술할 때마다", "한 번에 100만원", 17506),
        mkItem("sam_3", "아픈 수술 1~5종", "20만 ~ 1,000만원", 25912),
        mkItem("sam_4", "다쳐서 수술 + 1~5종", "100만원 + 20만 ~ 2,000만원", 7157),
        mkItem("sam_5", "1~8종 수술비", "20만 ~ 1,000만원", 17136, { on: true, mode: "remove", to: "없음", reduce: 17136 }),
        mkItem("sam_6", "111대 질병 수술비", "10만 ~ 1,000만원", 5744, { on: true, mode: "remove", to: "없음", reduce: 5744 }),
        mkItem("sam_7", "양성종양 수술비 등", "10만 ~ 1,000만원", 2265),
        mkItem("sam_8", "부정맥·스텐트 시술", "500만 / 각 200만원", 379),
        mkItem("sam_9", "사고 사망·장해, 납입면제", "1,000만 / 8,000만원", 4413),
      ],
    };
    const hanwha = {
      id: "ins_hanwha", name: "한화손보", color: COLORS[1],
      items: [
        mkItem("han_1", "암 진단비", "3,000만원", 32100, { on: true, mode: "reduce", to: "1,500만원", reduce: 16050 }),
        mkItem("han_2", "유방암 진단비", "2,000만 ~ 3,000만원 추가", 7350),
        mkItem("han_3", "유사암·갑상선 진단비", "600만 ~ 1,500만원", 6638),
        mkItem("han_4", "암 치료비, 상급종합병원", "1년에 4,000만원까지", 20834),
        mkItem("han_5", "암 치료비, 건보 안 될 때", "1년에 4,000만원부터\n중입자 5,000만원", 18045),
        mkItem("han_6", "여성 질환", "진단·검사·수술마다", 6354),
        mkItem("han_7", "로봇수술 (갱신)", "200만 ~ 1,000만원", 2803),
        mkItem("han_8", "뇌종양·혈전용해·용종", "500만 / 2,000만 / 10만원", 1194),
        mkItem("han_9", "사고 사망, 납입면제", "1,000만원", 4811),
      ],
    };

    function r(id, sec, when, before, c0, c1, total, hl) {
      return { id: id, sec: sec, when: when, before: before, cells: [c0, c1], total: total, hl: hl !== false };
    }
    const s4rows = [
      r("r4_1", "뇌", "뇌혈관 진단", "없음", "1,000만원", "-", "1,000만원"),
      r("r4_2", "뇌", "머리를 여는 수술", "실손만", "3,100만원", "-", "3,100만원"),
      r("r4_3", "뇌", "양성 뇌종양 진단", "없음", "-", "500만원", "500만원"),
      r("r4_4", "심장", "협심증 · 심근경색 진단", "없음", "1,000만원", "-", "1,000만원"),
      r("r4_5", "심장", "기타 부정맥 진단", "없음", "1,000만원", "-", "1,000만원"),
      r("r4_6", "심장", "심부전 등 진단", "없음", "500만원", "-", "500만원"),
      r("r4_7", "심장", "스텐트 시술", "실손만", "1,130만원", "-", "1,130만원"),
      r("r4_8", "심장", "심근경색 혈전용해 치료", "실손만", "-", "2,000만원", "2,000만원"),
      r("r4_9", "수술", "아파서 수술 (입원·당일)", "실손만", "100만원", "-", "100만원"),
      r("r4_10", "수술", "아픈 수술 등급별 추가", "실손만", "최대 2,000만원", "-", "최대 2,000만원"),
      r("r4_11", "수술", "대장 용종 제거 (당일)", "실손만", "100만원", "10만원", "110만원"),
      r("r4_12", "사고", "다쳐서 수술", "실손만", "100만원", "-", "100만원"),
      r("r4_13", "사고", "다친 수술 등급별 추가", "실손만", "최대 3,000만원", "-", "최대 3,000만원"),
      r("r4_14", "사고", "사고로 사망", "1,000만원", "1,000만원", "1,000만원", "3,000만원"),
      r("r4_15", "사고", "장해 80% 이상", "없음", "8,000만원", "-", "8,000만원"),
      r("r4_16", "간병", "간병인을 쓴 날", "20만원", "-", "-", "20만원", false),
      r("r4_17", "간병", "간호간병통합병동", "7만원", "-", "-", "7만원", false),
      r("r4_18", "간병", "요양병원 간병인", "5만원", "-", "-", "5만원", false),
      r("r4_19", "실손", "입원 병원비 한도", "5,000만원", "-", "-", "5,000만원", false),
      r("r4_20", "실손", "외래 하루 한도", "20만원", "-", "-", "20만원", false),
    ];
    const s5rows = [
      r("r5_1", "암 진단", "암 진단", "없음", "-", "3,000만원", "3,000만원"),
      r("r5_2", "암 진단", "유방암 진단", "없음", "-", "5,000만 ~ 6,000만원", "5,000만 ~ 6,000만원"),
      r("r5_3", "암 진단", "갑상선암, 2cm 이하 초기", "없음", "-", "600만원", "600만원"),
      r("r5_4", "암 진단", "갑상선암, 그 외", "없음", "-", "1,500만원", "1,500만원"),
      r("r5_5", "암 진단", "제자리·경계성종양·피부암", "없음", "-", "각 600만원", "각 600만원"),
      r("r5_6", "암 치료", "유방암 수술, 상급종합", "실손만", "1,700만원", "1,100만원", "2,800만원"),
      r("r5_7", "암 치료", "유방암 수술, 그 외 종합병원", "실손만", "1,700만원", "100만원", "1,800만원"),
      r("r5_8", "암 치료", "항암약물 추가, 상급종합", "실손만", "-", "2,000만원", "2,000만원"),
      r("r5_9", "암 치료", "방사선까지 추가, 상급종합", "실손만", "-", "1,000만원", "1,000만원"),
      r("r5_10", "암 치료", "건보 안 되는 표적항암 (1년)", "실손만", "-", "4,000만 ~ 5,000만원", "4,000만 ~ 5,000만원"),
      r("r5_11", "암 치료", "건보 안 되는 방사선 (1년)", "실손만", "-", "4,000만 ~ 5,000만원", "4,000만 ~ 5,000만원"),
      r("r5_12", "암 치료", "중입자 치료, 처음 한 번", "실손만", "-", "5,000만원 추가", "5,000만원 추가"),
      r("r5_13", "암 치료", "다빈치 로봇으로 암 수술", "실손만", "-", "500만 ~ 1,000만원", "500만 ~ 1,000만원"),
      r("r5_14", "여성", "자궁근종 수술 (복강경)", "실손만", "260만원", "60만원", "320만원"),
      r("r5_15", "여성", "자궁·난소 로봇수술", "실손만", "-", "200만원 추가", "200만원 추가"),
      r("r5_16", "여성", "난소를 떼는 수술", "실손만", "수술비", "100만원 추가", "수술비 + 100만원"),
      r("r5_17", "여성", "자궁경부이형성증", "없음", "-", "100만원", "100만원"),
      r("r5_18", "여성", "유방 바늘 조직검사", "실손만", "-", "30만원", "30만원"),
      r("r5_19", "여성", "자궁내막증 진단", "없음", "-", "30만원", "30만원"),
    ];

    const s6chart = [
      { id: "c6_1", label: "유방암, 상급종합병원", before: 10800, after: 8700, link: "", down: 8700 },
      { id: "c6_2", label: "유방암, 그 외 종합병원", before: 6800, after: 4700, link: "", down: 4700 },
      { id: "c6_3", label: "암 진단만 (유방암 제외)", before: 3000, after: 1500, link: "han_1", down: 1500 },
      { id: "c6_4", label: "뇌출혈, 머리를 여는 수술", before: 4100, after: 2100, link: "", down: 2100 },
      { id: "c6_5", label: "심장 스텐트", before: 2130, after: 1600, link: "", down: 1600 },
      { id: "c6_6", label: "초기 갑상선암, 상급종합", before: 2130, after: 2100, link: "", down: 2100 },
      { id: "c6_7", label: "자궁근종 수술", before: 320, after: 290, link: "", down: 290 },
      { id: "c6_8", label: "대장 용종 제거", before: 110, after: 80, link: "sam_6", down: 80 },
    ];

    return {
      v: 1,
      brand: "든든파트너스",
      custName: "홍길동 (샘플)",
      ui: { tab: "original" },
      s1: {
        callout: "수술·뇌·심장은 삼성화재, 암·여성 질환은 한화손보.\n강한 곳을 골라 겹치는 보장을 줄였습니다.",
      },
      insurers: [samsung, hanwha],
      s2: {
        headline: "병원비와 간병만 있던 보험에\n암, 뇌, 심장, 수술비가 새로 더해집니다.",
        insBefore: 2,
        premBefore: 81156,
        rows: [
          { id: "r2_1", group: "암 진단", before: "없음", after: "3,000만원 (유방암은 5,000만원부터)", source: "한화손보", hl: true },
          { id: "r2_2", group: "암 치료 (상급종합병원)", before: "실손만", after: "수술·방사선·약물 1년에 4,000만원까지", source: "한화손보", hl: true },
          { id: "r2_3", group: "건강보험이 안 되는 항암", before: "실손만", after: "1년에 4,000만원부터", source: "한화손보", hl: true },
          { id: "r2_4", group: "뇌혈관 진단", before: "없음", after: "1,000만원", source: "삼성화재", hl: true },
          { id: "r2_5", group: "심장 진단", before: "없음", after: "1,000만원", source: "삼성화재", hl: true },
          { id: "r2_6", group: "아파서 수술", before: "실손만", after: "한 번에 100만원 + 등급별 추가", source: "삼성화재", hl: true },
          { id: "r2_7", group: "다쳐서 수술", before: "실손만", after: "한 번에 100만원 + 등급별 추가", source: "삼성화재", hl: true },
          { id: "r2_8", group: "여성 질환", before: "실손만", after: "진단·검사·수술마다 추가", source: "한화손보", hl: true },
          { id: "r2_9", group: "사고로 사망", before: "1,000만원", after: "3,000만원", source: "두 보험 모두", hl: true },
          { id: "r2_10", group: "다쳐서 80% 이상 장해", before: "없음", after: "8,000만원", source: "삼성화재", hl: true },
          { id: "r2_11", group: "간병인을 쓴 날", before: "하루 20만원", after: "하루 20만원", source: "현대해상 그대로", hl: false },
          { id: "r2_12", group: "병원비 (실손)", before: "입원 한도 5,000만원", after: "입원 한도 5,000만원", source: "한화생명 그대로", hl: false },
        ],
      },
      s4: {
        title: "뇌 · 심장 · 수술 · 사고",
        sub: "노란 칸이 새로 생기거나 늘어난 보장입니다. 흰 칸은 지금 그대로입니다.",
        rows: s4rows,
        foot: "아파서 수술의 100만원은 백내장이면 30만원, 대장 용종이면 30만원에 등급별 금액이 더해집니다. 대장 용종 110만원은 모두 더한 금액입니다. 머리를 여는 수술은 뇌동맥류 수술 기준입니다. 등급별 추가는 12쪽에 자세히 있습니다.",
        empty: "아직 비어 있는 곳 · 가벼운 후유장해(3%부터), 병으로 생긴 장해, 운전자, 배상책임",
      },
      s5: {
        title: "암과 여성 질환",
        sub: "노란 칸이 이제 받는 돈입니다. 병원비는 실손에서 따로 나옵니다.",
        rows: s5rows,
      },
      s6: {
        badge: "보험료를 낮춘다면",
        title: "한 단계 낮추면 이렇게 됩니다",
        sub: "다시 설계하기 전의 추정입니다. 정확한 보험료는 새 제안서로 확인합니다.",
        chart: s6chart,
        keep: "그대로 남는 보장 · 수술할 때마다 100만원, 1~5종 수술비, 뇌·심장 진단비 각 1,000만원, 암 치료비, 유방암 추가 진단비",
      },
    };
  }

  /* ── 상태 정리(백업 복원용) ─────────────────────────── */
  function normalizeItem(raw, i) {
    const r = raw && typeof raw === "object" ? raw : {};
    const d = r.down && typeof r.down === "object" ? r.down : {};
    return {
      id: str(r.id) || uid("it"),
      name: str(r.name) || "담보 " + (i + 1),
      amount: str(r.amount),
      premium: Math.max(0, Math.round(num(r.premium))),
      note: str(r.note),
      down: {
        on: !!d.on,
        mode: d.mode === "reduce" ? "reduce" : "remove",
        to: d.to !== undefined ? str(d.to) : (d.mode === "reduce" ? "" : "없음"),
        reduce: Math.max(0, Math.round(num(d.reduce))),
      },
    };
  }
  function normalizeRow(raw, detail) {
    const r = raw && typeof raw === "object" ? raw : {};
    const out = {
      id: str(r.id) || uid("r"),
      hl: r.hl !== false,
    };
    if (detail) {
      out.sec = str(r.sec);
      out.when = str(r.when);
      out.before = str(r.before);
      out.total = str(r.total);
      out.cells = Array.isArray(r.cells) ? r.cells.map(str) : [];
    } else {
      out.group = str(r.group);
      out.before = str(r.before);
      out.after = str(r.after);
      out.source = str(r.source);
    }
    return out;
  }
  function normalizeState(raw) {
    const d = defaultState();
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.insurers)) return d;
    const out = d;
    out.brand = str(raw.brand).trim() || d.brand;
    out.custName = str(raw.custName) || d.custName;
    out.ui = { tab: raw.ui && raw.ui.tab === "report" ? "report" : "original" };
    if (raw.s1 && typeof raw.s1 === "object") out.s1 = { callout: str(raw.s1.callout) };
    out.insurers = raw.insurers.slice(0, 3).map((ins, i) => {
      const x = ins && typeof ins === "object" ? ins : {};
      return {
        id: str(x.id) || uid("ins"),
        name: str(x.name) || "보험사 " + (i + 1),
        color: /^#[0-9a-fA-F]{6}$/.test(str(x.color)) ? str(x.color) : COLORS[i % COLORS.length],
        items: Array.isArray(x.items) ? x.items.map(normalizeItem) : [],
      };
    });
    if (raw.s2 && typeof raw.s2 === "object") {
      out.s2 = {
        headline: str(raw.s2.headline),
        insBefore: Math.max(0, Math.round(num(raw.s2.insBefore))),
        premBefore: Math.max(0, Math.round(num(raw.s2.premBefore))),
        rows: (Array.isArray(raw.s2.rows) ? raw.s2.rows : []).map((r) => normalizeRow(r, false)),
      };
    }
    if (raw.s4 && typeof raw.s4 === "object") {
      out.s4 = {
        title: str(raw.s4.title),
        sub: str(raw.s4.sub),
        rows: (Array.isArray(raw.s4.rows) ? raw.s4.rows : []).map((r) => normalizeRow(r, true)),
        foot: str(raw.s4.foot),
        empty: str(raw.s4.empty),
      };
    }
    if (raw.s5 && typeof raw.s5 === "object") {
      out.s5 = {
        title: str(raw.s5.title),
        sub: str(raw.s5.sub),
        rows: (Array.isArray(raw.s5.rows) ? raw.s5.rows : []).map((r) => normalizeRow(r, true)),
      };
    }
    if (raw.s6 && typeof raw.s6 === "object") {
      out.s6 = {
        badge: str(raw.s6.badge),
        title: str(raw.s6.title),
        sub: str(raw.s6.sub),
        chart: (Array.isArray(raw.s6.chart) ? raw.s6.chart : []).map((r) => {
          const x = r && typeof r === "object" ? r : {};
          return {
            id: str(x.id) || uid("c"),
            label: str(x.label),
            before: Math.max(0, num(x.before)),
            after: Math.max(0, num(x.after)),
            link: str(x.link),
            down: Math.max(0, num(x.down)),
          };
        }),
        keep: str(raw.s6.keep),
      };
    }
    return out;
  }

  /* ── 계산 ───────────────────────────────────────────── */
  function insurerTotal(ins) {
    return (ins.items || []).reduce((s, it) => s + num(it.premium), 0);
  }
  function addedTotal() {
    return (state.insurers || []).reduce((s, ins) => s + insurerTotal(ins), 0);
  }
  function itemReduced(it) {
    if (!it.down || !it.down.on) return num(it.premium);
    if (it.down.mode === "reduce") return Math.max(0, num(it.premium) - Math.max(0, num(it.down.reduce)));
    return 0;
  }
  function insurerReduced(ins) {
    return (ins.items || []).reduce((s, it) => s + itemReduced(it), 0);
  }
  function reducedAdded() {
    return (state.insurers || []).reduce((s, ins) => s + insurerReduced(ins), 0);
  }
  function findIns(id) { return (state.insurers || []).filter((x) => x.id === id)[0] || null; }
  function findItem(insId, itemId) {
    const ins = findIns(insId);
    return ins ? (ins.items || []).filter((x) => x.id === itemId)[0] || null : null;
  }
  function findItemAnywhere(itemId) {
    let found = null;
    (state.insurers || []).forEach((ins) => {
      (ins.items || []).forEach((it) => { if (it.id === itemId) found = it; });
    });
    return found;
  }
  function findRow(sec, id) {
    const s = state[sec];
    return s && Array.isArray(s.rows) ? s.rows.filter((x) => x.id === id)[0] || null : null;
  }
  function findChart(id) {
    return (state.s6.chart || []).filter((x) => x.id === id)[0] || null;
  }

  /* ── 5장 그래프 값 (연결 담보가 낮춰지면 down 값으로 바뀜) ── */
  function chartAfter(row) {
    if (row.link) {
      const it = findItemAnywhere(row.link);
      if (it) return (it.down && it.down.on) ? num(row.down) : num(row.before);
    }
    return num(row.after);
  }

  /* ── 슬라이드 1 ─────────────────────────────────────── */
  function slide1Html() {
    const added = addedTotal();
    let maxPrem = 1;
    (state.insurers || []).forEach((ins) => { (ins.items || []).forEach((it) => { if (num(it.premium) > maxPrem) maxPrem = num(it.premium); }); });
    const brand = str(state.brand).trim() || "든든파트너스";
    let h = '<section class="crp-slide crp-s1" data-slide="1">';
    h += '<h2 class="crp-h1">' + esc(brand) + josaGa(brand) + ' 추천하는 담보 총괄</h2>';
    h += '<p class="crp-sub">새로 더하는 보험료 월 ' + won(added) + ' · 막대가 길수록 보험료가 많이 드는 보장입니다.</p>';
    if (!state.insurers.length) {
      h += '<div class="crp-emptybox">보험사가 없어요. ✏️ 편집에서 [＋ 보험사 추가]로 시작하세요.</div>';
    }
    (state.insurers || []).forEach((ins) => {
      h += '<div class="crp-ins" style="--ins:' + esc(ins.color) + '">';
      h += '<table class="crp-table crp-t1"><colgroup><col style="width:33%"><col style="width:29%"><col style="width:38%"></colgroup>';
      h += '<thead><tr><th class="crp-th-ins">' + esc(ins.name) + '</th><th>보장 금액</th><th>월 보험료</th></tr></thead><tbody>';
      (ins.items || []).forEach((it) => {
        const p = num(it.premium);
        const w = Math.max(1.2, Math.min(100, (p / maxPrem) * 100));
        h += '<tr>' +
          '<td class="crp-cname">' + esc(it.name) + (it.note ? '<small>' + esc(it.note) + '</small>' : "") + '</td>' +
          '<td class="crp-camt">' + nl2br(it.amount) + '</td>' +
          '<td class="crp-cprem"><div class="crp-premcell"><span class="crp-prembar"><i style="width:' + w.toFixed(1) + '%"></i></span><b>' + won(p) + '</b></div></td>' +
          '</tr>';
      });
      h += '<tr class="crp-total"><td colspan="2">합계</td><td>' + won(insurerTotal(ins)) + '</td></tr>';
      h += '</tbody></table></div>';
    });
    if (state.s1.callout) h += '<div class="crp-callout">' + nl2br(state.s1.callout) + '</div>';
    h += '</section>';
    return h;
  }

  /* ── 슬라이드 2 ─────────────────────────────────────── */
  function sourceColor(src) {
    const s = str(src).trim();
    const ins = (state.insurers || []).filter((i) => str(i.name).trim() === s)[0];
    if (ins) return ins.color;
    if (/그대로$/.test(s)) return "#7B8494";
    return "#1F3354";
  }
  function slide2Html() {
    const added = addedTotal();
    const insBefore = Math.round(num(state.s2.insBefore));
    const premBefore = Math.round(num(state.s2.premBefore));
    const insAfter = insBefore + (state.insurers || []).length;
    const premAfter = premBefore + added;
    let h = '<section class="crp-slide crp-s2" data-slide="2">';
    if (state.s2.headline) h += '<div class="crp-headcallout">' + nl2br(state.s2.headline) + '</div>';
    h += '<table class="crp-table crp-t2"><colgroup><col style="width:17%"><col style="width:19%"><col style="width:41%"><col style="width:23%"></colgroup>';
    h += '<thead><tr><th>보장</th><th>실손·간병만 있을 때</th><th class="crp-th-after">두 보험을 더한 뒤</th><th>어디서</th></tr></thead><tbody>';
    if (!state.s2.rows.length) {
      h += '<tr><td class="crp-tbl-empty" colspan="4">표 내용이 비어 있어요 · ✏️ 편집에서 행을 추가하세요.</td></tr>';
    }
    state.s2.rows.forEach((r) => {
      h += '<tr' + (r.hl ? ' class="is-hl"' : '') + '>' +
        '<td class="crp-g">' + esc(r.group) + '</td>' +
        '<td class="crp-muted">' + esc(r.before) + '</td>' +
        '<td class="crp-after' + (r.hl ? ' is-hl' : '') + '">' + nl2br(r.after) + '</td>' +
        '<td class="crp-src" style="color:' + esc(sourceColor(r.source)) + '">' + esc(r.source) + '</td>' +
        '</tr>';
    });
    h += '</tbody></table>';
    h += '<div class="crp-kpis3">' +
      '<div class="crp-kpi"><i>보험</i><b>' + insBefore + '개 → ' + insAfter + '개</b></div>' +
      '<div class="crp-kpi"><i>한 달 보험료</i><b>' + wonNum(premBefore) + ' → ' + won(premAfter) + '</b></div>' +
      '<div class="crp-kpi"><i>새로 더하는 보험료</i><b>' + won(added) + '</b></div>' +
      '</div>';
    h += '</section>';
    return h;
  }

  /* ── 슬라이드 3 · 4 (공통 상세 비교표) ───────────────── */
  function detailTableHtml(slide) {
    const ins = state.insurers || [];
    const insPct = ins.length ? (36 / ins.length).toFixed(2) : 0;
    let h = '<table class="crp-table crp-dt"><colgroup><col style="width:8%"><col style="width:26%"><col style="width:11%">' +
      ins.map(() => '<col style="width:' + insPct + '%">').join("") + '<col style="width:19%"></colgroup><thead><tr>' +
      '<th class="crp-sech">구분</th><th class="crp-whenh">이럴 때</th><th class="crp-beforeh">전</th>';
    ins.forEach((i) => { h += '<th style="background:' + esc(i.color) + '">' + esc(i.name) + '</th>'; });
    h += '<th class="crp-toth">이제 받는 돈</th></tr></thead><tbody>';
    const rows = slide.rows || [];
    if (!rows.length) {
      h += '<tr><td class="crp-tbl-empty" colspan="' + (ins.length + 4) + '">표 내용이 비어 있어요 · ✏️ 편집에서 행을 추가하세요.</td></tr>';
    }
    let i = 0;
    while (i < rows.length) {
      let j = i;
      while (j < rows.length && rows[j].sec === rows[i].sec) j++;
      const span = j - i;
      for (let k = i; k < j; k++) {
        const r = rows[k];
        h += '<tr' + (r.hl ? ' class="is-hl"' : '') + '>';
        if (k === i) h += '<td class="crp-sec" rowspan="' + span + '">' + esc(r.sec) + '</td>';
        h += '<td class="crp-when">' + esc(r.when) + '</td>';
        h += '<td class="crp-muted">' + esc(r.before) + '</td>';
        for (let c = 0; c < ins.length; c++) {
          const v = (r.cells && r.cells[c] !== undefined && r.cells[c] !== null && r.cells[c] !== "") ? String(r.cells[c]) : "-";
          const dash = v === "-";
          h += '<td class="crp-ic' + (dash ? ' is-dash' : '') + '"' + (dash ? '' : ' style="color:' + esc(ins[c].color) + '"') + '>' + esc(v) + '</td>';
        }
        h += '<td class="crp-tot">' + esc(r.total) + '</td></tr>';
      }
      i = j;
    }
    h += '</tbody></table>';
    return h;
  }
  function slide3Html() {
    let h = '<section class="crp-slide crp-s4" data-slide="3">';
    if (state.s4.title) h += '<h2 class="crp-h1">' + esc(state.s4.title) + '</h2>';
    if (state.s4.sub) h += '<p class="crp-sub">' + esc(state.s4.sub) + '</p>';
    h += detailTableHtml(state.s4);
    if (state.s4.foot) h += '<p class="crp-foot">' + nl2br(state.s4.foot) + '</p>';
    if (state.s4.empty) h += '<div class="crp-emptycall">' + esc(state.s4.empty) + '</div>';
    h += '</section>';
    return h;
  }
  function slide4Html() {
    let h = '<section class="crp-slide crp-s5" data-slide="4">';
    if (state.s5.title) h += '<h2 class="crp-h1">' + esc(state.s5.title) + '</h2>';
    if (state.s5.sub) h += '<p class="crp-sub">' + esc(state.s5.sub) + '</p>';
    h += detailTableHtml(state.s5);
    h += '</section>';
    return h;
  }

  /* ── 슬라이드 5 ─────────────────────────────────────── */
  function simBoxHtml() {
    let h = '<details class="crp-sim crp-noprint"' + (ui.simOpen ? ' open' : '') + '>' +
      '<summary>🧪 낮출 항목 고르기 <span>체크하면 바로 다시 계산돼요 · 인쇄에는 빠져요</span></summary><div class="crp-sim-body">';
    if (!(state.insurers || []).length) h += '<p class="crp-ed-note">보험사·담보를 먼저 추가해 주세요.</p>';
    (state.insurers || []).forEach((ins) => {
      h += '<div class="crp-sim-ins"><b style="color:' + esc(ins.color) + '">' + esc(ins.name) + '</b><div class="crp-sim-items">';
      (ins.items || []).forEach((it) => {
        const d = it.down || { on: false, mode: "remove", to: "없음", reduce: 0 };
        const at = ' data-crp="sim" data-ins="' + esc(ins.id) + '" data-item="' + esc(it.id) + '"';
        h += '<div class="crp-sim-item' + (d.on ? ' is-on' : '') + '">' +
          '<label><input type="checkbox"' + at + ' data-field="on"' + (d.on ? ' checked' : '') + '> ' + esc(it.name) + '</label>';
        if (d.on) {
          h += '<select' + at + ' data-field="mode">' +
            '<option value="remove"' + (d.mode === "remove" ? " selected" : "") + '>삭제</option>' +
            '<option value="reduce"' + (d.mode === "reduce" ? " selected" : "") + '>금액 줄임</option>' +
            '</select>';
          if (d.mode === "reduce") h += '<input type="number" inputmode="numeric" min="0" step="100"' + at + ' data-field="reduce" value="' + num(d.reduce) + '" aria-label="덜 내는 돈(원)">원 덜 냄';
          h += '<input type="text" autocomplete="off"' + at + ' data-field="to" value="' + esc(d.to || "") + '" placeholder="줄인 뒤 금액" aria-label="줄인 뒤 금액">';
        }
        h += '</div>';
      });
      h += '</div></div>';
    });
    h += '</div></details>';
    return h;
  }
  function slide5Html() {
    const added = addedTotal();
    const premBefore = Math.round(num(state.s2.premBefore));
    const redAdded = reducedAdded();
    const saved = added - redAdded;
    const premTotalBefore = premBefore + added;
    const premTotalAfter = premBefore + redAdded;
    const brand = str(state.brand).trim() || "든든파트너스";

    let h = '<section class="crp-slide crp-s6" data-slide="5">';
    if (state.s6.badge) h += '<div class="crp-badge">' + esc(state.s6.badge) + '</div>';
    if (state.s6.title) h += '<h2 class="crp-h1">' + esc(state.s6.title) + '</h2>';
    if (state.s6.sub) h += '<p class="crp-sub">' + esc(state.s6.sub) + '</p>';

    h += '<div class="crp-kpis2">' +
      '<div class="crp-kpi"><i>새로 더하는 보험료</i><b>' + won(added) + ' → 약 ' + koreanWon(redAdded, 10000) + '</b></div>' +
      '<div class="crp-kpi"><i>한 달에 줄어드는 돈</i><b>약 ' + koreanWon(saved, 10000) + '</b></div>' +
      '</div>';

    h += simBoxHtml();

    /* 무엇을 줄이나 */
    h += '<h3 class="crp-h3">무엇을 줄이나</h3>';
    h += '<table class="crp-table crp-t6a"><colgroup><col style="width:14%"><col style="width:24%"><col style="width:34%"><col style="width:28%"></colgroup>' +
      '<thead><tr><th>보험</th><th>줄이는 보장</th><th>추천안 → 낮춘 안</th><th>월 보험료</th></tr></thead><tbody>';
    let anyDown = false;
    (state.insurers || []).forEach((ins) => {
      const downItems = (ins.items || []).filter((it) => it.down && it.down.on);
      if (!downItems.length) return;
      anyDown = true;
      downItems.forEach((it, idx) => {
        const to = it.down.mode === "reduce" ? (it.down.to || "줄임") : "없음";
        const fromAmt = str(it.amount).split("\n")[0] || "-";
        const toAmt = to === "없음" ? "없음" : (/원$/.test(to) ? to : to + "원");
        h += '<tr>' +
          (idx === 0 ? '<td class="crp-t6-ins" rowspan="' + downItems.length + '" style="color:' + esc(ins.color) + '">' + esc(ins.name) + '</td>' : "") +
          '<td class="crp-t6-item">' + esc(it.name) + '</td>' +
          '<td class="crp-t6-mid">' + esc(fromAmt) + ' → ' + esc(toAmt) + '</td>' +
          '<td class="crp-t6-prem">' + won(insurerTotal(ins)) + ' → 약 ' + koreanWon(insurerReduced(ins), 1000) + '</td>' +
          '</tr>';
      });
    });
    if (!anyDown) {
      h += '<tr><td class="crp-tbl-empty" colspan="4">낮춘 항목이 없어요 · ✏️ 편집의 「낮춤」에서 담보를 삭제하거나 금액을 줄여 보세요.</td></tr>';
    }
    h += '<tr class="crp-total"><td colspan="3">내 보험 합계</td><td>' + won(premTotalBefore) + ' → 약 ' + koreanWon(premTotalAfter, 1000) + '</td></tr>';
    h += '</tbody></table>';

    /* 받는 돈은 이만큼 달라집니다 */
    h += '<h3 class="crp-h3">받는 돈은 이만큼 달라집니다</h3>';
    h += '<div class="crp-legend">' +
      '<span class="crp-lg"><i style="background:#1F3354"></i>' + esc(brand) + ' 추천안</span>' +
      '<span class="crp-lg"><i style="background:#E08A3C"></i>한 단계 낮춘 안</span></div>';
    const chart = state.s6.chart || [];
    let maxV = 1;
    chart.forEach((r) => {
      maxV = Math.max(maxV, num(r.before), chartAfter(r));
    });
    h += '<table class="crp-table crp-t6b"><colgroup><col style="width:30%"><col style="width:52%"><col style="width:18%"></colgroup>' +
      '<thead><tr><th>이럴 때</th><th>받는 돈</th><th style="text-align:right">차이</th></tr></thead><tbody>';
    if (!chart.length) {
      h += '<tr><td class="crp-tbl-empty" colspan="3">그래프 행이 없어요 · ✏️ 편집에서 행을 추가하세요.</td></tr>';
    }
    chart.forEach((r) => {
      const b = num(r.before);
      const a = chartAfter(r);
      const wb = Math.max(1.5, Math.min(100, (b / maxV) * 100));
      const wa = Math.max(1.5, Math.min(100, (a / maxV) * 100));
      const diff = a - b;
      const diffTxt = diff === 0 ? "변화 없음" : (diff < 0 ? "-" : "+") + fmtMan(Math.abs(diff));
      h += '<tr>' +
        '<td class="crp-chlabel">' + esc(r.label) + '</td>' +
        '<td class="crp-chartcell">' +
          '<div class="crp-cbar is-before"><span class="crp-track"><i style="width:' + wb.toFixed(1) + '%"></i></span><b>' + fmtMan(b) + '</b></div>' +
          '<div class="crp-cbar is-after"><span class="crp-track"><i style="width:' + wa.toFixed(1) + '%"></i></span><b>' + fmtMan(a) + '</b></div>' +
        '</td>' +
        '<td class="crp-diff">' + esc(diffTxt) + '</td>' +
        '</tr>';
    });
    h += '</tbody></table>';
    if (state.s6.keep) h += '<div class="crp-callout crp-keep">' + nl2br(state.s6.keep) + '</div>';
    h += '</section>';
    return h;
  }

  function slidesHtml() {
    return slide1Html() + slide2Html() + slide3Html() + slide4Html() + slide5Html();
  }
  function renderSlides() {
    const box = $("#crpSlides");
    if (box) box.innerHTML = slidesHtml();
  }

  /* ── 툴바 ──────────────────────────────────────────── */
  function toolbarHtml() {
    return '<div class="crp-bar">' +
      '<div class="crp-bar-fields">' +
      '<label class="crp-ed-f"><span>브랜드 (1장 상단 제목)</span><input type="text" autocomplete="off" data-crp="brand" value="' + esc(state.brand) + '" placeholder="예: 든든파트너스"></label>' +
      '<label class="crp-ed-f"><span>고객 표시명 (화면 · 백업용 · 인쇄 안 됨)</span><input type="text" autocomplete="off" data-crp="custName" value="' + esc(state.custName) + '" placeholder="예: 홍길동 (샘플)"></label>' +
      '</div>' +
      '<div class="crp-bar-btns">' +
      '<button type="button" class="crp-btn is-accent" data-crp-act="upload-toggle">📄 설계안 업로드</button>' +
      '<button type="button" class="crp-btn is-accent" data-crp-act="edit-toggle">✏️ 편집</button>' +
      '<button type="button" class="crp-btn is-primary" data-crp-act="print">🖨️ 인쇄 / PDF 저장</button>' +
      '<button type="button" class="crp-btn" data-crp-act="export">⬇ JSON 백업</button>' +
      '<label class="crp-btn crp-filebtn">⬆ JSON 복원<input type="file" accept=".json,application/json" data-crp-file="import" hidden></label>' +
      '<button type="button" class="crp-btn" data-crp-act="pull">📥 기존 입력 불러오기</button>' +
      '<button type="button" class="crp-btn is-danger" data-crp-act="reset">↺ 샘플 초기화</button>' +
      '</div>' +
      '<p class="crp-priv">🔒 이 리포트 데이터는 이 브라우저(localStorage)에만 저장돼요 · 공개 저장소에는 가상 샘플(홍길동 (샘플) · 삼성화재/한화손보 예시)만 들어 있어요.</p>' +
      '</div>';
  }

  /* ── 편집기 ─────────────────────────────────────────── */
  const inp = (attrs, value, extra) => '<input type="text" autocomplete="off" ' + attrs + ' value="' + esc(value) + '"' + (extra || "") + '>';
  const numInp = (attrs, value, extra) => '<input type="number" inputmode="numeric" min="0" step="100" ' + attrs + ' value="' + esc(value) + '"' + (extra || "") + '>';
  const ta = (attrs, value, rows) => '<textarea rows="' + (rows || 1) + '" ' + attrs + '>' + esc(value) + '</textarea>';

  function itemAttrs(ins, it, field) {
    return 'data-crp="item" data-ins="' + esc(ins.id) + '" data-item="' + esc(it.id) + '" data-field="' + field + '"';
  }
  function rowAttrs(sec, id, field) {
    return 'data-crp="row" data-sec="' + sec + '" data-row="' + esc(id) + '" data-field="' + field + '"';
  }
  function chartAttrs(id, field) {
    return 'data-crp="chart" data-row="' + esc(id) + '" data-field="' + field + '"';
  }
  function topAttrs(sec, field) {
    return 'data-crp="top" data-sec="' + sec + '" data-field="' + field + '"';
  }

  function detailEditorHtml(key, label) {
    const s = state[key];
    const ins = state.insurers || [];
    const tpl = "54px minmax(96px, 1.6fr) 74px " + ins.map(() => "86px").join(" ") + " 94px 40px 22px";
    let h = '<section class="crp-ed-sec"><h3>' + esc(label) + '</h3>' +
      '<div class="crp-ed-grid2">' +
      '<label class="crp-ed-f"><span>제목</span>' + inp(topAttrs(key, "title"), s.title) + '</label>' +
      '<label class="crp-ed-f"><span>부제</span>' + inp(topAttrs(key, "sub"), s.sub) + '</label>' +
      '</div>' +
      '<div class="crp-ed-rows"><div class="crp-ed-row crp-ed-row--head" style="grid-template-columns:' + tpl + '">' +
      '<span>구분</span><span>이럴 때</span><span>전</span>' + ins.map((i) => '<span>' + esc(i.name || "보험사") + '</span>').join("") + '<span>이제 받는 돈</span><span>강조</span><span></span></div>';
    (s.rows || []).forEach((r) => {
      h += '<div class="crp-ed-row" style="grid-template-columns:' + tpl + '">' +
        inp(rowAttrs(key, r.id, "sec"), r.sec) +
        inp(rowAttrs(key, r.id, "when"), r.when) +
        inp(rowAttrs(key, r.id, "before"), r.before) +
        ins.map((_, c) => inp(rowAttrs(key, r.id, "cell") + ' data-idx="' + c + '"', (r.cells && r.cells[c]) || "-")).join("") +
        inp(rowAttrs(key, r.id, "total"), r.total) +
        '<label class="crp-ed-chk"><input type="checkbox" ' + rowAttrs(key, r.id, "hl") + (r.hl ? " checked" : "") + '>노랑</label>' +
        '<button type="button" class="crp-x" data-crp-act="del-row" data-sec="' + key + '" data-row="' + esc(r.id) + '" aria-label="행 삭제">✕</button>' +
        '</div>';
    });
    h += '</div><button type="button" class="crp-btn crp-btn--sm" data-crp-act="add-row" data-sec="' + key + '">＋ 행 추가</button>';
    if (key === "s4") {
      h += '<div class="crp-ed-grid2" style="margin-top:8px">' +
        '<label class="crp-ed-f"><span>표 아래 작은 안내 (각주)</span>' + ta(topAttrs("s4", "foot"), s.foot, 2) + '</label>' +
        '<label class="crp-ed-f"><span>맨 아래 「아직 비어 있는 곳」 문구</span>' + ta(topAttrs("s4", "empty"), s.empty, 2) + '</label>' +
        '</div>';
    }
    h += '</section>';
    return h;
  }

  function editorBodyHtml() {
    let h = "";

    /* 1장 문구 */
    h += '<section class="crp-ed-sec"><h3>1장 · 추천 담보 총괄</h3>' +
      '<label class="crp-ed-f"><span>하단 문구 (줄바꿈 = 줄 나눔)</span>' + ta(topAttrs("s1", "callout"), state.s1.callout, 2) + '</label>' +
      '<p class="crp-ed-note">상단 제목은 맨 위 「브랜드」 입력값으로 자동으로 만들어져요 (예: 든든파트너스가 추천하는 담보 총괄). 보험사·담보·월 보험료를 고치면 표·막대·합계가 바로 다시 계산됩니다.</p>' +
      '</section>';

    /* 보험사 · 담보 */
    h += '<section class="crp-ed-sec"><h3>보험사·담보 <span class="crp-ed-hint">1~3곳 · 담보 추가/삭제 · 낮춤 설정(5장 시뮬레이션)</span></h3>' +
      '<div class="crp-ed-actions"><button type="button" class="crp-btn is-accent" data-crp-act="add-ins"' + (state.insurers.length >= 3 ? ' disabled' : '') + '>＋ 보험사 추가 (' + state.insurers.length + '/3)</button></div>';
    (state.insurers || []).forEach((ins, idx) => {
      h += '<div class="crp-ed-ins">' +
        '<div class="crp-ed-inshead">' +
        '<span class="crp-ed-badge" style="background:' + esc(ins.color) + '">보험사 ' + (idx + 1) + '</span>' +
        '<label class="crp-ed-f"><span>보험사 이름</span>' + inp('data-crp="ins" data-ins="' + esc(ins.id) + '" data-field="name"', ins.name) + '</label>' +
        '<label class="crp-ed-f crp-ed-f--color"><span>대표색</span><input type="color" data-crp="ins" data-ins="' + esc(ins.id) + '" data-field="color" value="' + esc(ins.color) + '"></label>' +
        '<span class="crp-ed-sum">합계 <b>' + won(insurerTotal(ins)) + '</b></span>' +
        '<button type="button" class="crp-btn is-danger crp-btn--sm" data-crp-act="del-ins" data-ins="' + esc(ins.id) + '">보험사 삭제</button>' +
        '</div>' +
        '<div class="crp-ed-items">' +
        '<div class="crp-ed-item crp-ed-item--head"><span>담보 이름</span><span>보장 금액</span><span>월 보험료(원)</span><span>메모(선택)</span><span>낮춤</span><span>줄인 뒤 금액</span><span>덜 내는 돈(원)</span><span></span></div>';
      (ins.items || []).forEach((it) => {
        const mode = it.down && it.down.on ? it.down.mode : "keep";
        h += '<div class="crp-ed-item">' +
          inp(itemAttrs(ins, it, "name"), it.name) +
          ta(itemAttrs(ins, it, "amount"), it.amount, 1) +
          numInp(itemAttrs(ins, it, "premium"), it.premium) +
          inp(itemAttrs(ins, it, "note"), it.note || "") +
          '<select ' + itemAttrs(ins, it, "downMode") + '>' +
            '<option value="keep"' + (mode === "keep" ? " selected" : "") + '>그대로</option>' +
            '<option value="remove"' + (mode === "remove" ? " selected" : "") + '>삭제</option>' +
            '<option value="reduce"' + (mode === "reduce" ? " selected" : "") + '>금액 줄임</option>' +
          '</select>' +
          inp(itemAttrs(ins, it, "downTo"), it.down.to || "") +
          numInp(itemAttrs(ins, it, "downReduce"), it.down.reduce) +
          '<button type="button" class="crp-x" data-crp-act="del-item" data-ins="' + esc(ins.id) + '" data-item="' + esc(it.id) + '" aria-label="담보 삭제" title="담보 삭제">✕</button>' +
          '</div>';
      });
      h += '<button type="button" class="crp-btn crp-btn--sm" data-crp-act="add-item" data-ins="' + esc(ins.id) + '">＋ 담보 추가</button>' +
        '</div></div>';
    });
    h += '</section>';

    /* 2장 */
    h += '<section class="crp-ed-sec"><h3>2장 · 요약 비교표 (전 / 후)</h3>' +
      '<label class="crp-ed-f"><span>맨 위 문구 (줄바꿈 = 줄 나눔)</span>' + ta(topAttrs("s2", "headline"), state.s2.headline, 2) + '</label>' +
      '<div class="crp-ed-grid2" style="margin-top:8px">' +
      '<label class="crp-ed-f"><span>지금 보험 수 (개)</span>' + numInp(topAttrs("s2", "insBefore") + ' step="1"', state.s2.insBefore) + '</label>' +
      '<label class="crp-ed-f"><span>지금 한 달 보험료 (원)</span>' + numInp(topAttrs("s2", "premBefore"), state.s2.premBefore) + '</label>' +
      '</div>' +
      '<p class="crp-ed-note">더한 뒤 보험 수 = 지금 보험 수 + 위 보험사 수(자동), 더한 뒤 보험료 = 지금 보험료 + 새로 더하는 보험료(자동).</p>' +
      '<div class="crp-ed-rows"><div class="crp-ed-row crp-ed-row--s2 crp-ed-row--head"><span>보장</span><span>전 (실손·간병만 있을 때)</span><span>후 (더한 뒤)</span><span>어디서</span><span>강조</span><span></span></div>';
    state.s2.rows.forEach((r) => {
      h += '<div class="crp-ed-row crp-ed-row--s2">' +
        inp(rowAttrs("s2", r.id, "group"), r.group) +
        inp(rowAttrs("s2", r.id, "before"), r.before) +
        inp(rowAttrs("s2", r.id, "after"), r.after) +
        inp(rowAttrs("s2", r.id, "source"), r.source) +
        '<label class="crp-ed-chk"><input type="checkbox" ' + rowAttrs("s2", r.id, "hl") + (r.hl ? " checked" : "") + '>노랑</label>' +
        '<button type="button" class="crp-x" data-crp-act="del-row" data-sec="s2" data-row="' + esc(r.id) + '" aria-label="행 삭제">✕</button>' +
        '</div>';
    });
    h += '</div><button type="button" class="crp-btn crp-btn--sm" data-crp-act="add-row" data-sec="s2">＋ 행 추가</button>' +
      '<p class="crp-ed-note">「어디서」에 보험사 이름을 쓰면 그 보험사 대표색으로 표시되고, 「OO 그대로」로 쓰면 회색으로 표시돼요.</p>' +
      '</section>';

    /* 3장 · 4장 */
    h += detailEditorHtml("s4", "3장 · 뇌·심장·수술·사고 상세");
    h += detailEditorHtml("s5", "4장 · 암과 여성 질환 상세");

    /* 5장 */
    const linkOpts = (cur) => '<option value="">연결 없음</option>' + (state.insurers || []).map((ins) => (ins.items || []).map((it) => '<option value="' + esc(it.id) + '"' + (it.id === cur ? " selected" : "") + '>' + esc((ins.name || "보험사") + " · " + it.name) + '</option>').join("")).join("");
    h += '<section class="crp-ed-sec"><h3>5장 · 한 단계 낮춘 안</h3>' +
      '<div class="crp-ed-grid3">' +
      '<label class="crp-ed-f"><span>작은 배지 문구</span>' + inp(topAttrs("s6", "badge"), state.s6.badge) + '</label>' +
      '<label class="crp-ed-f"><span>제목</span>' + inp(topAttrs("s6", "title"), state.s6.title) + '</label>' +
      '<label class="crp-ed-f"><span>부제</span>' + inp(topAttrs("s6", "sub"), state.s6.sub) + '</label>' +
      '</div>' +
      '<p class="crp-ed-note">「무엇을 줄이나」 표와 보험료 계산은 위 보험사·담보의 「낮춤」 설정에서 자동으로 만들어져요. 5장 화면의 「🧪 낮출 항목 고르기」에서 체크만 바꿔도 바로 다시 계산됩니다.</p>' +
      '<div class="crp-ed-rows"><div class="crp-ed-row crp-ed-row--chart crp-ed-row--head"><span>이럴 때 (보장)</span><span>추천안 (만원)</span><span>낮춘 안 (만원)</span><span>연결 담보</span><span>연결 시 낮춘 값 (만원)</span><span></span></div>';
    (state.s6.chart || []).forEach((r) => {
      h += '<div class="crp-ed-row crp-ed-row--chart">' +
        inp(chartAttrs(r.id, "label"), r.label) +
        numInp(chartAttrs(r.id, "before"), r.before) +
        numInp(chartAttrs(r.id, "after"), r.after) +
        '<select ' + chartAttrs(r.id, "link") + '>' + linkOpts(r.link) + '</select>' +
        numInp(chartAttrs(r.id, "down"), r.down) +
        '<button type="button" class="crp-x" data-crp-act="del-chart" data-row="' + esc(r.id) + '" aria-label="행 삭제">✕</button>' +
        '</div>';
    });
    h += '</div><button type="button" class="crp-btn crp-btn--sm" data-crp-act="add-chart">＋ 행 추가</button>' +
      '<p class="crp-ed-note">「연결 담보」를 고르면 그 담보를 낮출 때만 낮춘 안이 「연결 시 낮춘 값」으로 바뀌고, 낮추지 않으면 추천안과 같아져 차이가 0이 됩니다. 값은 만원 단위 숫자예요 (예: 10800 = 1억 800만원).</p>' +
      '<label class="crp-ed-f"><span>맨 아래 「그대로 남는 보장」 문구</span>' + ta(topAttrs("s6", "keep"), state.s6.keep, 2) + '</label>' +
      '</section>';

    return h;
  }

  function renderEditor() {
    const box = $("#crpEditor");
    if (!box) return;
    box.innerHTML = '<summary>✏️ 리포트 내용 편집 <span class="crp-ed-sub">고치면 바로 반영 · 자동 저장 · 브랜드/고객명은 맨 위 입력</span></summary>' +
      '<div class="crp-editor-body">' + editorBodyHtml() + '</div>';
    box.open = !!ui.editorOpen;
  }
  function renderToolbar() {
    const tb = $("#crpToolbar");
    if (tb) tb.innerHTML = toolbarHtml();
  }
  function renderAllContent() {
    renderToolbar();
    renderEditor();
    renderSlides();
  }

  /* ── 메시지 ─────────────────────────────────────────── */
  let msgTimer = null;
  function setMsg(text) {
    const n = $("#crpMsg");
    if (!n) return;
    if (msgTimer) { clearTimeout(msgTimer); msgTimer = null; }
    if (!text) { n.hidden = true; n.textContent = ""; return; }
    n.hidden = false;
    n.textContent = text;
    msgTimer = setTimeout(() => { n.hidden = true; }, 9000);
  }

  /* ── 저장 ───────────────────────────────────────────── */
  let saveTimer = null;
  function save() {
    /* _sample: 아직 손대지 않은 샘플 상태인지 — 샘플 값을 공통 프로필(변경안 보험료)로 내보내지 않으려고 함께 저장 */
    try { localStorage.setItem(LS_KEY, JSON.stringify(Object.assign({}, state, { _sample: freshSample ? 1 : 0 }))); } catch (e) { /* ignore */ }
  }
  function saveSoon() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; save(); }, 150);
  }
  function flushSave() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    save();
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.insurers)) { freshSample = !!parsed._sample; return normalizeState(parsed); }
      }
    } catch (e) { /* ignore */ }
    freshSample = true;
    return defaultState();
  }

  /* ── 필드 반영 ──────────────────────────────────────── */
  function applyField(el) {
    const kind = el.dataset.crp;
    const val = el.type === "checkbox" ? el.checked : el.value;
    if (kind === "brand") { state.brand = String(val).trim() || "든든파트너스"; return true; }
    if (kind === "custName") { state.custName = String(val); return true; }
    if (kind === "top") {
      const sec = state[el.dataset.sec];
      if (!sec) return false;
      const f = el.dataset.field;
      sec[f] = el.type === "number" ? Math.max(0, num(val)) : val;
      return true;
    }
    if (kind === "ins") {
      const ins = findIns(el.dataset.ins);
      if (!ins) return false;
      ins[el.dataset.field] = val;
      return true;
    }
    if (kind === "item") {
      const it = findItem(el.dataset.ins, el.dataset.item);
      if (!it) return false;
      const f = el.dataset.field;
      it.down = it.down || { on: false, mode: "remove", to: "없음", reduce: 0 };
      if (f === "name" || f === "amount" || f === "note") { it[f] = val; return true; }
      if (f === "premium") { it.premium = Math.max(0, Math.round(num(val))); return true; }
      if (f === "downMode") {
        if (val === "keep") { it.down.on = false; return true; }
        it.down.on = true;
        it.down.mode = val === "reduce" ? "reduce" : "remove";
        if (val === "remove") {
          it.down.to = "없음";
          if (!num(it.down.reduce)) it.down.reduce = num(it.premium);
        } else {
          if (!num(it.down.reduce)) it.down.reduce = Math.round(num(it.premium) / 2);
          if (!it.down.to || it.down.to === "없음") it.down.to = "";
        }
        return true;
      }
      if (f === "downTo") { it.down.to = val; return true; }
      if (f === "downReduce") { it.down.reduce = Math.max(0, Math.round(num(val))); return true; }
      return false;
    }
    if (kind === "row") {
      const r = findRow(el.dataset.sec, el.dataset.row);
      if (!r) return false;
      const f = el.dataset.field;
      if (f === "hl") { r.hl = !!val; return true; }
      if (f === "cell") {
        const idx = num(el.dataset.idx);
        r.cells = r.cells || [];
        r.cells[idx] = val;
        return true;
      }
      r[f] = val;
      return true;
    }
    if (kind === "chart") {
      const r = findChart(el.dataset.row);
      if (!r) return false;
      const f = el.dataset.field;
      if (f === "label" || f === "link") r[f] = val;
      else r[f] = Math.max(0, num(val));
      return true;
    }
    if (kind === "sim") {
      const it = findItem(el.dataset.ins, el.dataset.item);
      if (!it) return false;
      it.down = it.down || { on: false, mode: "remove", to: "없음", reduce: 0 };
      const f = el.dataset.field;
      if (f === "on") {
        it.down.on = !!val;
        if (it.down.on) {
          if (!num(it.down.reduce)) it.down.reduce = it.down.mode === "reduce" ? Math.round(num(it.premium) / 2) : num(it.premium);
          if (it.down.mode !== "reduce" && !it.down.to) it.down.to = "없음";
        }
        return true;
      }
      if (f === "mode") {
        it.down.mode = val === "reduce" ? "reduce" : "remove";
        if (it.down.mode === "remove") { it.down.to = "없음"; if (!num(it.down.reduce)) it.down.reduce = num(it.premium); }
        else { if (!num(it.down.reduce)) it.down.reduce = Math.round(num(it.premium) / 2); if (it.down.to === "없음") it.down.to = ""; }
        return true;
      }
      if (f === "reduce") { it.down.reduce = Math.max(0, Math.round(num(val))); return true; }
      if (f === "to") { it.down.to = val; return true; }
      return false;
    }
    return false;
  }

  /* ── 이벤트 ─────────────────────────────────────────── */
  function onRootInput(e) {
    const upEl = e.target.closest ? e.target.closest("[data-up]") : null;
    if (upEl) { applyUpField(upEl); return; }
    const el = e.target.closest ? e.target.closest("[data-crp]") : null;
    if (!el) return;
    if (el.dataset.crp === "sim") return; // 5장 시뮬레이션 조작은 change 에서 한 번만
    if (el.type === "checkbox") return;    // 체크박스는 change 에서
    if (!applyField(el)) return;
    freshSample = false;
    saveSoon();
    pushProfile();
    renderSlides();
  }

  function onRootChange(e) {
    const fileEl = e.target.closest ? e.target.closest("[data-crp-file]") : null;
    if (fileEl && fileEl.dataset.crpFile === "import") {
      const f = fileEl.files && fileEl.files[0];
      handleImportFile(f);
      try { fileEl.value = ""; } catch (err) { /* ignore */ }
      return;
    }
    if (fileEl && fileEl.dataset.crpFile === "upload") {
      const fl = fileEl.files ? Array.prototype.slice.call(fileEl.files) : [];
      handleUploadFiles(fl);
      try { fileEl.value = ""; } catch (err) { /* ignore */ }
      return;
    }
    const upEl = e.target.closest ? e.target.closest("[data-up]") : null;
    if (upEl) { applyUpField(upEl); return; }
    const el = e.target.closest ? e.target.closest("[data-crp]") : null;
    if (!el) return;
    if (el.dataset.crp !== "sim" && el.type !== "checkbox" && el.tagName !== "SELECT") return;
    if (!applyField(el)) return;
    freshSample = false;
    saveSoon();
    pushProfile();
    renderSlides();
  }

  function onRootToggle(e) {
    const t = e.target;
    if (!t || !t.classList) return;
    if (t.classList.contains("crp-sim")) { ui.simOpen = !!t.open; return; }
    if (t.id === "crpEditor") { ui.editorOpen = !!t.open; }
  }

  function onRootClick(e) {
    const btn = e.target.closest ? e.target.closest("[data-crp-act]") : null;
    if (!btn) return;
    const act = btn.dataset.crpAct;

    if (act === "upload-toggle") { toggleUpload(); return; }
    if (act === "upload-close") { ui.upload.open = false; renderUpload(); return; }
    if (act === "up-add") {
      const last = ui.upload.rows[ui.upload.rows.length - 1] || {};
      ui.upload.rows.push({ id: uid("up"), insurer: last.insurer || "", name: "", amount: "", premium: 0 });
      renderUpload();
      return;
    }
    if (act === "up-del") {
      ui.upload.rows = ui.upload.rows.filter((x) => x.id !== btn.dataset.row);
      renderUpload();
      return;
    }
    if (act === "up-apply") { applyUpload(); return; }

    if (act === "edit-toggle") {
      ui.editorOpen = !ui.editorOpen;
      const ed = $("#crpEditor");
      if (ed) {
        ed.open = ui.editorOpen;
        if (ui.editorOpen) { try { ed.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (err) { /* ignore */ } }
      }
      return;
    }
    if (act === "print") { doPrint(); return; }
    if (act === "export") { exportJson(); return; }
    if (act === "reset") {
      if (!window.confirm("샘플 상태로 되돌릴까요?\n지금 리포트 편집 내용은 지워져요.")) return;
      state = defaultState();
      state.ui = { tab: "report" };
      freshSample = true;   // 샘플 상태 — 공통 프로필로 내보내지 않는다
      save();
      renderAllContent();
      setMsg("↺ 샘플 상태로 되돌렸어요.");
      return;
    }
    if (act === "pull") { pullFromCoverage(); return; }

    if (act === "add-ins") {
      if (state.insurers.length >= 3) return;
      const n = state.insurers.length;
      state.insurers.push({
        id: uid("ins"), name: "보험사 " + (n + 1), color: COLORS[n % COLORS.length],
        items: [mkItem(uid("it"), "새 담보", "", 0)],
      });
      save(); renderEditor(); renderSlides();
      return;
    }
    if (act === "del-ins") {
      const ins = findIns(btn.dataset.ins);
      if (!ins) return;
      if (!window.confirm("「" + (ins.name || "보험사") + "」와 그 담보 " + (ins.items || []).length + "개를 삭제할까요?")) return;
      state.insurers = state.insurers.filter((x) => x.id !== ins.id);
      save(); renderEditor(); renderSlides();
      return;
    }
    if (act === "add-item") {
      const ins = findIns(btn.dataset.ins);
      if (!ins) return;
      ins.items.push(mkItem(uid("it"), "새 담보", "", 0));
      save(); renderEditor(); renderSlides();
      return;
    }
    if (act === "del-item") {
      const ins = findIns(btn.dataset.ins);
      if (!ins) return;
      ins.items = ins.items.filter((x) => x.id !== btn.dataset.item);
      save(); renderEditor(); renderSlides();
      return;
    }
    if (act === "add-row") {
      const sec = btn.dataset.sec;
      const s = state[sec];
      if (!s) return;
      if (sec === "s2") s.rows.push({ id: uid("r"), group: "새 보장", before: "", after: "", source: "", hl: true });
      else s.rows.push({ id: uid("r"), sec: (s.rows[s.rows.length - 1] || {}).sec || "새 구분", when: "", before: "", cells: state.insurers.map(() => "-"), total: "", hl: true });
      save(); renderEditor(); renderSlides();
      return;
    }
    if (act === "del-row") {
      const sec = btn.dataset.sec;
      const s = state[sec];
      if (!s) return;
      s.rows = s.rows.filter((x) => x.id !== btn.dataset.row);
      save(); renderEditor(); renderSlides();
      return;
    }
    if (act === "add-chart") {
      state.s6.chart.push({ id: uid("c"), label: "새 보장", before: 0, after: 0, link: "", down: 0 });
      save(); renderEditor(); renderSlides();
      return;
    }
    if (act === "del-chart") {
      state.s6.chart = state.s6.chart.filter((x) => x.id !== btn.dataset.row);
      save(); renderEditor(); renderSlides();
      return;
    }
  }

  /* ── 인쇄 · JSON ────────────────────────────────────── */
  let printTimer = null;
  function doPrint() {
    flushSave();
    if (ui.tab !== "report") return;
    document.body.classList.add("print-cov-report");
    const cleanup = () => {
      document.body.classList.remove("print-cov-report");
      if (printTimer) { clearTimeout(printTimer); printTimer = null; }
    };
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (e) { /* ignore */ }
    printTimer = setTimeout(cleanup, 4000);
  }

  function exportJson() {
    flushSave();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    const a = document.createElement("a");
    a.href = url;
    a.download = "고객리포트-백업-" + stamp + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1500);
    setMsg("⬇ JSON 백업 파일을 내려받았어요. 「⬆ JSON 복원」으로 언제든 되돌릴 수 있어요.");
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsed = null;
      try { parsed = JSON.parse(String(reader.result || "")); } catch (e) {
        setMsg("⚠️ JSON 파일을 읽지 못했어요: " + e.message);
        return;
      }
      if (!parsed || !Array.isArray(parsed.insurers)) {
        setMsg("⚠️ 이 파일은 고객 리포트 백업이 아니에요 (insurers 항목이 없어요).");
        return;
      }
      state = normalizeState(parsed);
      state.ui = { tab: "report" };
      ui.tab = "report";
      freshSample = false;
      save();
      renderAllContent();
      applyTab();
      pushProfile();
      setMsg("⬆ JSON 백업을 불러왔어요.");
    };
    reader.onerror = () => setMsg("⚠️ 파일을 읽지 못했어요.");
    try { reader.readAsText(file, "utf-8"); } catch (e) { setMsg("⚠️ 파일을 읽지 못했어요."); }
  }

  /* ── 기존 보장분석 입력 불러오기 ─────────────────────── */
  function amtText(v, unit) {
    return Math.round(num(v)).toLocaleString("ko-KR") + (unit || "만원");
  }
  function pullFromCoverage() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(COVERAGE_LS_KEY) || "null"); } catch (e) { raw = null; }
    const customers = raw && Array.isArray(raw.customers) ? raw.customers : [];
    if (!customers.length) {
      setMsg("🛡️ 보장분석 탭에 저장된 고객이 없어요. 먼저 보장분석에서 고객을 입력해 주세요.");
      return;
    }
    const c = customers.filter((x) => x.id === raw.activeId)[0] || customers[0];
    if (!window.confirm("보장분석 탭 고객 「" + (c.name || "이름 없음") + "」의 입력으로 이 리포트를 다시 채울까요?\n지금 리포트 편집 내용은 덮어써요.")) return;

    const contracts = Array.isArray(c.contracts) ? c.contracts : [];
    const kept = contracts.filter((k) => k.status !== "해지" && k.status !== "만기" && k.status !== "실효" && k.plan !== "해지" && k.plan !== "신규");
    const effPrem = (k) => (k.plan === "감액" && k.planPremium !== null && k.planPremium !== undefined && k.planPremium !== "") ? num(k.planPremium) : num(k.monthlyPremium);
    const premBefore = kept.reduce((s, k) => s + effPrem(k), 0);
    const insNames = [];
    kept.forEach((k) => { const n = str(k.insurer) || "보험사"; if (insNames.indexOf(n) < 0) insNames.push(n); });

    const next = defaultState();
    next.brand = str(state.brand).trim() || "든든파트너스";
    next.custName = str(c.name) || "상담 고객";
    next.s2.insBefore = insNames.length;
    next.s2.premBefore = Math.round(premBefore);
    next.ui = state.ui;

    const newContracts = contracts.filter((k) => k.plan === "신규");
    let newIns = [];
    if (newContracts.length) {
      const groups = [];
      newContracts.forEach((k) => {
        const nm = str(k.insurer) || "보험사";
        let g = groups.filter((x) => x.name === nm)[0];
        if (!g) {
          if (groups.length >= 3) g = groups[0];
          else { g = { name: nm, items: [] }; groups.push(g); }
        }
        const prem = (k.planPremium !== null && k.planPremium !== undefined && k.planPremium !== "") ? num(k.planPremium) : num(k.monthlyPremium);
        g.items.push(mkItem(uid("it"), str(k.product) || "새 계약", str(k.memo) || "-", prem));
      });
      newIns = groups.map((g, i) => ({ id: uid("ins"), name: g.name, color: COLORS[i % COLORS.length], items: g.items }));
    } else {
      const items = Array.isArray(c.items) ? c.items : [];
      const up = items.filter((it) => num(it.proposed) > num(it.amount));
      const src = up.length ? up : items.filter((it) => num(it.amount) > 0).slice(0, 8);
      newIns = [{
        id: uid("ins"), name: "추천안", color: COLORS[0],
        items: src.slice(0, 12).map((it) => mkItem(uid("it"), str(it.name) || "담보",
          amtText(num(it.amount), it.unit) + " → " + amtText(num(it.proposed !== null && it.proposed !== undefined ? it.proposed : it.amount), it.unit), 0)),
      }];
    }
    next.insurers = newIns;

    next.s1.callout = "새로 더하는 보장은 위 표와 같습니다.\n필요한 보장만 골라 겹치지 않게 담았습니다.";
    next.s2.headline = "병원비와 간병만 있던 보험에\n새 보장이 더해집니다.";
    next.s2.rows = [];
    newIns.forEach((ins) => (ins.items || []).forEach((it) => {
      next.s2.rows.push({
        id: uid("r"), group: it.name, before: "—",
        after: (it.amount && it.amount !== "-") ? it.amount : "추가",
        source: ins.name, hl: true,
      });
    }));

    next.s4.rows = []; next.s4.foot = ""; next.s4.empty = "";
    next.s5.rows = [];
    next.s6.chart = []; next.s6.keep = "";

    state = next;
    freshSample = false;
    save();
    renderAllContent();
    pushProfile();
    setMsg("📥 보장분석 탭의 「" + (c.name || "고객") + "」 입력을 불러왔어요 · 3~5장 표는 비워 두었으니 ✏️ 편집에서 고객 보장에 맞게 채워 주세요.");
  }

  /* =========================================================
     🔗 공통 고객 프로필 연동 (js/client-profile.js) · 2026-12-29
     - 프로필 → 리포트: 고객 표시명 · 기존 월 보험료(s2.premBefore)
     - 리포트 → 프로필: 고객명 · 기존 월 보험료 · 추천안/낮춘 안 월 보험료
     - 기본 샘플 상태(freshSample)는 프로필로 내보내지 않는다 (가상 샘플이 실제 고객 값을 덮지 않게)
     ========================================================= */
  let freshSample = false;

  function isSampleName(n) { return !str(n).trim() || /샘플/.test(str(n)); }

  function pushProfile() {
    const CP = window.PickleClientProfile;
    if (!CP || !state || freshSample) return;
    const added = addedTotal();
    const premBefore = Math.max(0, Math.round(num(state.s2 && state.s2.premBefore)));
    const patch = {
      monthlyPremium: premBefore,
      proposedBase: Math.round(premBefore + added),
      proposedDown: Math.round(premBefore + reducedAdded())
    };
    if (!isSampleName(state.custName)) patch.name = str(state.custName).trim().slice(0, 30);
    CP.update(patch, "report");
  }

  function applyProfileFromCP(p, patch) {
    if (!state || !p) return;
    let changed = false;
    const inPatch = "name" in patch;
    if (p.name && p.name !== state.custName && (inPatch || isSampleName(state.custName))) {
      state.custName = p.name;
      changed = true;
    }
    if ("monthlyPremium" in patch) {
      const v = Math.max(0, Math.round(num(p.monthlyPremium)));
      if (v !== Math.round(num(state.s2.premBefore))) { state.s2.premBefore = v; changed = true; }
    }
    if (changed) {
      /* 프로필에서 받아 온 것이므로 샘플 여부(freshSample)는 그대로 둔다 — 샘플 담보로 만든 ‘변경안’을 되돌려 보내지 않게 */
      save();
      renderToolbar();
      renderSlides();
      pushProfile();   // 샘플이 아닐 때만: premBefore 가 바뀌었으면 추천안/낮춘 안 보험료를 다시 계산해 알린다
    }
  }

  /* =========================================================
     📄 설계안 업로드 (텍스트 PDF · 이미지 OCR · 숫자 검수 화면) · 2026-12-29
     - 텍스트 PDF: pdf.js(CDN)로 글자 추출 → 보험사·월 보험료·담보명·가입금액 후보 파싱
     - 이미지·스캔 PDF: Tesseract.js(CDN · kor+eng) OCR
     - 결과는 바로 반영하지 않고 [숫자 검수] 표에서 확인·수정한 뒤 [리포트에 반영]을 눌러야 적용된다.
     ========================================================= */
  const PDFJS_BASE = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  const TESS_SRC = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js";

  /* 보험사 이름 사전 (자주 보는 보험사 · 먼저 나온 것부터) */
  const INSURER_DICT = [
    ["삼성화재", /삼성\s*화재|삼섬\s*화재/], ["삼성생명", /삼성\s*생명|삼섬\s*생명/],
    ["한화손보", /한화\s*손해|한화\s*손보/], ["한화생명", /한화\s*생명/],
    ["현대해상", /현대\s*해상/], ["KB손보", /KB\s*손해|KB\s*손보/], ["KB생명", /KB\s*생명/],
    ["메리츠화재", /메리츠\s*화재|메리츠\s*손해/], ["DB손보", /DB\s*손해|DB\s*손보|디비\s*손해/], ["DB생명", /DB\s*생명/],
    ["NH농협생명", /농협\s*생명|NH\s*생명/], ["NH농협손보", /농협\s*손해|NH\s*손해/],
    ["흥국화재", /흥국\s*화재/], ["흥국생명", /흥국\s*생명/], ["롯데손보", /롯데\s*손해|롯데\s*손보/],
    ["MG손보", /MG\s*손해|MG\s*손보/], ["교보생명", /교보\s*생명/], ["신한생명", /신한\s*생명/],
    ["동양생명", /동양\s*생명/], ["미래에셋생명", /미래에셋\s*생명/], ["AIA생명", /AIA\s*생명|에이아이에이\s*생명/],
    ["라이나생명", /라이나/], ["처브라이프", /처브/], ["상아생명", /상아\s*생명/], ["하나손보", /하나\s*손해|하나\s*손보/]
  ];

  /* 담보명 후보 키워드 */
  const COV_KEY_RE = /(암\s*진단|유사암|소액암|뇌혈관|뇌출혈|뇌경색|심혈관|심근경색|협심증|수술비|수술\s*\d+\s*종|\d+\s*종\s*수술|입원일당|입원일|입원\s*일당|사망보험금|사망|후유장해|장해|실손|의료비|치아|치매|간병|배상책임|운전자|골절|화상|태아|임신|출산|여성질환|여성\s*질환|진단비|치료비|항암|방사선|약물|로봇수술|중입자|통원|처방|조영|MRI|PET|수술|진단)/;

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const ex = document.querySelector('script[data-crp-lib="' + src + '"]');
      if (ex) {
        if (ex.dataset.loaded === "1") { resolve(); return; }
        ex.addEventListener("load", () => resolve(), { once: true });
        ex.addEventListener("error", () => reject(new Error("외부 라이브러리를 불러오지 못했어요")), { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.dataset.crpLib = src;
      s.onload = () => { s.dataset.loaded = "1"; resolve(); };
      s.onerror = () => reject(new Error("외부 라이브러리를 불러오지 못했어요 — 네트워크를 확인하고 다시 시도해 주세요"));
      document.head.appendChild(s);
    });
  }

  function setUploadStatus(status, progress) {
    ui.upload.status = status || "";
    if (progress !== undefined) ui.upload.progress = Math.max(0, Math.min(100, Math.round(progress)));
    renderUpload();
  }

  async function pdfTextOf(file) {
    await loadScriptOnce(PDFJS_BASE + "pdf.min.js");
    const lib = window.pdfjsLib;
    if (!lib) throw new Error("pdf.js를 초기화하지 못했어요");
    try { lib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + "pdf.worker.min.js"; } catch (e) { /* ignore */ }
    const buf = await file.arrayBuffer();
    const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
    let text = "";
    const pages = Math.min(pdf.numPages, 12);
    for (let i = 1; i <= pages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      /* pdf.js 는 한글을 글자 단위 아이템으로 주기도 해서 아이템 사이에 공백을 강제로 넣지 않고 그대로 붙인다
         (원본 PDF 의 공백은 별도 아이템으로 들어 있음) */
      let line = "";
      tc.items.forEach((it) => { line += (it.str || "") + (it.hasEOL ? "\n" : ""); });
      text += line + "\n";
      setUploadStatus("PDF 글자 읽는 중… (" + i + "/" + pages + "쪽)", (i / pages) * 60);
    }
    return { text: text, pdf: pdf, pages: pages };
  }

  async function renderPdfPagesToDataUrls(pdf, pages) {
    const out = [];
    const n = Math.min(pages || 1, 3);
    for (let i = 1; i <= n; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: viewport }).promise;
      out.push(canvas.toDataURL("image/png"));
    }
    return out;
  }

  async function ocrTextOf(imageLike) {
    await loadScriptOnce(TESS_SRC);
    const T = window.Tesseract;
    if (!T || !T.createWorker) throw new Error("Tesseract.js 를 초기화하지 못했어요");
    const worker = await T.createWorker("kor+eng", 1, {
      logger: (m) => {
        if (m && m.status && typeof m.progress === "number") {
          const label = m.status === "recognizing text" ? "OCR 글자 인식 중…" : "OCR 모델 준비 중… (" + m.status + ")";
          setUploadStatus(label, m.progress * 100);
        }
      }
    });
    try {
      const res = await worker.recognize(imageLike);
      return (res && res.data && res.data.text) || "";
    } finally {
      try { await worker.terminate(); } catch (e) { /* ignore */ }
    }
  }

  /* 글자 → 숫자 (만원 등 단위를 함께 돌려준다) */
  function parseAmounts(line) {
    const out = [];
    const re = /(\d{1,3}(?:,\d{3})+|\d+)\s*(억|만)\s*원?/g;
    let m;
    while ((m = re.exec(line))) {
      out.push({ text: m[1] + m[2] + "원", value: num(m[1]) * (m[2] === "억" ? 10000 : 1) });
    }
    return out;
  }
  function parseWon(line) {
    const out = [];
    const re = /(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/g;
    let m;
    while ((m = re.exec(line))) out.push(num(m[1]));
    return out;
  }
  function insurerIn(line) {
    for (let i = 0; i < INSURER_DICT.length; i++) if (INSURER_DICT[i][1].test(line)) return INSURER_DICT[i][0];
    return "";
  }

  /* 설계안 글자 → 후보 담보 행 (보험사 · 담보명 · 보장 금액 · 월 보험료(원)) */
  function parseProposalText(rawText) {
    const text = str(rawText).replace(/\r/g, "");
    const lines = text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 1);
    const rows = [];
    let curInsurer = "";
    let totalPremium = 0;

    lines.forEach((line) => {
      const ins = insurerIn(line);
      if (ins) curInsurer = ins;
      const amts = parseAmounts(line);
      const wons = parseWon(line);
      const nums = (line.match(/\d{1,3}(?:,\d{3})+|\d{4,}/g) || []).map((x) => num(x));
      const hasCov = COV_KEY_RE.test(line);
      const looksTotal = /(합계|총\s*보험료|월\s*납입|납입\s*보험료|합\s*계)/.test(line);
      if (looksTotal && wons.length) {
        const big = Math.max.apply(null, wons);
        if (big > totalPremium) totalPremium = big;
      }
      if (!hasCov) return;
      /* 담보명: 숫자·원·특수문자를 뺀 글자 중 첫 키워드 주변 */
      let name = line.replace(/[\d,]+(?:\.\d+)?\s*(?:억|만)?\s*(?:원|뭔|몬|웜)?/g, " ")
        .replace(/[|:;\[\]()]/g, " ").replace(/\s+/g, " ")
        .replace(/^(?:월|납|보험료|담보|가입|가입금액|보장금액|보장)\s*/g, "").trim()
        .replace(/\s*(?:원|뭔|몬|웜)$/g, "").trim();
      if (!name) return;
      if (name.length > 34) {
        const km = line.match(COV_KEY_RE);
        name = km ? km[0] : name.slice(0, 34);
      }
      /* 월 보험료: 같은 줄의 원 단위 숫자 중 보장금액(만원·억)으로 안 잡힌 것 */
      let premium = 0;
      if (wons.length) premium = Math.max.apply(null, wons);
      const amount = amts.length ? amts[amts.length - 1].text : "";
      const amtVal = amts.length ? amts[amts.length - 1].value : 0;   // 만원 단위
      if (!premium) {
        /* OCR 이 ‘원’을 다른 글자로 읽어도(예: 뭔) 보장금액이 아닌 숫자를 월 보험료로 잡는다 */
        nums.forEach((n) => { if (n !== amtVal && n > premium) premium = n; });
      }
      if (premium > 0 && amts.length && premium === amtVal * 10000) premium = 0; // 같은 숫자를 보장금액과 보험료로 두 번 잡은 경우
      if (!premium && !amount) return;
      rows.push({ id: uid("up"), insurer: curInsurer || "", name: name.slice(0, 40), amount: amount, premium: premium });
    });

    /* 너무 많은 행(글자 노이즈)은 앞 30개까지만 */
    const trimmed = rows.slice(0, 30);
    const sumPrem = trimmed.reduce((s, r) => s + num(r.premium), 0) || totalPremium;
    return { rows: trimmed, sumPremium: sumPrem, hit: trimmed.length };
  }

  function toggleUpload() {
    ui.upload.open = !ui.upload.open;
    if (ui.upload.open) {
      if (!ui.upload.premBefore) ui.upload.premBefore = Math.max(0, Math.round(num(state.s2 && state.s2.premBefore)));
      if (!ui.upload.name) {
        const CP = window.PickleClientProfile;
        const p = CP ? CP.get() : null;
        ui.upload.name = (p && p.name) ? p.name : (isSampleName(state.custName) ? "" : state.custName);
      }
    }
    renderUpload();
    const el = $("#crpUpload");
    if (ui.upload.open && el && el.scrollIntoView) { try { el.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { /* ignore */ } }
  }

  async function handleUploadFiles(files) {
    const list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    ui.upload.open = true;
    ui.upload.busy = true;
    ui.upload.error = "";
    ui.upload.rows = [];
    ui.upload.done = false;
    ui.upload.progress = 0;
    ui.upload.status = "파일 준비 중…";
    ui.upload.source = list.map((f) => f.name).join(", ");
    renderUpload();

    let text = "";
    try {
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
        const basePct = (i / list.length) * 100;
        if (isPdf) {
          setUploadStatus("📄 " + f.name + " · PDF 글자 추출 중…", basePct);
          const res = await pdfTextOf(f);
          const t = str(res.text).replace(/\s+/g, "").length;
          if (t >= 20) {
            text += res.text + "\n";
          } else {
            setUploadStatus("📄 " + f.name + " · 글자가 없는 스캔 PDF예요 — 이미지로 바꿔 OCR 중…", basePct + 5);
            const urls = await renderPdfPagesToDataUrls(res.pdf, res.pages);
            for (let k = 0; k < urls.length; k++) {
              text += (await ocrTextOf(urls[k])) + "\n";
            }
          }
        } else if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|bmp)$/i.test(f.name)) {
          setUploadStatus("🖼️ " + f.name + " · OCR 글자 인식 중…", basePct);
          const dataUrl = await new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result || ""));
            fr.onerror = () => reject(new Error("이미지 파일을 읽지 못했어요"));
            fr.readAsDataURL(f);
          });
          text += (await ocrTextOf(dataUrl)) + "\n";
        } else {
          throw new Error("PDF·이미지(PNG·JPG) 파일만 지원해요: " + f.name);
        }
      }
      setUploadStatus("담보·보험료 찾는 중…", 100);
      const parsed = parseProposalText(text);
      ui.upload.rows = parsed.rows;
      ui.upload.sumPremium = parsed.sumPremium;
      ui.upload.charCount = text.replace(/\s+/g, "").length;
      ui.upload.rawText = text.slice(0, 4000);
      if (!parsed.rows.length) {
        ui.upload.error = "자동으로 담보·보험료를 찾지 못했어요. 글자는 읽었으니 아래 [+ 행 추가]로 직접 넣거나, [읽힌 글자 보기]를 참고해 주세요.";
      }
      ui.upload.done = true;
    } catch (err) {
      ui.upload.error = "업로드 처리에 실패했어요: " + (err && err.message ? err.message : "알 수 없는 오류") + " — [다시 시도] 또는 [+ 행 추가]로 직접 입력할 수 있어요.";
      ui.upload.done = true;
    }
    ui.upload.busy = false;
    renderUpload();
  }

  function applyUpField(el) {
    const kind = el.dataset.up;
    const v = el.value;
    if (kind === "name") { ui.upload.name = String(v); return; }
    if (kind === "premBefore") { ui.upload.premBefore = Math.max(0, Math.round(num(v))); return; }
    const row = ui.upload.rows.filter((r) => r.id === el.dataset.row)[0];
    if (!row) return;
    if (kind === "insurer") row.insurer = String(v);
    else if (kind === "itemName") row.name = String(v);
    else if (kind === "amount") row.amount = String(v);
    else if (kind === "premium") row.premium = Math.max(0, Math.round(num(v)));
  }

  function applyUpload() {
    const rows = (ui.upload.rows || []).filter((r) => str(r.name).trim() || num(r.premium) > 0 || str(r.amount).trim());
    if (!rows.length) {
      ui.upload.error = "반영할 행이 없어요. [+ 행 추가]로 담보를 적어 주세요.";
      renderUpload();
      return;
    }
    /* 보험사별로 묶기 (최대 3곳 · 남는 보험사는 마지막 곳에 합침) */
    const groups = [];
    rows.forEach((r) => {
      const nm = str(r.insurer).trim() || "보험사 미입력";
      let g = groups.filter((x) => x.name === nm)[0];
      if (!g) {
        if (groups.length >= 3) g = groups[2];
        else { g = { name: nm, items: [] }; groups.push(g); }
      }
      g.items.push(mkItem(uid("it"), str(r.name).trim() || "담보", str(r.amount).trim() || "-", num(r.premium)));
    });
    state.insurers = groups.map((g, i) => ({ id: uid("ins"), name: g.name, color: COLORS[i % COLORS.length], items: g.items }));
    state.s2.premBefore = Math.max(0, Math.round(num(ui.upload.premBefore)));
    if (str(ui.upload.name).trim()) state.custName = str(ui.upload.name).trim();
    state.s2.rows = [];
    state.insurers.forEach((ins) => (ins.items || []).forEach((it) => {
      state.s2.rows.push({
        id: uid("r"), group: it.name, before: "—",
        after: (it.amount && it.amount !== "-") ? it.amount : "추가",
        source: ins.name, hl: true
      });
    }));
    state.s4.rows = []; state.s4.foot = ""; state.s4.empty = "";
    state.s5.rows = [];
    state.s6.chart = []; state.s6.keep = "";
    state.s1.callout = "설계안에서 읽은 담보를 보험사별로 정리했습니다.\n겹치는 보장은 줄이고 필요한 보장만 남겼습니다.";
    freshSample = false;
    ui.upload.open = false;
    save();
    renderAllContent();
    pushProfile();
    setMsg("📄 설계안을 반영했어요 · 담보 " + rows.length + "개 / 보험사 " + state.insurers.length + "곳 · 3~5장 표는 비워 두었으니 ✏️ 편집에서 채워 주세요.");
  }

  function renderUpload() {
    const box = $("#crpUpload");
    if (!box) return;
    if (!ui.upload.open) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    const u = ui.upload;
    const sumPrem = (u.rows || []).reduce((s, r) => s + num(r.premium), 0);
    let h = '<div class="crp-up-head"><h3>📄 설계안 업로드 — 숫자 검수 화면</h3>' +
      '<button type="button" class="crp-btn crp-btn--sm" data-crp-act="upload-close">닫기 ✕</button></div>' +
      '<p class="crp-up-guide">텍스트 PDF는 글자를 그대로 뽑고, 사진·캡처·스캔 PDF는 브라우저 안에서 OCR(한국어+영어)로 읽어요. ' +
      '읽은 결과는 <b>아래 표에서 확인·수정한 뒤 [리포트에 반영]</b>을 눌러야 적용됩니다. 파일은 서버로 보내지 않아요.</p>' +
      '<div class="crp-up-file"><label class="crp-btn is-accent crp-filebtn">📎 파일 선택 (PDF · PNG · JPG)' +
      '<input type="file" accept=".pdf,application/pdf,image/*" multiple data-crp-file="upload" hidden' + (u.busy ? " disabled" : "") + '></label>' +
      (u.source ? '<span class="crp-up-src">' + esc(u.source) + '</span>' : '') + '</div>';
    if (u.busy || u.status) {
      h += '<div class="crp-up-prog"><div class="crp-up-bar"><i style="width:' + (u.busy ? u.progress : (u.done ? 100 : 0)) + '%"></i></div>' +
        '<span>' + esc(u.status || "") + '</span></div>';
    }
    if (u.error) h += '<p class="crp-up-err">⚠️ ' + esc(u.error) + '</p>';
    if (u.rawText) {
      h += '<details class="crp-up-raw"><summary>읽힌 글자 보기 (참고용 · ' + (u.charCount || 0) + '자)</summary><pre>' + esc(u.rawText) + '</pre></details>';
    }
    if (u.done && (u.rows || []).length) {
      h += '<div class="crp-up-review">' +
        '<div class="crp-up-top">' +
        '<label class="crp-ed-f"><span>고객명</span><input type="text" autocomplete="off" data-up="name" value="' + esc(u.name) + '"></label>' +
        '<label class="crp-ed-f"><span>기존 월 보험료 (원) — 지금 내고 있는 보험료</span><input type="number" inputmode="numeric" min="0" data-up="premBefore" value="' + esc(u.premBefore) + '"></label>' +
        '<div class="crp-up-sum"><span>설계안 월 보험료 합계</span><b>' + won(sumPrem) + '</b></div>' +
        '</div>' +
        '<div class="crp-up-table-wrap"><table class="crp-table crp-up-table"><thead><tr><th>보험사</th><th>담보명 (보장)</th><th>보장 금액</th><th>월 보험료(원)</th><th></th></tr></thead><tbody>';
      (u.rows || []).forEach((r) => {
        h += '<tr>' +
          '<td><input type="text" autocomplete="off" data-up="insurer" data-row="' + esc(r.id) + '" value="' + esc(r.insurer) + '" placeholder="삼성화재"></td>' +
          '<td><input type="text" autocomplete="off" data-up="itemName" data-row="' + esc(r.id) + '" value="' + esc(r.name) + '" placeholder="담보명"></td>' +
          '<td><input type="text" autocomplete="off" data-up="amount" data-row="' + esc(r.id) + '" value="' + esc(r.amount) + '" placeholder="3,000만원"></td>' +
          '<td><input type="number" inputmode="numeric" min="0" step="100" data-up="premium" data-row="' + esc(r.id) + '" value="' + num(r.premium) + '"></td>' +
          '<td><button type="button" class="crp-x" data-crp-act="up-del" data-row="' + esc(r.id) + '" aria-label="행 삭제">✕</button></td>' +
          '</tr>';
      });
      h += '</tbody></table></div>' +
        '<div class="crp-up-acts">' +
        '<button type="button" class="crp-btn crp-btn--sm" data-crp-act="up-add">+ 행 추가</button>' +
        '<button type="button" class="crp-btn is-primary" data-crp-act="up-apply">✅ 리포트에 반영</button>' +
        '<span class="crp-up-note">반영하면 1·2장의 보험사·담보·보험료와 기존 월 보험료가 바꿔지고, 공통 고객 프로필의 ‘변경 월 보험료’도 함께 계산됩니다.</span>' +
        '</div></div>';
    }
    box.innerHTML = h;
  }

  /* ── 서브탭 · 마운트 ─────────────────────────────────── */
  let state = null;
  let mounted = false;
  const ui = { tab: "original", editorOpen: false, simOpen: false,
    upload: { open: false, busy: false, done: false, status: "", progress: 0, rows: [], premBefore: 0, name: "", source: "", error: "", rawText: "", charCount: 0, sumPremium: 0 } };

  function applyTab() {
    const view = document.getElementById(VIEW_ID);
    if (!view) return;
    view.classList.toggle("crp-on", ui.tab === "report");
    $$(".crp-subnav [data-crp-tab]", view).forEach((b) => {
      const on = b.dataset.crpTab === ui.tab;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const root = document.getElementById("covReportRoot");
    if (root) root.hidden = ui.tab !== "report";
  }

  function setTab(tab, opts) {
    ui.tab = tab === "report" ? "report" : "original";
    if (state) {
      state.ui = state.ui || {};
      state.ui.tab = ui.tab;
      if (!opts || !opts.silent) saveSoon();
    }
    applyTab();
    if (ui.tab === "report") renderSlides();
    if (window.PickleClientProfile && window.PickleClientProfile.syncSteps) window.PickleClientProfile.syncSteps();
  }

  function bindRoot(root) {
    root.addEventListener("click", onRootClick);
    root.addEventListener("input", onRootInput);
    root.addEventListener("change", onRootChange);
    root.addEventListener("toggle", onRootToggle, true);
  }

  function ensureMounted() {
    const view = document.getElementById(VIEW_ID);
    if (!view) return false;
    let nav = view.querySelector(".crp-subnav");
    if (!nav) {
      nav = document.createElement("nav");
      nav.className = "cov-subnav crp-subnav crp-noprint";
      nav.setAttribute("aria-label", "보장분석 화면 선택");
      nav.setAttribute("role", "tablist");
      nav.innerHTML =
        '<button type="button" class="cov-sub-btn" role="tab" data-crp-tab="original">📋 보장분석</button>' +
        '<button type="button" class="cov-sub-btn" role="tab" data-crp-tab="report">📊 고객 리포트</button>';
      view.insertBefore(nav, view.firstChild);
    }
    if (!nav.dataset.bound) {
      nav.dataset.bound = "1";
      nav.addEventListener("click", (e) => {
        const b = e.target.closest("[data-crp-tab]");
        if (b) setTab(b.dataset.crpTab);
      });
    }
    let root = document.getElementById("covReportRoot");
    if (!root) {
      root = document.createElement("div");
      root.className = "crp-root";
      root.id = "covReportRoot";
      root.hidden = true;
      root.innerHTML =
        '<div class="crp-toolbar crp-noprint" id="crpToolbar"></div>' +
        '<p class="crp-msg crp-noprint" id="crpMsg" role="status" aria-live="polite" hidden></p>' +
        '<div class="crp-upload crp-noprint" id="crpUpload" hidden></div>' +
        '<details class="crp-editor crp-noprint" id="crpEditor"></details>' +
        '<div class="crp-slides" id="crpSlides"></div>';
      view.appendChild(root);
    }
    if (!root.dataset.bound) {
      root.dataset.bound = "1";
      bindRoot(root);
    }
    mounted = true;
    return true;
  }

  function init() {
    state = loadState();
    ui.tab = state.ui && state.ui.tab === "report" ? "report" : "original";
    ui.editorOpen = false;
    ui.simOpen = false;
    ui.upload = { open: false, busy: false, done: false, status: "", progress: 0, rows: [], premBefore: 0, name: "", source: "", error: "", rawText: "", charCount: 0, sumPremium: 0 };

    /* 🔗 공통 고객 프로필 워밍 스타트: 고객리포트를 한 번도 저장한 적이 없으면(freshSample)
       프로필의 이름·기존 월 보험료를 기본값으로 채워 둔다. */
    const CP = window.PickleClientProfile;
    if (CP) {
      const p = CP.get();
      if (freshSample && p) {
        if (p.name && isSampleName(state.custName)) state.custName = p.name;
        if (num(p.monthlyPremium) > 0) state.s2.premBefore = Math.round(num(p.monthlyPremium));
      }
      CP.onChange("report", applyProfileFromCP);
    }

    if (!ensureMounted()) return;
    renderAllContent();
    applyTab();
  }

  /* coverage.js render() 에서 매번 호출 */
  function onView() {
    if (!ensureMounted()) return;
    applyTab();
    if (ui.tab === "report") renderSlides();
  }

  window.PickleCoverageReport = {
    init: init,
    onView: onView,
    setTab: setTab,
    openOriginal: function () { setTab("original"); },
    storeKey: LS_KEY,
    slidesHtml: slidesHtml,
    getState: function () { return state; },
    parseProposalText: parseProposalText,
    isFreshSample: function () { return freshSample; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
