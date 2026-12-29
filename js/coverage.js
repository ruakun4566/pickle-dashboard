/* =========================================================
   🛡️ 보장분석 (독자적 보장분석·점검 웹앱 탭) · 2026-12-28
   - 고객 보장분석 리포트 · 상담 체크리스트 · 특약 비교표(현재 vs 제안)
   - 입력: 직접 입력/편집 · 증권 PDF/캡처 미리보기 · CSV/JSON 파싱 · TSV/CSV 붙여넣기 · JSON 백업
   - 🔒 모든 고객 데이터는 브라우저 localStorage 메모리 전용 (서버 전송 없음, 외부 API 없음)
   - 공개 저장소(pickle-dashboard)에는 가명 샘플(홍길동 (샘플)) 기본값만 들어간다.
   - app.js 의 setView("coverage") → window.PickleCoverage.render() 로 호출된다.
   ========================================================= */
(function () {
  "use strict";

  const LS_KEY = "pickle-daily-coverage-v1";
  const VIEW_ID = "viewCoverage";

  /* ── 특약군 ─────────────────────────────────────────── */
  const GROUPS = [
    { key: "silson", icon: "🏥", label: "실손의료비", sub: "세대별 1~5세대 · 가입 여부·세대 확인" },
    { key: "dx3", icon: "🎯", label: "3대 진단비 (암·뇌·심)", sub: "일반암·유사암 · 뇌혈관 · 심혈관" },
    { key: "surgery", icon: "🩺", label: "수술비·입원일당", sub: "질병·상해 수술비 · 입원일당" },
    { key: "life", icon: "🛡️", label: "사망·장해", sub: "일반사망 · 후유장해(3~100%)" },
    { key: "liability", icon: "🚗", label: "배상책임·운전자", sub: "가족일상생활배상책임 · 운전자 보장" },
    { key: "care", icon: "🦷", label: "치아·간병·치매", sub: "치아 보장 · 치매 진단비 · 간병인 지원금" },
    { key: "custom", icon: "➕", label: "기타 특약", sub: "직접 추가한 특약" },
  ];
  const GROUP_BY_KEY = {};
  GROUPS.forEach((g) => { GROUP_BY_KEY[g.key] = g; });

  /* ── 기본 특약 항목 (프리셋) ────────────────────────── */
  const PRESET_BASE = {
    cancer: { group: "dx3", name: "암 진단비(일반암)", unit: "만원", rec: 3000 },
    minorcancer: { group: "dx3", name: "유사암(소액암) 진단비", unit: "만원", rec: 1000 },
    brain: { group: "dx3", name: "뇌혈관질환 진단비", unit: "만원", rec: 2000 },
    heart: { group: "dx3", name: "심혈관질환 진단비", unit: "만원", rec: 2000 },
    surgery: { group: "surgery", name: "질병·상해 수술비", unit: "만원", rec: 300 },
    hospital: { group: "surgery", name: "입원일당", unit: "만원/일", rec: 5 },
    death: { group: "life", name: "사망보험금", unit: "만원", rec: 10000 },
    disability: { group: "life", name: "후유장해(3~100%)", unit: "만원", rec: 10000 },
    liability: { group: "liability", name: "가족일상생활배상책임", unit: "만원", rec: 10000 },
    driver: { group: "liability", name: "운전자 보장", unit: "만원", rec: 10000 },
    dental: { group: "care", name: "치아 보장", unit: "만원", rec: 500 },
    dementia: { group: "care", name: "치매 진단비", unit: "만원", rec: 3000 },
    caregiving: { group: "care", name: "간병인 지원금", unit: "만원", rec: 500 },
  };
  const PRESET_KEYS = Object.keys(PRESET_BASE);

  /* 권장 기준 프리셋 (참고 기준 — 설계사가 각 행에서 직접 조정) */
  const AGE_BANDS = {
    "30": {
      label: "20~30대",
      rec: { cancer: 3000, minorcancer: 1000, brain: 2000, heart: 2000, surgery: 300, hospital: 5, death: 10000, disability: 10000, liability: 10000, driver: 10000, dental: 500, dementia: 3000, caregiving: 500 },
    },
    "40": {
      label: "40대",
      rec: { cancer: 3000, minorcancer: 1000, brain: 2000, heart: 2000, surgery: 300, hospital: 5, death: 10000, disability: 10000, liability: 10000, driver: 10000, dental: 500, dementia: 3000, caregiving: 500 },
    },
    "50": {
      label: "50대",
      rec: { cancer: 3000, minorcancer: 1000, brain: 2000, heart: 2000, surgery: 200, hospital: 5, death: 5000, disability: 5000, liability: 10000, driver: 10000, dental: 500, dementia: 3000, caregiving: 500 },
    },
    "60": {
      label: "60대+",
      rec: { cancer: 2000, minorcancer: 1000, brain: 1500, heart: 1500, surgery: 200, hospital: 5, death: 2000, disability: 2000, liability: 10000, driver: 10000, dental: 500, dementia: 3000, caregiving: 500 },
    },
  };

  /* ── 실손의료비 세대 ────────────────────────────────── */
  const SILSON_KEYS = ["none", "1", "2", "3", "4", "5"];
  const SILSON = {
    none: { label: "미가입", desc: "실손의료비는 가장 기본 특약예요. 세대별 자기부담·갱신 조건을 비교해 안내하세요." },
    "1": { label: "1세대", desc: "자기부담금이 적고 보장 폭이 넓은 구형 실손이에요. 유지 가치가 큰 경우가 많아요." },
    "2": { label: "2세대", desc: "보장 폭이 비교적 넓은 구형 실손이에요. 갱신 보험료와 보장 한도를 확인하세요." },
    "3": { label: "3세대", desc: "급여·비급여 구조가 나뉜 실손이에요. 비급여 자기부담률과 갱신 조건을 확인하세요." },
    "4": { label: "4세대", desc: "비급여 자기부담 30%(도수·주사 등 20%) 구조로 알려져 있어요. 세부 조건은 상품·개정 시점에 따라 달라요." },
    "5": { label: "5세대", desc: "비급여 자기부담 50% 구조로 보험료가 낮은 편이에요. 세부 조건은 상품·개정 시점에 따라 달라요." },
  };

  /* ── 상담 체크리스트 (금소법·준법 + 6단계) ───────────── */
  const CHECK_COMPLIANCE = {
    id: "compliance",
    icon: "⚖️",
    title: "금소법·준법 체크 (설명·안내 의무)",
    items: [
      { id: "cp_1", text: "상품 설명 의무 — 보장 내용·면책·납입·만기를 고객이 이해할 수 있게 설명" },
      { id: "cp_2", text: "비교 설명 — 기존 계약과 제안 계약의 보장·보험료·해지 불이익을 비교해 설명" },
      { id: "cp_3", text: "해지 불이익 안내 — 해지환급금 손실, 재가입 불가·인수 거절 가능성" },
      { id: "cp_4", text: "알릴의무(고지의무) 안내 — 청약 전 정확한 고지가 보장 유지의 조건임을 설명" },
      { id: "cp_5", text: "적합성·적정성 확인 — 고객 상황·니즈·가입 목적에 맞는지 점검" },
      { id: "cp_6", text: "청약철회 제도 안내 — 청약 철회 가능 기간과 절차" },
      { id: "cp_7", text: "개인정보 수집·이용 동의 — 상담·보장분석 목적과 보유 기간 안내" },
      { id: "cp_8", text: "광고·권유 자료 점검 — 과장·오인 표현, 유사암 한도 등 정확히 표기" },
      { id: "cp_9", text: "상담 내용 녹취·서명 등 설명 이행 증빙 보관" },
    ],
    questions: [
      "설명드린 내용 중 이해되지 않는 부분이 있으신가요?",
      "지금 가입하시려는 이유를 한 번 더 말씀해 주시겠어요?",
    ],
  };

  const CHECK_STAGES = [
    {
      id: "s1", icon: "🤝", title: "1단계 · 초회 상담",
      items: [
        { id: "s1_1", text: "인사·라포 형성 및 상담 목적 확인" },
        { id: "s1_2", text: "가족 구성·소득·직업 등 고객 상황 파악" },
        { id: "s1_3", text: "현재 보험료 부담과 가입 목적(보장·노후·저축) 확인" },
        { id: "s1_4", text: "상담 범위·개인정보 수집·이용 동의 안내" },
        { id: "s1_5", text: "기존 가입 보험(보험사·증권) 확인 방법 안내" },
        { id: "s1_6", text: "다음 상담 일정·준비물(증권·신분증) 안내" },
      ],
      questions: [
        "지금 가장 걱정되는 부분이 보장 부족인가요, 보험료 부담인가요?",
        "최근 5년 안에 진단·수술·입원하신 적이 있나요?",
        "가족 중에 보험을 정리해 드려야 할 분이 또 있나요?",
        "월 보험료로 부담 없이 유지할 수 있는 금액은 어느 정도인가요?",
      ],
    },
    {
      id: "s2", icon: "📄", title: "2단계 · 증권 수집",
      items: [
        { id: "s2_1", text: "가입 보험 전체 목록(보험사·상품명) 확인" },
        { id: "s2_2", text: "증권 또는 가입내역서(보험사 앱·고객센터) 확보" },
        { id: "s2_3", text: "실손의료비 가입 세대·갱신 여부 확인" },
        { id: "s2_4", text: "특약별 가입금액·납입기간·만기 정리" },
        { id: "s2_5", text: "대출·특약대출·감액·실효 여부 확인" },
        { id: "s2_6", text: "증권 PDF·캡처를 이 화면 [불러오기]로 정리" },
      ],
      questions: [
        "보험사 앱이나 우편으로 받은 증권이 있으신가요?",
        "실손보험은 몇 세대인지 알고 계신가요?",
        "매달 자동이체로 빠져나가는 보험료 내역을 확인해도 될까요?",
      ],
    },
    {
      id: "s3", icon: "🔎", title: "3단계 · 보장분석",
      items: [
        { id: "s3_1", text: "핵심 특약 6군(실손·3대·수술·사망·배상·간병) 정리" },
        { id: "s3_2", text: "권장금액 프리셋 적용 후 고객 상황에 맞게 조정" },
        { id: "s3_3", text: "중복 가입·부족 특약·과잉 특약 표시" },
        { id: "s3_4", text: "3대 진단비 합계와 가족 생계비 대비 점검" },
        { id: "s3_5", text: "보험료 대비 보장 효율(납입 대비 보장) 확인" },
        { id: "s3_6", text: "해지환급금·감액 가능 여부 등 리모델링 재료 확인" },
      ],
      questions: [
        "암·뇌·심 진단비가 각각 얼마인지 알고 계신가요?",
        "지금 보장에서 가장 아쉬운 부분은 무엇인가요?",
        "가족력(암·뇌·심·치매)이 있으신가요?",
      ],
    },
    {
      id: "s4", icon: "⚖️", title: "4단계 · 리모델링 제안",
      items: [
        { id: "s4_1", text: "유지·감액·해지·신규 조합 설계(특약 비교표 작성)" },
        { id: "s4_2", text: "월 보험료 Before/After·연 환산·총납입료 차이 확인" },
        { id: "s4_3", text: "해지 불이익(환급금 손실·재가입 불가) 충분히 안내" },
        { id: "s4_4", text: "새 계약 면책기간·감액기간·유사암 한도 안내" },
        { id: "s4_5", text: "고객 선택(유지/부분 조정)을 메모하고 동의 확인" },
      ],
      questions: [
        "기존 보장을 어느 정도까지 유지하고 싶으신가요?",
        "월 보험료를 얼마까지 줄이거나 늘릴 수 있으신가요?",
        "해지하면 환급금이 줄어든다는 점을 이해하셨나요?",
      ],
    },
    {
      id: "s5", icon: "📝", title: "5단계 · 청약·심사",
      items: [
        { id: "s5_1", text: "청약서 작성 · 고객 정보 정확히 기재" },
        { id: "s5_2", text: "알릴의무(고지의무) 문항 하나씩 확인·고지" },
        { id: "s5_3", text: "필요 서류(신분증·계좌·증빙) 안내·수령" },
        { id: "s5_4", text: "심사 결과·추가 서류 요청 대응" },
        { id: "s5_5", text: "청약철회 제도·증권 교부 일정 안내" },
      ],
      questions: [
        "최근 5년 내 진단·입원·수술·투약 이력을 빠짐없이 알려 주세요.",
        "현재 복용 중인 약이나 치료 중인 병이 있으신가요?",
      ],
    },
    {
      id: "s6", icon: "🔁", title: "6단계 · 사후관리",
      items: [
        { id: "s6_1", text: "보험증권·보장 요약을 고객에게 전달하고 재안내" },
        { id: "s6_2", text: "납입일·자동이체·갱신일 알림 설정" },
        { id: "s6_3", text: "완전판매 모니터링 전화 안내" },
        { id: "s6_4", text: "1~3개월 후 보장 점검 · 갱신·만기 알림 예약" },
      ],
      questions: [
        "증권 받으셨고, 설명드린 내용과 다른 부분이 있나요?",
        "납입일이나 금액이 바뀌면 바로 알려 주세요.",
      ],
    },
    {
      id: "s8", icon: "🎁", title: "8. 사후 관리 · 부가 혜택 안내",
      items: [
        { id: "s8_1", text: "전국 전문건강검진센터 할인권 제공 (한국건강관리협회)" },
        { id: "s8_2", text: "1개월 내외 증권전달, 보장 리뷰" },
        { id: "s8_3", text: "3개월 내외 대형병원 우선예약 (시그니처카드) 서비스 제공" },
        { id: "s8_4", text: "자동차보험 다이렉트 가입 지원" },
      ],
      questions: [],
    },
  ];
  const ALL_CHK = [CHECK_COMPLIANCE].concat(CHECK_STAGES);

  /* ── 비교표 기본 주의사항 문구 ───────────────────────── */
  const DEFAULT_NOTES =
    "· 해지 불이익: 해지환급금 손실 · 줄이고 싶은 보장은 해지보다 감액 먼저 검토 · 갱신형 실손·보장은 재가입 불가 가능\n" +
    "· 면책기간: 새 계약은 질병 90일 / 암 90일 등 면책기간 확인\n" +
    "· 감액기간: 가입 후 1~2년간 보장을 50%로 감액하는 상품 여부 확인\n" +
    "· 고지의무: 최근 5년 내 진단·입원·수술·투약 이력 청약서에 정확히 고지\n" +
    "· 유사암 한도: 일반암과 유사암(소액암) 지급 한도·횟수 구분 확인\n" +
    "· 갱신형 특약: 갱신 시 보험료 인상 가능성 안내";

  const PASTE_PLACEHOLDER =
    "예) 구글 시트에서 머리글 포함 복사해 붙여넣기\n" +
    "보험사\t상품명\t월보험료\t납입기간\t만기\t갱신유형\t상태\t리모델링안\n" +
    "샘플생명\t샘플 암보험\t55000\t20\t100세\t비갱신\t납입중\t유지\n\n" +
    "또는 특약 표:\n" +
    "특약군\t특약명\t가입금액\t단위\t권장금액\t제안금액\n" +
    "3대 진단비\t암 진단비(일반암)\t2000\t만원\t3000\t3000";

  /* ── 저장소 ─────────────────────────────────────────── */
  // 초기화(loadStore)는 아래 도우미·기본구조 정의가 모두 끝난 뒤에 실행한다.
  let store = null;

  function emptyOcr() {
    return {
      busy: false, phase: "idle", pct: 0, status: "", error: "",
      text: "", parsed: null, applied: false, files: [], current: "",
    };
  }

  const st = {
    tab: "report",
    reportPreview: false,
    editContract: null, // null | 'new' | contractId
    itemFormOpen: false,
    armedDeleteCust: null,
    openStages: {},
    // 접힘 패널 열림 상태 (renderAll 이 innerHTML 을 다시 그려도 유지)
    panels: { raw: false, summary: false, compare: false, edit: false, check: false, import: false, quick: false },
    upload: null,
    pasteText: "",
    paste: null,
    drag: false,
    bound: false,
    msg: "",
    profileNotice: null,
    ocr: emptyOcr(),
  };

  /* ── 도우미 ─────────────────────────────────────────── */
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => Array.from((root || document).querySelectorAll(s));
  const esc = (s) => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]
  ));
  const str = (v) => (v === null || v === undefined ? "" : String(v));
  function num(v, d) {
    if (v === null || v === undefined || v === "") return d === undefined ? 0 : d;
    const n = Number(String(v).replace(/,/g, "").trim());
    return isFinite(n) ? n : (d === undefined ? 0 : d);
  }
  function parseMoney(v) {
    if (typeof v === "number") return isFinite(v) ? Math.round(v) : 0;
    if (v === null || v === undefined) return 0;
    let s = String(v).replace(/,/g, "").replace(/\s/g, "");
    const m = s.match(/-?\d+(\.\d+)?/);
    if (!m) return 0;
    const n = Number(m[0]);
    return isFinite(n) ? Math.round(n) : 0;
  }
  function parseYears(v) {
    const m = String(v === null || v === undefined ? "" : v).match(/\d+(\.\d+)?/);
    return m ? Math.round(Number(m[0])) : 0;
  }
  function uid(prefix) {
    return (prefix || "c") + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function todayISO() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function todayKR() {
    const d = new Date();
    return d.getFullYear() + ". " + (d.getMonth() + 1) + ". " + d.getDate() + ".";
  }
  function won(n) {
    const v = Math.round(num(n));
    return v.toLocaleString("ko-KR") + "원";
  }
  function wonShort(n) {
    const v = Math.round(num(n));
    const a = Math.abs(v);
    if (a >= 100000000) {
      const eok = Math.round((v / 100000000) * 10) / 10;
      return eok.toLocaleString("ko-KR") + "억원";
    }
    if (a >= 10000) {
      const man = Math.round((v / 10000) * 10) / 10;
      return man.toLocaleString("ko-KR") + "만원";
    }
    return v.toLocaleString("ko-KR") + "원";
  }
  function signedWon(n) {
    const v = Math.round(num(n));
    if (v === 0) return "0원";
    return (v > 0 ? "+" : "-") + Math.abs(v).toLocaleString("ko-KR") + "원";
  }
  function signedShort(n) {
    const v = Math.round(num(n));
    if (v === 0) return "변동 없음";
    const a = Math.abs(v);
    let body;
    if (a >= 100000000) body = (Math.round((a / 100000000) * 10) / 10).toLocaleString("ko-KR") + "억원";
    else if (a >= 10000) body = (Math.round((a / 10000) * 10) / 10).toLocaleString("ko-KR") + "만원";
    else body = a.toLocaleString("ko-KR") + "원";
    return (v > 0 ? "+" : "-") + body;
  }
  function amtText(v, unit) {
    const n = num(v);
    const u = unit || "만원";
    return n.toLocaleString("ko-KR") + u;
  }
  function ageOf(birthYear) {
    const y = num(birthYear);
    if (!y || y < 1900 || y > 2100) return null;
    return Math.max(0, new Date().getFullYear() - y);
  }
  function bandOf(birthYear) {
    const a = ageOf(birthYear);
    if (a === null) return "40";
    if (a < 40) return "30";
    if (a < 50) return "40";
    if (a < 60) return "50";
    return "60";
  }
  function groupLabel(key) {
    return (GROUP_BY_KEY[key] && GROUP_BY_KEY[key].label) || "기타 특약";
  }
  function normGroup(v) {
    const s = str(v).replace(/\s/g, "");
    if (!s) return "custom";
    for (let i = 0; i < GROUPS.length; i++) {
      const g = GROUPS[i];
      if (s === g.key || s === g.label.replace(/\s/g, "") || s.indexOf(g.label.replace(/\s/g, "")) >= 0) return g.key;
    }
    if (/실손/.test(s)) return "silson";
    if (/암|뇌|심|3대/.test(s)) return "dx3";
    if (/수술|입원/.test(s)) return "surgery";
    if (/사망|장해/.test(s)) return "life";
    if (/배상|운전/.test(s)) return "liability";
    if (/치아|간병|치매/.test(s)) return "care";
    return "custom";
  }
  function normRenew(v) {
    const s = str(v);
    if (/비\s*갱신/.test(s)) return "비갱신";
    if (/갱신/.test(s)) return "갱신";
    return "비갱신";
  }
  function normStatus(v) {
    const s = str(v);
    if (/만기/.test(s)) return "만기";
    if (/해지|해약/.test(s)) return "해지";
    if (/실효/.test(s)) return "실효";
    return "납입중";
  }
  function normPlan(v) {
    const s = str(v);
    if (/신규/.test(s)) return "신규";
    if (/감액/.test(s)) return "감액";
    if (/해지|해약/.test(s)) return "해지";
    return "유지";
  }
  function normName(v) {
    return str(v).replace(/\s/g, "").toLowerCase();
  }
  function opts(list, cur) {
    return list.map((v) => '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") + ">" + esc(v) + "</option>").join("");
  }

  /* ── 상품명 정제 (v3) ───────────────────────────────── */
  const PRODUCT_STRIP_INSURERS = [
    "DB손해보험", "DB생명", "KB손해보험", "KB라이프", "KB생명",
    "삼성화재", "삼성생명", "삼성손해보험", "현대해상", "메리츠화재", "메리츠손해보험",
    "라이나생명", "라이나손해보험", "한화손해보험", "한화생명", "한화화재",
    "교보생명", "교보라이프플래닛", "흥국화재", "흥국생명", "흥국손해보험",
    "동양생명", "신한라이프", "신한생명", "신한EZ손해보험", "NH농협생명", "NH농협손해보험",
    "IBK연금보험", "KDB생명", "ABL생명", "롯데손해보험", "하나생명", "하나손해보험",
    "푸본현대생명", "푸르덴셜생명", "미래에셋생명", "AIA생명", "처브라이프", "에이스손해보험",
    "삼성", "한화", "교보", "흥국", "동양", "신한", "NH농협", "IBK", "KDB", "ABL", "롯데", "하나", "푸본", "미래에셋", "AIA", "처브", "에이스", "메리츠", "라이나", "현대",
    "DB", "KB", "NH", "ACE"
  ].sort((a, b) => b.length - a.length);
  function productLooseRe(token) {
    const src = String(token).split("").map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
    return new RegExp(src, "gi");
  }
  function cleanProductName(name, insurer) {
    let t = str(name).replace(/\s+/g, " ").trim();
    if (!t) return "";
    t = t.replace(/(보험증권|가입내역서|증권\s*번호|계약\s*번호|증권\s*no).*$/i, "").trim();
    t = t.replace(/[\(\[]\s*무\s*배\s*당\s*형?\s*[\)\]]/g, " ");
    t = t.replace(/[\(\[]\s*무\s*[\)\]]/g, " ");
    t = t.replace(/무\s*배\s*당\s*형?/g, " ");
    const tokens = [];
    if (insurer) tokens.push(String(insurer));
    PRODUCT_STRIP_INSURERS.forEach((x) => tokens.push(x));
    tokens.sort((a, b) => b.length - a.length);
    tokens.forEach((tok) => {
      const tk = String(tok).replace(/\s+/g, "").trim();
      if (!tk) return;
      t = t.replace(productLooseRe(tk), " ");
    });
    t = t.replace(/^[\s:：\-–—·•,.\/|~]+/, "").replace(/[\s:：\-–—·•,.\/|~]+$/, "");
    t = t.replace(/\s{2,}/g, " ").trim();
    if (!t) return str(name).replace(/\s+/g, " ").trim();
    return t;
  }

  /* ── 고객·계약·특약 기본 구조 ───────────────────────── */
  function defaultItems(band) {
    const recs = (AGE_BANDS[band] || AGE_BANDS["40"]).rec;
    return PRESET_KEYS.map((key) => {
      const b = PRESET_BASE[key];
      const rec = recs[key] != null ? recs[key] : b.rec;
      return { id: uid("i"), key: key, group: b.group, name: b.name, unit: b.unit, amount: 0, rec: rec, proposed: 0, note: "" };
    });
  }
  function newCustomer(partial) {
    const p = partial || {};
    const by = num(p.birthYear) || 1985;
    const c = {
      id: p.id || uid("c"),
      name: p.name || "새 고객",
      gender: p.gender === "F" ? "F" : "M",
      birthYear: by,
      memo: p.memo || "",
      silson: p.silson && SILSON_KEYS.indexOf(String(p.silson)) >= 0 ? String(p.silson) : "none",
      silsonProposed: p.silsonProposed && SILSON_KEYS.indexOf(String(p.silsonProposed)) >= 0 ? String(p.silsonProposed) : null,
      contracts: Array.isArray(p.contracts) ? p.contracts.map(normalizeContract) : [],
      items: Array.isArray(p.items) ? p.items.map(normalizeItem) : defaultItems(bandOf(by)),
      checklist: p.checklist && typeof p.checklist === "object" ? p.checklist : {},
      compareNotes: typeof p.compareNotes === "string" ? p.compareNotes : DEFAULT_NOTES,
      silsonNote: str(p.silsonNote),
      summaryText: typeof p.summaryText === "string" ? p.summaryText : "",
      summaryEdited: !!p.summaryEdited,
      extraSummary: typeof p.extraSummary === "string" ? p.extraSummary : "",
      createdAt: p.createdAt || todayISO(),
      updatedAt: p.updatedAt || todayISO(),
    };
    if (!c.silsonProposed) c.silsonProposed = c.silson;
    return c;
  }
  function normalizeContract(raw) {
    const c = raw && typeof raw === "object" ? raw : {};
    const mp = num(c.monthlyPremium);
    let pp = c.planPremium;
    pp = pp === null || pp === undefined || pp === "" ? null : num(pp);
    const insurer = str(c.insurer) || "보험사 미입력";
    const productRaw = str(c.product) || "상품명 미입력";
    return {
      id: c.id || uid("k"),
      insurer: insurer,
      product: cleanProductName(productRaw, insurer) || productRaw,
      monthlyPremium: mp,
      payYears: num(c.payYears),
      payLabel: str(c.payLabel),
      maturity: str(c.maturity),
      renew: normRenew(c.renew),
      status: normStatus(c.status),
      plan: normPlan(c.plan),
      planPremium: pp,
      memo: str(c.memo),
    };
  }
  function migrateWords(s) {
    return str(s).replace(/\uB2F4\uBCF4/g, "특약");
  }
  function normalizeItem(raw) {
    const c = raw && typeof raw === "object" ? raw : {};
    const a = num(c.amount);
    let p = c.proposed;
    p = p === null || p === undefined || p === "" ? a : num(p);
    return {
      id: c.id || uid("i"),
      key: str(c.key) || "x_" + (c.id || uid("i")),
      group: GROUP_BY_KEY[str(c.group)] ? str(c.group) : normGroup(c.group),
      name: migrateWords(str(c.name) || "특약"),
      unit: str(c.unit) || "만원",
      amount: a,
      rec: num(c.rec),
      proposed: p,
      note: str(c.note),
      excluded: !!c.excluded,
    };
  }
  function normalizeCustomer(raw) {
    const c = raw && typeof raw === "object" ? raw : {};
    const by = num(c.birthYear) || 1985;
    const items = Array.isArray(c.items) && c.items.length ? c.items.map(normalizeItem) : defaultItems(bandOf(by));
    const out = {
      id: str(c.id) || uid("c"),
      name: str(c.name) || "이름 없음",
      gender: c.gender === "F" ? "F" : "M",
      birthYear: by,
      memo: str(c.memo),
      silson: SILSON_KEYS.indexOf(str(c.silson)) >= 0 ? str(c.silson) : "none",
      silsonProposed: SILSON_KEYS.indexOf(str(c.silsonProposed)) >= 0 ? str(c.silsonProposed) : null,
      contracts: Array.isArray(c.contracts) ? c.contracts.map(normalizeContract) : [],
      items: items,
      checklist: c.checklist && typeof c.checklist === "object" && !Array.isArray(c.checklist) ? c.checklist : {},
      compareNotes: typeof c.compareNotes === "string" ? migrateWords(c.compareNotes) : DEFAULT_NOTES,
      silsonNote: migrateWords(str(c.silsonNote)),
      summaryText: typeof c.summaryText === "string" ? migrateWords(c.summaryText) : "",
      summaryEdited: !!c.summaryEdited,
      extraSummary: typeof c.extraSummary === "string" ? c.extraSummary : "",
      createdAt: str(c.createdAt) || todayISO(),
      updatedAt: str(c.updatedAt) || todayISO(),
    };
    if (!out.silsonProposed) out.silsonProposed = out.silson;
    return out;
  }

  /* ── 샘플 고객 (가명) ───────────────────────────────── */
  function seedSample() {
    const c = newCustomer({
      name: "홍길동 (샘플)",
      gender: "M",
      birthYear: 1985,
      memo: "샘플 고객 — [복제]로 새 고객을 만들거나, 이 샘플을 지우고 시작하세요.",
      silson: "4",
      silsonProposed: "4",
    });
    function setItem(key, amount, rec) {
      const it = c.items.filter((x) => x.key === key)[0];
      if (it) { it.amount = amount; it.rec = rec; it.proposed = amount; }
    }
    function propItem(key, v) {
      const it = c.items.filter((x) => x.key === key)[0];
      if (it) it.proposed = v;
    }
    setItem("cancer", 2000, 3000);
    setItem("minorcancer", 1000, 1000);
    setItem("brain", 1000, 2000);
    setItem("heart", 1500, 2000);
    setItem("surgery", 300, 300);
    setItem("hospital", 3, 5);
    setItem("death", 10000, 10000);
    setItem("disability", 5000, 10000);
    setItem("liability", 10000, 10000);
    setItem("driver", 10000, 10000);
    setItem("dental", 0, 500);
    setItem("dementia", 3000, 3000);
    setItem("caregiving", 0, 500);
    propItem("cancer", 3000);
    propItem("heart", 2000);
    propItem("disability", 7000);
    propItem("dental", 500);
    propItem("caregiving", 500);
    c.contracts = [
      { id: uid("k"), insurer: "샘플생명", product: "무배당 샘플 암보험 (예시)", monthlyPremium: 55000, payYears: 20, maturity: "100세", renew: "비갱신", status: "납입중", plan: "유지", planPremium: null, memo: "일반암 진단비 2,000만원" },
      { id: uid("k"), insurer: "샘플손해보험", product: "샘플 종합보장보험 (예시)", monthlyPremium: 120000, payYears: 20, maturity: "100세", renew: "갱신", status: "납입중", plan: "감액", planPremium: 90000, memo: "운전자·배상책임·수술비 포함" },
      { id: uid("k"), insurer: "샘플손해보험", product: "샘플 실손의료비 (예시)", monthlyPremium: 45000, payYears: 20, maturity: "100세", renew: "갱신", status: "납입중", plan: "유지", planPremium: null, memo: "4세대 실손" },
      { id: uid("k"), insurer: "샘플화재", product: "샘플 운전자보험 (예시)", monthlyPremium: 25000, payYears: 20, maturity: "30년", renew: "비갱신", status: "납입중", plan: "유지", planPremium: null, memo: "" },
      { id: uid("k"), insurer: "샘플생명", product: "샘플 저축보험 (예시)", monthlyPremium: 100000, payYears: 10, maturity: "15년", renew: "비갱신", status: "납입중", plan: "해지", planPremium: null, memo: "보험료 부담 줄이려 해지 검토" },
      { id: uid("k"), insurer: "샘플화재", product: "샘플 치아보험 (예시)", monthlyPremium: 35000, payYears: 10, maturity: "90세", renew: "비갱신", status: "납입중", plan: "신규", planPremium: null, memo: "치아 보장 신규 제안" },
    ];
    c.compareNotes = DEFAULT_NOTES;
    return c;
  }

  function emptyStore() {
    return { version: 1, activeId: null, customers: [] };
  }
  function loadStore() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && Array.isArray(o.customers)) {
          const customers = o.customers.map(normalizeCustomer);
          return {
            version: 1,
            activeId: o.activeId && customers.some((c) => c.id === o.activeId) ? o.activeId : (customers[0] ? customers[0].id : null),
            customers: customers,
          };
        }
      }
    } catch (e) { /* ignore */ }
    const s = emptyStore();
    const sample = seedSample();
    s.customers.push(sample);
    s.activeId = sample.id;
    try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
    return s;
  }
  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ version: 1, activeId: store.activeId, customers: store.customers }));
    } catch (e) { /* 저장 공간 부족 등은 무시 */ }
    if (!suppressPush) pushProfileFromActive();
  }

  /* ── 🔗 공통 고객 프로필 연동 (js/client-profile.js) · 2026-12-29
     보장분석의 현재 고객(이름·출생연도·성별·실손) ↔ 공통 프로필. 가상 샘플 고객은 내보내지 않는다. */
  let suppressPush = false;
  function pushProfileFromActive() {
    const CP = window.PickleClientProfile;
    if (!CP) return;
    const c = activeCustomer();
    if (!c || !c.name || /샘플/.test(String(c.name))) return;
    const patch = { name: String(c.name).slice(0, 30) };
    if (c.birthYear) patch.birthYear = num(c.birthYear);
    if (c.gender === "M" || c.gender === "F") patch.gender = c.gender;
    if (c.silson && c.silson !== "unknown") patch.silson = String(c.silson);
    CP.update(patch, "coverage");
  }
  function applyProfileFromCP(p, patch) {
    const c = activeCustomer();
    if (!c || !p) return;
    const has = (k) => (!patch || Object.prototype.hasOwnProperty.call(patch, k));
    let ch = false;
    if (has("name") && p.name && p.name !== c.name) { c.name = p.name; ch = true; }
    if (has("birthYear") && p.birthYear && num(p.birthYear) !== num(c.birthYear)) { c.birthYear = num(p.birthYear); ch = true; }
    if (has("gender") && (p.gender === "M" || p.gender === "F") && p.gender !== c.gender) { c.gender = p.gender; ch = true; }
    if (has("silson") && SILSON_KEYS.indexOf(String(p.silson)) >= 0 && String(p.silson) !== c.silson) { c.silson = String(p.silson); ch = true; }
    if (!ch) return;
    suppressPush = true;
    try {
      touch(c);
      save();
      renderAll();
    } finally { suppressPush = false; }
  }
  function activeCustomer() {
    if (!store.activeId) return null;
    return store.customers.filter((c) => c.id === store.activeId)[0] || null;
  }
  function ensureActive() {
    if (store.customers.length && !store.customers.some((c) => c.id === store.activeId)) {
      store.activeId = store.customers[0].id;
    }
    if (!store.customers.length) store.activeId = null;
  }
  function touch(c) {
    if (c) c.updatedAt = todayISO();
  }
  function findItem(c, id) {
    return c && c.items ? c.items.filter((it) => it.id === id)[0] || null : null;
  }
  function findContract(c, id) {
    return c && c.contracts ? c.contracts.filter((k) => k.id === id)[0] || null : null;
  }

  /* ── 분석 ───────────────────────────────────────────── */
  function statusOf(item) {
    const a = num(item.amount);
    const r = num(item.rec);
    if (r <= 0) return { key: "ok", label: "기준 없음", cls: "is-muted" };
    if (a <= 0) return { key: "under", label: "부족", cls: "is-under" };
    const ratio = a / r;
    if (ratio < 0.8) return { key: "under", label: "부족", cls: "is-under" };
    if (ratio > 1.5) return { key: "over", label: "과잉", cls: "is-over" };
    return { key: "ok", label: "적정", cls: "is-ok" };
  }
  function analyze(c) {
    const items = (c.items || []).filter((it) => !it.excluded);
    const rows = items.map((it) => ({ it: it, st: statusOf(it) }));
    const under = rows.filter((r) => r.st.key === "under");
    const ok = rows.filter((r) => r.st.key === "ok");
    const over = rows.filter((r) => r.st.key === "over");
    let sum = 0, cnt = 0;
    rows.forEach((r) => {
      const rec = num(r.it.rec);
      if (rec > 0) { sum += Math.min(100, (Math.max(0, num(r.it.amount)) / rec) * 100); cnt++; }
    });
    const sil = SILSON_KEYS.indexOf(str(c.silson)) >= 0 ? str(c.silson) : "none";
    sum += sil === "none" ? 0 : 100; cnt++;
    const score = cnt ? Math.round(sum / cnt) : 0;
    const grade = score >= 85 ? "우수" : score >= 70 ? "양호" : score >= 55 ? "보완 필요" : "점검 필요";
    const gradeTone = score >= 85 ? "is-ok" : score >= 70 ? "" : score >= 55 ? "is-over" : "is-under";
    const dx3 = items.filter((it) => it.group === "dx3");
    const dx3Cur = dx3.reduce((s, it) => s + num(it.amount), 0);
    const dx3Rec = dx3.reduce((s, it) => s + num(it.rec), 0);
    const silMeta = SILSON[sil] || SILSON.none;
    return {
      rows: rows, under: under, ok: ok, over: over,
      score: score, grade: grade, gradeTone: gradeTone,
      sil: sil, silMeta: silMeta,
      dx3Cur: dx3Cur, dx3Rec: dx3Rec,
      total: rows.length + 1,
    };
  }
  function actionInfo(cur, prop) {
    const a = Math.max(0, num(cur));
    const b = Math.max(0, num(prop));
    if (a === b) return { key: "keep", label: "유지", cls: "is-muted" };
    if (a > 0 && b === 0) return { key: "cancel", label: "해지", cls: "is-under" };
    if (a === 0 && b > 0) return { key: "new", label: "신규", cls: "is-new" };
    if (b < a) return { key: "reduce", label: "감액", cls: "is-over" };
    return { key: "increase", label: "증액", cls: "is-ok" };
  }
  function silsonAction(cur, prop) {
    const a = str(cur) || "none";
    const b = str(prop) || a;
    if (a === b) return { key: "keep", label: "유지", cls: "is-muted" };
    if (b === "none") return { key: "cancel", label: "해지", cls: "is-under" };
    if (a === "none") return { key: "new", label: "신규", cls: "is-new" };
    return { key: "change", label: "세대 변경", cls: "is-over" };
  }
  function calcPremiums(c) {
    const cs = (c && c.contracts) || [];
    let before = 0, after = 0, beforeTotal = 0, afterTotal = 0;
    let active = 0, ended = 0, newCnt = 0;
    cs.forEach((k) => {
      const m = num(k.monthlyPremium);
      const yrs = num(k.payYears);
      const plan = normPlan(k.plan);
      const inactive = k.status === "만기" || k.status === "해지" || k.status === "실효";
      if (plan === "신규") {
        newCnt++;
        after += m;
        afterTotal += m * 12 * yrs;
        return;
      }
      if (inactive) { ended++; return; }
      active++;
      before += m;
      beforeTotal += m * 12 * yrs;
      if (plan === "해지") {
        /* 0 */
      } else if (plan === "감액") {
        const pm = k.planPremium === null || k.planPremium === undefined ? m : num(k.planPremium);
        after += pm;
        afterTotal += pm * 12 * yrs;
      } else {
        after += m;
        afterTotal += m * 12 * yrs;
      }
    });
    return {
      before: before, after: after,
      diff: after - before,
      annualDiff: (after - before) * 12,
      beforeTotal: beforeTotal, afterTotal: afterTotal,
      totalDiff: afterTotal - beforeTotal,
      active: active, ended: ended, newCnt: newCnt,
    };
  }
  function checklistTotals(c) {
    const done = (c && c.checklist) || {};
    let total = 0, doneCount = 0;
    const byStage = {};
    ALL_CHK.forEach((stage) => {
      const t = stage.items.length;
      const d = stage.items.filter((it) => done[it.id]).length;
      byStage[stage.id] = { d: d, t: t };
      total += t; doneCount += d;
    });
    return { total: total, done: doneCount, pct: total ? Math.round((doneCount / total) * 100) : 0, byStage: byStage };
  }

  /* ── 요약 멘트 ──────────────────────────────────────── */
  function buildSummary(c, an, prem) {
    const name = (c.name || "고객").trim();
    const g = c.gender === "F" ? "여" : "남";
    const age = ageOf(c.birthYear);
    const lines = [];
    lines.push("[" + name + " 님 보장분석 요약] " + g + (age !== null ? " · 만 " + age + "세" : ""));
    lines.push("• 종합 " + an.score + "점(" + an.grade + ") · 부족 " + an.under.length + " / 적정 " + an.ok.length + " / 과잉 " + an.over.length);
    if (an.under.length) {
      const top = an.under.slice().sort((a, b) => {
        const ga = (num(a.it.rec) - num(a.it.amount));
        const gb = (num(b.it.rec) - num(b.it.amount));
        return gb - ga;
      }).slice(0, 3);
      lines.push("• 부족 특약: " + top.map((r) => {
        const it = r.it;
        return it.name + " " + amtText(it.amount, it.unit) + " (권장 " + amtText(it.rec, it.unit) + ")";
      }).join(", "));
    }
    lines.push("• 3대 진단비 " + amtText(an.dx3Cur, "만원") + " / 권장 " + amtText(an.dx3Rec, "만원") + " · 실손 " + an.silMeta.label);
    if (prem.before !== 0 || prem.after !== 0) {
      let dTxt;
      if (prem.diff === 0) dTxt = "변동 없음";
      else if (prem.diff < 0) dTxt = "월 " + won(-prem.diff) + " 절감";
      else dTxt = "월 " + won(prem.diff) + " 증가";
      lines.push("• 월 보험료 " + won(prem.before) + " → " + won(prem.after) + " (" + dTxt + ")");
    }
    return lines.join("\n");
  }
  function summaryBaseText(c) {
    const an = analyze(c);
    const prem = calcPremiums(c);
    return c.summaryEdited && c.summaryText ? c.summaryText : buildSummary(c, an, prem);
  }
  function summaryFinalText(c) {
    const base = summaryBaseText(c);
    const extra = str(c && c.extraSummary).trim();
    return extra ? base + "\n" + extra : base;
  }

  /* ── 복사·다운로드 ──────────────────────────────────── */
  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    let ok = false;
    try { ta.focus(); ta.select(); ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text, cb) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        navigator.clipboard.writeText(text).then(() => cb(true), () => cb(fallbackCopy(text)));
        return;
      } catch (e) { /* fallthrough */ }
    }
    cb(fallbackCopy(text));
  }
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: (mime || "text/plain") + ";charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 800);
  }
  function csvCell(v) {
    const s = str(v);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  const TPL_CONTRACTS =
    "보험사,상품명,월보험료,납입기간(년),만기,갱신유형,상태,리모델링안,변경후월보험료,메모\n" +
    "샘플손해보험,무배당 샘플종합보험,120000,20,100세,갱신,납입중,감액,90000,예시\n" +
    "샘플생명,샘플 암보험,55000,20,100세,비갱신,납입중,유지,,예시\n";
  const TPL_ITEMS =
    "특약군,특약명,가입금액(만원),단위,권장금액(만원),제안금액(만원)\n" +
    "3대 진단비,암 진단비(일반암),2000,만원,3000,3000\n" +
    "3대 진단비,뇌혈관질환 진단비,1000,만원,2000,2000\n";

  /* ── 표 파싱 (TSV/CSV) ──────────────────────────────── */
  const HEAD_ALIASES = [
    ["planpremium", ["변경후월보험료", "변경후보험료", "감액후월보험료", "감액후보험료", "변경후보험료"]],
    ["monthlypremium", ["월보험료", "월납보험료", "보험료"]],
    ["group", ["특약군", "분류", "구분", "\uB2F4\uBCF4\uAD70"]],
    ["rec", ["권장금액", "권장"]],
    ["proposed", ["제안금액", "제안"]],
    ["amount", ["가입금액", "보장금액", "금액"]],
    ["unit", ["단위"]],
    ["name", ["특약명", "특약", "보장명", "\uB2F4\uBCF4\uBA85", "\uB2F4\uBCF4"]],
    ["product", ["상품명", "상품", "계약명"]],
    ["insurer", ["보험사", "보험회사", "회사"]],
    ["payyears", ["납입기간", "납입년수", "납기"]],
    ["maturity", ["만기나이", "만기시점", "만기"]],
    ["renew", ["갱신유형", "갱신여부", "갱신"]],
    ["status", ["계약상태", "상태"]],
    ["plan", ["리모델링안", "리모델링", "제안구분", "조치"]],
    ["note", ["비고", "메모"]],
  ];
  function headerKey(raw) {
    const h = String(raw === null || raw === undefined ? "" : raw).replace(/\s/g, "").replace(/\(.*?\)/g, "").replace(/\[.*?\]/g, "").toLowerCase();
    if (!h) return null;
    let best = null, bestLen = -1;
    HEAD_ALIASES.forEach((pair) => {
      const key = pair[0];
      pair[1].forEach((alias) => {
        const a = alias.toLowerCase();
        if (h === a && a.length > bestLen) { best = key; bestLen = a.length; }
      });
    });
    if (best) return best;
    HEAD_ALIASES.forEach((pair) => {
      const key = pair[0];
      pair[1].forEach((alias) => {
        const a = alias.toLowerCase();
        if (h.indexOf(a) >= 0 && a.length > bestLen) { best = key; bestLen = a.length; }
      });
    });
    return best;
  }
  function parseCsvLine(line) {
    const out = [];
    let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; } else q = false;
        } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { out.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  function toContractRow(o) {
    const pp = o.planpremium === undefined || o.planpremium === null || o.planpremium === "" ? null : parseMoney(o.planpremium);
    return {
      insurer: str(o.insurer).trim(),
      product: str(o.product).trim(),
      monthlyPremium: parseMoney(o.monthlypremium),
      payYears: parseYears(o.payyears) || 20,
      maturity: str(o.maturity).trim(),
      renew: normRenew(o.renew),
      status: normStatus(o.status),
      plan: normPlan(o.plan),
      planPremium: pp,
      memo: str(o.note).trim(),
    };
  }
  function toItemRow(o) {
    const a = parseMoney(o.amount);
    const pRaw = o.proposed === undefined || o.proposed === null || o.proposed === "" ? null : parseMoney(o.proposed);
    return {
      group: normGroup(o.group),
      name: str(o.name).trim(),
      amount: a,
      unit: str(o.unit).trim() || "만원",
      rec: parseMoney(o.rec),
      proposed: pRaw,
      note: str(o.note).trim(),
    };
  }
  function parseTable(text) {
    const clean = str(text).replace(/\r/g, "").trim();
    if (!clean) return { kind: null, rows: [], message: "붙여넣은 내용이 비어 있어요." };
    const lines = clean.split("\n").map((l) => l.trim()).filter((l) => l.length);
    const isTSV = lines.some((l) => l.indexOf("\t") >= 0);
    const grid = lines.map((l) => (isTSV ? l.split("\t").map((c) => c.trim()) : parseCsvLine(l)));
    const header = grid[0];
    const keys = header.map(headerKey);
    const hasContract = keys.some((k) => k === "insurer" || k === "product" || k === "monthlypremium");
    const hasItem = keys.some((k) => k === "name" || k === "amount" || k === "rec" || k === "proposed" || k === "group");
    let kind = null;
    if (hasContract) kind = "contracts";
    else if (hasItem) kind = "items";
    if (!kind) {
      return { kind: null, rows: [], message: "머리글을 알아보지 못했어요. 첫 줄에 [보험사, 상품명, 월보험료…] 또는 [특약군, 특약명, 가입금액…]을 넣어 주세요." };
    }
    const rows = [];
    for (let i = 1; i < grid.length; i++) {
      const cells = grid[i];
      if (!cells.some((c) => str(c).length)) continue;
      const o = {};
      keys.forEach((k, idx) => { if (k) o[k] = cells[idx] != null ? cells[idx] : ""; });
      if (kind === "contracts") rows.push(toContractRow(o));
      else rows.push(toItemRow(o));
    }
    if (!rows.length) return { kind: kind, rows: [], message: "데이터 행이 없어요. 머리글 아래에 내용을 한 줄 이상 넣어 주세요." };
    return {
      kind: kind, rows: rows,
      message: (kind === "contracts" ? "계약 " : "특약 ") + rows.length + "건을 찾았어요.",
    };
  }
  function parseJsonImport(parsed) {
    if (parsed && Array.isArray(parsed.customers)) {
      return { kind: "backup", backup: parsed, message: "백업 파일 — 고객 " + parsed.customers.length + "명" };
    }
    let list = null, kindHint = "";
    if (Array.isArray(parsed)) list = parsed;
    else if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.contracts) && parsed.contracts.length) { list = parsed.contracts; kindHint = "contracts"; }
      else if (Array.isArray(parsed.items) && parsed.items.length) { list = parsed.items; kindHint = "items"; }
    }
    if (list && list.length) {
      const keys = Object.keys(list[0] || {}).join(",");
      const isContract = kindHint === "contracts" || /insurer|보험사|product|상품명|monthlyPremium|월보험료/i.test(keys);
      if (isContract) {
        const rows = list.map((o) => toContractRow({
          insurer: o.insurer !== undefined ? o.insurer : o["보험사"],
          product: o.product !== undefined ? o.product : o["상품명"],
          monthlypremium: o.monthlyPremium !== undefined ? o.monthlyPremium : o["월보험료"],
          payyears: o.payYears !== undefined ? o.payYears : o["납입기간"],
          maturity: o.maturity !== undefined ? o.maturity : o["만기"],
          renew: o.renew !== undefined ? o.renew : o["갱신유형"],
          status: o.status !== undefined ? o.status : o["상태"],
          plan: o.plan !== undefined ? o.plan : o["리모델링안"],
          planpremium: o.planPremium !== undefined ? o.planPremium : o["변경후월보험료"],
          note: o.memo !== undefined ? o.memo : o["메모"],
        })).filter((r) => r.insurer || r.product);
        return { kind: "contracts", rows: rows, message: "계약 " + rows.length + "건을 찾았어요." };
      }
      const rows = list.map((o) => toItemRow({
        group: o.group !== undefined ? o.group : (o["특약군"] !== undefined ? o["특약군"] : o["\uB2F4\uBCF4\uAD70"]),
        name: o.name !== undefined ? o.name : (o["특약명"] !== undefined ? o["특약명"] : o["\uB2F4\uBCF4\uBA85"]),
        amount: o.amount !== undefined ? o.amount : o["가입금액"],
        unit: o.unit !== undefined ? o.unit : o["단위"],
        rec: o.rec !== undefined ? o.rec : o["권장금액"],
        proposed: o.proposed !== undefined ? o.proposed : o["제안금액"],
        note: o.note !== undefined ? o.note : o["비고"],
      })).filter((r) => r.name);
      return { kind: "items", rows: rows, message: "특약 " + rows.length + "건을 찾았어요." };
    }
    return { kind: null, rows: [], message: "JSON에서 계약·특약 목록을 찾지 못했어요." };
  }

  function applyContractRows(c, rows) {
    let n = 0;
    (rows || []).forEach((r) => {
      if (!r || (!r.insurer && !r.product)) return;
      c.contracts.push(normalizeContract({
        insurer: r.insurer || "보험사 미입력",
        product: r.product || "상품명 미입력",
        monthlyPremium: r.monthlyPremium,
        payYears: r.payYears,
        maturity: r.maturity,
        renew: r.renew,
        status: r.status,
        plan: r.plan,
        planPremium: r.planPremium,
        memo: r.memo,
      }));
      n++;
    });
    touch(c); save();
    return n;
  }
  function applyItemRows(c, rows) {
    let n = 0;
    (rows || []).forEach((r) => {
      if (!r || !r.name) return;
      const nm = normName(r.name);
      let it = c.items.filter((x) => normName(x.name) === nm)[0];
      if (it) {
        if (r.amount !== undefined && r.amount !== null && r.amount !== "") {
          const old = num(it.amount);
          it.amount = num(r.amount);
          if (num(it.proposed) === old) it.proposed = it.amount;
        }
        if (r.rec) it.rec = num(r.rec);
        if (r.proposed !== null && r.proposed !== undefined) it.proposed = num(r.proposed);
        if (r.unit) it.unit = r.unit;
        if (r.note) it.note = r.note;
      } else {
        const a = num(r.amount);
        c.items.push(normalizeItem({
          id: uid("i"),
          key: "x_" + uid("i"),
          group: r.group || "custom",
          name: r.name,
          unit: r.unit || "만원",
          amount: a,
          rec: num(r.rec),
          proposed: r.proposed !== null && r.proposed !== undefined ? num(r.proposed) : a,
          note: r.note || "",
        }));
      }
      n++;
    });
    touch(c); save();
    return n;
  }
  function applyParsed(c, parsed) {
    if (!c || !parsed) return;
    if (parsed.kind === "contracts") {
      const n = applyContractRows(c, parsed.rows);
      st.msg = "계약 " + n + "건을 반영했어요.";
    } else if (parsed.kind === "items") {
      const n = applyItemRows(c, parsed.rows);
      st.msg = "특약 " + n + "건을 반영했어요.";
    }
  }
  function restoreBackup(backup) {
    if (!backup || !Array.isArray(backup.customers)) return;
    const customers = backup.customers.map(normalizeCustomer);
    store = {
      version: 1,
      activeId: backup.activeId && customers.some((c) => c.id === backup.activeId) ? backup.activeId : (customers[0] ? customers[0].id : null),
      customers: customers,
    };
    save();
    st.reportPreview = false;
    st.editContract = null;
    st.upload = null;
    st.msg = "백업을 복원했어요 — 고객 " + customers.length + "명.";
  }

  /* ── 프리셋 적용 ────────────────────────────────────── */
  function applyPreset(c, band) {
    const recs = (AGE_BANDS[band] || AGE_BANDS["40"]).rec;
    PRESET_KEYS.forEach((key) => {
      const b = PRESET_BASE[key];
      let it = c.items.filter((x) => x.key === key)[0];
      if (!it) {
        it = normalizeItem({ id: uid("i"), key: key, group: b.group, name: b.name, unit: b.unit, amount: 0, rec: recs[key] != null ? recs[key] : b.rec, proposed: 0 });
        c.items.push(it);
      } else {
        it.rec = recs[key] != null ? recs[key] : b.rec;
        if (!it.name) it.name = b.name;
        if (!it.unit) it.unit = b.unit;
      }
    });
    touch(c); save();
    st.msg = (AGE_BANDS[band] || AGE_BANDS["40"]).label + " 권장 기준 프리셋을 적용했어요.";
  }

  /* =========================================================
     v2 · 증권 캡처·PDF 자동 읽기 (브라우저 내부 전용)
     - parsePolicyText(text): 한국 보험증권·가입내역서 텍스트에서 보험사·보험료·
       납입기간·만기·실손 세대·핵심 특약 금액·인적사항을 추출한다.
     - PDF.js(텍스트 레이어 → 스캔 페이지는 canvas → OCR)·Tesseract.js(kor+eng)
       라이브러리는 필요할 때만 CDN 에서 동적으로 불러오고, 파일 내용은 어디로도 보내지 않는다.
     ========================================================= */

  /* ── 한국어 금액 표기 파서 ──────────────────────────── */
  function parseWonText(s) {
    const t = String(s || "").replace(/[\s,]/g, "");
    let total = 0, matched = false, m;
    const re = /(\d+(?:\.\d+)?)(억|천만|만|천)/g;
    while ((m = re.exec(t))) {
      const n = Number(m[1]);
      const u = m[2];
      if (u === "억") total += n * 100000000;
      else if (u === "천만") total += n * 10000000;
      else if (u === "만") total += n * 10000;
      else if (u === "천") total += n * 1000;
      matched = true;
    }
    if (matched) return Math.round(total);
    const p = t.match(/(\d+(?:\.\d+)?)/);
    if (p) return Math.round(Number(p[1]));
    return 0;
  }
  const MONEY_UNIT_RE = /(\d[\d,]*(?:\.\d+)?\s*(?:억|천\s*만|만|천)(?:\s*\d[\d,]*(?:\.\d+)?\s*(?:천\s*만|만|천))?\s*원?)/;
  const MONEY_WON_RE = /(\d[\d,]{2,})\s*원/;
  const MONEY_NUM_RE = /(\d[\d,]{3,})/;
  function findMoney(s) {
    const t = String(s || "");
    let m = t.match(MONEY_UNIT_RE);
    if (m) {
      const w = parseWonText(m[1]);
      if (w > 0) return { won: w, token: m[1].trim(), index: m.index };
    }
    m = t.match(MONEY_WON_RE);
    if (m) {
      const w = parseWonText(m[1]);
      if (w > 0) return { won: w, token: m[0].trim(), index: m.index };
    }
    m = t.match(MONEY_NUM_RE);
    if (m) {
      const w = Number(m[1].replace(/,/g, ""));
      if (isFinite(w) && w > 0) return { won: w, token: m[1], index: m.index };
    }
    return null;
  }
  function toManwon(won) {
    return Math.round((Number(won) / 10000) * 10) / 10;
  }

  /* ── 보험사 인식 (약칭·OCR 띄어쓰기 허용) ────────────── */
  const OCR_INSURERS = [
    { name: "삼성생명", keys: ["삼성생명"] },
    { name: "삼성화재", keys: ["삼성화재", "삼성손해보험", "삼성손보"] },
    { name: "한화생명", keys: ["한화생명"] },
    { name: "한화손해보험", keys: ["한화손해보험", "한화손보", "한화화재"] },
    { name: "교보생명", keys: ["교보생명"] },
    { name: "현대해상", keys: ["현대해상"] },
    { name: "DB손해보험", keys: ["db손해보험", "db손보"] },
    { name: "DB생명", keys: ["db생명"] },
    { name: "KB손해보험", keys: ["kb손해보험", "kb손보"] },
    { name: "KB라이프", keys: ["kb라이프", "kb생명"] },
    { name: "메리츠화재", keys: ["메리츠화재", "메리츠손해보험", "메리츠"] },
    { name: "흥국생명", keys: ["흥국생명"] },
    { name: "흥국화재", keys: ["흥국화재", "흥국손해보험"] },
    { name: "동양생명", keys: ["동양생명"] },
    { name: "신한라이프", keys: ["신한라이프", "신한생명"] },
    { name: "NH농협생명", keys: ["nh농협생명", "농협생명"] },
    { name: "NH농협손해보험", keys: ["nh농협손해보험", "농협손해보험", "nh농협손보", "농협손보"] },
    { name: "IBK연금보험", keys: ["ibk연금보험", "ibk연금"] },
    { name: "KDB생명", keys: ["kdb생명"] },
    { name: "ABL생명", keys: ["abl생명"] },
    { name: "라이나생명", keys: ["라이나생명"] },
    { name: "라이나손해보험", keys: ["라이나손해보험", "라이나손보"] },
    { name: "롯데손해보험", keys: ["롯데손해보험", "롯데손보"] },
    { name: "하나생명", keys: ["하나생명"] },
    { name: "하나손해보험", keys: ["하나손해보험", "하나손보"] },
    { name: "푸본현대생명", keys: ["푸본현대생명", "푸르덴셜생명"] },
    { name: "미래에셋생명", keys: ["미래에셋생명"] },
    { name: "AIA생명", keys: ["aia생명"] },
    { name: "처브라이프", keys: ["처브라이프", "처브생명"] },
    { name: "에이스손해보험", keys: ["에이스손해보험", "에이스손보", "ace손해보험", "ace손보"] },
  ];
  const LOOSE_RE_CACHE = {};
  function looseRe(word) {
    const key = "l:" + word;
    if (!LOOSE_RE_CACHE[key]) {
      const src = String(word).split("").map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
      LOOSE_RE_CACHE[key] = new RegExp(src, "gi");
    }
    const re = LOOSE_RE_CACHE[key];
    re.lastIndex = 0;
    return re;
  }
  function findInsurerHits(text) {
    const hits = [];
    OCR_INSURERS.forEach((ins) => {
      ins.keys.forEach((k) => {
        const re = looseRe(k);
        let m;
        while ((m = re.exec(text))) {
          hits.push({ name: ins.name, index: m.index, end: m.index + m[0].length });
          if (m.index === re.lastIndex) re.lastIndex++;
        }
      });
    });
    hits.sort((a, b) => a.index - b.index || (b.end - b.index) - (a.end - a.index));
    const out = [];
    hits.forEach((h) => {
      if (out.some((o) => h.index < o.end && h.end > o.index)) return;
      out.push(h);
    });
    return out;
  }

  /* ── 핵심 특약 추출 ─────────────────────────────────── */
  const OCR_COVERS = [
    { key: "cancer", re: /(일반\s*암|암\s*진단\s*비?|암\s*진단|암\s*보장)/g },
    { key: "minorcancer", re: /(유사\s*암|소액\s*암|갑상선\s*암|기타\s*피부\s*암|제자리\s*암)/g },
    { key: "brain", re: /(뇌\s*혈관|뇌\s*졸중|뇌\s*출혈|뇌\s*진단)/g },
    { key: "heart", re: /(허혈성\s*심장|급성\s*심근\s*경색|심\s*근\s*경색|심\s*혈관|심장\s*진단|심장\s*질환)/g },
    { key: "surgery", re: /(수술\s*비|질병\s*수술|상해\s*수술|종\s*수술)/g },
    { key: "hospital", re: /(입원\s*일\s*당|입원\s*일당|입원\s*급여|1\s*일\s*입원)/g },
    { key: "death", re: /(일반\s*사망|상해\s*사망|사망\s*보험금|사망\s*보장)/g },
    { key: "disability", re: /(후유\s*장해)/g },
    { key: "liability", re: /(일상\s*생활\s*배상|가족\s*일상\s*생활|배상\s*책임)/g },
    { key: "driver", re: /(운전자\s*보장|운전자\s*보험|교통사고\s*처리\s*지원금|운전자\s*벌금|변호사\s*선임\s*비용)/g },
    { key: "dental", re: /(치아\s*보장|치아\s*보험|보철|보존|크라운|임플란트)/g },
    { key: "dementia", re: /(치매\s*진단|치매\s*보장|중증\s*치매|경증\s*치매|치\s*매)/g },
    { key: "caregiving", re: /(간\s*병\s*인?\s*지원|간병\s*일당|간\s*병\s*비|간\s*병\s*인)/g },
  ];
  function lineHasCoverHit(line) {
    for (let i = 0; i < OCR_COVERS.length; i++) {
      const re = OCR_COVERS[i].re;
      re.lastIndex = 0;
      const hit = re.test(line);
      re.lastIndex = 0;
      if (hit) return true;
    }
    return false;
  }
  function extractCovers(text) {
    const found = {};
    const lines = String(text || "").split(/\n/).map((l) => l.replace(/[ \t]+/g, " ").trim());
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (!line) continue;
      const isPremLine = /보\s*험\s*료|월\s*납|납\s*입\s*금/.test(line);
      const looksCover = /진단|수술|입원|사망|후유|장해|배상|치아|간병|치매|보장\s*금액|가입\s*금액|특약|\uB2F4\uBCF4/.test(line);
      if (isPremLine && !looksCover) continue;
      const hits = [];
      OCR_COVERS.forEach((def) => {
        def.re.lastIndex = 0;
        let m;
        while ((m = def.re.exec(line))) {
          hits.push({ key: def.key, index: m.index, len: Math.max(1, m[0].length) });
          if (m.index === def.re.lastIndex) def.re.lastIndex++;
        }
        def.re.lastIndex = 0;
      });
      if (!hits.length) continue;
      hits.sort((a, b) => a.index - b.index || b.len - a.len);
      const picked = [];
      let end = -1;
      hits.forEach((h) => {
        if (h.index >= end) { picked.push(h); end = h.index + h.len; }
      });
      for (let i = 0; i < picked.length; i++) {
        const h = picked[i];
        const from = h.index + h.len;
        const to = i + 1 < picked.length ? picked[i + 1].index : line.length;
        let fm = findMoney(line.slice(from, to));
        let ev = line;
        if (!fm) {
          const nx = lines[li + 1] || "";
          if (nx && !/보\s*험\s*료|환\s*급\s*금/.test(nx) && !lineHasCoverHit(nx)) {
            fm = findMoney(nx.slice(0, 40));
            if (fm) ev = line + " / " + nx;
          }
        }
        if (!fm || fm.won < 10000) continue;
        const mw = toManwon(fm.won);
        if (!(mw > 0)) continue;
        if (!found[h.key]) found[h.key] = { amount: mw, count: 0, evidence: ev, token: fm.token };
        found[h.key].count++;
        if (mw > found[h.key].amount) { found[h.key].amount = mw; found[h.key].evidence = ev; found[h.key].token = fm.token; }
      }
    }
    return found;
  }

  /* ── 월 보험료·납입기간·만기·갱신·실손 세대·인적사항 ── */
  function extractPremium(text) {
    const lines = String(text || "").split(/\n/);
    const out = [];
    let pos = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/[ \t]+/g, " ").trim();
      const linePos = pos;
      pos += lines[i].length + 1;
      if (!/보\s*험\s*료|납\s*입\s*액|불\s*입|월\s*납|월\s*부담/.test(line)) continue;
      if (/환\s*급\s*금|해\s*지\s*환\s*급|만기\s*환급|적립\s*보험료|보장\s*보험료/.test(line) && !/월\s*보험료|합\s*계\s*보험료|납\s*입\s*보험료|총\s*보험료/.test(line)) continue;
      const labelM = line.match(/보\s*험\s*료|납\s*입\s*액|불\s*입|월\s*납|월\s*부담/);
      const from = labelM ? labelM.index : 0;
      let fm = findMoney(line.slice(from));
      if (!fm && lines[i + 1] && !lineHasCoverHit(lines[i + 1])) fm = findMoney(lines[i + 1].slice(0, 40));
      if (fm && fm.won >= 1000) out.push({ won: fm.won, pos: linePos, line: line, token: fm.token });
    }
    return out;
  }
  function extractPayLabel(text) {
    const t = String(text || "");
    if (/일\s*시\s*납/.test(t)) return "일시납";
    if (/전\s*기\s*납/.test(t)) return "전기납";
    return "";
  }
  function extractPayYears(text, birthYear) {
    const flat = String(text || "").replace(/\s+/g, " ");
    let m = flat.match(/납\s*입\s*기\s*간\s*[:：]?\s*(\d{1,2})\s*년/);
    if (m) return Number(m[1]);
    m = flat.match(/납\s*기\s*(?:기\s*간)?\s*[:：]?\s*(\d{1,2})\s*년/);
    if (m) return Number(m[1]);
    m = flat.match(/납\s*입\s*[:：]?\s*(\d{1,2})\s*년/);
    if (m) return Number(m[1]);
    m = flat.match(/월\s*납\s*(\d{1,2})\s*년/);
    if (m) return Number(m[1]);
    m = flat.match(/(\d{1,2})\s*년\s*납/);
    if (m) return Number(m[1]);
    m = flat.match(/(\d{1,2})\s*년\s*\/\s*(?:\d{2,3}\s*세|종\s*신)/);
    if (m) return Number(m[1]);
    m = flat.match(/(\d{1,3})\s*회\s*납/);
    if (m) return Math.max(1, Math.round(Number(m[1]) / 12));
    m = flat.match(/(\d{2,3})\s*세\s*납/);
    if (m) {
      const target = Number(m[1]);
      const by = num(birthYear);
      if (by >= 1920 && by <= 2020) {
        const yrs = target - (new Date().getFullYear() - by);
        if (yrs > 0) return yrs;
      }
      return 0;
    }
    if (/전\s*기\s*납/.test(flat)) {
      const mat = extractMaturity(flat);
      const mm = mat.match(/^(\d{2,3})세$/);
      if (mm) {
        const by = num(birthYear);
        if (by >= 1920 && by <= 2020) {
          const yrs = Number(mm[1]) - (new Date().getFullYear() - by);
          if (yrs > 0) return yrs;
        }
      }
      const ny = mat.match(/^(\d{1,2})년$/);
      if (ny) return Number(ny[1]);
      return 0;
    }
    if (/일\s*시\s*납/.test(flat)) return 0;
    return 0;
  }
  function extractMaturity(text) {
    const t = String(text || "").replace(/\s+/g, " ");
    let m;
    /* 1) 명시적 라벨 (만기·만기일·보험기간·보장기간·만기나이) 근처 값 */
    m = t.match(/(?:만\s*기\s*(?:일|나\s*이|연\s*령)?|보\s*험\s*기\s*간|보\s*장\s*기\s*간)\s*[:：]?\s*(\d{2,3})\s*세/);
    if (m) return Number(m[1]) + "세";
    m = t.match(/(?:만\s*기\s*(?:일|나\s*이|연\s*령)?|보\s*험\s*기\s*간|보\s*장\s*기\s*간)\s*[:：]?\s*(종\s*신)/);
    if (m) return "종신";
    m = t.match(/(?:만\s*기\s*(?:일|나\s*이|연\s*령)?|보\s*험\s*기\s*간|보\s*장\s*기\s*간)\s*[:：]?\s*(\d{1,2})\s*년(?!\s*(?:납|갱\s*신))/);
    if (m) return Number(m[1]) + "년";
    m = t.match(/(?:만\s*기\s*일?)\s*[:：]?\s*((?:19|20)\d{2}\s*[-.\/]\s*\d{1,2}\s*[-.\/]\s*\d{1,2})/);
    if (m) return m[1].replace(/\s+/g, "");
    /* 2) 슬래시 표기: 20년/100세 → 뒤 값(100세), 20년/종신 → 종신 */
    m = t.match(/(?:^|[^\d])(\d{1,2})\s*년\s*\/\s*(\d{2,3})\s*세/);
    if (m) return Number(m[2]) + "세";
    m = t.match(/(?:^|[^\d])(\d{1,2})\s*년\s*\/\s*(종\s*신)/);
    if (m) return "종신";
    /* 3) ~세만기 / ~년만기 표기 */
    m = t.match(/(\d{2,3})\s*세\s*만\s*기/);
    if (m) return Number(m[1]) + "세";
    m = t.match(/(\d{1,2})\s*년\s*만\s*기/);
    if (m) return Number(m[1]) + "년";
    m = t.match(/만\s*기\s*[:：]?\s*(\d{2,3})\s*세/);
    if (m) return Number(m[1]) + "세";
    m = t.match(/만\s*기\s*[:：]?\s*(\d{1,2})\s*년(?!\s*(?:납|갱\s*신))/);
    if (m) return Number(m[1]) + "년";
    /* 4) 최후: 종신 */
    if (/종\s*신/.test(t)) return "종신";
    return "";
  }
  function extractRenew(text) {
    const t = String(text || "");
    if (/비\s*갱\s*신/.test(t)) return "비갱신";
    if (/갱\s*신/.test(t)) return "갱신";
    return "비갱신";
  }
  function extractSilson(text) {
    const t = String(text || "");
    const m = t.match(/([1-5])\s*세\s*대/);
    if (m) return { detected: true, silson: m[1] };
    const flat = t.replace(/\s+/g, "");
    if (/비급여.{0,8}50\s*%/.test(flat)) return { detected: true, silson: "5" };
    if (/비급여.{0,8}30\s*%/.test(flat)) return { detected: true, silson: "4" };
    if (/실\s*손/.test(t)) return { detected: true, silson: "" };
    return { detected: false, silson: "" };
  }
  function extractProfile(text) {
    const t = String(text || "");
    const out = { name: "", birthYear: 0, gender: "" };
    let m;
    /* 1) 주민번호 (마스킹 포함: 801216-1******) */
    m = t.match(/(?:^|[^0-9])(\d{2})(\d{2})(\d{2})\s*[-–]\s*([1-8])(?:[\d*]{0,6})/);
    if (m) {
      const yy = Number(m[1]);
      out.birthYear = (yy <= 20 ? 2000 : 1900) + yy;
      out.gender = (Number(m[4]) % 2 === 0) ? "F" : "M";
    }
    /* 2) 생년월일/출생일 라벨 + 날짜 (YYYY.MM.DD, YYYY-MM-DD, YYYY/MM/DD, YYYY년 MM월 DD일) */
    if (!out.birthYear) {
      m = t.match(/(?:생\s*년\s*월\s*일|출\s*생\s*(?:년\s*월\s*일|일\s*자|일)|생\s*일)\s*[:：]?\s*((?:19|20)\d{2})\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}/);
      if (m) out.birthYear = Number(m[1]);
    }
    if (!out.birthYear) {
      m = t.match(/(?:생\s*년\s*월\s*일|출\s*생\s*(?:년\s*월\s*일|일\s*자|일)|생\s*일)\s*[:：]?\s*(\d{2})\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}/);
      if (m) { const yy = Number(m[1]); out.birthYear = (yy <= 20 ? 2000 : 1900) + yy; }
    }
    /* 3) 출생연도/출생년도/생년 라벨, 19XX년생 */
    if (!out.birthYear) {
      m = t.match(/(?:출\s*생\s*(?:연\s*도|년\s*도|연)|생\s*년)\s*[:：]?\s*((?:19|20)\d{2})/);
      if (m) out.birthYear = Number(m[1]);
    }
    if (!out.birthYear) {
      m = t.match(/(19\d{2}|20\d{2})\s*년\s*생/);
      if (m) out.birthYear = Number(m[1]);
    }
    /* 4) 라벨 없는 날짜라도 생년 범위(1920~2015)면 후보로 */
    if (!out.birthYear) {
      const dm = t.match(/(?:^|[^0-9])((?:19|20)\d{2})\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}/);
      if (dm) {
        const y = Number(dm[1]);
        if (y >= 1920 && y <= 2015) out.birthYear = y;
      }
    }
    /* 5) 성별: 라벨, 괄호(남)/(여), 남성/여성, M/F */
    if (!out.gender) {
      const gm = t.match(/성\s*별\s*[:：]?\s*(남\s*성|여\s*성|남\s*자|여\s*자|남|여|[mf])/i);
      if (gm) { const g = gm[1].replace(/\s/g, ""); out.gender = /여|f/i.test(g) ? "F" : "M"; }
    }
    if (!out.gender) {
      const pm = t.match(/[\(（\[]\s*(남\s*성|여\s*성|남\s*자|여\s*자|남|여)\s*(?:[,，/·\s][^\)）\]]*)?[\)）\]]/);
      if (pm) out.gender = /여/.test(pm[1]) ? "F" : "M";
    }
    if (!out.gender) {
      const sm = t.match(/(?:^|[\s/·,|])(남\s*성|여\s*성)(?=[\s/·,|]|$)/);
      if (sm) out.gender = /여/.test(sm[1]) ? "F" : "M";
    }
    /* 6) 이름: 피보험자 > 대상자 > 성명/이름/고객명 > 계약자 > 가입자 */
    const nameLabels = ["피\\s*보\\s*험\\s*자", "대\\s*상\\s*자", "성\\s*명", "이\\s*름", "고\\s*객\\s*명", "계\\s*약\\s*자", "가\\s*입\\s*자"];
    for (let i = 0; i < nameLabels.length && !out.name; i++) {
      const re = new RegExp("(?:" + nameLabels[i] + ")\\s*(?:성\\s*명)?\\s*[:：]?\\s*([가-힣]{2,5})");
      const nm = t.match(re);
      if (!nm) continue;
      let cand = nm[1].replace(/님$/, "");
      if (!cand || /(보험|증권|계약|가입|회사|성명|본인|나이|성별|생년|주민|연락|전화|주소|만기|상품|보험료|없음|미입력|이름|고객|대상|피보험|계약자|가입자)/.test(cand)) continue;
      out.name = cand;
    }
    return out;
  }
  function cleanProduct(s) {
    let t = String(s || "").replace(/\s+/g, " ").trim();
    t = t.replace(/^[:\-·•\s]+/, "");
    t = t.replace(/(보험증권|가입내역서|증권\s*번호|계약\s*번호|증권\s*no).*$/i, "").trim();
    return cleanProductName(t).slice(0, 60);
  }
  function guessProduct(windowText, insurerName) {
    const labeled = String(windowText || "").match(/(?:상품명|상품|계약명|보험종목)\s*[:：]?\s*([^\n]{2,60})/);
    if (labeled) {
      const p = cleanProductName(labeled[1], insurerName);
      if (p) return p.slice(0, 60);
    }
    const lines = String(windowText || "").split(/\n/).map((l) => l.replace(/[ \t]+/g, " ").trim());
    if (lines.length) {
      let rest = lines[0];
      if (insurerName) rest = rest.replace(looseRe(insurerName), " ");
      rest = rest.replace(/^[:\-·•\s]+/, "").replace(/\s+/g, " ").trim();
      if (rest.length >= 3 && !/(주식회사|고객센터|대표|증권|내역서|가입\s*설계|상담|전화|주소|계약자|피보험자|대상자|성명|생년|성별|주민)/.test(rest)) {
        const cp = cleanProductName(rest, insurerName);
        if (cp) return cp.slice(0, 60);
      }
    }
    for (let i = 1; i < Math.min(lines.length, 8); i++) {
      const l = lines[i];
      if (l.length < 4 || l.length > 60) continue;
      if (/(진단|수술|입원|사망|장해|배상|보철|보존|크라운|간병|치매|보험금|지원금|벌금|특약|\uB2F4\uBCF4|가입\s*금액|납입|만기|보험료|계약자|피보험자|생년|전화|주소|증권|안내|고객)/.test(l)) continue;
      if (/\d[\d,]*\s*(?:만|억|천|원)/.test(l)) continue;
      if (/(무배당|보험상품|보험|플랜|다이렉트|실손|종합|간편|특약)/.test(l)) {
        const cp = cleanProductName(l, insurerName);
        if (cp) return cp.slice(0, 60);
      }
    }
    return "";
  }

  /* ── 증권 텍스트 → 구조화 결과 ──────────────────────── */
  function parsePolicyText(text) {
    const rawText = String(text === null || text === undefined ? "" : text);
    const clean = rawText.replace(/\r/g, "").replace(/[\u00A0\u2007\u202F]/g, " ")
      .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, "-")
      .split(/\n/).map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n");
    const insurerHits = findInsurerHits(clean);
    const uniq = [];
    insurerHits.forEach((h) => { if (!uniq.some((u) => u.name === h.name)) uniq.push(h); });

    const profile = extractProfile(clean);
    const docPay = extractPayYears(clean, profile.birthYear);
    const docPayLabel = extractPayLabel(clean);
    const docMat = extractMaturity(clean);
    const docRenew = extractRenew(clean);
    const premCands = extractPremium(clean);
    const totalCand = premCands.filter((c) => /합\s*계|총\s*보험료|보험료\s*합\s*계|월\s*합\s*계|전체\s*보험료|합계\s*보험료/.test(c.line))[0] || null;

    const contracts = [];
    uniq.forEach((u, idx) => {
      const nextIdx = idx + 1 < uniq.length ? uniq[idx + 1].index : clean.length;
      const win = clean.slice(u.index, Math.min(nextIdx, u.index + 900));
      const pc = extractPremium(win);
      const winPay = extractPayYears(win, profile.birthYear);
      const winPayLabel = extractPayLabel(win);
      contracts.push({
        insurer: u.name,
        product: guessProduct(win, u.name),
        monthlyPremium: pc.length ? pc[0].won : 0,
        payYears: winPay || docPay || 0,
        payLabel: winPayLabel || (winPay ? "" : docPayLabel),
        maturity: extractMaturity(win) || docMat || "",
        renew: extractRenew(win) || docRenew || "비갱신",
      });
    });

    let docMonthly = totalCand ? totalCand.won : 0;
    const sumContract = contracts.reduce((s, k) => s + num(k.monthlyPremium), 0);
    if (contracts.length === 1 && !contracts[0].monthlyPremium) {
      contracts[0].monthlyPremium = docMonthly || (premCands[0] ? premCands[0].won : 0);
    }
    if (contracts.length > 1 && !sumContract && docMonthly) {
      const withProduct = contracts.filter((k) => k.product)[0];
      const one = {
        insurer: uniq.map((u) => u.name).join(" / "),
        product: withProduct ? withProduct.product : "",
        monthlyPremium: docMonthly,
        payYears: docPay || contracts[0].payYears || 0,
        payLabel: docPayLabel || "",
        maturity: docMat || contracts[0].maturity || "",
        renew: docRenew || "비갱신",
      };
      contracts.length = 0;
      contracts.push(one);
    }
    if (!contracts.length && (docMonthly || premCands.length)) {
      contracts.push({
        insurer: "보험사 미인식",
        product: guessProduct(clean, ""),
        monthlyPremium: docMonthly || premCands[0].won,
        payYears: docPay || 0,
        payLabel: docPayLabel || "",
        maturity: docMat || "",
        renew: docRenew || "비갱신",
      });
    }
    if (!docMonthly) {
      const sumNow = contracts.reduce((s, k) => s + num(k.monthlyPremium), 0);
      docMonthly = sumNow || (premCands[0] ? premCands[0].won : 0);
    }

    const covers = extractCovers(clean);
    const items = [];
    PRESET_KEYS.forEach((key) => {
      const f = covers[key];
      if (!f) return;
      const base = PRESET_BASE[key];
      items.push({ key: key, name: base.name, group: base.group, unit: base.unit, amount: f.amount });
    });

    const sil = extractSilson(clean);

    const notes = [];
    Object.keys(covers).forEach((k) => {
      if (covers[k].count > 1) {
        const nm = (PRESET_BASE[k] && PRESET_BASE[k].name) || k;
        notes.push(nm + ": 금액이 " + covers[k].count + "곳에 보여 가장 큰 금액을 넣었어요 — 합계라면 미리보기에서 고쳐 주세요.");
      }
    });
    if (sil.detected && !sil.silson) notes.push("실손의료비가 감지됐지만 세대(1~5세대)를 찾지 못했어요 — 미리보기에서 골라 주세요.");
    if (!uniq.length) notes.push("보험사 이름을 찾지 못했어요 — 미리보기에서 확인해 주세요.");

    const parts = [];
    if (uniq.length) parts.push(uniq.map((u) => u.name).join(" / "));
    if (docMonthly) parts.push("월 " + won(docMonthly));
    if (docPay) parts.push(docPay + "년납");
    if (docMat) parts.push(docMat + "만기");
    if (sil.silson) parts.push(sil.silson + "세대 실손");
    if (items.length) parts.push("특약 " + items.length + "건");
    const summary = parts.length ? parts.join(" · ") : "읽은 내용이 적어요 — 원문을 확인하거나 직접 붙여넣어 주세요.";

    const ok = !!(uniq.length || docMonthly || items.length || sil.silson || profile.birthYear);
    return {
      ok: ok,
      insurer: uniq.length ? uniq[0].name : "",
      insurers: uniq.map((u) => u.name),
      product: contracts.length ? contracts[0].product : "",
      monthlyPremium: docMonthly,
      payYears: docPay || 0,
      payLabel: docPayLabel || "",
      maturity: docMat || "",
      renew: docRenew || "비갱신",
      silsonDetected: !!sil.detected,
      silson: sil.silson || "",
      items: items,
      profile: profile,
      contracts: contracts,
      summary: summary,
      notes: notes,
    };
  }

  /* ── 브라우저 내부 OCR·PDF 파이프라인 (전송 없음) ────── */
  let ocrWorker = null;
  let ocrJob = 0;
  const TESS_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  const PDFJS_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
  const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
  function loadExternalScript(url) {
    return new Promise((resolve, reject) => {
      const found = $$('script[data-cov-lib="' + url + '"]')[0];
      if (found) {
        if (found.dataset.loaded === "1") return resolve();
        found.addEventListener("load", () => resolve(), { once: true });
        found.addEventListener("error", () => reject(new Error("외부 라이브러리를 불러오지 못했어요")), { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = url;
      s.async = true;
      s.dataset.covLib = url;
      s.onload = () => { s.dataset.loaded = "1"; resolve(); };
      s.onerror = () => { try { s.remove(); } catch (e) {} reject(new Error("외부 라이브러리를 불러오지 못했어요 — 인터넷 연결을 확인해 주세요.")); };
      document.head.appendChild(s);
    });
  }
  async function getTesseractLib() {
    if (window.Tesseract) return window.Tesseract;
    await loadExternalScript(TESS_URL);
    if (!window.Tesseract) throw new Error("OCR 엔진(Tesseract.js)을 불러오지 못했어요.");
    return window.Tesseract;
  }
  async function getPdfJsLib() {
    if (!window.pdfjsLib) await loadExternalScript(PDFJS_URL);
    const lib = window.pdfjsLib;
    if (!lib) throw new Error("PDF 엔진(PDF.js)을 불러오지 못했어요.");
    try { if (lib.GlobalWorkerOptions) lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL; } catch (e) { /* ignore */ }
    return lib;
  }
  function ocrSetStatus(status, pct) {
    const o = st.ocr;
    if (status) o.status = status;
    if (typeof pct === "number") o.pct = Math.max(0, Math.min(100, pct));
    const t = document.getElementById("covOcrStatus");
    if (t) t.textContent = o.status;
    const b = document.getElementById("covOcrBar");
    if (b) b.style.width = o.pct + "%";
  }
  function handleTessLog(m) {
    if (!m || !st.ocr.busy) return;
    const s = String(m.status || "");
    const p = typeof m.progress === "number" ? m.progress : 0;
    if (s.indexOf("recognizing") >= 0) {
      ocrSetStatus((st.ocr.current ? st.ocr.current + " — " : "") + "이미지 읽는 중 " + Math.round(p * 100) + "%", 30 + p * 65);
    } else if (s.indexOf("language") >= 0 || s.indexOf("traineddata") >= 0) {
      ocrSetStatus("한국어 언어팩 불러오는 중… " + Math.round(p * 100) + "% (첫 실행만 몇 초 걸려요)", 8 + p * 18);
    } else if (s.indexOf("core") >= 0 || s.indexOf("tesseract") >= 0 || s.indexOf("initializing") >= 0) {
      ocrSetStatus("인식 엔진 준비 중…", Math.max(st.ocr.pct, 4 + p * 10));
    }
  }
  async function getOcrWorker() {
    if (ocrWorker) return ocrWorker;
    ocrSetStatus("인식 엔진 불러오는 중…", 4);
    const T = await getTesseractLib();
    ocrSetStatus("한국어 언어팩 준비 중… (첫 실행은 몇 초 걸려요)", 10);
    const worker = await T.createWorker("kor+eng", 1, { logger: handleTessLog });
    ocrWorker = worker;
    return worker;
  }
  async function ocrSource(source, label) {
    const worker = await getOcrWorker();
    st.ocr.current = label || "";
    ocrSetStatus((label ? label + " — " : "") + "이미지 읽는 중…", 35);
    const res = await worker.recognize(source);
    return (res && res.data && typeof res.data.text === "string") ? res.data.text : "";
  }
  async function pdfToText(file, idxLabel) {
    const lib = await getPdfJsLib();
    const buf = await file.arrayBuffer();
    const pdf = await lib.getDocument({ data: buf }).promise;
    const maxPages = Math.min(pdf.numPages, 5);
    let out = "";
    let ocrPages = 0;
    for (let i = 1; i <= maxPages; i++) {
      ocrSetStatus((idxLabel ? idxLabel + " · " : "") + i + "/" + maxPages + "페이지 확인 중…", 15 + Math.round((i / maxPages) * 15));
      const page = await pdf.getPage(i);
      let pageText = "";
      try {
        const tc = await page.getTextContent();
        const items = (tc && tc.items) || [];
        let lastY = null;
        items.forEach((it) => {
          if (!it || typeof it.str !== "string") return;
          if (lastY !== null && it.transform && Math.abs(it.transform[5] - lastY) > 2.5) pageText += "\n";
          pageText += it.str;
          pageText += it.hasEOL ? "\n" : " ";
          if (it.transform) lastY = it.transform[5];
        });
      } catch (e) { pageText = ""; }
      pageText = pageText.replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      const compactLen = pageText.replace(/\s/g, "").length;
      if (compactLen >= 30) {
        out += pageText + "\n\n";
      } else {
        ocrPages++;
        ocrSetStatus((idxLabel ? idxLabel + " · " : "") + "스캔 " + i + "페이지 이미지로 변환 중…", 30);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport: viewport }).promise;
        const t = await ocrSource(canvas, (idxLabel ? idxLabel + " " : "") + "PDF " + i + "페이지");
        out += t + "\n\n";
        try { canvas.width = 0; canvas.height = 0; } catch (e) { /* ignore */ }
      }
    }
    if (pdf.numPages > maxPages) out += "\n※ 전체 " + pdf.numPages + "페이지 중 앞 " + maxPages + "페이지만 읽었어요.\n";
    return { text: out, pages: pdf.numPages, ocrPages: ocrPages };
  }
  function isJsonFile(f) {
    const l = String((f && f.name) || "").toLowerCase();
    const ty = String((f && f.type) || "").toLowerCase();
    return l.slice(-5) === ".json" || ty === "application/json";
  }
  function isCsvFile(f) {
    const l = String((f && f.name) || "").toLowerCase();
    const ty = String((f && f.type) || "").toLowerCase();
    return l.slice(-4) === ".csv" || l.slice(-4) === ".tsv" || ty === "text/csv" || ty === "text/tab-separated-values";
  }
  function isPdfFile(f) {
    const l = String((f && f.name) || "").toLowerCase();
    const ty = String((f && f.type) || "").toLowerCase();
    return l.slice(-4) === ".pdf" || ty === "application/pdf";
  }
  function isImageFile(f) {
    const ty = String((f && f.type) || "").toLowerCase();
    return ty.indexOf("image/") === 0;
  }
  async function handleAutoFiles(files) {
    const list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    const job = ++ocrJob;
    st.msg = "";
    st.ocr = {
      busy: true, phase: "start", pct: 2, status: "파일 준비 중…", error: "", text: "",
      parsed: null, applied: false, current: "",
      files: list.map((f) => ({ name: (f && f.name) || "파일", kind: isPdfFile(f) ? "pdf" : "image", chars: 0, note: "" })),
    };
    st.panels.raw = false;
    renderAll();
    const top = $("#covAutoRead");
    if (top && top.scrollIntoView) { try { top.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { /* ignore */ } }
    let combined = "";
    try {
      for (let i = 0; i < list.length; i++) {
        if (job !== ocrJob) return;
        const f = list[i];
        const entry = st.ocr.files[i];
        if (isPdfFile(f)) {
          ocrSetStatus(entry.name + " PDF 여는 중…", 8);
          const r = await pdfToText(f, entry.name);
          entry.chars = r.text.replace(/\s/g, "").length;
          if (r.ocrPages) entry.note = "스캔 " + r.ocrPages + "p OCR";
          if (r.pages > 5) entry.note = (entry.note ? entry.note + " · " : "") + "앞 5/" + r.pages + "p";
          combined += r.text + "\n\n";
        } else {
          const t = await ocrSource(f, entry.name);
          entry.chars = t.replace(/\s/g, "").length;
          combined += t + "\n\n";
        }
        if (job !== ocrJob) return;
      }
      st.ocr.busy = false;
      st.ocr.current = "";
      st.ocr.text = combined.replace(/\n{4,}/g, "\n\n\n").trim();
      st.ocr.status = "자동 읽기 완료";
      st.ocr.pct = 100;
      st.ocr.parsed = parsePolicyText(st.ocr.text);
      st.ocr.applied = false;
      const autoFilled = autoFillProfileFromParse(activeCustomer(), st.ocr.parsed);
      if (autoFilled && autoFilled.length) {
        st.msg = "PDF에서 인적사항(" + autoFilled.join("·") + ")을 자동 입력했어요.";
      }
      st.panels.raw = false;
      if (!st.ocr.parsed.ok) {
        st.panels.raw = true;
        st.ocr.status = "읽은 글자가 적어요 — 원문을 확인하거나 직접 고쳐 주세요";
      }
      renderAll();
    } catch (err) {
      if (job !== ocrJob) return;
      st.ocr.busy = false;
      st.ocr.text = combined.trim();
      st.ocr.error = "자동 읽기에 실패했어요: " + (err && err.message ? err.message : "알 수 없는 오류") + " — 아래 [읽힌 원문 텍스트]에 직접 붙여넣고 [다시 분석]을 눌러도 돼요.";
      st.ocr.status = "자동 읽기 실패";
      st.panels.raw = true;
      renderAll();
    }
  }

  /* ── 렌더: 고객 바 ──────────────────────────────────── */
  function emptyCustomerHtml(msg) {
    return '<div class="cov-empty"><p>' + (msg || "아직 고객이 없어요.") + '</p><p style="margin-top:6px"><b>[＋ 고객 추가]</b>로 첫 고객을 만들거나, 📥 불러오기에서 JSON 백업을 복원하세요.</p></div>';
  }
  function renderCustBar() {
    const box = $("#covCustBar");
    if (!box) return;
    const cs = store.customers;
    const active = activeCustomer();
    const chips = cs.map((c) => {
      const age = ageOf(c.birthYear);
      const meta = [c.gender === "F" ? "여" : "남", age !== null ? "만 " + age + "세" : "나이 미입력"].join(" · ");
      const on = !!(active && c.id === active.id);
      return '<button type="button" class="cov-cust-chip' + (on ? " is-active" : "") + '" data-act="cust-select" data-id="' + esc(c.id) + '" role="tab" aria-selected="' + (on ? "true" : "false") + '">' +
        '<span class="cov-cust-name">' + esc(c.name || "이름 없음") + '</span>' +
        '<span class="cov-cust-meta">' + esc(meta) + '</span></button>';
    }).join("");
    const armed = !!(active && st.armedDeleteCust === active.id);
    let delBtn = "";
    if (active) {
      delBtn = '<button type="button" class="cov-btn cov-btn--sm ' + (armed ? "is-danger is-armed" : "is-danger") + '" data-act="cust-del" data-id="' + esc(active.id) + '">' +
        (armed ? "한 번 더 누르면 삭제" : "🗑 고객 삭제") + "</button>";
    }
    box.innerHTML =
      '<div class="cov-cust-scroll" role="tablist" aria-label="고객 선택">' +
      (chips || '<span class="cov-sec-sub">고객이 없어요. [＋ 고객 추가]로 시작하세요.</span>') +
      "</div>" +
      '<div class="cov-cust-actions">' +
      '<button type="button" class="cov-btn cov-btn--sm is-accent" data-act="cust-add">＋ 고객 추가</button>' +
      (active ? '<button type="button" class="cov-btn cov-btn--sm" data-act="cust-dup" data-id="' + esc(active.id) + '">⧉ 복제</button>' : "") +
      delBtn +
      '<span class="cov-sec-sub">총 ' + cs.length + "명 · 이 브라우저에만 저장</span>" +
      "</div>";
  }

  /* ── 렌더: 보장분석 리포트 탭 ───────────────────────── */
  function payText(k) {
    if (k && k.payLabel) return k.payLabel;
    const y = num(k && k.payYears);
    return y > 0 ? y + "년" : "미입력";
  }
  function renewBadgeText(r) {
    return normRenew(r) === "갱신" ? "갱신형" : "비갱신형";
  }
  function contractFormHtml(c) {
    const editing = st.editContract && st.editContract !== "new" ? findContract(c, st.editContract) : null;
    const d = editing || {
      insurer: "", product: "", monthlyPremium: "", payYears: 20, maturity: "100세",
      renew: "비갱신", status: "납입중", plan: "유지", planPremium: "", memo: "",
    };
    const pp = d.planPremium === null || d.planPremium === undefined ? "" : d.planPremium;
    const pyv = num(d.payYears) ? num(d.payYears) : "";
    return '<div class="cov-form" id="covContractForm">' +
      '<p class="cov-form-title">' + (editing ? "✏️ 계약 편집" : "＋ 새 계약 추가") + "</p>" +
      '<div class="cov-grid3">' +
      '<label class="cov-field"><span>보험사</span><input data-cf="insurer" value="' + esc(d.insurer) + '" placeholder="예: 샘플손해보험" autocomplete="off"></label>' +
      '<label class="cov-field"><span>상품명</span><input data-cf="product" value="' + esc(d.product) + '" placeholder="예: 샘플종합보험" autocomplete="off"></label>' +
      '<label class="cov-field"><span>월 보험료 (원)</span><input type="number" inputmode="numeric" min="0" step="1000" data-cf="monthlyPremium" value="' + esc(d.monthlyPremium) + '" placeholder="예: 55000"></label>' +
      '<label class="cov-field"><span>납입기간 (년)</span><input type="number" inputmode="numeric" min="0" data-cf="payYears" value="' + esc(pyv) + '" placeholder="미입력"></label>' +
      '<label class="cov-field"><span>만기</span><input data-cf="maturity" value="' + esc(d.maturity) + '" placeholder="예: 100세 / 15년" autocomplete="off"></label>' +
      '<label class="cov-field"><span>갱신 유형</span><select data-cf="renew">' + opts(["비갱신", "갱신"], d.renew) + "</select></label>" +
      '<label class="cov-field"><span>계약 상태</span><select data-cf="status">' + opts(["납입중", "만기", "해지", "실효"], d.status) + "</select></label>" +
      '<label class="cov-field"><span>리모델링안</span><select data-cf="plan">' + opts(["유지", "감액", "해지", "신규"], d.plan) + "</select></label>" +
      '<label class="cov-field"><span>감액 후 월 보험료 (원)</span><input type="number" inputmode="numeric" min="0" step="1000" data-cf="planPremium" value="' + esc(pp) + '" placeholder="감액 선택 시"></label>' +
      '<label class="cov-field cov-field--wide"><span>메모 (선택)</span><input data-cf="memo" value="' + esc(d.memo) + '" placeholder="예: 일반암 2,000만원 · 3월 갱신" autocomplete="off"></label>' +
      "</div>" +
      '<div class="cov-form-acts">' +
      '<button type="button" class="cov-btn is-primary" data-act="contract-save">저장</button>' +
      '<button type="button" class="cov-btn" data-act="contract-cancel">취소</button>' +
      "</div>" +
      '<p class="cov-note-text">※ 리모델링안(유지·감액·해지·신규)은 ⚖️ 특약 비교표의 월 보험료 Before/After 계산에 쓰여요. 「신규」는 새로 제안하는 계약이에요.</p>' +
      "</div>";
  }
  function contractPlanText(k) {
    const plan = normPlan(k.plan);
    if (plan === "감액") {
      const pm = k.planPremium === null || k.planPremium === undefined ? num(k.monthlyPremium) : num(k.planPremium);
      return "감액 → " + won(pm);
    }
    if (plan === "해지") return "해지 → 0원";
    if (plan === "신규") return "신규 → " + won(k.monthlyPremium);
    return "유지 → " + won(k.monthlyPremium);
  }
  function contractCardHtml(k) {
    const plan = normPlan(k.plan);
    const planCls = plan === "해지" ? "is-under" : plan === "감액" ? "is-over" : plan === "신규" ? "is-new" : "is-muted";
    const stCls = k.status === "납입중" ? "is-ok" : k.status === "만기" ? "is-muted" : k.status === "실효" ? "is-over" : "is-under";
    const payMissing = !k.payLabel && !(num(k.payYears) > 0);
    const payCell = k.payLabel
      ? '<span>납입 <b>' + esc(k.payLabel) + "</b></span>"
      : '<label class="cov-pay-edit' + (payMissing ? " is-missing" : "") + '">납입 <input class="cov-inline-num" type="number" inputmode="numeric" min="0" data-chg="contract-pay" data-id="' + esc(k.id) + '" value="' + (num(k.payYears) > 0 ? num(k.payYears) : "") + '" placeholder="미입력" aria-label="납입기간(년)">년' + (payMissing ? ' <em class="cov-missing">미입력</em>' : "") + "</label>";
    return '<div class="cov-contract">' +
      '<div class="cov-contract-head">' +
      '<div class="cov-contract-title">' + esc(k.insurer) + " · " + esc(cleanProductName(k.product, k.insurer)) + "</div>" +
      '<div class="cov-contract-acts">' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="contract-edit" data-id="' + esc(k.id) + '">✏️ 편집</button>' +
      '<button type="button" class="cov-btn cov-btn--sm is-danger" data-act="contract-del" data-id="' + esc(k.id) + '">삭제</button>' +
      "</div></div>" +
      '<div class="cov-contract-tags">' +
      '<span class="cov-badge ' + stCls + '">' + esc(k.status) + "</span>" +
      '<span class="cov-badge' + (normRenew(k.renew) === "갱신" ? " is-renew" : "") + '">' + esc(renewBadgeText(k.renew)) + "</span>" +
      '<span class="cov-badge ' + planCls + '">리모델링: ' + esc(contractPlanText(k)) + "</span>" +
      "</div>" +
      '<div class="cov-contract-meta">' +
      '<span>월 <b>' + won(k.monthlyPremium) + "</b></span>" +
      payCell +
      "<span>만기 <b>" + esc(k.maturity || "미입력") + "</b></span>" +
      "</div>" +
      (k.memo ? '<p class="cov-contract-note">' + esc(k.memo) + "</p>" : "") +
      "</div>";
  }

  function silsonBlockHtml(c) {
    const cur = SILSON_KEYS.indexOf(str(c.silson)) >= 0 ? str(c.silson) : "none";
    const meta = SILSON[cur] || SILSON.none;
    const options = [["none", "미가입"], ["1", "1세대"], ["2", "2세대"], ["3", "3세대"], ["4", "4세대"], ["5", "5세대"]]
      .map((p) => '<option value="' + p[0] + '"' + (p[0] === cur ? " selected" : "") + ">" + p[1] + "</option>").join("");
    return '<div class="cov-grp">' +
      '<div class="cov-grp-head">' +
      '<span class="cov-grp-ico" aria-hidden="true">🏥</span>' +
      '<span class="cov-grp-title">실손의료비</span>' +
      '<span class="cov-grp-sub">세대별 1~5세대 · 가입 여부·세대 확인</span>' +
      '<span class="cov-badge ' + (cur === "none" ? "is-under" : "is-ok") + '">' + (cur === "none" ? "미가입 · 부족" : esc(meta.label) + " · 적정") + "</span>" +
      "</div>" +
      '<div class="cov-grp-items">' +
      '<div class="cov-silson">' +
      '<label class="cov-field"><span>가입 세대</span><select data-chg="silson" aria-label="실손의료비 가입 세대">' + options + "</select></label>" +
      '<p class="cov-silson-desc">' + esc(meta.desc) + "</p>" +
      "</div></div></div>";
  }

  function itemRowHtml(it) {
    const a = Math.max(0, num(it.amount));
    const r = Math.max(0, num(it.rec));
    const stt = statusOf(it);
    const unit = it.unit || "만원";
    const denom = Math.max(a, r, 1);
    const fill = Math.min(100, Math.round((a / denom) * 100));
    const mark = Math.min(100, Math.round((r / denom) * 100));
    let diffHtml = "";
    if (stt.key === "under") {
      diffHtml = '<span class="is-under-t">' + esc(amtText(Math.max(0, r - a), unit)) + " 부족</span>";
    } else if (stt.key === "over") {
      diffHtml = '<span class="is-over-t">' + esc(amtText(Math.max(0, a - r), unit)) + " 과잉</span>";
    } else if (r > 0) {
      diffHtml = "권장 충족";
    } else {
      diffHtml = "권장 기준 없음";
    }
    return '<div class="cov-item' + (it.excluded ? " is-excluded" : "") + '">' +
      '<div class="cov-item-top">' +
      '<label class="cov-item-name-wrap"><input class="cov-item-name-input" data-chg="item-name" data-id="' + esc(it.id) + '" value="' + esc(it.name) + '" aria-label="핵심특약 이름 수정"><small>핵심특약 · ' + esc(groupLabel(it.group)) + " · " + esc(unit) + "</small></label>" +
      '<span class="cov-badge ' + stt.cls + '">' + esc(stt.label) + "</span>" +
      "</div>" +
      '<div class="cov-item-val">가입 <b>' + esc(amtText(a, unit)) + "</b> / 권장 <b>" + esc(amtText(r, unit)) + "</b> · " + diffHtml + "</div>" +
      '<div class="cov-bar is-' + stt.key + '" role="img" aria-label="가입 ' + esc(amtText(a, unit)) + ', 권장 ' + esc(amtText(r, unit)) + '">' +
      '<div class="cov-bar-fill" style="width:' + fill + '%"></div>' +
      '<i class="cov-bar-mark" style="left:' + mark + '%"></i>' +
      "</div>" +
      '<div class="cov-item-edit">' +
      '<label>가입 <input class="cov-num-input" type="number" inputmode="numeric" min="0" step="any" data-chg="item-amount" data-id="' + esc(it.id) + '" value="' + a + '" aria-label="' + esc(it.name) + ' 가입금액"></label>' +
      '<label>권장 <input class="cov-num-input" type="number" inputmode="numeric" min="0" step="any" data-chg="item-rec" data-id="' + esc(it.id) + '" value="' + r + '" aria-label="' + esc(it.name) + ' 권장금액"></label>' +
      "<span>" + esc(unit) + "</span>" +
      '<span class="cov-item-acts">' +
      '<button type="button" class="cov-item-del" data-act="item-exclude" data-id="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' 제외">제외</button>' +
      '<button type="button" class="cov-item-del" data-act="item-del" data-id="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' 삭제">✕ 삭제</button>' +
      "</span>" +
      "</div>" +
      "</div>";
  }

  function itemAddFormHtml() {
    const gOpts = GROUPS.filter((g) => g.key !== "silson")
      .map((g) => '<option value="' + g.key + '">' + esc(g.label) + "</option>").join("");
    return '<div class="cov-form" id="covItemAddForm">' +
      '<p class="cov-form-title">＋ 핵심특약 추가</p>' +
      '<div class="cov-grid3">' +
      '<label class="cov-field"><span>특약명</span><input data-if="name" placeholder="예: 암 진단비(일반암)" autocomplete="off"></label>' +
      '<label class="cov-field"><span>카테고리</span><select data-if="group">' + gOpts + "</select></label>" +
      '<label class="cov-field"><span>단위</span><select data-if="unit"><option value="만원">만원</option><option value="원">원</option><option value="만원/일">만원/일</option></select></label>' +
      '<label class="cov-field"><span>권장금액</span><input type="number" inputmode="numeric" min="0" step="any" data-if="rec" value="0"></label>' +
      '<label class="cov-field"><span>가입금액</span><input type="number" inputmode="numeric" min="0" step="any" data-if="amount" value="0"></label>' +
      "</div>" +
      '<div class="cov-form-acts">' +
      '<button type="button" class="cov-btn is-primary" data-act="item-add-save">추가</button>' +
      '<button type="button" class="cov-btn" data-act="item-add-cancel">취소</button>' +
      "</div></div>";
  }

  /* ── v3 PDF 인적사항 자동 입력 ─────────────────────── */
  function profileNoticeHtml() {
    const n = st.profileNotice;
    if (!n) return "";
    return '<div class="cov-profile-banner" role="status">' +
      '<span>📸 PDF에서 인적사항을 자동 입력했어요 — <b>' + esc(n.name || "이름 미확인") + "</b>" +
      (n.birthYear ? " · " + esc(n.birthYear) + "년생" : "") +
      (n.gender ? " · " + (n.gender === "F" ? "여" : "남") : "") + "</span>" +
      '<span class="cov-profile-acts">' +
        '<button type="button" class="cov-btn cov-btn--sm" data-act="profile-undo">↩ 되돌리기</button>' +
        '<button type="button" class="cov-btn cov-btn--sm" data-act="profile-dismiss">닫기</button>' +
      "</span></div>";
  }
  function autoFillProfileFromParse(c, parsed) {
    const pr = parsed && parsed.profile ? parsed.profile : null;
    if (!pr) return null;
    const has = !!(pr.name || pr.birthYear || pr.gender === "M" || pr.gender === "F");
    if (!has) return null;
    if (!c) {
      c = newCustomer({ name: pr.name || "새 고객", birthYear: num(pr.birthYear) || 1985, gender: pr.gender === "F" ? "F" : "M" });
      store.customers.push(c);
      store.activeId = c.id;
      touch(c); save();
      st.profileNotice = { name: c.name, birthYear: c.birthYear, gender: c.gender, prev: { name: "새 고객", birthYear: 1985, gender: "M" }, fields: ["고객명", "출생연도", "성별"] };
      return ["고객명", "출생연도", "성별"];
    }
    const prev = { name: c.name, birthYear: c.birthYear, gender: c.gender };
    const fields = [];
    if (pr.name && str(pr.name).trim() && str(pr.name).trim() !== c.name) { c.name = str(pr.name).trim(); fields.push("고객명"); }
    const by = num(pr.birthYear);
    if (by >= 1920 && by <= 2020 && by !== num(c.birthYear)) { c.birthYear = by; fields.push("출생연도"); }
    if ((pr.gender === "M" || pr.gender === "F") && pr.gender !== c.gender) { c.gender = pr.gender; fields.push("성별"); }
    if (!fields.length) return [];
    touch(c); save();
    st.profileNotice = { name: c.name, birthYear: c.birthYear, gender: c.gender, prev: prev, fields: fields };
    return fields;
  }

  /* ── 렌더: v2 자동 읽기·요약·접힘 패널 ─────────────── */
  function autoReadHtml(c) {
    const o = st.ocr;
    const hasText = !!(o.text && o.text.trim());
    let prog = "";
    if (o.busy) {
      prog = '<div class="cov-ocr-progress" role="status" aria-live="polite">' +
        '<div class="cov-ocr-progress-top"><span class="cov-ocr-spin" aria-hidden="true">⏳</span><span id="covOcrStatus">' + esc(o.status || "읽는 중…") + "</span></div>" +
        '<div class="cov-ocr-bar"><i id="covOcrBar" style="width:' + Math.max(2, Math.min(100, num(o.pct))) + '%"></i></div>' +
        "</div>";
    }
    const filesHtml = (o.files && o.files.length)
      ? '<div class="cov-ocr-files">' + o.files.map((f) => '<span class="cov-filechip">' + (f.kind === "pdf" ? "📄" : "🖼️") + " " + esc(f.name) + (f.chars ? " · " + f.chars + "자" : "") + (f.note ? " · " + esc(f.note) : "") + "</span>").join("") + "</div>"
      : "";
    const errHtml = o.error ? '<p class="cov-warn" role="alert">' + esc(o.error) + "</p>" : "";
    const rawDetails =
      '<details class="cov-details cov-rawtext" data-panel="raw"' + (st.panels.raw ? " open" : "") + ">" +
        "<summary><span class=\"cov-chk-title\">📄 읽힌 원문 텍스트 확인·수정</span><span class=\"cov-chk-count\">" + (hasText ? o.text.length + "자" : "직접 붙여넣기도 가능") + "</span></summary>" +
        '<div class="cov-chk-body">' +
          '<textarea class="cov-paste" id="covRawText" rows="8" placeholder="증권에서 읽은 원문이 여기에 나와요. 직접 붙여넣거나 고친 뒤 [다시 분석]을 누르세요." spellcheck="false">' + esc(o.text || "") + "</textarea>" +
          '<div class="cov-btnrow" style="margin-top:8px">' +
            '<button type="button" class="cov-btn is-accent cov-btn--sm" data-act="ocr-reanalyze">🔄 다시 분석</button>' +
            '<button type="button" class="cov-btn cov-btn--sm" data-act="ocr-copy-raw">📋 원문 복사</button>' +
            (hasText || o.parsed ? '<button type="button" class="cov-btn cov-btn--sm" data-act="ocr-clear">지우기</button>' : "") +
          "</div>" +
        "</div>" +
      "</details>";
    const preview = o.parsed ? ocrPreviewHtml(c, o.parsed) : "";
    return '<div class="cov-sec cov-autoread" id="covAutoRead">' +
      '<div class="cov-sec-head"><h2>📸 증권 캡처·PDF 자동 읽기</h2><span class="cov-sec-sub">사진·PDF만 올리면 보험사·보험료·특약 칸을 자동으로 채워요</span></div>' +
      '<label class="cov-drop cov-drop--big' + (st.drag ? " is-drag" : "") + '" id="covDrop" for="covFile">' +
        '<input type="file" id="covFile" accept="image/*,.pdf,.csv,.json" multiple hidden>' +
        '<span class="cov-drop-ico" aria-hidden="true">📸</span>' +
        "<strong>증권 사진·PDF를 여기에 올리세요</strong>" +
        "<small>여러 장 한 번에 OK · 클릭해서 카메라·앨범 선택 · 타이핑 없이 자동으로 읽어요</small>" +
      "</label>" +
      '<p class="cov-ocr-note">🔒 이미지·PDF는 <b>외부 서버로 전송되지 않고 이 기기(브라우저) 안에서만</b> 읽어요. 첫 실행 때 한국어 인식 언어팩을 내려받느라 몇 초 걸릴 수 있어요.</p>' +
      prog + errHtml + filesHtml +
      profileNoticeHtml() +
      (st.msg ? '<p class="cov-okmsg" role="status">' + esc(st.msg) + "</p>" : "") +
      rawDetails + preview +
      "</div>";
  }

  function ocrPreviewHtml(c, p) {
    const o = st.ocr;
    const pick = (name, label, checked) =>
      '<label class="cov-ocr-pick"><input type="checkbox" data-ocr-pick="' + name + '"' + (checked ? " checked" : "") + "><span>" + esc(label) + "</span></label>";
    let html = '<div class="cov-prev-card' + (o.applied ? " is-applied" : "") + '">';
    html += '<div class="cov-prev-head"><b>🔎 자동으로 읽은 내용</b>' +
      (o.applied ? '<span class="cov-badge is-ok">반영됨 ✓</span>' : '<span class="cov-sec-sub">확인·수정 후 [✓ 선택 항목 반영]을 누르세요</span>') + "</div>";
    html += '<div class="cov-prev-sum">' + esc(p.summary || "읽은 내용이 적어요") + "</div>";
    if (p.notes && p.notes.length) {
      html += '<ul class="cov-ocr-notes">' + p.notes.map((n) => "<li>" + esc(n) + "</li>").join("") + "</ul>";
    }
    const pr = p.profile || {};
    const hasProfile = !!(pr.name || pr.birthYear || pr.gender);
    html += '<div class="cov-ocr-block">' +
      pick("profile", "인적사항", hasProfile) +
      '<div class="cov-ocr-fields">' +
        '<label class="cov-field"><span>고객명</span><input data-ocr-f="name" value="' + esc(pr.name || "") + '" placeholder="후보" autocomplete="off"></label>' +
        '<label class="cov-field"><span>출생연도</span><input type="number" inputmode="numeric" data-ocr-f="birthYear" value="' + esc(pr.birthYear || "") + '" placeholder="예: 1985"></label>' +
        '<label class="cov-field"><span>성별</span><select data-ocr-f="gender">' +
          '<option value=""' + (!pr.gender ? " selected" : "") + ">선택 안 함</option>" +
          '<option value="M"' + (pr.gender === "M" ? " selected" : "") + ">남</option>" +
          '<option value="F"' + (pr.gender === "F" ? " selected" : "") + ">여</option>" +
        "</select></label>" +
      "</div></div>";
    (p.contracts || []).forEach((k, i) => {
      const nm = "c" + i;
      html += '<div class="cov-ocr-block">' +
        pick(nm, "계약 " + (i + 1) + (k.insurer ? " · " + k.insurer : ""), true) +
        '<div class="cov-ocr-fields">' +
          '<label class="cov-field"><span>보험사</span><input data-ocr-f="' + nm + '.insurer" value="' + esc(k.insurer || "") + '" autocomplete="off"></label>' +
          '<label class="cov-field cov-of-wide"><span>상품명</span><input data-ocr-f="' + nm + '.product" value="' + esc(cleanProductName(k.product || "", k.insurer || "")) + '" placeholder="비어 있어도 OK" autocomplete="off"></label>' +
          '<label class="cov-field"><span>월 보험료(원)</span><input type="number" inputmode="numeric" min="0" step="1000" data-ocr-f="' + nm + '.monthlyPremium" value="' + esc(k.monthlyPremium || "") + '"></label>' +
          (function () {
            const pm = !(num(k.payYears) > 0) && !k.payLabel;
            return '<label class="cov-field' + (pm ? " is-missing" : "") + '"><span>납입(년)' + (pm ? ' <em class="cov-missing">미입력</em>' : "") + '</span><input type="number" inputmode="numeric" min="0" data-ocr-f="' + nm + '.payYears" value="' + esc(k.payYears || "") + '" placeholder="미입력"></label>';
          })() +
          '<label class="cov-field"><span>만기</span><input data-ocr-f="' + nm + '.maturity" value="' + esc(k.maturity || "") + '" placeholder="예: 100세"></label>' +
          '<label class="cov-field"><span>갱신</span><select data-ocr-f="' + nm + '.renew">' + opts(["비갱신", "갱신"], k.renew || "비갱신") + "</select></label>" +
        "</div></div>";
    });
    const silOpts = '<option value=""' + (!p.silson ? " selected" : "") + ">선택 안 함</option>" +
      [["none", "미가입"], ["1", "1세대"], ["2", "2세대"], ["3", "3세대"], ["4", "4세대"], ["5", "5세대"]]
        .map((x) => '<option value="' + x[0] + '"' + (p.silson === x[0] ? " selected" : "") + ">" + x[1] + "</option>").join("");
    html += '<div class="cov-ocr-block">' +
      pick("silson", "실손 세대" + (p.silsonDetected && !p.silson ? " (세대 미확인 — 골라 주세요)" : ""), !!p.silson) +
      '<div class="cov-ocr-fields"><label class="cov-field"><span>가입 세대</span><select data-ocr-f="silson">' + silOpts + "</select></label></div></div>";
    if (p.items && p.items.length) {
      html += '<div class="cov-ocr-items"><div class="cov-prev-sub">특약 ' + p.items.length + '건</div>' +
        '<div class="cov-ocr-tblwrap"><table class="cov-ocr-tbl"><thead><tr><th>반영</th><th>특약</th><th>가입금액</th><th>단위</th></tr></thead><tbody>' +
        p.items.map((it, i) => {
          const nm = "i" + i;
          return "<tr>" +
            '<td><input type="checkbox" data-ocr-pick="' + nm + '" checked aria-label="' + esc(it.name) + ' 반영"></td>' +
            "<td>" + esc(it.name) + "</td>" +
            '<td><input type="number" inputmode="numeric" min="0" step="any" class="cov-ocr-amt" data-ocr-f="' + nm + '.amount" value="' + esc(it.amount) + '" aria-label="' + esc(it.name) + ' 가입금액"></td>' +
            '<td><select class="cov-ocr-unit" data-ocr-f="' + nm + '.unit">' + opts(["만원", "만원/일"], it.unit || "만원") + "</select></td>" +
            "</tr>";
        }).join("") +
        "</tbody></table></div></div>";
    }
    html += '<div class="cov-btnrow" style="margin-top:10px">' +
      '<button type="button" class="cov-btn is-primary" data-act="ocr-apply">✓ 선택 항목 반영</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="ocr-clear">지우기</button>' +
      '<span class="cov-sec-sub">체크한 항목만 현재 고객(' + esc(c.name) + ")에 들어가요</span>" +
      "</div>";
    html += "</div>";
    return html;
  }

  const QUICK_COVERS = [
    { key: "cancer", label: "🎯 암 진단비", presets: [1000, 2000, 3000, 5000] },
    { key: "brain", label: "🧠 뇌혈관", presets: [1000, 2000, 3000] },
    { key: "heart", label: "❤️ 심장", presets: [1000, 2000, 3000] },
    { key: "dental", label: "🦷 치아", presets: [0, 100, 300, 500] },
  ];
  function quickChipsHtml(c) {
    const items = c.items || [];
    const silCur = SILSON_KEYS.indexOf(str(c.silson)) >= 0 ? str(c.silson) : "none";
    const silMeta = SILSON[silCur] || SILSON.none;
    const silBtns = [["none", "미가입"], ["1", "1세대"], ["2", "2세대"], ["3", "3세대"], ["4", "4세대"], ["5", "5세대"]]
      .map((p) => '<button type="button" class="cov-qbtn' + (p[0] === silCur ? " is-on" : "") + '" data-act="quick-silson" data-val="' + p[0] + '" aria-pressed="' + (p[0] === silCur ? "true" : "false") + '">' + p[1] + "</button>").join("");
    let html = '<div class="cov-quick">';
    html += '<div class="cov-qrow">' +
      '<div class="cov-qrow-head"><span class="cov-qname">🏥 실손의료비</span>' +
      '<span class="cov-badge ' + (silCur === "none" ? "is-under" : "is-ok") + '">' + (silCur === "none" ? "미가입 · 부족" : esc(silMeta.label) + " · 적정") + "</span></div>" +
      '<div class="cov-qbtns">' + silBtns + "</div></div>";
    QUICK_COVERS.forEach((q) => {
      const it = items.filter((x) => x.key === q.key && !x.excluded)[0];
      if (!it) return;
      const a = Math.max(0, num(it.amount));
      const r = Math.max(0, num(it.rec));
      const stt = statusOf(it);
      const unit = it.unit || "만원";
      const denom = Math.max(a, r, 1);
      const fill = Math.min(100, Math.round((a / denom) * 100));
      const mark = Math.min(100, Math.round((r / denom) * 100));
      const btns = q.presets.map((v) => '<button type="button" class="cov-qbtn' + (a === v ? " is-on" : "") + '" data-act="quick-amount" data-key="' + q.key + '" data-val="' + v + '" aria-pressed="' + (a === v ? "true" : "false") + '">' + (v === 0 ? "0" : v.toLocaleString("ko-KR")) + "</button>").join("");
      html += '<div class="cov-qrow">' +
        '<div class="cov-qrow-head"><span class="cov-qname">' + q.label + "</span>" +
        '<span class="cov-qcur">가입 <b>' + esc(amtText(a, unit)) + "</b> / 권장 " + esc(amtText(r, unit)) + "</span>" +
        '<span class="cov-badge ' + stt.cls + '">' + esc(stt.label) + "</span></div>" +
        '<div class="cov-qbtns">' + btns + '<span class="cov-qunit">' + esc(unit) + "</span></div>" +
        '<div class="cov-bar is-' + stt.key + '" role="img" aria-label="가입 ' + esc(amtText(a, unit)) + ', 권장 ' + esc(amtText(r, unit)) + '">' +
        '<div class="cov-bar-fill" style="width:' + fill + '%"></div><i class="cov-bar-mark" style="left:' + mark + '%"></i></div>' +
        "</div>";
    });
    html += "</div>";
    return html;
  }

  function excludedRestoreHtml(c) {
    const ex = (c.items || []).filter((it) => it.excluded);
    if (!ex.length) return "";
    return '<div class="cov-excluded-box"><span class="cov-sec-sub">제외된 핵심특약</span>' +
      ex.map((it) => '<button type="button" class="cov-chip-btn" data-act="item-restore" data-id="' + esc(it.id) + '">↩ ' + esc(it.name) + ' 복원</button>').join("") +
      "</div>";
  }

  /* ── v3 보험점검 비교 요약 (핵심특약 전체 + 제외/권장금액 수정) ── */
  function checkSummaryHtml(c) {
    const prem = calcPremiums(c);
    const items = (c.items || []).filter((it) => !it.excluded);
    const silCur = SILSON_KEYS.indexOf(str(c.silson)) >= 0 ? str(c.silson) : "none";
    const silProp = SILSON_KEYS.indexOf(str(c.silsonProposed)) >= 0 ? str(c.silsonProposed) : silCur;
    const silAct = silsonAction(silCur, silProp);
    const diffCls = prem.diff < 0 ? "is-good" : prem.diff > 0 ? "is-bad" : "";
    const totalCls = prem.totalDiff < 0 ? "is-good" : prem.totalDiff > 0 ? "is-bad" : "";
    const kpis =
      '<div class="cov-kpis">' +
      '<div class="cov-kpi"><div class="cov-kpi-label">현재 월 보험료 (Before)</div><div class="cov-kpi-val">' + won(prem.before) + "<small>납입중 계약 " + prem.active + "건 합계</small></div></div>" +
      '<div class="cov-kpi is-accent"><div class="cov-kpi-label">제안 월 보험료 (After)</div><div class="cov-kpi-val">' + won(prem.after) + "<small>유지·감액·신규 반영</small></div></div>" +
      '<div class="cov-kpi ' + diffCls + '"><div class="cov-kpi-label">월 변동</div><div class="cov-kpi-val">' + (prem.diff === 0 ? "변동 없음" : signedWon(prem.diff)) + "<small>" + (prem.diff < 0 ? "월 절감액" : prem.diff > 0 ? "월 증가액" : "현재와 동일") + "</small></div></div>" +
      '<div class="cov-kpi ' + diffCls + '"><div class="cov-kpi-label">연 환산</div><div class="cov-kpi-val">' + (prem.annualDiff === 0 ? "변동 없음" : signedShort(prem.annualDiff)) + "<small>월 변동 × 12</small></div></div>" +
      '<div class="cov-kpi ' + totalCls + '"><div class="cov-kpi-label">총납입료 차이</div><div class="cov-kpi-val">' + (prem.totalDiff === 0 ? "차이 없음" : signedShort(prem.totalDiff)) + "<small>현재 " + wonShort(prem.beforeTotal) + " → 제안 " + wonShort(prem.afterTotal) + "</small></div></div>" +
      "</div>";

    const silOptions = [["none", "미가입"], ["1", "1세대"], ["2", "2세대"], ["3", "3세대"], ["4", "4세대"], ["5", "5세대"]]
      .map((p) => '<option value="' + p[0] + '"' + (p[0] === silProp ? " selected" : "") + ">" + p[1] + "</option>").join("");
    const silRow = "<tr" + (silAct.key !== "keep" ? ' class="' + (silAct.key === "cancel" ? "is-cancel" : "is-change") + '"' : "") + ">" +
      '<td><div class="cov-tname">실손의료비<small>기본 보장</small></div></td>' +
      '<td class="cvr-num">' + esc((SILSON[silCur] || SILSON.none).label) + "</td>" +
      '<td class="cvr-num">-</td>' +
      '<td><select class="cov-mini-select" data-chg="silson-proposed" aria-label="실손의료비 제안 세대">' + silOptions + "</select></td>" +
      '<td><span class="cov-badge ' + silAct.cls + '">' + esc(silAct.label) + "</span></td>" +
      '<td class="cvr-num">-</td></tr>';

    const itemRows = items.map((it) => {
      const a = Math.max(0, num(it.amount));
      const p = Math.max(0, num(it.proposed));
      const r = Math.max(0, num(it.rec));
      const act = actionInfo(a, p);
      const cls = act.key === "cancel" ? "is-cancel" : act.key === "keep" ? "" : "is-change";
      return "<tr class=\"" + cls + "\">" +
        '<td><div class="cov-tname">' + esc(it.name) + "<small>" + esc(groupLabel(it.group)) + " · " + esc(it.unit || "만원") + "</small></div></td>" +
        '<td class="cvr-num">' + esc(a.toLocaleString("ko-KR")) + '<span class="cov-unit">' + esc(it.unit || "만원") + "</span></td>" +
        '<td><input class="cov-num-input" type="number" inputmode="numeric" min="0" step="any" data-chg="item-rec" data-id="' + esc(it.id) + '" value="' + r + '" aria-label="' + esc(it.name) + ' 권장금액"></td>' +
        '<td><input class="cov-num-input" type="number" inputmode="numeric" min="0" step="any" data-chg="item-proposed" data-id="' + esc(it.id) + '" value="' + p + '" aria-label="' + esc(it.name) + ' 제안 금액"></td>' +
        '<td><span class="cov-badge ' + act.cls + '">' + esc(act.label) + "</span></td>" +
        '<td><button type="button" class="cov-item-del" data-act="item-exclude" data-id="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' 제외">제외</button></td>' +
        "</tr>";
    }).join("");

    return '<div class="cov-sec" id="covCheckSummary">' +
      '<div class="cov-sec-head"><h2>🧾 보험점검 비교 요약</h2><span class="cov-sec-sub">핵심특약 전체 포함 · 권장금액·제안 수정·제외 바로 가능</span></div>' +
      kpis +
      excludedRestoreHtml(c) +
      '<div class="cov-tablewrap" style="margin-top:9px"><table class="cov-table cov-checksum-table">' +
        "<thead><tr><th>핵심특약</th><th>현재</th><th>권장금액</th><th>제안</th><th>변동</th><th>제외</th></tr></thead>" +
        "<tbody>" + silRow + (itemRows || '<tr><td colspan="6" style="text-align:center;color:var(--muted)">핵심특약이 없어요. 아래 편집 패널에서 [＋ 핵심특약 추가]를 눌러 주세요.</td></tr>') + "</tbody>" +
      "</table></div>" +
      '<p class="cov-note-text">※ 제외한 특약은 점수·요약·A4 리포트에서 빠지고, 위 제외된 핵심특약 칩으로 [복원]할 수 있어요.</p>' +
      "</div>";
  }

  function summarySectionHtml(c) {
    const an = analyze(c);
    const summaryVal = summaryBaseText(c);
    const combined = summaryFinalText(c);
    const topUnder = an.under.slice().sort((a, b) => (num(b.it.rec) - num(b.it.amount)) - (num(a.it.rec) - num(a.it.amount))).slice(0, 3)
      .map((r) => r.it.name).join(", ");
    return '<div class="cov-sec cov-sec--summary" id="covSummarySec">' +
      '<div class="cov-sec-head"><h2>📊 보장분석 요약</h2><span class="cov-sec-sub">점수·핵심 특약을 한눈에 · 자세한 편집은 맨 아래 접힘 패널에서</span></div>' +
      '<div class="cov-score-card">' +
        '<div class="cov-score-left"><span class="cov-score-num">' + an.score + '<small>점</small></span><span class="cov-score-grade ' + an.gradeTone + '">' + esc(an.grade) + "</span></div>" +
        '<div class="cov-score-right">' +
          '<p class="cov-score-dx3">3대 진단비 합계 <b>' + esc(amtText(an.dx3Cur, "만원")) + "</b> / 권장 <b>" + esc(amtText(an.dx3Rec, "만원")) + "</b> · 실손 <b>" + esc(an.silMeta.label) + "</b></p>" +
          '<div class="cov-score-bar"><i style="width:' + an.score + '%"></i></div>' +
        "</div>" +
        '<div class="cov-score-counts">' +
          '<span class="cov-badge is-under">부족 ' + an.under.length + "</span>" +
          '<span class="cov-badge is-ok">적정 ' + an.ok.length + "</span>" +
          '<span class="cov-badge is-over">과잉 ' + an.over.length + "</span>" +
        "</div>" +
      "</div>" +
      (topUnder ? '<p class="cov-sum-under">먼저 챙길 부족 특약 · <b>' + esc(topUnder) + "</b></p>" : "") +
      '<div class="cov-btnrow" style="margin-top:10px">' +
        '<button type="button" class="cov-btn is-primary" data-act="print-report">🖨️ A4 인쇄 / PDF 저장</button>' +
        '<button type="button" class="cov-btn" data-act="preview-toggle">👀 A4 미리보기</button>' +
        '<button type="button" class="cov-btn is-accent" data-act="summary-copy">📋 요약 멘트 복사</button>' +
        '<span class="cov-copy-state" id="covCopyState" role="status" aria-live="polite"></span>' +
      "</div>" +
      '<div class="cov-card cov-summary-edit" style="margin-top:10px">' +
        '<label class="cov-field"><span>📝 요약 멘트 (자동 생성 · 직접 수정 가능)</span>' +
          '<textarea class="cov-summary-box" id="covSummaryBox" rows="6" aria-label="보장분석 요약 멘트" spellcheck="false">' + esc(summaryVal) + "</textarea></label>" +
        '<label class="cov-field" style="margin-top:8px"><span>➕ 추가 멘트 입력 (요약 멘트 아래에 합쳐져요)</span>' +
          '<textarea class="cov-summary-extra" id="covExtraSummary" data-chg="extra-summary" rows="3" placeholder="예: 다음 주에 보장 리뷰 방문 예약했어요. 건강검진 할인권도 같이 보내드릴게요." aria-label="추가 멘트" spellcheck="false">' + esc(str(c.extraSummary)) + "</textarea></label>" +
        '<div class="cov-btnrow" style="margin-top:8px">' +
          '<button type="button" class="cov-btn is-accent cov-btn--sm" data-act="summary-copy">📋 요약 멘트 복사</button>' +
          '<button type="button" class="cov-btn cov-btn--sm" data-act="summary-regen">🔄 다시 생성</button>' +
        "</div>" +
        '<p class="cov-note-text" style="margin-top:8px">📋 복사·공유되는 최종 멘트 (요약 + 추가 멘트)</p>' +
        '<pre class="cov-summary-combined" id="covSummaryCombined">' + esc(combined) + "</pre>" +
      "</div>" +
      checkSummaryHtml(c) +
      '<p class="cov-quick-title">핵심 5특약 퀵 보정 <span>버튼만 눌러 바로 수정</span></p>' +
      quickChipsHtml(c) +
      "</div>";
  }

  function renderPanel(key, title, sub, inner) {
    return '<details class="cov-details cov-v2panel" data-panel="' + key + '" id="covPanel' + key.charAt(0).toUpperCase() + key.slice(1) + '"' + (st.panels[key] ? " open" : "") + ">" +
      '<summary><span class="cov-chk-title">' + esc(title) + '</span><span class="cov-chk-count">' + esc(sub) + "</span></summary>" +
      '<div class="cov-v2panel-body">' + inner + "</div></details>";
  }

  function applyOcrToCustomer(c) {
    const root = $("#covPanelReport");
    if (!root || !c || !st.ocr.parsed) return 0;
    const p = st.ocr.parsed;
    const checked = (name) => { const n = root.querySelector('[data-ocr-pick="' + name + '"]'); return !!(n && n.checked); };
    const fval = (name) => { const n = root.querySelector('[data-ocr-f="' + name + '"]'); return n ? String(n.value || "").trim() : ""; };
    let applied = 0;
    const notes = [];

    if (checked("profile")) {
      const nm = fval("name");
      const by = num(fval("birthYear"));
      const gd = fval("gender");
      if (p.profile) { p.profile.name = nm; p.profile.birthYear = by; p.profile.gender = gd; }
      if (nm && nm !== c.name) { c.name = nm; applied++; }
      if (by >= 1920 && by <= 2020 && by !== num(c.birthYear)) { c.birthYear = by; applied++; }
      if ((gd === "M" || gd === "F") && c.gender !== gd) { c.gender = gd; applied++; }
    }
    if (checked("silson")) {
      const sv = fval("silson");
      if (sv && SILSON_KEYS.indexOf(sv) >= 0) {
        p.silson = sv;
        const old = c.silson;
        c.silson = sv;
        if (c.silsonProposed === old || !c.silsonProposed) c.silsonProposed = sv;
        applied++;
      }
    }
    (p.contracts || []).forEach((k0, i) => {
      const nm = "c" + i;
      if (!checked(nm)) return;
      const insurer = fval(nm + ".insurer") || "보험사 미입력";
      const product = fval(nm + ".product") || "상품명 미입력";
      const mp = num(fval(nm + ".monthlyPremium"));
      const payYears = num(fval(nm + ".payYears"));
      const maturity = fval(nm + ".maturity");
      const renew = normRenew(fval(nm + ".renew"));
      k0.insurer = insurer; k0.product = product; k0.monthlyPremium = mp; k0.payYears = payYears; k0.maturity = maturity; k0.renew = renew;
      const dup = c.contracts.some((k) => k.insurer === insurer && k.product === product && num(k.monthlyPremium) === mp);
      if (dup) { notes.push(insurer + " 계약은 이미 있어서 건너뛰었어요."); return; }
      c.contracts.push(normalizeContract({
        insurer: insurer,
        product: product,
        monthlyPremium: mp,
        payYears: payYears,
        payLabel: (num(payYears) > 0 ? "" : (k0.payLabel || "")),
        maturity: maturity,
        renew: renew,
        status: "납입중",
        plan: "유지",
        planPremium: null,
        memo: "자동 읽기로 추가",
      }));
      applied++;
    });
    const bandRecs = (AGE_BANDS[bandOf(c.birthYear)] || AGE_BANDS["40"]).rec;
    (p.items || []).forEach((it0, i) => {
      const nm = "i" + i;
      if (!checked(nm)) return;
      const amount = Math.max(0, num(fval(nm + ".amount")));
      const unit = fval(nm + ".unit") || it0.unit || "만원";
      it0.amount = amount; it0.unit = unit;
      const base = PRESET_BASE[it0.key];
      const name = (base && base.name) || it0.name;
      const group = (base && base.group) || normGroup(it0.group);
      let it = c.items.filter((x) => x.key === it0.key)[0];
      if (!it) it = c.items.filter((x) => normName(x.name) === normName(name))[0];
      if (it) {
        const old = num(it.amount);
        it.amount = amount;
        if (num(it.proposed) === old) it.proposed = amount;
        if (unit) it.unit = unit;
      } else {
        c.items.push(normalizeItem({
          id: uid("i"), key: it0.key || ("x_" + uid("i")), group: group, name: name, unit: unit,
          amount: amount,
          rec: (base && bandRecs && bandRecs[it0.key] != null) ? bandRecs[it0.key] : (base ? base.rec : 0),
          proposed: amount, note: "",
        }));
      }
      applied++;
    });
    touch(c); save();
    st.ocr.applied = applied > 0;
    if (applied) {
      st.msg = "자동 읽기에서 " + applied + "개 항목을 반영했어요." + (notes.length ? " (" + notes.join(" ") + ")" : "");
    } else {
      st.msg = "반영할 항목이 없어요 — 체크한 항목을 확인해 주세요.";
    }
    return applied;
  }

  function buildEditInnerHtml(c) {
    const an = analyze(c);
    const prem = calcPremiums(c);
    const age = ageOf(c.birthYear);
    const band = bandOf(c.birthYear);
    const items = c.items || [];

    /* 기본정보 */
    const basicHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>고객 기본정보</h2><span class="cov-sec-sub">입력하면 이 기기에 자동 저장 · 브라우저 밖으로 나가지 않아요</span></div>' +
      '<div class="cov-card cov-grid2">' +
      '<label class="cov-field"><span>고객명 (가명 OK)</span><input data-chg="cust-name" value="' + esc(c.name) + '" placeholder="예: 홍길동 (샘플)" autocomplete="off"></label>' +
      '<div class="cov-field"><span>성별</span><div class="cov-seg" role="group" aria-label="성별">' +
      '<button type="button" data-act="cust-gender" data-val="M" class="' + (c.gender !== "F" ? "is-active" : "") + '" aria-pressed="' + (c.gender !== "F" ? "true" : "false") + '">남</button>' +
      '<button type="button" data-act="cust-gender" data-val="F" class="' + (c.gender === "F" ? "is-active" : "") + '" aria-pressed="' + (c.gender === "F" ? "true" : "false") + '">여</button>' +
      "</div></div>" +
      '<label class="cov-field"><span>출생연도</span><input type="number" inputmode="numeric" min="1920" max="2025" data-chg="cust-birth" value="' + esc(c.birthYear || "") + '" placeholder="예: 1985"></label>' +
      '<div class="cov-ro"><span>만 나이</span><b>' + (age !== null ? "만 " + age + "세" : "미입력") + '</b><small>' + esc((AGE_BANDS[band] || AGE_BANDS["40"]).label) + " 권장 기준 제안</small></div>" +
      '<div class="cov-ro"><span>월 총보험료</span><b>' + won(prem.before) + '</b><small>계약 ' + c.contracts.length + "건 합계 · 납입중 " + prem.active + " · 만기·기타 " + prem.ended + "</small></div>" +
      '<div class="cov-ro"><span>실손의료비</span><b>' + esc(an.silMeta.label) + '</b><small>아래 실손 항목에서 세대를 바꿔요</small></div>' +
      '<label class="cov-field cov-field--wide"><span>메모 (선택)</span><input data-chg="cust-memo" value="' + esc(c.memo) + '" placeholder="예: 자녀 2명 · 보험료 부담 줄이고 싶음" autocomplete="off"></label>' +
      "</div></div>";

    /* 계약 목록 */
    let contractForm = "";
    if (st.editContract) contractForm = contractFormHtml(c);
    const contractCards = c.contracts.length
      ? c.contracts.map(contractCardHtml).join("")
      : '<div class="cov-empty">아직 계약이 없어요.<br><b>[＋ 계약 추가]</b>로 보험사·상품명·월 보험료를 넣어 주세요.</div>';
    const contractsHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>계약(증권) 목록</h2><span class="cov-sec-sub">계약 ' + c.contracts.length + "건 · 월 합계 " + won(prem.before) + "</span></div>" +
      '<div class="cov-btnrow" style="margin-bottom:9px">' +
      '<button type="button" class="cov-btn cov-btn--sm is-accent" data-act="contract-add">＋ 계약 추가</button>' +
      "</div>" +
      contractForm +
      contractCards +
      "</div>";

    /* 권장 기준 프리셋 · 특약 추가 */
    const presetHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>핵심 특약 보장분석</h2><span class="cov-sec-sub">가입금액 vs 권장금액 · 부족/적정/과잉</span></div>' +
      '<div class="cov-btnrow" style="margin-bottom:9px">' +
      '<span class="cov-sec-sub">권장 기준 프리셋</span>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="preset" data-band="30">20~30대</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="preset" data-band="40">40대</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="preset" data-band="50">50대</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="preset" data-band="60">60대+</button>' +
      '<span class="cov-sec-sub">누르면 권장값이 바뀌어요(각 행에서 직접 수정 가능)</span>' +
      '</div>' +
      '<div class="cov-btnrow" style="margin-top:9px">' +
      '<button type="button" class="cov-btn cov-btn--sm is-accent" data-act="item-add-open">＋ 핵심특약 추가</button>' +
      "</div>" +
      excludedRestoreHtml(c) +
      "</div>";

    /* 특약 그룹 */
    let groupsHtml = "";
    groupsHtml += silsonBlockHtml(c);
    GROUPS.forEach((g) => {
      if (g.key === "silson") return;
      const list = items.filter((it) => !it.excluded && (GROUP_BY_KEY[it.group] ? it.group : "custom") === g.key);
      if (!list.length) return;
      groupsHtml += '<div class="cov-grp">' +
        '<div class="cov-grp-head">' +
        '<span class="cov-grp-ico" aria-hidden="true">' + g.icon + "</span>" +
        '<span class="cov-grp-title">' + esc(g.label) + "</span>" +
        '<span class="cov-grp-sub">' + esc(g.sub) + "</span>" +
        "</div>" +
        '<div class="cov-grp-items">' + list.map(itemRowHtml).join("") + "</div></div>";
    });
    const addForm = st.itemFormOpen ? itemAddFormHtml() : "";
    const analysisHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>특약별 상세</h2><span class="cov-sec-sub">바를 길게 누르면 권장선과 비교돼요 · 이름·숫자를 고치면 자동 저장</span></div>' +
      addForm +
      groupsHtml +
      "</div>";

    return basicHtml + contractsHtml + presetHtml + analysisHtml;
  }

  function renderMain() {
    const box = $("#covPanelReport");
    if (!box) return;
    const c = activeCustomer();
    if (!c) { box.innerHTML = emptyCustomerHtml(); return; }
    const prem = calcPremiums(c);
    const chk = checklistTotals(c);
    const items = (c.items || []).filter((it) => !it.excluded);
    const compareSummary = "월 변동 " + (prem.diff === 0 ? "없음" : signedShort(prem.diff)) + " · 계약 " + c.contracts.length + "건";
    box.innerHTML =
      autoReadHtml(c) +
      summarySectionHtml(c) +
      '<div class="cov-v2panels">' +
        renderPanel("compare", "⚖️ 특약 비교표 (현재 vs 제안)", compareSummary, buildCompareInnerHtml(c)) +
        renderPanel("edit", "✏️ 상세 계약·특약 직접 편집", "계약 " + c.contracts.length + "건 · 특약 " + items.length + "개", buildEditInnerHtml(c)) +
        renderPanel("check", "✅ 상담 체크리스트 (금소법·단계별)", "완료 " + chk.done + "/" + chk.total + " (" + chk.pct + "%)", buildCheckInnerHtml(c)) +
        renderPanel("import", "📋 시트·노션·백업 가져오기/내보내기", "CSV·TSV·JSON · 양식·백업", buildImportInnerHtml(c)) +
      "</div>";
  }

  /* ── 렌더: 상담 체크리스트 ──────────────────────────── */
  function chkStageHtml(stage, done, open) {
    const itemsHtml = stage.items.map((it) => {
      const on = !!done[it.id];
      return '<label class="cov-chk' + (on ? " is-done" : "") + '">' +
        '<input type="checkbox" data-chk="' + esc(it.id) + '"' + (on ? " checked" : "") + ">" +
        "<span>" + esc(it.text) + "</span></label>";
    }).join("");
    const q = stage.questions || [];
    const qHtml = q.length
      ? '<div class="cov-qguide"><b>💬 질문 가이드</b><ul>' + q.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul></div>"
      : "";
    const cnt = stage.items.filter((it) => done[it.id]).length;
    return '<details class="cov-details cov-chk-stage" data-stage="' + esc(stage.id) + '"' + (open ? " open" : "") + ">" +
      "<summary>" +
      '<span class="cov-chk-title">' + stage.icon + " " + esc(stage.title) + "</span>" +
      '<span class="cov-chk-count" data-cnt="' + esc(stage.id) + '">' + cnt + "/" + stage.items.length + "</span>" +
      '<button type="button" class="cov-chk-mini" data-act="chk-stage-all" data-stage="' + esc(stage.id) + '" title="이 섹션 전체 체크/해제">섹션 전체</button>' +
      "</summary>" +
      '<div class="cov-chk-body">' +
      '<div class="cov-chk-list">' + itemsHtml + "</div>" +
      qHtml +
      "</div></details>";
  }
  function buildCheckInnerHtml(c) {
    const done = c.checklist || {};
    const t = checklistTotals(c);
    const isOpen = (id) => st.openStages[id] !== false;
    const overall =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>상담 체크리스트</h2><span class="cov-sec-sub">단계별 진행 · 고객별 자동 저장</span></div>' +
      '<div class="cov-card cov-chk-overall">' +
      '<span class="cov-chk-overall-txt" id="covChkOverallTxt">완료 ' + t.done + " / " + t.total + " (" + t.pct + "%)</span>" +
      '<div class="cov-chk-progress"><i id="covChkBar" style="width:' + t.pct + '%"></i></div>' +
      '<button type="button" class="cov-btn cov-btn--sm is-accent" data-act="chk-all">✓ 전체 체크</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="chk-none">전체 해제</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="chk-clear">↺ 초기화</button>' +
      "</div>" +
      '<p class="cov-note-text">※ 체크 상태는 이 고객의 데이터에 함께 저장돼요. 초기화는 이 고객의 체크만 지워요.</p>' +
      "</div>";
    const complianceHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>⚖️ 금소법·준법 체크</h2><span class="cov-sec-sub">설명·안내 의무 — 상품 권유 전에 확인</span></div>' +
      chkStageHtml(CHECK_COMPLIANCE, done, isOpen(CHECK_COMPLIANCE.id)) +
      "</div>";
    const stagesHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>📋 단계별 체크리스트</h2><span class="cov-sec-sub">초회 상담 → 증권 수집 → 보장분석 → 리모델링 → 청약·심사 → 사후관리 → 부가 혜택 안내</span></div>' +
      CHECK_STAGES.map((s) => chkStageHtml(s, done, isOpen(s.id))).join("") +
      "</div>";
    return overall + complianceHtml + stagesHtml;
  }
  function refreshCheckUI(c) {
    const t = checklistTotals(c);
    const txt = $("#covChkOverallTxt");
    if (txt) txt.textContent = "완료 " + t.done + " / " + t.total + " (" + t.pct + "%)";
    const bar = $("#covChkBar");
    if (bar) bar.style.width = t.pct + "%";
    Object.keys(t.byStage).forEach((id) => {
      const node = $('#covPanelCheck [data-cnt="' + id + '"]');
      if (node) node.textContent = t.byStage[id].d + "/" + t.byStage[id].t;
    });
  }

  /* ── 렌더: 특약 비교표 ──────────────────────────────── */
  function buildCompareInnerHtml(c) {
    const prem = calcPremiums(c);
    const items = (c.items || []).filter((it) => !it.excluded);
    const silCur = SILSON_KEYS.indexOf(str(c.silson)) >= 0 ? str(c.silson) : "none";
    const silProp = SILSON_KEYS.indexOf(str(c.silsonProposed)) >= 0 ? str(c.silsonProposed) : silCur;
    const silAct = silsonAction(silCur, silProp);

    const diffCls = prem.diff < 0 ? "is-good" : prem.diff > 0 ? "is-bad" : "";
    const totalCls = prem.totalDiff < 0 ? "is-good" : prem.totalDiff > 0 ? "is-bad" : "";
    const kpis =
      '<div class="cov-kpis">' +
      '<div class="cov-kpi"><div class="cov-kpi-label">현재 월 보험료 (Before)</div><div class="cov-kpi-val">' + won(prem.before) + "<small>납입중 계약 " + prem.active + "건 합계</small></div></div>" +
      '<div class="cov-kpi is-accent"><div class="cov-kpi-label">제안 월 보험료 (After)</div><div class="cov-kpi-val">' + won(prem.after) + "<small>유지·감액·신규 반영</small></div></div>" +
      '<div class="cov-kpi ' + diffCls + '"><div class="cov-kpi-label">월 변동</div><div class="cov-kpi-val">' + (prem.diff === 0 ? "변동 없음" : signedWon(prem.diff)) + "<small>" + (prem.diff < 0 ? "월 절감액" : prem.diff > 0 ? "월 증가액" : "현재와 동일") + "</small></div></div>" +
      '<div class="cov-kpi ' + diffCls + '"><div class="cov-kpi-label">연 환산</div><div class="cov-kpi-val">' + (prem.annualDiff === 0 ? "변동 없음" : signedShort(prem.annualDiff)) + "<small>월 변동 × 12</small></div></div>" +
      '<div class="cov-kpi ' + totalCls + '"><div class="cov-kpi-label">총납입료 차이</div><div class="cov-kpi-val">' + (prem.totalDiff === 0 ? "차이 없음" : signedShort(prem.totalDiff)) + "<small>현재 " + wonShort(prem.beforeTotal) + " → 제안 " + wonShort(prem.afterTotal) + "</small></div></div>" +
      "</div>";

    /* 계약별 리모델링안 */
    const planRows = c.contracts.map((k) => {
      const plan = normPlan(k.plan);
      const inactive = k.status === "만기" || k.status === "해지" || k.status === "실효";
      let after = 0;
      if (plan === "신규") after = num(k.monthlyPremium);
      else if (!inactive && plan !== "해지") after = plan === "감액" ? (k.planPremium === null || k.planPremium === undefined ? num(k.monthlyPremium) : num(k.planPremium)) : num(k.monthlyPremium);
      const planCls = plan === "해지" ? "is-under" : plan === "감액" ? "is-over" : plan === "신규" ? "is-new" : "is-muted";
      return "<tr" + (plan !== "유지" ? ' class="is-change"' : "") + ">" +
        '<td><div class="cov-tname">' + esc(k.insurer) + " · " + esc(cleanProductName(k.product, k.insurer)) + "<small>" + esc(k.status) + " · " + esc(renewBadgeText(k.renew)) + "</small></div></td>" +
        '<td class="cvr-num">' + won(k.monthlyPremium) + "</td>" +
        '<td><span class="cov-badge ' + planCls + '">' + esc(plan) + "</span></td>" +
        '<td class="cvr-num">' + won(after) + "</td>" +
        "</tr>";
    }).join("");
    const contractsPlanHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>계약별 리모델링안</h2><span class="cov-sec-sub">Before/After는 이 표의 유지·감액·해지·신규로 계산돼요</span></div>' +
      '<div class="cov-tablewrap"><table class="cov-table" style="min-width:520px">' +
      "<thead><tr><th>보험사 · 상품명</th><th>현재 월보험료</th><th>리모델링안</th><th>제안 후 월보험료</th></tr></thead>" +
      "<tbody>" + (planRows || '<tr><td colspan="4" style="text-align:center;color:var(--muted)">계약이 없어요. 리포트 탭에서 계약을 추가하세요.</td></tr>') + "</tbody>" +
      "</table></div>" +
      '<div class="cov-btnrow" style="margin-top:8px"><button type="button" class="cov-btn cov-btn--sm" data-act="go-report">✏️ 계약 편집하러 가기</button></div>' +
      "</div>";

    /* 매트릭스 */
    const silOptions = [["none", "미가입"], ["1", "1세대"], ["2", "2세대"], ["3", "3세대"], ["4", "4세대"], ["5", "5세대"]]
      .map((p) => '<option value="' + p[0] + '"' + (p[0] === silProp ? " selected" : "") + ">" + p[1] + "</option>").join("");
    const silRow = "<tr" + (silAct.key !== "keep" ? ' class="' + (silAct.key === "cancel" ? "is-cancel" : "is-change") + '"' : "") + ">" +
      '<td><div class="cov-tname">실손의료비<small>실손의료비</small></div></td>' +
      '<td class="cvr-num">' + esc((SILSON[silCur] || SILSON.none).label) + "</td>" +
      '<td><select class="cov-mini-select" data-chg="silson-proposed" aria-label="실손의료비 제안 세대">' + silOptions + "</select></td>" +
      '<td><span class="cov-badge ' + silAct.cls + '">' + esc(silAct.label) + "</span></td>" +
      '<td><input class="cov-note-input" type="text" data-chg="silson-note" value="' + esc(c.silsonNote || "") + '" placeholder="예: 4세대 유지"></td>' +
      '<td class="cvr-num">-</td>' +
      "</tr>";

    const itemRows = items.map((it) => {
      const a = Math.max(0, num(it.amount));
      const p = Math.max(0, num(it.proposed));
      const act = actionInfo(a, p);
      const cls = act.key === "cancel" ? "is-cancel" : act.key === "keep" ? "" : "is-change";
      return "<tr class=\"" + cls + "\">" +
        '<td><div class="cov-tname">' + esc(it.name) + "<small>" + esc(groupLabel(it.group)) + "</small></div></td>" +
        '<td class="cvr-num">' + esc(a.toLocaleString("ko-KR")) + '<span class="cov-unit">' + esc(it.unit || "만원") + "</span></td>" +
        '<td><input class="cov-num-input" type="number" inputmode="numeric" min="0" step="any" data-chg="item-proposed" data-id="' + esc(it.id) + '" value="' + p + '" aria-label="' + esc(it.name) + ' 제안 금액"></td>' +
        '<td><span class="cov-badge ' + act.cls + '">' + esc(act.label) + "</span></td>" +
        '<td><input class="cov-note-input" type="text" data-chg="item-note" data-id="' + esc(it.id) + '" value="' + esc(it.note || "") + '" placeholder="예: 유사암 한도 확인"></td>' +
        '<td><button type="button" class="cov-item-del" data-act="item-exclude" data-id="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' 제외">제외</button></td>' +
        "</tr>";
    }).join("");

    /* 변동 요약 */
    const counts = { cancel: 0, reduce: 0, increase: 0, new: 0 };
    items.forEach((it) => {
      const act = actionInfo(num(it.amount), num(it.proposed));
      if (counts[act.key] !== undefined) counts[act.key]++;
    });
    if (silAct.key === "cancel") counts.cancel++;
    if (silAct.key === "new") counts.new++;
    const changeSummary = "변동: 해지 " + counts.cancel + " · 감액 " + counts.reduce + " · 증액 " + counts.increase + " · 신규 " + counts.new;

    const matrixHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>특약 비교표 (현재 vs 제안)</h2><span class="cov-sec-sub">' + esc(changeSummary) + "</span></div>" +
      '<div class="cov-tablewrap"><table class="cov-table">' +
      "<thead><tr><th>특약</th><th>현재</th><th>제안</th><th>변동</th><th>비고</th><th>제외</th></tr></thead>" +
      "<tbody>" + silRow + itemRows + "</tbody>" +
      "</table></div>" +
      '<p class="cov-note-text">※ 제안 칸을 0으로 두면 <b>해지</b>, 현재 0에서 올리면 <b>신규</b>, 내리면 <b>감액</b>, 올리면 <b>증액</b>으로 자동 표시돼요. 보험료 Before/After는 위 「계약별 리모델링안」의 유지·감액·해지·신규를 따라요.</p>' +
      "</div>";

    /* 비고·주의사항 */
    const notesHtml =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>비고 · 주의사항</h2><span class="cov-sec-sub">리포트에 그대로 들어가요 · 면책기간·감액기간·고지의무·유사암 한도</span></div>' +
      '<div class="cov-card">' +
      '<label class="cov-field"><span>비고 · 주의사항 (고객에게 안내할 내용)</span>' +
      '<textarea data-chg="compare-notes" rows="7" aria-label="비교 비고 및 주의사항">' + esc(c.compareNotes || "") + "</textarea></label>" +
      '<div class="cov-btnrow" style="margin-top:8px">' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="notes-default">기본 주의사항 문구 넣기</button>' +
      "</div>" +
      '<ul class="cov-note-text" style="list-style:disc;padding-left:18px;margin-top:10px">' +
      "<li>해지 불이익: 해지환급금 손실 · 재가입 불가(갱신형 실손 등)</li>" +
      "<li>면책기간: 새 계약은 질병·암 등 면책기간이 있을 수 있음</li>" +
      "<li>감액기간: 가입 후 1~2년간 보장을 50%로 감액하는 상품 확인</li>" +
      "<li>고지의무: 최근 5년 내 진단·입원·수술 이력 정확 고지</li>" +
      "<li>유사암 한도: 일반암과 유사암(소액암) 지급 한도·횟수 구분</li>" +
      "<li>갱신 인상: 갱신형 특약은 나이·손해율에 따라 보험료 인상 가능</li>" +
      "</ul>" +
      "</div></div>";

    return kpis + contractsPlanHtml + matrixHtml + notesHtml;
  }

  /* ── 렌더: 불러오기·백업 ────────────────────────────── */
  function parsedPreviewHtml(parsed, source) {
    if (!parsed) return "";
    if (parsed.kind === "backup") {
      const n = (parsed.backup && parsed.backup.customers) ? parsed.backup.customers.length : 0;
      return '<div class="cov-preview-tbl">' +
        '<div class="cov-preview-sum">💾 백업 파일 — 고객 ' + n + "명</div>" +
        '<div class="cov-preview-actions"><button type="button" class="cov-btn is-primary cov-btn--sm" data-act="backup-restore-direct">전체 복원 (이 백업으로 교체)</button>' +
        '<span class="cov-sec-sub">지금 이 기기의 고객 목록이 백업으로 바뀌어요</span></div></div>';
    }
    if (parsed.kind === null || !parsed.rows || !parsed.rows.length) {
      return '<p class="cov-warn">' + esc(parsed.message || "내용을 알아보지 못했어요.") + "</p>";
    }
    const rows = parsed.rows;
    const head = parsed.kind === "contracts"
      ? ["보험사", "상품명", "월보험료", "납입(년)", "만기", "갱신", "상태", "리모델링안"]
      : ["특약군", "특약명", "가입금액", "단위", "권장금액", "제안금액"];
    const body = rows.slice(0, 30).map((r) => (parsed.kind === "contracts"
      ? "<tr><td>" + esc(r.insurer) + "</td><td>" + esc(cleanProductName(r.product, r.insurer)) + "</td><td>" + num(r.monthlyPremium).toLocaleString("ko-KR") + "</td><td>" + esc(r.payYears > 0 ? r.payYears + "년" : "미입력") + "</td><td>" + esc(r.maturity) + "</td><td>" + esc(renewBadgeText(r.renew)) + "</td><td>" + esc(r.status) + "</td><td>" + esc(r.plan) + (r.planPremium !== null && r.planPremium !== undefined ? " → " + num(r.planPremium).toLocaleString("ko-KR") : "") + "</td></tr>"
      : "<tr><td>" + esc(groupLabel(r.group)) + "</td><td>" + esc(r.name) + "</td><td>" + num(r.amount).toLocaleString("ko-KR") + "</td><td>" + esc(r.unit) + "</td><td>" + num(r.rec).toLocaleString("ko-KR") + "</td><td>" + (r.proposed !== null && r.proposed !== undefined ? num(r.proposed).toLocaleString("ko-KR") : "-") + "</td></tr>"
    )).join("");
    return '<div class="cov-preview-tbl">' +
      '<div class="cov-preview-sum">' + esc(parsed.message || "미리보기") + "</div>" +
      '<div class="cov-preview-scroll"><table><thead><tr>' + head.map((h) => "<th>" + h + "</th>").join("") + "</tr></thead><tbody>" + body + "</tbody></table></div>" +
      (rows.length > 30 ? '<p class="cov-note-text" style="padding:6px 12px">앞 30건만 표시했어요. 반영하면 ' + rows.length + "건 모두 들어가요.</p>" : "") +
      '<div class="cov-preview-actions">' +
      '<button type="button" class="cov-btn is-primary cov-btn--sm" data-act="' + (source === "upload" ? "upload-apply" : "paste-apply") + '">현재 고객에 반영</button>' +
      '<span class="cov-sec-sub">' + (activeCustomer() ? "활성 고객: " + esc(activeCustomer().name) : "먼저 고객을 추가하세요") + "</span>" +
      "</div></div>";
  }

  function quickFormHtml() {
    const gOpts = GROUPS.filter((g) => g.key !== "silson")
      .map((g) => '<option value="' + g.key + '">' + esc(g.label) + "</option>").join("");
    return '<div class="cov-card cov-card--flat">' +
      '<p class="cov-form-title">⌨️ 빠른 입력 (미리보기를 보며 옮겨 적기)</p>' +
      '<div class="cov-grid2">' +
      '<label class="cov-field"><span>보험사</span><input data-q="insurer" placeholder="예: 샘플손해보험" autocomplete="off"></label>' +
      '<label class="cov-field"><span>상품명</span><input data-q="product" placeholder="예: 샘플 종합보험" autocomplete="off"></label>' +
      '<label class="cov-field"><span>월 보험료 (원)</span><input type="number" inputmode="numeric" min="0" step="1000" data-q="monthlyPremium" placeholder="예: 55000"></label>' +
      '<label class="cov-field"><span>납입기간 (년)</span><input type="number" inputmode="numeric" min="0" data-q="payYears" placeholder="예: 20"></label>' +
      '<label class="cov-field"><span>만기</span><input data-q="maturity" placeholder="예: 100세" autocomplete="off"></label>' +
      '<label class="cov-field"><span>갱신 유형</span><select data-q="renew">' + opts(["비갱신", "갱신"], "비갱신") + "</select></label>" +
      '<label class="cov-field"><span>상태</span><select data-q="status">' + opts(["납입중", "만기", "해지", "실효"], "납입중") + "</select></label>" +
      '<label class="cov-field"><span>리모델링안</span><select data-q="plan">' + opts(["유지", "감액", "해지", "신규"], "유지") + "</select></label>" +
      "</div>" +
      '<div class="cov-btnrow" style="margin-top:8px"><button type="button" class="cov-btn is-primary cov-btn--sm" data-act="q-contract-add">＋ 계약 추가</button></div>' +
      '<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">' +
      '<p class="cov-form-title">특약 한 줄 추가</p>' +
      '<div class="cov-grid2">' +
      '<label class="cov-field"><span>특약군</span><select data-q="group">' + gOpts + "</select></label>" +
      '<label class="cov-field"><span>특약명</span><input data-q="iname" placeholder="예: 암 진단비(일반암)" autocomplete="off"></label>' +
      '<label class="cov-field"><span>가입금액 (만원)</span><input type="number" inputmode="numeric" min="0" step="any" data-q="iamount" placeholder="예: 2000"></label>' +
      '<label class="cov-field"><span>권장금액 (만원)</span><input type="number" inputmode="numeric" min="0" step="any" data-q="irec" placeholder="예: 3000"></label>' +
      "</div>" +
      '<div class="cov-btnrow" style="margin-top:8px"><button type="button" class="cov-btn is-primary cov-btn--sm" data-act="q-item-add">＋ 특약 추가</button></div>' +
      "</div>";
  }

  function uploadPreviewHtml() {
    const u = st.upload;
    if (!u) return "";
    let left = "";
    let title = '<div class="cov-preview-file"><b>📎 ' + esc(u.name) + '</b><button type="button" class="cov-btn cov-btn--sm" data-act="upload-clear">닫기</button></div>';
    if (u.kind === "image") {
      left = title +
        '<img class="cov-img-preview" src="' + esc(u.url) + '" alt="첨부 이미지 미리보기">' +
        '<p class="cov-note-text">이미지는 이 브라우저 안에서만 미리 보고 어디로도 전송되지 않아요. 자동 판독(OCR)은 외부 API 없이는 하지 않으니, 미리보기를 보며 오른쪽(모바일은 아래) 빠른 입력에 옮겨 적어 주세요.</p>';
    } else if (u.kind === "pdf") {
      left = title +
        '<iframe class="cov-pdf-preview" src="' + esc(u.url) + '" title="PDF 미리보기"></iframe>' +
        '<p class="cov-note-text"><a class="cov-preview-link" href="' + esc(u.url) + '" target="_blank" rel="noopener">↗ PDF 새 창에서 열기</a> · PDF는 브라우저 내장 뷰어로 미리 봐요. 자동 텍스트 추출·OCR은 하지 않으니 화면을 보며 빠른 입력에 옮겨 적어 주세요. 파일은 어디로도 전송되지 않아요.</p>';
    } else if (u.kind === "csv" || u.kind === "json") {
      left = title + parsedPreviewHtml(u.parsed, "upload");
    } else if (u.kind === "loading") {
      left = title + '<p class="cov-note-text">파일을 읽는 중…</p>';
    } else {
      left = title + '<p class="cov-warn">CSV·JSON·이미지·PDF 파일만 지원해요.</p>';
    }
    return '<div class="cov-upload-preview">' + left + "</div>";
  }

  const uploadParsed = () => (st.upload && st.upload.parsed) || null;

  function buildImportInnerHtml(c) {
    const custName = c ? c.name : "없음";
    const totalContracts = store.customers.reduce((s, x) => s + x.contracts.length, 0);
    const totalItems = store.customers.reduce((s, x) => s + x.items.length, 0);
    const summary =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>📥 불러오기 · 백업</h2><span class="cov-sec-sub">외부 전송 없는 로컬 우선 구조</span></div>' +
      '<div class="cov-kv"><span>저장된 고객 <b>' + store.customers.length + "명</b></span><span>계약 <b>" + totalContracts + "건</b></span><span>특약 <b>" + totalItems + "건</b></span><span>활성 고객 <b>" + esc(custName) + "</b></span></div>" +
      '<p class="cov-note-text">※ 업로드한 파일과 입력한 고객 정보는 이 브라우저(localStorage)에만 저장되고 서버·외부 API로 보내지 않아요. 다른 기기로 옮기려면 아래 [JSON 백업 내려받기]로 파일을 받아 옮기세요.</p>' +
      "</div>";

    const uploadSec =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>📎 CSV · JSON 파일 올리기</h2><span class="cov-sec-sub">시트·백업 파일을 바로 파싱해 미리보기 · 사진·PDF는 맨 위 자동 읽기로</span></div>' +
      '<label class="cov-drop' + (st.drag ? " is-drag" : "") + '" id="covDrop2" for="covFile2">' +
      '<input type="file" id="covFile2" accept=".csv,.tsv,.json" multiple hidden>' +
      '<span class="cov-drop-ico" aria-hidden="true">📥</span>' +
      "<strong>CSV·JSON 파일을 여기에 올리세요</strong>" +
      "<small>계약 표·특약 표 CSV, JSON 백업 파일을 바로 읽어 미리보기로 보여줘요</small>" +
      "</label>" +
      uploadPreviewHtml() +
      "</div>";

    const pasteSec =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>📋 시트·노션 표 붙여넣기 (TSV·CSV)</h2><span class="cov-sec-sub">첫 줄에 머리글 포함 · 미리보기 후 반영</span></div>' +
      '<div class="cov-card">' +
      '<label class="cov-field"><span>구글 시트·엑셀·노션 표를 복사해서 붙여넣기</span>' +
      '<textarea class="cov-paste" id="covPasteInput" placeholder="' + esc(PASTE_PLACEHOLDER) + '" spellcheck="false">' + esc(st.pasteText) + "</textarea></label>" +
      '<div class="cov-btnrow" style="margin-top:8px">' +
      '<button type="button" class="cov-btn is-accent" data-act="paste-preview">🔍 미리보기</button>' +
      '<button type="button" class="cov-btn" data-act="paste-apply"' + (st.paste ? "" : " disabled") + ">현재 고객에 반영</button>" +
      '<button type="button" class="cov-btn" data-act="paste-clear">지우기</button>' +
      "</div>" +
      '<p class="cov-note-text">계약 표 머리글: 보험사, 상품명, 월보험료, 납입기간(년), 만기, 갱신유형, 상태, 리모델링안, 변경후월보험료 · 특약 표 머리글: 특약군, 특약명, 가입금액(만원), 단위, 권장금액(만원), 제안금액(만원)</p>' +
      (st.paste ? parsedPreviewHtml(st.paste, "paste") : "") +
      "</div></div>";

    const backupSec =
      '<div class="cov-sec">' +
      '<div class="cov-sec-head"><h2>📑 양식 다운로드 · JSON 백업</h2><span class="cov-sec-sub">다른 기기로 옮기거나 보관할 때</span></div>' +
      '<div class="cov-card">' +
      '<div class="cov-btnrow">' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="tpl-contracts">⬇ 계약 표 CSV 양식</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="tpl-items">⬇ 특약 표 CSV 양식</button>' +
      '<button type="button" class="cov-btn cov-btn--sm is-accent" data-act="backup-download">⬇ JSON 백업 내려받기</button>' +
      '<button type="button" class="cov-btn cov-btn--sm" data-act="backup-copy">📋 JSON 복사</button>' +
      "</div>" +
      '<p class="cov-note-text">※ 내려받은 파일에는 이 브라우저에 저장된 고객 정보가 들어 있어요. 공유·전송에 주의하세요.</p>' +
      '<label class="cov-field" style="margin-top:10px"><span>JSON 백업 불러오기 (붙여넣기)</span>' +
      '<textarea class="cov-paste" id="covJsonInput" rows="5" placeholder=\'{"version":1,"customers":[...]}\' spellcheck="false"></textarea></label>' +
      '<div class="cov-btnrow" style="margin-top:8px">' +
      '<button type="button" class="cov-btn is-danger" data-act="json-restore">JSON 불러오기 (전체 복원)</button>' +
      "</div>" +
      '<p class="cov-note-text">불러오면 지금 이 기기의 고객 목록이 백업 내용으로 바뀌어요.</p>' +
      "</div></div>";

    const quickSec =
      '<div class="cov-sec">' +
      '<details class="cov-details" data-panel="quick"' + (st.panels.quick ? " open" : "") + ">" +
      '<summary><span class="cov-chk-title">⌨️ 빠른 입력 (직접 입력하고 싶을 때)</span><span class="cov-chk-count">계약·특약 한 줄씩 추가</span></summary>' +
      '<div class="cov-chk-body">' + quickFormHtml() + "</div></details>" +
      "</div>";

    return summary + uploadSec + quickSec + pasteSec + backupSec;
  }

  /* ── A4 리포트 시트 ─────────────────────────────────── */
  function buildReportSheet(c) {
    const an = analyze(c);
    const prem = calcPremiums(c);
    const age = ageOf(c.birthYear);
    const genderTxt = c.gender === "F" ? "여" : "남";
    const cs = c.contracts || [];
    const items = (c.items || []).filter((it) => !it.excluded);
    const chk = checklistTotals(c);
    const summaryText = summaryFinalText(c);
    const notesText = c.compareNotes || DEFAULT_NOTES;
    const noteLines = notesText.split("\n").map((l) => l.replace(/^[\s·•\-]+/, "").trim()).filter((l) => l.length);

    const silCur = SILSON_KEYS.indexOf(str(c.silson)) >= 0 ? str(c.silson) : "none";
    const silProp = SILSON_KEYS.indexOf(str(c.silsonProposed)) >= 0 ? str(c.silsonProposed) : silCur;
    const silLabel = (SILSON[silCur] || SILSON.none).label;
    const silAct = silsonAction(silCur, silProp);

    /* 특약 분석 행 */
    const order = ["dx3", "surgery", "life", "liability", "care", "custom"];
    let analysisRows = '<tr><td>실손의료비</td><td>실손의료비</td><td class="cvr-num">' + esc(silLabel) + '</td><td class="cvr-num">가입 유지</td>' +
      '<td><span class="cvr-tag ' + (silCur === "none" ? "is-under" : "is-ok") + '">' + (silCur === "none" ? "부족" : "적정") + "</span></td>" +
      '<td class="cvr-num">' + (silCur === "none" ? "미가입" : "-") + "</td></tr>";
    order.forEach((gk) => {
      items.filter((it) => (GROUP_BY_KEY[it.group] ? it.group : "custom") === gk).forEach((it) => {
        const a = Math.max(0, num(it.amount));
        const r = Math.max(0, num(it.rec));
        const stt = statusOf(it);
        const unit = it.unit || "만원";
        let diff = "-";
        if (stt.key === "under") diff = "-" + amtText(Math.max(0, r - a), unit);
        else if (stt.key === "over") diff = "+" + amtText(Math.max(0, a - r), unit);
        const tagCls = stt.key === "under" ? "is-under" : stt.key === "over" ? "is-over" : "is-ok";
        analysisRows += "<tr><td>" + esc(groupLabel(it.group)) + "</td><td>" + esc(it.name) + '</td><td class="cvr-num">' + esc(amtText(a, unit)) + '</td><td class="cvr-num">' + esc(amtText(r, unit)) +
          '</td><td><span class="cvr-tag ' + tagCls + '">' + esc(stt.label) + '</span></td><td class="cvr-num">' + esc(diff) + "</td></tr>";
      });
    });

    /* 계약 목록 행 */
    const contractRows = cs.map((k) => {
      const plan = normPlan(k.plan);
      let planTxt = "유지";
      if (plan === "감액") planTxt = "감액 → " + wonShort(k.planPremium === null || k.planPremium === undefined ? num(k.monthlyPremium) : num(k.planPremium));
      else if (plan === "해지") planTxt = "해지";
      else if (plan === "신규") planTxt = "신규 " + wonShort(k.monthlyPremium);
      return "<tr><td>" + esc(k.insurer) + "</td><td>" + esc(cleanProductName(k.product, k.insurer)) + '</td><td class="cvr-num">' + won(k.monthlyPremium) +
        "</td><td>" + esc(payText(k)) + "</td><td>" + esc(k.maturity || "미입력") + "</td><td>" + esc(renewBadgeText(k.renew)) + "</td><td>" + esc(k.status) +
        '</td><td>' + esc(planTxt) + "</td></tr>";
    }).join("");

    /* 보험점검 비교 요약 — 핵심특약 전체 포함 (제외 항목 제외) */
    const coreRows = [];
    coreRows.push('<tr><td>실손의료비</td><td class="cvr-num">' + esc(silLabel) + '</td><td class="cvr-num">-</td><td class="cvr-num">' + esc((SILSON[silProp] || SILSON.none).label) +
      '</td><td><span class="cvr-tag ' + (silAct.key === "cancel" ? "is-under" : silAct.key === "keep" ? "is-muted" : "is-new") + '">' + esc(silAct.label) + '</span></td><td class="cvr-noprint">-</td></tr>');
    items.forEach((it) => {
      const act = actionInfo(num(it.amount), num(it.proposed));
      const tagCls = act.key === "cancel" ? "is-under" : act.key === "new" ? "is-new" : act.key === "reduce" ? "is-over" : act.key === "increase" ? "is-ok" : "is-muted";
      coreRows.push("<tr><td>" + esc(it.name) + '</td><td class="cvr-num">' + esc(amtText(num(it.amount), it.unit)) + '</td><td class="cvr-num">' + esc(amtText(num(it.rec), it.unit)) +
        '</td><td class="cvr-num">' + esc(amtText(num(it.proposed), it.unit)) +
        '</td><td><span class="cvr-tag ' + tagCls + '">' + esc(act.label) + '</span></td>' +
        '<td class="cvr-noprint"><button type="button" class="cov-item-del cvr-exclude-btn" data-act="item-exclude" data-id="' + esc(it.id) + '">제외</button></td></tr>');
    });
    const changeTable = '<div class="cvr-table-wrap" style="margin-top:5px"><table class="cvr-table"><thead><tr><th>특약</th><th>현재</th><th>권장</th><th>제안</th><th>변동</th><th class="cvr-noprint">제외</th></tr></thead><tbody>' + coreRows.join("") + "</tbody></table></div>";

    const stages = ALL_CHK.map((s) => {
      const d = chk.byStage[s.id] || { d: 0, t: 0 };
      return '<div class="cvr-stage"><span>' + s.icon + " " + esc(s.title.replace(/^\d+단계\s*·\s*/, "")) + "</span><b>" + d.d + "/" + d.t + "</b></div>";
    }).join("");

    const diffShort = prem.diff === 0 ? "변동 없음" : signedShort(prem.diff);

    return '<div class="cov-pv-bar">' +
      "<b>👀 A4 미리보기</b><span>이 상태에서 인쇄하면 이 종이만 출력돼요.</span>" +
      '<span style="flex:1 1 0"></span>' +
      '<button type="button" class="cov-btn is-primary" data-act="print-report">🖨️ 인쇄 / PDF 저장</button>' +
      '<button type="button" class="cov-btn" data-act="preview-toggle">닫기</button>' +
      "</div>" +
      '<div class="cov-pv-sheet">' +
      '<header class="cvr-head">' +
      '<div class="cvr-brand"><span>든든한금융파트너스 · 보장분석 리포트</span><em>상담 참고용 · 로컬 데이터 기준</em></div>' +
      '<h1 class="cvr-title">🛡️ 보장분석 리포트</h1>' +
      '<p class="cvr-sub"><span><b>' + esc(c.name || "고객") + "</b> 님 · " + genderTxt + (age !== null ? " · 만 " + age + "세" : "") + '</span><span class="cvr-date">작성일 ' + todayKR() + "</span></p>" +
      "</header>" +

      '<div class="cvr-kpis">' +
      '<div class="cvr-kpi is-accent"><span>종합 점수</span><b>' + an.score + "점 · " + esc(an.grade) + "</b><small>부족 " + an.under.length + " · 적정 " + an.ok.length + " · 과잉 " + an.over.length + "</small></div>" +
      "<div class=\"cvr-kpi\"><span>월 총보험료</span><b>" + won(prem.before) + "</b><small>계약 " + cs.length + "건</small></div>" +
      '<div class="cvr-kpi"><span>실손의료비</span><b>' + esc(silLabel) + "</b><small>가입 유지 기준</small></div>" +
      '<div class="cvr-kpi"><span>리모델링 월 변동</span><b>' + esc(diffShort) + "</b><small>연 " + esc(prem.annualDiff === 0 ? "변동 없음" : signedShort(prem.annualDiff)) + "</small></div>" +
      "</div>" +

      '<section class="cvr-sec"><h3>1. 고객 기본정보</h3>' +
      '<div class="cvr-grid">' +
      "<div><i>고객명</i><b>" + esc(c.name || "-") + "</b></div>" +
      "<div><i>성별</i><b>" + genderTxt + "</b></div>" +
      "<div><i>출생연도</i><b>" + esc(c.birthYear || "-") + "</b></div>" +
      "<div><i>만 나이</i><b>" + (age !== null ? "만 " + age + "세" : "-") + "</b></div>" +
      "<div><i>월 총보험료</i><b>" + won(prem.before) + "</b></div>" +
      "<div><i>계약 현황</i><b>납입중 " + prem.active + " · 만기·기타 " + prem.ended + "</b></div>" +
      "<div><i>실손의료비</i><b>" + esc(silLabel) + "</b></div>" +
      "<div><i>메모</i><b>" + esc(c.memo || "-") + "</b></div>" +
      "</div></section>" +

      '<section class="cvr-sec"><h3>2. 핵심 특약 보장분석 (가입금액 vs 권장금액)</h3>' +
      '<div class="cvr-table-wrap"><table class="cvr-table"><thead><tr><th>특약군</th><th>특약명</th><th>가입금액</th><th>권장금액</th><th>판정</th><th>차이</th></tr></thead>' +
      "<tbody>" + analysisRows + "</tbody></table></div>" +
      '<p class="cvr-notes" style="border:0;background:none;padding:3px 0 0;font-size:8.6pt">※ 3대 진단비 합계: 가입 ' + esc(amtText(an.dx3Cur, "만원")) + " / 권장 " + esc(amtText(an.dx3Rec, "만원")) + " · 권장금액은 참고 기준이며 고객 상황에 따라 조정합니다.</p>" +
      "</section>" +

      '<section class="cvr-sec"><h3>3. 보유 계약 목록</h3>' +
      '<div class="cvr-table-wrap"><table class="cvr-table"><thead><tr><th>보험사</th><th>상품명</th><th>월보험료</th><th>납입</th><th>만기</th><th>갱신</th><th>상태</th><th>리모델링안</th></tr></thead>' +
      "<tbody>" + (contractRows || '<tr><td colspan="8" style="text-align:center;color:#7a7166">등록된 계약이 없습니다.</td></tr>') + "</tbody></table></div>" +
      "</section>" +

      '<section class="cvr-sec"><h3>4. 보험점검 비교 요약 (현재 vs 제안)</h3>' +
      '<div class="cvr-grid">' +
      "<div><i>현재 월 보험료</i><b>" + won(prem.before) + "</b></div>" +
      "<div><i>제안 월 보험료</i><b>" + won(prem.after) + "</b></div>" +
      "<div><i>월 변동</i><b>" + (prem.diff === 0 ? "변동 없음" : signedWon(prem.diff)) + "</b></div>" +
      "<div><i>연 환산</i><b>" + esc(prem.annualDiff === 0 ? "변동 없음" : signedShort(prem.annualDiff)) + "</b></div>" +
      "<div><i>총납입료 (현재)</i><b>" + wonShort(prem.beforeTotal) + "</b></div>" +
      "<div><i>총납입료 (제안)</i><b>" + wonShort(prem.afterTotal) + "</b></div>" +
      "<div><i>총납입료 차이</i><b>" + (prem.totalDiff === 0 ? "차이 없음" : signedShort(prem.totalDiff)) + "</b></div>" +
      "<div><i>핵심 특약</i><b>" + (items.length + 1) + "건</b></div>" +
      "</div>" +
      changeTable +
      "</section>" +

      '<section class="cvr-sec"><h3>5. 요약 멘트</h3>' +
      '<div class="cvr-summary">' + esc(summaryText) + "</div>" +
      "</section>" +

      '<section class="cvr-sec"><h3>6. 상담 체크리스트 진행 (' + chk.done + "/" + chk.total + " · " + chk.pct + "%)</h3>" +
      '<div class="cvr-stages">' + stages + "</div>" +
      "</section>" +

      '<section class="cvr-sec"><h3>7. 주의사항</h3>' +
      '<ul class="cvr-notes">' + (noteLines.length ? noteLines.map((l) => "<li>" + esc(l) + "</li>").join("") : "<li>별도 주의사항 없음</li>") + "</ul>" +
      "</section>" +

      '<footer class="cvr-foot">' +
      '<div class="cvr-sign"><span>고객 확인 <i></i></span><span>설계사 <i></i></span><span>날짜 <i></i></span></div>' +
      '<p class="cvr-disclaimer">※ 본 자료는 상담 정리를 위한 참고 자료이며 보험 가입 권유가 아닙니다. 권장금액은 일반적인 기준으로 고객의 소득·가족 구성·가입 목적에 따라 달라질 수 있습니다. 실제 보장 내용·보험료는 해당 상품의 약관과 보험증권을 기준으로 확인하세요. 이 리포트는 브라우저에만 저장된 데이터로 만들었습니다.</p>' +
      "</footer>" +
      "</div>";
  }

  /* ── 렌더: 전체 ─────────────────────────────────────── */
  function renderAll() {
    ensureActive();
    renderCustBar();
    const c = activeCustomer();
    const preview = st.reportPreview && !!c;
    const main = $("#covPanelReport");
    if (main) main.hidden = preview;
    const art = $("#covReport");
    if (art) {
      if (preview) { art.innerHTML = buildReportSheet(c); art.hidden = false; }
      else { art.hidden = true; art.innerHTML = ""; }
    }
    if (!preview) renderMain();
  }

  /* ── 인쇄 ───────────────────────────────────────────── */
  let printTimer = null;
  function doPrint() {
    const c = activeCustomer();
    if (!c) return;
    const art = $("#covReport");
    if (!art) return;
    art.innerHTML = buildReportSheet(c);
    art.hidden = false;
    document.body.classList.add("print-coverage");
    const cleanup = () => {
      document.body.classList.remove("print-coverage");
      if (printTimer) { clearTimeout(printTimer); printTimer = null; }
    };
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (e) { /* ignore */ }
    printTimer = setTimeout(cleanup, 4000);
  }

  /* ── 파일 선택·업로드 ──────────────────────────────── */
  function clearUpload() {
    if (st.upload && st.upload.url) {
      try { URL.revokeObjectURL(st.upload.url); } catch (e) { /* ignore */ }
    }
    st.upload = null;
  }
  function onFilePicked(fileList) {
    const files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    const dataFiles = files.filter((f) => isJsonFile(f) || isCsvFile(f));
    const scanFiles = files.filter((f) => isPdfFile(f) || isImageFile(f));
    if (dataFiles.length) pickDataFile(dataFiles[0]);
    if (scanFiles.length) handleAutoFiles(scanFiles);
    if (!dataFiles.length && !scanFiles.length) {
      clearUpload();
      st.upload = { kind: "other", name: (files[0] && files[0].name) || "파일" };
      st.msg = "CSV·JSON·이미지·PDF 파일만 지원해요.";
      renderAll();
    }
  }
  function pickDataFile(f) {
    const name = (f && f.name) || "파일";
    const isJson = isJsonFile(f);
    clearUpload();
    st.msg = "";
    st.upload = { kind: "loading", name: name };
    st.panels.import = true;
    renderAll();
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      if (isJson) {
        let parsed = null, err = "";
        try { parsed = JSON.parse(text); } catch (e) { err = e.message; }
        if (err) st.upload = { kind: "json", name: name, parsed: { kind: null, rows: [], message: "JSON 형식이 아니에요: " + err } };
        else st.upload = { kind: "json", name: name, parsed: parseJsonImport(parsed) };
      } else {
        st.upload = { kind: "csv", name: name, parsed: parseTable(text) };
      }
      renderAll();
      const p = $("#covPanelImport");
      if (p && p.scrollIntoView) { try { p.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { /* ignore */ } }
    };
    reader.onerror = () => {
      st.upload = { kind: "other", name: name };
      st.msg = "파일을 읽지 못했어요.";
      renderAll();
    };
    try { reader.readAsText(f, "utf-8"); } catch (e) { st.upload = { kind: "other", name: name }; renderAll(); }
  }

  /* ── 이벤트 ─────────────────────────────────────────── */
  function qVal(sel) {
    const n = $(sel, $("#viewCoverage"));
    return n ? String(n.value || "").trim() : "";
  }

  function onClick(e) {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const c = activeCustomer();

    /* 고객 관리 */
    if (act === "cust-select") {
      store.activeId = btn.dataset.id;
      st.editContract = null; st.itemFormOpen = false; st.reportPreview = false; st.armedDeleteCust = null; st.msg = ""; st.profileNotice = null;
      save(); renderAll();
      return;
    }
    if (act === "cust-add") {
      const nc = newCustomer({ name: "새 고객", birthYear: 1985 });
      store.customers.push(nc);
      store.activeId = nc.id;
      st.editContract = null; st.itemFormOpen = false; st.reportPreview = false; st.tab = "report"; st.msg = ""; st.profileNotice = null;
      save(); renderAll();
      return;
    }
    if (act === "cust-dup") {
      const src = store.customers.filter((x) => x.id === btn.dataset.id)[0];
      if (!src) return;
      const copy = JSON.parse(JSON.stringify(src));
      copy.id = uid("c");
      copy.name = (src.name || "고객") + " 복사";
      copy.contracts.forEach((k) => { k.id = uid("k"); });
      copy.items.forEach((it) => { it.id = uid("i"); if (it.key && it.key.indexOf("x_") === 0) it.key = "x_" + uid("i"); });
      copy.createdAt = todayISO(); copy.updatedAt = todayISO();
      store.customers.push(normalizeCustomer(copy));
      store.activeId = copy.id;
      st.editContract = null; st.armedDeleteCust = null; st.reportPreview = false;
      save(); renderAll();
      return;
    }
    if (act === "cust-del") {
      if (!c) return;
      if (st.armedDeleteCust !== c.id) {
        st.armedDeleteCust = c.id;
        renderAll();
        return;
      }
      store.customers = store.customers.filter((x) => x.id !== c.id);
      store.activeId = store.customers[0] ? store.customers[0].id : null;
      st.armedDeleteCust = null; st.editContract = null; st.reportPreview = false;
      save(); renderAll();
      return;
    }
    if (act === "cust-gender") {
      if (!c) return;
      c.gender = btn.dataset.val === "F" ? "F" : "M";
      touch(c); save(); renderAll();
      return;
    }

    /* 내부 서브탭 */
    if (act === "tab") {
      st.tab = btn.dataset.covtab || "report";
      st.reportPreview = false;
      st.armedDeleteCust = null;
      st.msg = "";
      renderAll();
      return;
    }

    /* 공통 */
    if (act === "go-report") {
      st.reportPreview = false; st.panels.edit = true; renderAll();
      const node = $("#covPanelEdit");
      if (node) node.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }

    /* v2 퀵 보정 (핵심 5특약) */
    if (act === "quick-amount") {
      if (!c) return;
      const it = c.items.filter((x) => x.key === btn.dataset.key)[0];
      if (!it) return;
      const v = Math.max(0, num(btn.dataset.val));
      const old = num(it.amount);
      it.amount = v;
      if (num(it.proposed) === old) it.proposed = v;
      touch(c); save();
      st.msg = it.name + "을 " + amtText(v, it.unit) + "(으)로 바꿨어요.";
      renderAll();
      return;
    }
    if (act === "quick-silson") {
      if (!c) return;
      const sv = SILSON_KEYS.indexOf(String(btn.dataset.val)) >= 0 ? String(btn.dataset.val) : "none";
      const old = c.silson;
      c.silson = sv;
      if (c.silsonProposed === old || !c.silsonProposed) c.silsonProposed = sv;
      touch(c); save();
      st.msg = "실손의료비를 " + (SILSON[sv] || SILSON.none).label + "(으)로 바꿨어요.";
      renderAll();
      return;
    }

    /* v2 자동 읽기 */
    if (act === "ocr-apply") {
      if (!c) return;
      const n = applyOcrToCustomer(c);
      renderAll();
      if (n) {
        const s = $("#covSummarySec");
        if (s && s.scrollIntoView) { try { s.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { /* ignore */ } }
      }
      return;
    }
    if (act === "ocr-reanalyze") {
      const ta = $("#covRawText");
      const text = ta ? String(ta.value || "") : st.ocr.text;
      st.ocr.text = text;
      st.ocr.error = "";
      st.ocr.parsed = parsePolicyText(text);
      st.ocr.applied = false;
      const autoFilled2 = autoFillProfileFromParse(activeCustomer(), st.ocr.parsed);
      st.msg = st.ocr.parsed.ok ? "원문 텍스트를 다시 분석했어요 — 미리보기를 확인하세요." + (autoFilled2 && autoFilled2.length ? " (인적사항 " + autoFilled2.join("·") + " 자동 입력)" : "") : "분석할 내용을 찾지 못했어요 — 원문을 확인해 주세요.";
      renderAll();
      return;
    }
    if (act === "ocr-copy-raw") {
      const ta = $("#covRawText");
      copyText(ta ? ta.value : st.ocr.text, (ok) => {
        st.msg = ok ? "원문 텍스트를 복사했어요." : "복사가 안 됐어요 — 원문을 길게 눌러 복사하세요.";
        renderAll();
      });
      return;
    }
    if (act === "ocr-clear") {
      ocrJob++;
      st.ocr = emptyOcr();
      st.panels.raw = false;
      st.msg = "";
      renderAll();
      return;
    }

    /* 계약 */
    if (act === "contract-add") { st.editContract = "new"; st.panels.edit = true; renderAll(); const f = $("#covContractForm"); if (f) f.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (act === "contract-edit") { st.editContract = btn.dataset.id; st.panels.edit = true; renderAll(); const f = $("#covContractForm"); if (f) f.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (act === "contract-cancel") { st.editContract = null; renderAll(); return; }
    if (act === "contract-del") {
      if (!c) return;
      c.contracts = c.contracts.filter((k) => k.id !== btn.dataset.id);
      if (st.editContract === btn.dataset.id) st.editContract = null;
      touch(c); save(); renderAll();
      return;
    }
    if (act === "contract-save") {
      if (!c) return;
      const f = $("#covContractForm");
      if (!f) return;
      const get = (k) => { const n = $('[data-cf="' + k + '"]', f); return n ? String(n.value || "").trim() : ""; };
      const insurer = get("insurer"), product = get("product");
      if (!insurer && !product) {
        const err = $(".cov-warn", f);
        if (!err) f.insertAdjacentHTML("afterbegin", '<p class="cov-warn">보험사 또는 상품명을 하나 이상 넣어 주세요.</p>');
        return;
      }
      const rec = {
        insurer: insurer || "보험사 미입력",
        product: product || "상품명 미입력",
        monthlyPremium: num(get("monthlyPremium")),
        payYears: num(get("payYears")),
        payLabel: "",
        maturity: get("maturity"),
        renew: normRenew(get("renew")),
        status: normStatus(get("status")),
        plan: normPlan(get("plan")),
        planPremium: get("planPremium") === "" ? null : num(get("planPremium")),
        memo: get("memo"),
      };
      if (st.editContract && st.editContract !== "new") {
        const k = findContract(c, st.editContract);
        if (k) {
          if (num(get("payYears")) === 0 && k.payLabel) rec.payLabel = k.payLabel;
          rec.product = cleanProductName(rec.product, rec.insurer) || rec.product;
          Object.assign(k, rec, { id: k.id });
        }
      } else {
        c.contracts.push(normalizeContract(rec));
      }
      st.editContract = null;
      touch(c); save(); renderAll();
      return;
    }

    /* 프리셋·특약 */
    if (act === "preset") { if (c) { applyPreset(c, btn.dataset.band || "40"); renderAll(); } return; }
    if (act === "item-add-open") { st.itemFormOpen = true; st.panels.edit = true; renderAll(); const f = $("#covItemAddForm"); if (f) f.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (act === "item-add-cancel") { st.itemFormOpen = false; renderAll(); return; }
    if (act === "item-add-save") {
      if (!c) return;
      const name = qVal('[data-if="name"]');
      if (!name) return;
      const group = GROUP_BY_KEY[qVal('[data-if="group"]')] ? qVal('[data-if="group"]') : "custom";
      const unit = qVal('[data-if="unit"]') || "만원";
      const amount = num(qVal('[data-if="amount"]'));
      const rec = num(qVal('[data-if="rec"]'));
      c.items.push(normalizeItem({ id: uid("i"), key: "x_" + uid("i"), group: group, name: name, unit: unit, amount: amount, rec: rec, proposed: amount }));
      st.itemFormOpen = false;
      touch(c); save(); renderAll();
      return;
    }
    if (act === "item-del") {
      if (!c) return;
      c.items = c.items.filter((it) => it.id !== btn.dataset.id);
      touch(c); save(); renderAll();
      return;
    }
    if (act === "item-exclude") {
      if (!c) return;
      const it = findItem(c, btn.dataset.id);
      if (!it) return;
      it.excluded = true;
      touch(c); save();
      st.msg = it.name + "을(를) 핵심특약에서 제외했어요. 위 칩으로 복원할 수 있어요.";
      renderAll();
      return;
    }
    if (act === "item-restore") {
      if (!c) return;
      const it = findItem(c, btn.dataset.id);
      if (!it) return;
      it.excluded = false;
      touch(c); save();
      st.msg = it.name + "을(를) 다시 포함했어요.";
      renderAll();
      return;
    }
    if (act === "profile-undo" || act === "profile-dismiss") {
      if (act === "profile-undo" && c && st.profileNotice && st.profileNotice.prev) {
        const pv = st.profileNotice.prev;
        if (pv.name) c.name = pv.name;
        if (pv.birthYear) c.birthYear = pv.birthYear;
        if (pv.gender) c.gender = pv.gender;
        touch(c); save();
        st.msg = "인적사항 자동 입력을 되돌렸어요.";
      }
      st.profileNotice = null;
      renderAll();
      return;
    }

    /* 요약·인쇄 */
    if (act === "summary-copy") {
      const box = $("#covSummaryBox");
      const extraBox = $("#covExtraSummary");
      let text = box ? String(box.value || "") : "";
      const extraVal = extraBox ? String(extraBox.value || "").trim() : str(c && c.extraSummary).trim();
      if (extraVal) text = text ? text.replace(/\s+$/, "") + "\n" + extraVal : extraVal;
      copyText(text, (ok) => {
        const node = $("#covCopyState");
        if (node) node.textContent = ok ? "복사됨 ✓" : "복사가 안 되면 문구를 길게 눌러 복사하세요";
        setTimeout(() => { const n2 = $("#covCopyState"); if (n2) n2.textContent = ""; }, 2200);
      });
      return;
    }
    if (act === "summary-regen") {
      if (!c) return;
      c.summaryEdited = false; c.summaryText = "";
      touch(c); save(); renderAll();
      return;
    }
    if (act === "print-report") { doPrint(); return; }
    if (act === "preview-toggle") {
      st.reportPreview = !st.reportPreview;
      if (st.reportPreview) st.tab = "report";
      renderAll();
      const art = $("#covReport");
      if (st.reportPreview && art) art.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }

    /* 체크리스트 */
    if (act === "chk-clear") {
      if (!c) return;
      c.checklist = {};
      touch(c); save(); renderAll();
      return;
    }
    if (act === "chk-all" || act === "chk-none") {
      if (!c) return;
      const on = act === "chk-all";
      if (!c.checklist) c.checklist = {};
      ALL_CHK.forEach((stage) => stage.items.forEach((it) => {
        if (on) c.checklist[it.id] = true; else delete c.checklist[it.id];
      }));
      touch(c); save(); renderAll();
      return;
    }
    if (act === "chk-stage-all") {
      if (!c) return;
      e.preventDefault();
      const stage = ALL_CHK.filter((s) => s.id === btn.dataset.stage)[0];
      if (!stage) return;
      if (!c.checklist) c.checklist = {};
      const allOn = stage.items.every((it) => c.checklist[it.id]);
      stage.items.forEach((it) => {
        if (allOn) delete c.checklist[it.id]; else c.checklist[it.id] = true;
      });
      touch(c); save(); renderAll();
      return;
    }

    /* 비교표 비고 */
    if (act === "notes-default") {
      if (!c) return;
      c.compareNotes = DEFAULT_NOTES;
      touch(c); save(); renderAll();
      return;
    }

    /* 업로드 관련 */
    if (act === "upload-clear") { clearUpload(); st.msg = ""; renderAll(); return; }
    if (act === "upload-apply") {
      const u = st.upload;
      if (!c || !u || !u.parsed) return;
      if (u.parsed.kind === "backup") { restoreBackup(u.parsed.backup); clearUpload(); renderAll(); return; }
      applyParsed(c, u.parsed);
      clearUpload();
      renderAll();
      return;
    }
    if (act === "backup-restore-direct") {
      const u = st.upload;
      if (u && u.parsed && u.parsed.kind === "backup") { restoreBackup(u.parsed.backup); clearUpload(); renderAll(); }
      return;
    }
    if (act === "q-contract-add") {
      if (!c) return;
      const insurer = qVal('[data-q="insurer"]');
      const product = qVal('[data-q="product"]');
      if (!insurer && !product) return;
      c.contracts.push(normalizeContract({
        insurer: insurer || "보험사 미입력",
        product: product || "상품명 미입력",
        monthlyPremium: num(qVal('[data-q="monthlyPremium"]')),
        payYears: num(qVal('[data-q="payYears"]')) || 20,
        maturity: qVal('[data-q="maturity"]'),
        renew: normRenew(qVal('[data-q="renew"]')),
        status: normStatus(qVal('[data-q="status"]')),
        plan: normPlan(qVal('[data-q="plan"]')),
        planPremium: null,
        memo: "",
      }));
      touch(c); save();
      st.msg = "계약 1건을 추가했어요.";
      renderAll();
      return;
    }
    if (act === "q-item-add") {
      if (!c) return;
      const name = qVal('[data-q="iname"]');
      if (!name) return;
      const amount = num(qVal('[data-q="iamount"]'));
      c.items.push(normalizeItem({
        id: uid("i"), key: "x_" + uid("i"),
        group: GROUP_BY_KEY[qVal('[data-q="group"]')] ? qVal('[data-q="group"]') : "custom",
        name: name, unit: "만원", amount: amount,
        rec: num(qVal('[data-q="irec"]')), proposed: amount, note: "",
      }));
      touch(c); save();
      st.msg = "특약 1건을 추가했어요.";
      renderAll();
      return;
    }

    /* 붙여넣기 */
    if (act === "paste-preview") {
      const ta = $("#covPasteInput");
      const text = ta ? ta.value : st.pasteText;
      st.pasteText = text;
      st.paste = parseTable(text);
      renderAll();
      return;
    }
    if (act === "paste-clear") {
      st.pasteText = ""; st.paste = null; renderAll();
      return;
    }
    if (act === "paste-apply") {
      if (!c) return;
      if (!st.paste) {
        const ta = $("#covPasteInput");
        st.pasteText = ta ? ta.value : st.pasteText;
        st.paste = parseTable(st.pasteText);
      }
      if (st.paste && st.paste.kind && st.paste.kind !== "backup" && st.paste.rows.length) {
        applyParsed(c, st.paste);
        st.paste = null; st.pasteText = "";
        renderAll();
      }
      return;
    }

    /* 양식·백업 */
    if (act === "tpl-contracts") {
      downloadFile("보장분석_계약표_양식.csv", "\uFEFF" + TPL_CONTRACTS, "text/csv");
      return;
    }
    if (act === "tpl-items") {
      downloadFile("보장분석_특약표_양식.csv", "\uFEFF" + TPL_ITEMS, "text/csv");
      return;
    }
    if (act === "backup-download") {
      const payload = { app: "pickle-daily-coverage", version: 1, exportedAt: new Date().toISOString(), activeId: store.activeId, customers: store.customers };
      downloadFile("보장분석_백업_" + todayISO() + ".json", JSON.stringify(payload, null, 2), "application/json");
      return;
    }
    if (act === "backup-copy") {
      const payload = { app: "pickle-daily-coverage", version: 1, exportedAt: new Date().toISOString(), activeId: store.activeId, customers: store.customers };
      copyText(JSON.stringify(payload), (ok) => { st.msg = ok ? "JSON을 복사했어요." : "복사가 안 됐어요. [내려받기]를 이용하세요."; renderAll(); });
      return;
    }
    if (act === "json-restore") {
      const ta = $("#covJsonInput");
      const text = ta ? ta.value.trim() : "";
      if (!text) { st.msg = "붙여넣은 JSON이 비어 있어요."; renderAll(); return; }
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (err) { st.msg = "JSON 형식이 아니에요: " + err.message; renderAll(); return; }
      const p = parseJsonImport(parsed);
      if (p.kind === "backup") { restoreBackup(p.backup); renderAll(); }
      else if (p.kind === "contracts" || p.kind === "items") {
        if (c) { applyParsed(c, p); renderAll(); }
      } else { st.msg = p.message || "JSON에서 계약·특약을 찾지 못했어요."; renderAll(); }
      return;
    }
  }

  function onChange(e) {
    const t = e.target;
    if (!t) return;
    const c = activeCustomer();

    /* 파일 선택 (맨 위 자동 읽기 · 불러오기 패널) */
    if (t.id === "covFile" || t.id === "covFile2") {
      const picked = t.files;
      const list = Array.prototype.slice.call(picked || []);
      onFilePicked(list);
      try { t.value = ""; } catch (e) { /* ignore */ }
      return;
    }
    /* 체크리스트 */
    if (t.dataset && t.dataset.chk) {
      if (!c) return;
      if (t.checked) c.checklist[t.dataset.chk] = true;
      else delete c.checklist[t.dataset.chk];
      const lab = t.closest(".cov-chk");
      if (lab) lab.classList.toggle("is-done", t.checked);
      touch(c); save(); refreshCheckUI(c);
      return;
    }
    const chg = t.dataset ? t.dataset.chg : null;
    if (!chg) return;

    if (chg === "cust-name") { if (c) { c.name = String(t.value || "").trim() || "이름 없음"; touch(c); save(); renderAll(); } return; }
    if (chg === "cust-birth") { if (c) { c.birthYear = num(t.value) || 0; touch(c); save(); renderAll(); } return; }
    if (chg === "cust-memo") { if (c) { c.memo = String(t.value || ""); touch(c); save(); } return; }
    if (chg === "silson") {
      if (c) {
        const old = c.silson;
        c.silson = SILSON_KEYS.indexOf(String(t.value)) >= 0 ? String(t.value) : "none";
        if (c.silsonProposed === old || !c.silsonProposed) c.silsonProposed = c.silson;
        touch(c); save(); renderAll();
      }
      return;
    }
    if (chg === "silson-proposed") {
      if (c) { c.silsonProposed = SILSON_KEYS.indexOf(String(t.value)) >= 0 ? String(t.value) : "none"; touch(c); save(); renderAll(); }
      return;
    }
    if (chg === "silson-note") {
      if (c) { c.silsonNote = String(t.value || ""); touch(c); save(); }
      return;
    }
    if (chg === "item-amount") {
      if (!c) return;
      const it = findItem(c, t.dataset.id);
      if (!it) return;
      const old = num(it.amount);
      const v = Math.max(0, num(t.value));
      if (num(it.proposed) === old) it.proposed = v;
      it.amount = v;
      touch(c); save(); renderAll();
      return;
    }
    if (chg === "item-rec") {
      if (!c) return;
      const it = findItem(c, t.dataset.id);
      if (!it) return;
      it.rec = Math.max(0, num(t.value));
      touch(c); save(); renderAll();
      return;
    }
    if (chg === "item-proposed") {
      if (!c) return;
      const it = findItem(c, t.dataset.id);
      if (!it) return;
      it.proposed = Math.max(0, num(t.value));
      touch(c); save(); renderAll();
      return;
    }
    if (chg === "item-note") {
      if (!c) return;
      const it = findItem(c, t.dataset.id);
      if (!it) return;
      it.note = String(t.value || "");
      touch(c); save();
      return;
    }
    if (chg === "item-name") {
      if (!c) return;
      const it = findItem(c, t.dataset.id);
      if (!it) return;
      const v = String(t.value || "").trim();
      if (v) it.name = v;
      touch(c); save(); renderAll();
      return;
    }
    if (chg === "contract-pay") {
      if (!c) return;
      const k = findContract(c, t.dataset.id);
      if (!k) return;
      k.payYears = Math.max(0, num(t.value));
      k.payLabel = "";
      touch(c); save(); renderAll();
      return;
    }
    if (chg === "extra-summary") {
      if (c) { c.extraSummary = String(t.value || ""); touch(c); save(); updateCombinedPreview(); }
      return;
    }
    if (chg === "compare-notes") {
      if (c) { c.compareNotes = String(t.value || ""); touch(c); save(); }
      return;
    }
  }

  function updateCombinedPreview() {
    const c = activeCustomer();
    if (!c) return;
    const baseBox = $("#covSummaryBox");
    const extraBox = $("#covExtraSummary");
    const out = $("#covSummaryCombined");
    if (!out) return;
    const base = baseBox ? String(baseBox.value || "") : summaryBaseText(c);
    const extra = extraBox ? String(extraBox.value || "").trim() : str(c.extraSummary).trim();
    out.textContent = extra ? base.replace(/\s+$/, "") + "\n" + extra : base;
  }

  function onInput(e) {
    const t = e.target;
    if (!t) return;
    if (t.id === "covPasteInput") { st.pasteText = String(t.value || ""); return; }
    if (t.id === "covRawText") { st.ocr.text = String(t.value || ""); return; }
    if (t.id === "covSummaryBox") {
      const c = activeCustomer();
      if (!c) return;
      c.summaryText = String(t.value || "");
      c.summaryEdited = true;
      save();
      updateCombinedPreview();
      return;
    }
    if (t.id === "covExtraSummary") {
      const c = activeCustomer();
      if (!c) return;
      c.extraSummary = String(t.value || "");
      touch(c); save();
      updateCombinedPreview();
      return;
    }
  }

  function onDragOver(e) {
    const drop = e.target.closest ? e.target.closest(".cov-drop") : null;
    if (!drop) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    if (!st.drag) { st.drag = true; drop.classList.add("is-drag"); }
  }
  function onDragLeave(e) {
    const drop = e.target.closest ? e.target.closest(".cov-drop") : null;
    if (!drop) return;
    if (!e.relatedTarget || !drop.contains(e.relatedTarget)) {
      st.drag = false;
      drop.classList.remove("is-drag");
    }
  }
  function onDrop(e) {
    const drop = e.target.closest ? e.target.closest(".cov-drop") : null;
    if (!drop) return;
    e.preventDefault();
    st.drag = false;
    drop.classList.remove("is-drag");
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      onFilePicked(e.dataTransfer.files);
    }
  }
  function onToggle(e) {
    const d = e.target;
    if (!d || !d.classList) return;
    if (d.dataset && d.dataset.panel) {
      st.panels[d.dataset.panel] = !!d.open;
      return;
    }
    if (d.classList.contains("cov-details") && d.dataset && d.dataset.stage) {
      st.openStages[d.dataset.stage] = d.open;
    }
  }

  function bind() {
    if (st.bound) return;
    const section = document.getElementById(VIEW_ID);
    if (!section) return;
    st.bound = true;
    section.addEventListener("click", onClick);
    section.addEventListener("change", onChange);
    section.addEventListener("input", onInput);
    section.addEventListener("dragover", onDragOver);
    section.addEventListener("dragleave", onDragLeave);
    section.addEventListener("drop", onDrop);
    section.addEventListener("toggle", onToggle, true);
  }

  /* ── 🧭 1분 재무진단 → 보장분석 연동 (2026-12-28) ────────
     fincheck 탭에서 넘긴 별칭·출생연도·실손 세대·메모를 새 고객(또는 같은 이름·출생연도 고객)으로 반영한다.
     같은 이름·출생연도 고객이 있으면 중복 생성 없이 실손·메모만 업데이트한다. */
  function handoff(info) {
    const p = info && typeof info === "object" ? info : {};
    const name = str(p.name) || "상담 고객";
    const by = num(p.birthYear) || 1985;
    const sil = p.silson && SILSON_KEYS.indexOf(String(p.silson)) >= 0 ? String(p.silson) : null;
    const memo = str(p.memo);
    let c = store.customers.filter((x) => normName(x.name) === normName(name) && num(x.birthYear) === by)[0];
    if (c) {
      if (sil) { c.silson = sil; if (!c.silsonProposed) c.silsonProposed = sil; }
      if (memo) c.memo = memo;
    } else {
      c = newCustomer({ name: name, birthYear: by, silson: sil || "none", silsonProposed: sil || "none", memo: memo });
      store.customers.push(c);
    }
    store.activeId = c.id;
    touch(c);
    st.tab = "report";
    st.reportPreview = false;
    if (window.PickleCoverageReport) window.PickleCoverageReport.openOriginal();
    save();
    renderAll();
    return true;
  }
  /* ── 공개 API ───────────────────────────────────────── */
  store = loadStore();
  let cpBound = false;

  function render() {
    bind();
    if (!cpBound && window.PickleClientProfile) {
      cpBound = true;
      window.PickleClientProfile.onChange("coverage", applyProfileFromCP);
      /* 다른 화면에서 이미 바꿔 둔 프로필이 있으면 현재 고객에 반영 (재무진단 → 보장분석 자동 이어가기) */
      try { applyProfileFromCP(window.PickleClientProfile.get(), null); } catch (e) { /* ignore */ }
    }
    renderAll();
    /* 📊 고객 리포트 서브탭(js/coverage-report.js) — 마운트·서브탭 상태 동기화 */
    if (window.PickleCoverageReport) window.PickleCoverageReport.onView();
  }

  window.PickleCoverage = {
    render: render,
    storeKey: LS_KEY,
    parsePolicyText: parsePolicyText,
    handoff: handoff,
    cleanProductName: cleanProductName,
    extractPayYears: extractPayYears,
    extractPayLabel: extractPayLabel,
    extractMaturity: extractMaturity,
    extractProfile: extractProfile,
    buildSummary: buildSummary,
  };
})();
