/* =========================================================
   피클 데일리 · app.js (v34)
   · data/dashboard.json 렌더링 (meta / schedule / items / automations)
   · 탭별 데이터(sns/gifticons/points/seo/trials/meta-ads/insurance/books) 렌더링
   · 📚 독서 · 책장정리: 독서록 / 소장 도서(진도 +1·+5·−1) / 독파 챌린지
   · 모든 탭 완료 체크 · 기프티콘 삭제/복원 (localStorage)
   · 비밀번호 잠금: Web Crypto SHA-256(솔트) + fallback 해시
   ========================================================= */
(function () {
  "use strict";

  /* ── 상수 ───────────────────────────────────────────── */
  const DATA_URL = "data/dashboard.json";
  const DONE_KEY = "pickle-daily-done-v1";
  const GIFT_HIDE_KEY = "pickle-daily-gifti-hidden-v1";
  const HIDDEN_KEY = "pickle-daily-hidden-v1";   // 탭별 삭제(숨김) 항목 · 복원용
  const THEME_KEY = "pickle-daily-theme";
  const KEEP_KEY = "pickle-daily-keep-v2";       // 이 브라우저 자동 잠금 해제 (v2)
  const SESSION_KEY = "pickle-daily-session-v2"; // 이 탭 세션 (v2)
  const FAIL_KEY = "pickle-daily-fail-v2";       // 연속 실패 횟수·대기
  const LEGACY_KEYS = ["pickle-daily-lock-v1", "pickle-daily-keep-v1", "pickle-daily-session-v1"];
  const PW_SALT = "pickle-daily-lock-2";
  // 비밀번호·본인확인 값은 SHA-256 해시로만 코드에 둡니다 (평문 개인정보 없음)
  const PW_HASH = {
    sha256: "sha256:81a80714320a404c31cb93c654e022e05b95230f6be828349d4187062a613a46",
    fallback: "fallback:af4c08e5c2d024d7",
  };
  const RECOVER_HASH = {
    bd: { sha256: "sha256:edff26acbea27e47eb7017b3731b9dad096e52f882af4179875821efd38e4367", fallback: "fallback:c4197b442ac2f392" },
    ph: { sha256: "sha256:15cdb9a45e05e3f0b4dcabf28a72d3d3ba5e75ddd25007d54e855a0abd041b51", fallback: "fallback:40e716558175bde5" },
  };
  const PASSWORD_TEXT = "1112";

  /* ── 외부 공유(화이트리스트) ─────────────────────────
     ?share=<view> 로 열면 비밀번호 없이 해당 탭 1개만 단독 화면으로 연다.
     허용 목록에 없는 값이거나 파라미터가 없으면 기존 1112 잠금 화면.
     · calc / monitor : 앱에 내장된 데이터(네트워크 요청 없음)
     · news / creations : 공개용 자료 JSON만 따로 읽음
     개인·업무·계정 정보가 있는 나머지 탭은 절대 허용하지 않는다. */
  const SHARE_PREFIX = "pickle-daily-share-";
  const SHARE_VIEWS = {
    calc: { title: "연금·은퇴 계산기", icon: "🧮" },
    monitor: { title: "모바일 모니터링", icon: "✅" },
    news: { title: "뉴스 브리핑", icon: "📰" },
    creations: { title: "제작물", icon: "🎨" },
    guide: { title: "상담자료", icon: "📚" },
  };
  let shareMode = null; // null | "calc" | "monitor" | "news" | "creations" | "guide"
  // 공유 모드에서 저장하는 값은 개인 localStorage 키와 부딪히지 않게 따른 키를 쓴다
  function shareKey(key) {
    return shareMode ? SHARE_PREFIX + String(key).replace(/^pickle-daily-/, "") : key;
  }

  const CAT_LABEL = {
    today: "오늘 일정",
    content: "체험단·블로그",
    finance: "금융·보험·청약",
    life: "관심사·생활",
    apps: "내 웹앱",
  };

  const state = {
    data: null,
    view: "today",
    cat: "all",
    quick: null,      // null | 'urgent' | 'active'
    q: "",
    showDone: false,
    done: loadDone(),
    open: new Set(),
    unlocked: false,
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  /* ── 작은 DOM 도우미 ──────────────────────────────── */
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ── 저장소 ───────────────────────────────────────── */
  function readJSON(store, key) {
    try {
      const raw = store.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
  function writeJSON(store, key, value) {
    try {
      store.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }
  function removeKey(store, key) {
    try { store.removeItem(key); } catch (e) { /* ignore */ }
  }

  function loadDone() {
    const saved = readJSON(localStorage, DONE_KEY);
    return saved && typeof saved === "object" ? saved : {};
  }
  function saveDone() {
    writeJSON(localStorage, DONE_KEY, state.done);
  }

  /* ── 완료 체크 (기한·해야 할 일 항목만) ────────────────
     오늘 탭 할 일·일정, 체험단 진행/추천 후보, 기프티콘, 포인트 소멸 일정,
     메타 광고 게시 전 체크리스트에만 둔다. SNS·SEO·현황 카드에는 두지 않는다.
     키는 '탭:종류:항목' 꼴로 두고 오늘 탭의 항목과 같은 저장소(pickle-daily-done-v1)에 남긴다. */
  function isChecked(key) {
    return state.done[key] === true;
  }
  function markChecked(node, key) {
    if (node && key) node.classList.toggle("is-checked", isChecked(key));
  }
  function checkBtn(key, onChange) {
    const on = isChecked(key);
    const btn = el("button", "check check-sm", "✓");
    btn.type = "button";
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.setAttribute("aria-label", on ? "완료 취소" : "완료 표시");
    btn.title = on ? "완료 취소" : "완료 표시";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      state.done[key] = !isChecked(key);
      saveDone();
      if (onChange) onChange();
      else refreshView();
    });
    return btn;
  }
  function refreshView() {
    if (state.view === "today") {
      renderChips();
      renderUrgent();
      renderList();
    } else if (state.view === "metaleads") {
      renderMetaAds();
      renderLeads();
    } else {
      renderSub(state.view);
    }
  }

  /* ── 기프티콘 숨김(삭제)·복원 ─────────────────────── */
  function giftHiddenIds() {
    const saved = readJSON(localStorage, GIFT_HIDE_KEY);
    return Array.isArray(saved) ? saved : [];
  }
  function hideGift(id) {
    const ids = giftHiddenIds();
    if (ids.indexOf(id) === -1) ids.push(id);
    writeJSON(localStorage, GIFT_HIDE_KEY, ids);
    renderGifti();
    toast("목록에서 지웠어요 · 아래 [삭제된 항목 복원]으로 되살릴 수 있어요");
  }
  function restoreGifts() {
    removeKey(localStorage, GIFT_HIDE_KEY);
    renderGifti();
    toast("삭제한 기프티콘을 목록에 되살렸어요");
  }

  /* ── 항목 삭제(숨김)·복원 ──────────────────────────────
     기프티콘 탭과 같은 방식. [삭제]를 누르면 목록에서 사라지고
     목록 맨 아래 '삭제한 항목'에 모여 [복원]으로 되살아난다.
     저장 모양: { "묶음이름": [ { id, label, at } ] } */
  const HIDDEN_HINT = "지운 건은 이 브라우저(이 기기)에 저장돼요. [복원]을 누르면 원래 자리로 돌아옵니다.";

  function hiddenStore() {
    const saved = readJSON(localStorage, shareKey(HIDDEN_KEY));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  }
  function hiddenList(group) {
    const arr = hiddenStore()[group];
    return Array.isArray(arr) ? arr : [];
  }
  function isHidden(group, id) {
    return hiddenList(group).some((h) => h && h.id === id);
  }
  function hideItem(group, id, label, onChange) {
    const all = hiddenStore();
    const arr = Array.isArray(all[group]) ? all[group] : [];
    if (!arr.some((h) => h && h.id === id)) arr.push({ id: id, label: label || id, at: Date.now() });
    all[group] = arr;
    writeJSON(localStorage, shareKey(HIDDEN_KEY), all);
    if (onChange) onChange();
    toast("목록에서 지웠어요 · 맨 아래 [삭제한 항목]에서 되살릴 수 있어요");
  }
  function restoreItem(group, id, onChange) {
    const all = hiddenStore();
    const left = hiddenList(group).filter((h) => !h || h.id !== id);
    if (left.length) all[group] = left;
    else delete all[group];
    writeJSON(localStorage, shareKey(HIDDEN_KEY), all);
    if (onChange) onChange();
    toast("삭제한 항목을 되살렸어요");
  }
  function delBtn(group, id, label, onChange) {
    const btn = el("button", "item-del", "삭제");
    btn.type = "button";
    btn.title = "목록에서 지우기 · 맨 아래에서 복원할 수 있어요";
    btn.setAttribute("aria-label", (label ? String(label) : "항목") + " 삭제");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      hideItem(group, id, label, onChange);
    });
    return btn;
  }
  function deletedBlock(groups, onChange) {
    const entries = [];
    groups.forEach((g) => {
      hiddenList(g).forEach((h) => {
        if (h && h.id) entries.push({ group: g, id: h.id, label: h.label || h.id });
      });
    });
    if (!entries.length) return null;

    const box = el("section", "deleted-box");
    const head = el("div", "deleted-head");
    head.appendChild(el("b", "deleted-title", "🧺 삭제한 항목 " + entries.length + "건"));
    const all = el("button", "deleted-all", "전체 복원");
    all.type = "button";
    all.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      const store = hiddenStore();
      groups.forEach((g) => { delete store[g]; });
      writeJSON(localStorage, shareKey(HIDDEN_KEY), store);
      if (onChange) onChange();
      toast("삭제한 항목을 모두 되살렸어요");
    });
    head.appendChild(all);
    box.appendChild(head);

    const ul = el("ul", "deleted-list");
    entries.forEach((en) => {
      const li = el("li", "deleted-row");
      li.appendChild(el("span", "deleted-name", en.label));
      const btn = el("button", "deleted-restore", "복원");
      btn.type = "button";
      btn.setAttribute("aria-label", en.label + " 복원");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        restoreItem(en.group, en.id, onChange);
      });
      li.appendChild(btn);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    box.appendChild(el("p", "deleted-hint", HIDDEN_HINT));
    return box;
  }

  /* ── 비밀번호 해시 ────────────────────────────────── */
  function hex(bytes) {
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  // file:// 이나 비보안 컨텍스트(crypto.subtle 없음)에서 쓰는 대체 해시
  function fallbackHash(str) {
    let h1 = 0x811c9dc5;
    let h2 = (0x01000193 ^ str.length) >>> 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (c + 31), 2246822519) >>> 0;
    }
    return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  }

  async function hashValue(value, tag) {
    const input = PW_SALT + ":" + (tag ? tag + ":" : "") + value;
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      try {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
        return "sha256:" + hex(new Uint8Array(buf));
      } catch (e) { /* 아래 fallback */ }
    }
    return "fallback:" + fallbackHash(input);
  }
  async function matches(value, tag, pair) {
    const h = await hashValue(value, tag);
    return h === pair.sha256 || h === pair.fallback;
  }

  /* ── 잠금 상태 ────────────────────────────────────── */
  function saveUnlock(keep) {
    const marker = { v: 2, t: Date.now() };
    writeJSON(sessionStorage, SESSION_KEY, marker);
    if (keep) writeJSON(localStorage, KEEP_KEY, marker);
    else removeKey(localStorage, KEEP_KEY);
  }
  function clearUnlock() {
    removeKey(sessionStorage, SESSION_KEY);
    removeKey(localStorage, KEEP_KEY);
  }
  function isUnlocked() {
    const s = readJSON(sessionStorage, SESSION_KEY);
    if (s && s.v === 2) return true;
    const k = readJSON(localStorage, KEEP_KEY);
    if (k && k.v === 2) {
      writeJSON(sessionStorage, SESSION_KEY, { v: 2, t: Date.now() });
      return true;
    }
    return false;
  }
  function clearLegacyKeys() {
    LEGACY_KEYS.forEach((key) => {
      removeKey(localStorage, key);
      removeKey(sessionStorage, key);
    });
  }

  /* ── 시도 제한 (무차별 대입 늦추기) ────────────────── */
  const FAIL_WAIT = [0, 0, 0, 0, 0, 60, 120, 300, 600, 900];
  function failRec() {
    const rec = readJSON(localStorage, FAIL_KEY);
    return rec && typeof rec.n === "number" ? rec : { n: 0, until: 0 };
  }
  function waitSeconds() {
    const rec = failRec();
    if (!rec.until) return 0;
    const left = Math.ceil((rec.until - Date.now()) / 1000);
    return left > 0 ? left : 0;
  }
  function bumpFail() {
    const rec = failRec();
    rec.n += 1;
    const wait = FAIL_WAIT[Math.min(rec.n, FAIL_WAIT.length - 1)] || 0;
    if (wait) rec.until = Date.now() + wait * 1000;
    writeJSON(localStorage, FAIL_KEY, rec);
    return wait;
  }
  function clearFail() { removeKey(localStorage, FAIL_KEY); }

  /* ── 날짜 도우미 ──────────────────────────────────── */
  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function parseDue(due) {
    if (!due) return null;
    const parts = String(due).split("T");
    const ymd = parts[0].split("-").map(Number);
    if (ymd.length !== 3 || ymd.some(isNaN)) return null;
    let h = 0;
    let m = 0;
    if (parts[1]) {
      const hm = parts[1].split(":").map(Number);
      h = hm[0] || 0;
      m = hm[1] || 0;
    }
    return new Date(ymd[0], ymd[1] - 1, ymd[2], h, m);
  }
  function ymd(d) {
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function daysLeft(due) {
    const d = parseDue(due);
    if (!d) return null;
    return Math.round((startOfDay(d) - startOfDay(new Date())) / 86400000);
  }
  function ddayText(item, done) {
    if (done) return "완료";
    const n = daysLeft(item.due);
    if (n === null) return item.recurring || "상시";
    if (n === 0) return "D-DAY";
    if (n > 0) return "D-" + n;
    return "D+" + Math.abs(n) + " · 지남";
  }
  function ddayClass(item, done) {
    if (done) return "d-done";
    const n = daysLeft(item.due);
    if (n === null) return "d-soft";
    if (n < 0) return "d-past";
    if (n === 0) return "d-today";
    if (n <= 3) return "d-urgent";
    if (n <= 10) return "d-soon";
    return "d-soft";
  }
  /* 카드 전체 강조: 경과(is-overdue) · 오늘 D-DAY(is-dday) · D-1~D-3(is-soon) */
  function ddayCardClass(item, done) {
    if (done) return "";
    const n = daysLeft(item.due);
    if (n === null) return "";
    if (n < 0) return " is-overdue";
    if (n === 0) return " is-dday";
    if (n <= 3) return " is-soon";
    return "";
  }
  function fmtDate(value, withYear) {
    const d = value instanceof Date ? value : parseDue(value);
    if (!d || isNaN(d)) return "";
    const days = ["일", "월", "화", "수", "목", "금", "토"];
    const yy = withYear ? d.getFullYear() + "년 " : "";
    return yy + (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + days[d.getDay()] + "요일";
  }
  function fmtShort(value) {
    const d = value instanceof Date ? value : parseDue(value);
    if (!d || isNaN(d)) return "";
    return d.getMonth() + 1 + "." + String(d.getDate()).padStart(2, "0");
  }
  function fmtStamp(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
      " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  /* ── 항목 도우미 ──────────────────────────────────── */
  function isItemDone(item) {
    if (Object.prototype.hasOwnProperty.call(state.done, item.id)) return state.done[item.id] === true;
    return item.status === "done";
  }
  function matchesQuery(item, q) {
    if (!q) return true;
    const hay = [
      item.title, item.summary, item.detail, (item.tags || []).join(" "),
      CAT_LABEL[item.category] || "", item.recurring || "", item.amount || "",
    ].join(" ").toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
  }
  function sortByDue(a, b) {
    const da = daysLeft(a.due);
    const db = daysLeft(b.due);
    if (da === null && db === null) return (a.pin || 99) - (b.pin || 99);
    if (da === null) return 1;
    if (db === null) return -1;
    return da - db;
  }
  /* 삭제한 항목은 목록·숫자에서 모두 빼고 센다 */
  function schedIdOf(ev) {
    return "today:schedule:" + (ev.date || "") + ":" + (ev.time || "") + ":" + (ev.title || "");
  }
  function visibleItems() {
    return ((state.data && state.data.items) || []).filter((it) => !isHidden("today:items", it.id));
  }
  function visibleSchedule() {
    return ((state.data && state.data.schedule) || []).filter((ev) => !isHidden("today:schedule", schedIdOf(ev)));
  }

  /* ── 잠금 화면 ────────────────────────────────────── */
  const LOCK_TITLE = "🔒 비밀번호를 입력하세요";
  const LOCK_SUB = "R 님 전용 피클 데일리예요. 비밀번호를 입력하면 열려요.";

  function showLock() {
    state.unlocked = false;
    clearUnlock();
    document.body.style.overflow = "hidden";
    $("#app").hidden = true;
    const box = $("#lockScreen");
    box.hidden = false;
    box.classList.add("is-visible");
    $("#lockTitle").textContent = LOCK_TITLE;
    $("#lockSub").textContent = LOCK_SUB;
    $("#lockForm").hidden = false;
    $("#recoverForm").hidden = true;
    $("#recoverResult").hidden = true;
    $("#lockError").hidden = true;
    $("#recError").hidden = true;
    $("#lockError").textContent = "";
    $("#recError").textContent = "";
    $("#pwInput").value = "";
    $("#pwInput").placeholder = "비밀번호 4자리";
    $("#pwInput").setAttribute("autocomplete", "current-password");
    $("#keepSession").checked = false;
    $("#recBd").value = "";
    $("#recPh").value = "";
    closeAllModals();
    setTimeout(() => $("#pwInput").focus({ preventScroll: true }), 120);
  }

  function lockError(msg) {
    const box = $("#lockError");
    box.textContent = msg;
    box.hidden = false;
  }

  function recoverError(msg) {
    const box = $("#recError");
    box.textContent = msg;
    box.hidden = false;
  }

  function showRecover() {
    $("#lockForm").hidden = true;
    $("#recoverResult").hidden = true;
    $("#recoverForm").hidden = false;
    $("#recError").hidden = true;
    $("#recError").textContent = "";
    $("#recBd").value = "";
    $("#recPh").value = "";
    setTimeout(() => $("#recBd").focus({ preventScroll: true }), 80);
  }

  function showRecovered() {
    $("#recoverForm").hidden = true;
    $("#recoverResult").hidden = false;
    $("#recoverPw").textContent = PASSWORD_TEXT;
  }

  function digits(value) {
    return String(value || "").replace(/[^0-9]/g, "");
  }

  async function handleLockSubmit(e) {
    e.preventDefault();
    const pw = $("#pwInput").value;
    const keep = $("#keepSession").checked;

    if (!pw) return lockError("비밀번호를 입력해 주세요.");
    const wait = waitSeconds();
    if (wait) return lockError("너무 여러 번 틀렸어요. " + wait + "초 뒤에 다시 시도해 주세요.");

    const ok = await matches(pw, "", PW_HASH);
    if (!ok) {
      $("#pwInput").value = "";
      $("#pwInput").focus();
      const sec = bumpFail();
      lockError("비밀번호가 맞지 않아요." + (sec ? " " + sec + "초 뒤에 다시 시도해 주세요." : " 다시 입력해 주세요."));
      return;
    }
    clearFail();
    saveUnlock(keep);
    openApp();
  }

  async function handleRecoverSubmit(e) {
    e.preventDefault();
    const bd = digits($("#recBd").value);
    const ph = digits($("#recPh").value);
    if (bd.length !== 6) return recoverError("생년월일 6자리를 숫자로 입력해 주세요. (예: 801216)");
    if (ph.length !== 4) return recoverError("휴대폰 번호 뒷자리 4자리를 입력해 주세요.");
    const wait = waitSeconds();
    if (wait) return recoverError("너무 여러 번 틀렸어요. " + wait + "초 뒤에 다시 시도해 주세요.");

    const ok = await Promise.all([matches(bd, "bd", RECOVER_HASH.bd), matches(ph, "ph", RECOVER_HASH.ph)]);
    if (!ok[0] || !ok[1]) {
      const sec = bumpFail();
      recoverError("입력하신 정보로는 확인되지 않아요." + (sec ? " " + sec + "초 뒤에 다시 시도해 주세요." : " 다시 확인해 주세요."));
      return;
    }
    clearFail();
    saveUnlock(true);
    showRecovered();
    toast("본인확인 완료 · 비밀번호를 확인했어요 ✅");
  }

  function openApp() {
    state.unlocked = true;
    document.body.style.overflow = "";
    $("#lockScreen").hidden = true;
    $("#app").hidden = false;
    updateShareBar();
    if (!state.data) loadData();
    else renderAll();
  }

  /* ── 데이터 ───────────────────────────────────────── */
  async function loadData() {
    try {
      const res = await fetch(DATA_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.data = await res.json();
    } catch (err) {
      state.data = { meta: {}, schedule: [], items: [], automations: [] };
      $("#briefing").textContent =
        "데이터를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요. (" + err.message + ")";
      $("#dataNote").textContent = "연결 오류";
      $("#urgentBlock").hidden = true;
      $("#list").innerHTML = "";
      $("#empty").hidden = false;
      return;
    }
    renderAll();
  }

  function renderAll() {
    renderHello();
    renderChips();
    renderUrgent();
    renderTabs();
    renderList();
    const auto = (state.data && state.data.automations) || [];
    const rc = $("#routineCount");
    if (rc) rc.textContent = String(auto.length);
  }

  /* ── 인사 카드 ────────────────────────────────────── */
  function renderHello() {
    const m = (state.data && state.data.meta) || {};
    const now = new Date();
    $("#todayLabel").textContent = fmtDate(now, true);

    const stamp = fmtStamp(m.generated_at);
    const fresh = m.generated_date && m.generated_date === ymd(now);
    if (m.generated_date && !fresh) {
      $("#dataNote").textContent = fmtShort(m.generated_date) + " 데이터";
    } else if (stamp) {
      $("#dataNote").textContent = stamp.slice(11, 16) + " 갱신";
    } else {
      $("#dataNote").textContent = "";
    }

    $("#briefing").textContent = m.briefing || "오늘 챙길 것과 마감을 한자리에 모았어요.";
    const foot = $("#footStamp");
    if (foot) {
      foot.textContent = "마지막 데이터 갱신 " + (stamp || "—") + " · data/dashboard.json";
    }
  }

  function renderChips() {
    const items = visibleItems();
    const schedule = visibleSchedule();
    const counts = {
      urgent: items.filter((it) => !isItemDone(it) && it.status === "urgent").length,
      today: schedule.length,
      active: items.filter((it) => !isItemDone(it) && it.status === "active").length,
    };

    const defs = [
      { key: "urgent", tone: "red", num: counts.urgent, unit: "건", label: "긴급" },
      { key: "today", tone: "amber", num: counts.today, unit: "개", label: "오늘 일정" },
      { key: "active", tone: "green", num: counts.active, unit: "건", label: "진행중" },
    ];

    const box = $("#chips");
    box.innerHTML = "";
    defs.forEach((d) => {
      const active = (d.key === "today" && state.cat === "today") ||
        (d.key !== "today" && state.cat !== "today" && state.quick === d.key);
      const btn = el("button", "chip" + (active ? " is-active" : ""));
      btn.type = "button";
      btn.dataset.tone = d.tone;

      const num = el("span", "chip-num", String(d.num));
      num.appendChild(el("small", null, d.unit));
      const label = el("span", "chip-label");
      label.appendChild(el("i"));
      label.appendChild(document.createTextNode(d.label));

      btn.append(num, label);
      btn.addEventListener("click", () => {
        if (d.key === "today") {
          state.cat = state.cat === "today" ? "all" : "today";
          state.quick = null;
        } else {
          state.cat = "all";
          state.quick = state.quick === d.key ? null : d.key;
        }
        renderChips();
        renderTabs();
        renderList();
        scrollToList();
      });
      box.appendChild(btn);
    });
  }

  function scrollToList() {
    const target = $("#list");
    if (!target) return;
    const y = target.getBoundingClientRect().top + window.pageYOffset - 120;
    window.scrollTo({ top: Math.max(y, 0), behavior: "smooth" });
  }

  /* ── 지금 먼저 볼 것 ──────────────────────────────── */
  function renderUrgent() {
    const items = visibleItems().filter((it) => !isItemDone(it));
    const pinned = items.filter((it) => it.pin).sort((a, b) => (a.pin || 99) - (b.pin || 99));
    const urgent = items
      .filter((it) => it.status === "urgent" && !it.pin)
      .sort(sortByDue);

    const picked = pinned.concat(urgent).slice(0, 3);
    const block = $("#urgentBlock");
    const list = $("#urgentList");
    list.innerHTML = "";
    if (!picked.length) {
      block.hidden = true;
      return;
    }
    block.hidden = false;
    picked.forEach((it) => list.appendChild(buildItem(it, { lead: true })));

    const first = picked[0];
    const n = daysLeft(first.due);
    const sub = $("#urgentBlock .block-sub");
    if (n === 0) sub.textContent = "오늘 마감";
    else if (n !== null && n < 0) sub.textContent = "기한 지남";
    else if (n !== null) sub.textContent = fmtShort(first.due) + " 마감";
    else sub.textContent = "마감 임박";
  }

  /* ── 탭 ───────────────────────────────────────────── */
  function renderTabs() {
    const items = visibleItems();
    const schedule = visibleSchedule();
    const counts = { all: items.length, today: schedule.length, content: 0, finance: 0, life: 0, apps: 0 };
    items.forEach((it) => {
      if (counts[it.category] !== undefined) counts[it.category] += 1;
    });
    $$("#tabs .tab").forEach((tab) => {
      const c = tab.dataset.cat;
      const on = c === state.cat;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
      const badge = tab.querySelector("b");
      if (badge) badge.textContent = counts[c] ? String(counts[c]) : "";
    });
  }

  /* ── 목록 ─────────────────────────────────────────── */
  function filteredItems() {
    const items = visibleItems();
    return items
      .filter((it) => state.cat === "all" || it.category === state.cat)
      .filter((it) => (state.quick ? !isItemDone(it) && it.status === state.quick : true))
      .filter((it) => (state.showDone ? true : !isItemDone(it)))
      .filter((it) => matchesQuery(it, state.q))
      .sort((a, b) => {
        const ad = isItemDone(a);
        const bd = isItemDone(b);
        if (ad !== bd) return ad ? 1 : -1;
        return sortByDue(a, b);
      });
  }

  function renderList() {
    const list = $("#list");
    const empty = $("#empty");
    list.innerHTML = "";

    if (state.cat === "today") {
      renderToday(list);
      empty.hidden = true;
      updateDoneToggle();
      renderListDeleted();
      return;
    }

    const rows = filteredItems();
    rows.forEach((it) => list.appendChild(buildItem(it)));
    empty.hidden = rows.length > 0;
    updateDoneToggle();
    renderListDeleted();
  }

  /* 목록 맨 아래 '삭제한 항목' 모음 */
  function renderListDeleted() {
    const host = $("#listDeleted");
    if (!host) return;
    host.innerHTML = "";
    const box = deletedBlock(["today:schedule", "today:items"], refreshView);
    if (box) host.appendChild(box);
  }

  function updateDoneToggle() {
    const items = visibleItems();
    const doneCount = items.filter(isItemDone).length;
    const btn = $("#doneToggle");
    btn.textContent = state.showDone ? "완료 숨기기" : "완료 " + doneCount + "건 보기";
    btn.hidden = !doneCount && !state.showDone;
  }

  function renderToday(list) {
    const schedule = visibleSchedule().slice().sort((a, b) =>
      String(a.time || "").localeCompare(String(b.time || ""))
    );
    const rows = schedule.filter((ev) =>
      matchesQuery({ title: ev.title, summary: ev.note, detail: ev.place, tags: [] }, state.q)
    );

    if (!rows.length) {
      const box = el("div", "tl-empty");
      box.innerHTML = '<span>🌤️</span>' +
        (state.q ? "검색어에 맞는 오늘 일정이 없어요." : "오늘은 잡힌 일정이 없어요.<br>여유로운 하루 보내세요.");
      list.appendChild(box);
      return;
    }

    const now = new Date();
    const todayStr = ymd(now);
    const wrap = el("div", "tl");
    rows.forEach((ev) => {
      const schedKey = schedIdOf(ev);
      const row = el("div", "tl-row");
      const time = el("div", "tl-time", ev.time || "종일");
      if (ev.time && ev.time.includes(":")) {
        const hh = Number(ev.time.split(":")[0]);
        time.appendChild(el("small", null, hh < 12 ? "오전" : "오후"));
      }

      const body = el("div", "tl-body");
      const h3 = el("h3", null, ev.title);
      if (ev.date === todayStr && ev.time && ev.time.includes(":")) {
        const hh = Number(ev.time.split(":")[0]);
        const mm = Number(ev.time.split(":")[1] || 0);
        const diff = now.getHours() * 60 + now.getMinutes() - (hh * 60 + mm);
        if (diff >= 0 && diff <= 60) h3.appendChild(el("span", "tl-now", "지금"));
      }
      const p = el("p", null, [ev.place, ev.note].filter(Boolean).join(" · "));
      body.append(h3);
      if (p.textContent) body.appendChild(p);

      const main = el("div", "tl-main");
      main.append(body, delBtn("today:schedule", schedKey, ev.title, refreshView));
      row.append(time, main);
      wrap.appendChild(row);
    });
    list.appendChild(wrap);
  }

  /* ── 낱개 카드 ────────────────────────────────────── */
  function buildItem(item, opts) {
    opts = opts || {};
    const done = isItemDone(item);
    const open = state.open.has(item.id);

    const card = el("article", "item" + (done ? " is-done" : "") + ddayCardClass(item, done) + (open ? " is-open" : ""));
    card.dataset.id = item.id;
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-expanded", open ? "true" : "false");

    const top = el("div", "item-top");
    const text = el("div", "item-text");

    const cat = el("div", "item-cat");
    cat.textContent = (opts.lead ? "먼저 볼 것 · " : "") + (CAT_LABEL[item.category] || "기타");
    if (item.access) {
      const isOpen = item.access === "공개";
      cat.append(
        document.createTextNode(" "),
        el("span", "app-badge " + (isOpen ? "app-badge--open" : "app-badge--lock"),
           isOpen ? "공개" : "🔒 비밀번호")
      );
    }
    const title = el("h3", "item-title", item.title);
    text.append(cat, title);
    if (item.summary) text.appendChild(el("p", "item-sum", item.summary));

    const right = el("div", "item-right");
    const badge = el("span", "dday " + ddayClass(item, done), ddayText(item, done));
    right.append(badge, delBtn("today:items", item.id, item.title, refreshView));
    top.append(text, right);

    // 상세
    const detail = el("div", "item-detail");
    detail.appendChild(el("p", null, item.detail || item.summary || "상세 내용이 없어요."));
    if (item.tags && item.tags.length) {
      const tags = el("div", "item-tags");
      item.tags.forEach((t) => tags.appendChild(el("span", "tag", t)));
      detail.appendChild(tags);
    }
    if (item.action) detail.appendChild(el("span", "item-next", "다음: " + item.action));
    if (item.link) {
      const a = el("a", "item-open-link", "열기 ↗");
      a.href = item.link;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.addEventListener("click", (e) => e.stopPropagation());
      detail.appendChild(a);
    }

    card.append(top, detail);

    const toggle = () => {
      if (state.open.has(item.id)) state.open.delete(item.id);
      else state.open.add(item.id);
      const on = state.open.has(item.id);
      card.classList.toggle("is-open", on);
      card.setAttribute("aria-expanded", on ? "true" : "false");
    };
    card.addEventListener("click", toggle);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });

    return card;
  }

  /* ── 테마 ─────────────────────────────────────────── */
  function applyTheme(mode) {
    document.documentElement.dataset.theme = mode;
    const dark = mode === "dark";
    const icon = $("#themeIcon");
    if (icon) icon.textContent = dark ? "☀️" : "🌙";
    const btn = $("#themeBtn");
    if (btn) {
      btn.setAttribute("aria-label", dark ? "라이트 모드로 전환" : "다크 모드로 전환");
      btn.title = dark ? "라이트 모드" : "다크 모드";
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#1b1814" : "#faf7f2");
  }
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
  }

  /* ── 모달 ─────────────────────────────────────────── */
  function openModal(id) {
    closeAllModals();
    $(id).hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeAllModals() {
    $$(".modal").forEach((m) => { m.hidden = true; });
    if (state.unlocked) document.body.style.overflow = "";
  }

  function selectSettingsPanel(name) {
    $$("#settingsSeg button").forEach((b) => b.classList.toggle("is-active", b.dataset.panel === name));
    $$("#settingsModal .settings-panel").forEach((p) => { p.hidden = p.dataset.panel !== name; });
  }

  function openSettings() {
    selectSettingsPanel("lock");
    openModal("#settingsModal");
  }

  function showPasswordInfo() {
    closeAllModals();
    $("#pwInfoValue").textContent = PASSWORD_TEXT;
    openModal("#pwInfoModal");
  }

  function lockNow() {
    closeAllModals();
    showLock();
    toast("잠갔어요. 비밀번호로 다시 열 수 있어요.");
  }

  /* ── 토스트 ───────────────────────────────────────── */
  let toastTimer = null;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* ── 자동화 루틴 ──────────────────────────────────── */
  function openRoutines() {
    const auto = (state.data && state.data.automations) || [];
    const list = $("#routineList");
    list.innerHTML = "";
    auto.forEach((name) => list.appendChild(el("li", null, name)));
    $("#routineSub").textContent = "총 " + auto.length + "개 루틴이 정해진 시각에 돌고 있어요.";
    openModal("#routineModal");
  }

  /* =========================================================
     📊 SNS·블로그 / 🎁 기프티콘 / ✈️ 마일리지·포인트 / ✍️ SEO·글감 / 📣 메타 광고 / 🎨 제작물 / 🛡️ 내 보험
     · data/sns-history.json · data/gifticons.json · data/points-history.json · data/seo.json · data/meta-ads.json · data/creations.json · data/insurance.json · data/books.json
     · dashboard.json 과 분리된 파일이라 update_dashboard.py 가 건드리지 않는다
     ========================================================= */
  const SNS_URL = "data/sns-history.json";
  const NEWS_URL = "data/news.json";
  const GIFT_URL = "data/gifticons.json";
  const POINTS_URL = "data/points-history.json";
  const SEO_URL = "data/seo.json";
  const TRIALS_URL = "data/trials.json";
  const META_URL = "data/meta-ads.json";
  const CREATIONS_URL = "data/creations.json";
  const INS_URL = "data/insurance.json";
  const BISO_URL = "data/biseoting.json";
  /* 2026-12-30: 노션 고객별 개별 링크 교체 — 캐시에 옛 URL이 남지 않도록 버전 쿼리를 붙인다(loadSub는 cache:"no-store"). */
  const COACH_URL = "data/coaching.json?v=20261230";
  const LEADS_URL = "data/leads.json";
  const STOCKS_URL = "data/stock-signals.json";

  const sub = {
    news: { loaded: false, data: null, dayIndex: 0 },
    sns: { loaded: false, data: null, metric: "blog_today" },
    gifti: { loaded: false, data: null },
    points: { loaded: false, data: null, metric: "koreanair" },
    seo: { loaded: false, data: null },
    trials: { loaded: false, data: null },
    metaads: { loaded: false, data: null },
    creations: { loaded: false, data: null, kind: "all" },
    insurance: { loaded: false, data: null },
    books: { loaded: false, data: null },
    biseoting: { loaded: false, data: null },
    coaching: { loaded: false, data: null },
    leads: { loaded: false, data: null },
    stocks: { loaded: false, data: null },
  };

  function fmtNum(n) {
    if (n === null || n === undefined || isNaN(n)) return "—";
    return Number(n).toLocaleString("ko-KR");
  }
  function fmtWon(n) {
    if (n === null || n === undefined || isNaN(n)) return "—";
    return fmtNum(n) + "원";
  }
  function shortDate(d) {
    if (!d) return "";
    const p = String(d).split("-");
    if (p.length !== 3) return String(d);
    return p[1].replace(/^0/, "") + "." + p[2];
  }
  function ddayOf(dateStr) {
    const d = parseDue(dateStr);
    if (!d) return null;
    return Math.round((startOfDay(d) - startOfDay(new Date())) / 86400000);
  }
  function ddayText2(n) {
    if (n === null) return "—";
    if (n === 0) return "D-DAY";
    if (n > 0) return "D-" + n;
    return "D+" + Math.abs(n);
  }
  function diffOf(cur, prev) {
    if (cur === null || cur === undefined || prev === null || prev === undefined) return null;
    return Number(cur) - Number(prev);
  }
  function deltaChip(d, small) {
    const s = el("span", "delta" + (small ? " delta-sm" : ""));
    if (d === null || d === undefined) {
      s.classList.add("flat");
      s.textContent = "—";
      return s;
    }
    s.classList.add(d > 0 ? "up" : d < 0 ? "down" : "flat");
    s.textContent = (d > 0 ? "+" : d < 0 ? "−" : "±") + Math.abs(d).toLocaleString("ko-KR");
    return s;
  }

  function statCard(cfg) {
    const card = el("article", "stat-card" + (cfg.tone ? " tone-" + cfg.tone : ""));
    const head = el("div", "stat-head");
    head.appendChild(el("span", "stat-ico", cfg.icon || "•"));
    head.appendChild(el("span", "stat-name", cfg.name || ""));
    if (cfg.tag) head.appendChild(el("span", "stat-tag", cfg.tag));
    if (cfg.checkKey) head.appendChild(checkBtn(cfg.checkKey));
    card.appendChild(head);

    const val = el("div", "stat-value");
    val.appendChild(document.createTextNode(cfg.value));
    if (cfg.delta !== undefined && cfg.delta !== null) val.appendChild(deltaChip(cfg.delta));
    card.appendChild(val);
    if (cfg.meta) card.appendChild(el("p", "stat-meta", cfg.meta));

    if (cfg.rows && cfg.rows.length) {
      const ul = el("ul", "stat-rows");
      cfg.rows.forEach((r) => {
        const li = el("li");
        li.appendChild(el("span", "sr-k", r.k));
        const v = el("span", "sr-v", r.v);
        if (r.delta !== undefined && r.delta !== null) v.appendChild(deltaChip(r.delta, true));
        li.appendChild(v);
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    markChecked(card, cfg.checkKey);
    return card;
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

  /* ── inline SVG 차트 (외부 라이브러리 없이) ─────────── */
  function drawChart(host, cfg) {
    if (!host) return;
    host.innerHTML = "";
    const labels = (cfg.labels || []).slice();
    const series = (cfg.series || []).filter((s) => (s.values || []).some((v) => v !== null && v !== undefined));

    if (!labels.length || !series.length) {
      host.appendChild(el("p", "chart-empty", "표시할 값이 아직 없어요."));
      return;
    }

    const W = Math.max(260, Math.floor(host.clientWidth || 320));
    const H = W < 460 ? 208 : 248;
    const P = { l: W < 420 ? 48 : 56, r: 14, t: 14, b: 26 };
    const NS = "http://www.w3.org/2000/svg";
    const nums = [];
    series.forEach((s) => s.values.forEach((v) => { if (v !== null && v !== undefined) nums.push(Number(v)); }));

    let lo = Math.min.apply(null, nums);
    let hi = Math.max.apply(null, nums);
    if (cfg.zeroBase) lo = 0;
    if (lo === hi) hi = lo + (Math.abs(lo) * 0.2 || 1);
    const padY = (hi - lo) * 0.18 || 1;
    const y0 = cfg.zeroBase ? 0 : Math.max(0, lo - padY);
    const y1 = hi + padY;

    const N = labels.length;
    const iw = W - P.l - P.r;
    const ih = H - P.t - P.b;
    const isBar = cfg.kind === "bar";
    const slot = iw / Math.max(N, 1);
    const xAt = (i) => (isBar
      ? P.l + slot * (i + 0.5)
      : N === 1 ? P.l + iw / 2 : P.l + (iw * i) / (N - 1));
    const yAt = (v) => P.t + ih - ((Number(v) - y0) / (y1 - y0 || 1)) * ih;

    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", String(H));
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", cfg.title || "추이 차트");

    // 가로 기준선은 딱 떨어기는 숫자에만 그린다 (축 범위는 확대해 추세가 보이게)
    const step = niceStep((y1 - y0) / 4);
    for (let v = Math.ceil(y0 / step) * step; v <= y1 + 1e-9; v += step) {
      const y = yAt(v);
      if (y < P.t - 1 || y > P.t + ih + 1) continue;
      const gl = document.createElementNS(NS, "line");
      gl.setAttribute("x1", String(P.l));
      gl.setAttribute("x2", String(W - P.r));
      gl.setAttribute("y1", y.toFixed(1));
      gl.setAttribute("y2", y.toFixed(1));
      gl.setAttribute("class", "ch-grid");
      svg.appendChild(gl);

      const tx = document.createElementNS(NS, "text");
      tx.setAttribute("x", String(P.l - 8));
      tx.setAttribute("y", (y + 3.6).toFixed(1));
      tx.setAttribute("text-anchor", "end");
      tx.setAttribute("class", "ch-tick");
      tx.textContent = Math.round(v).toLocaleString("ko-KR");
      svg.appendChild(tx);
    }
    const everyOther = N > 7;
    const mustLabel = cfg.mustLabel || {};
    labels.forEach((lb, i) => {
      if (!lb) return;
      if (everyOther && i % 2 === 1 && i !== N - 1 && !mustLabel[i]) return;
      const tx = document.createElementNS(NS, "text");
      tx.setAttribute("x", xAt(i).toFixed(1));
      tx.setAttribute("y", String(H - 8));
      tx.setAttribute("text-anchor", "middle");
      tx.setAttribute("class", "ch-tick ch-tick-x");
      tx.textContent = lb;
      svg.appendChild(tx);
    });

    if (isBar) {
      const per = Math.max(3, (slot * 0.62) / series.length);
      series.forEach((s, si) => {
        s.values.forEach((v, i) => {
          if (v === null || v === undefined) return;
          const x = xAt(i) - (per * series.length) / 2 + si * per + per * 0.1;
          const y = yAt(v);
          const r = document.createElementNS(NS, "rect");
          r.setAttribute("x", x.toFixed(1));
          r.setAttribute("y", y.toFixed(1));
          r.setAttribute("width", Math.max(2, per * 0.8).toFixed(1));
          r.setAttribute("height", Math.max(1, P.t + ih - y).toFixed(1));
          r.setAttribute("rx", "2");
          r.setAttribute("class", "ch-bar");
          r.style.fill = s.color;
          const ti = document.createElementNS(NS, "title");
          ti.textContent = labels[i] + " · " + s.name + " " + Number(v).toLocaleString("ko-KR");
          r.appendChild(ti);
          svg.appendChild(r);
        });
      });
    } else {
      series.forEach((s) => {
        let d = "";
        let pen = false;
        s.values.forEach((v, i) => {
          if (v === null || v === undefined) { pen = false; return; }
          d += (pen ? "L" : "M") + xAt(i).toFixed(1) + " " + yAt(v).toFixed(1) + " ";
          pen = true;
        });
        if (d) {
          const path = document.createElementNS(NS, "path");
          path.setAttribute("d", d.trim());
          path.setAttribute("class", "ch-line");
          path.style.stroke = s.color;
          svg.appendChild(path);
        }
        s.values.forEach((v, i) => {
          if (v === null || v === undefined) return;
          const c = document.createElementNS(NS, "circle");
          c.setAttribute("cx", xAt(i).toFixed(1));
          c.setAttribute("cy", yAt(v).toFixed(1));
          c.setAttribute("r", "3.2");
          c.setAttribute("class", "ch-dot");
          c.style.fill = s.color;
          const ti = document.createElementNS(NS, "title");
          ti.textContent = labels[i] + " · " + s.name + " " + Number(v).toLocaleString("ko-KR");
          c.appendChild(ti);
          svg.appendChild(c);
        });
      });
    }

    host.appendChild(svg);
  }

  function renderLegend(host, series) {
    if (!host) return;
    host.innerHTML = "";
    series.forEach((s) => {
      if (!(s.values || []).some((v) => v !== null && v !== undefined)) return;
      const item = el("span", "lg-item");
      const dot = el("i", "lg-dot");
      dot.style.background = s.color;
      item.appendChild(dot);
      item.appendChild(el("b", null, s.name));
      if (s.lastText) item.appendChild(el("em", "lg-val", s.lastText));
      host.appendChild(item);
    });
  }

  /* ── 📊 SNS·블로그 ──────────────────────────────────── */
  const SNS_METRICS = [
    {
      key: "blog_today", label: "일일 방문", kind: "line", zeroBase: true,
      series: [
        { name: "bujalabs", color: "var(--green)", get: (e) => e.bujalabs && e.bujalabs.visitors_today },
        { name: "tax0story", color: "var(--amber)", get: (e) => e.tax0story && e.tax0story.visitors_today },
      ],
    },
    {
      key: "neighbors", label: "이웃 수", kind: "line",
      series: [
        { name: "bujalabs", color: "var(--green)", get: (e) => e.bujalabs && e.bujalabs.neighbors },
        { name: "tax0story", color: "var(--amber)", get: (e) => e.tax0story && e.tax0story.neighbors },
      ],
    },
    {
      key: "threads", label: "스레드 팔로워", kind: "line",
      series: [
        { name: "@your_ddpartners", color: "var(--blue)", get: (e) => e.threads_ddpartners && e.threads_ddpartners.followers },
        { name: "@buja.lab", color: "var(--accent)", get: (e) => e.threads_bujalab && e.threads_bujalab.followers },
      ],
    },
    {
      key: "youtube", label: "유튜브 총 조회", kind: "line",
      series: [
        { name: "텍스머니랩", color: "var(--red)", get: (e) => e.youtube && e.youtube.total_views },
      ],
    },
  ];

  function snsHistory() {
    const d = sub.sns.data;
    if (!d || !Array.isArray(d.history)) return [];
    return d.history.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }

  function prevIndexValue(hist, idx, getter) {
    for (let i = idx - 1; i >= 0; i--) {
      const v = getter(hist[i]);
      if (v !== null && v !== undefined) return v;
    }
    return null;
  }

  function lastWith(hist, getter) {
    for (let i = hist.length - 1; i >= 0; i--) {
      const v = getter(hist[i]);
      if (v !== null && v !== undefined) return { value: v, entry: hist[i] };
    }
    return null;
  }

  function renderSns() {
    const hist = snsHistory();
    const asOf = $("#snsAsOf");
    if (!sub.sns.data) {
      if (asOf) asOf.textContent = "기록을 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    if (!hist.length) {
      if (asOf) asOf.textContent = "아직 쌓인 기록이 없어요. 매일 아침 수집이 끝나면 여기에 자동으로 쌓입니다.";
      return;
    }
    const latest = hist[hist.length - 1];
    const prev = hist.length > 1 ? hist[hist.length - 2] : null;
    if (asOf) {
      asOf.textContent = (latest.as_of || latest.date) + " 기준" +
        (prev ? " · 직전 " + shortDate(prev.date) + " 대비" : "") +
        " · 기록 " + hist.length + "회";
    }
    renderSnsCards(hist, latest, prev);
    renderSnsMetrics(hist);
    renderSnsChart(hist);
    renderSnsTable(hist);
    renderSnsInsight(latest);
  }

  function renderSnsCards(hist, latest, prev) {
    const grid = $("#snsCards");
    if (!grid) return;
    grid.innerHTML = "";
    const sub2 = $("#snsCardSub");
    if (sub2) sub2.textContent = latest.date + " 기준 · 직전 기록 대비 증감";

    const b = latest.bujalabs || {};
    const t = latest.tax0story || {};
    const pb = (prev && prev.bujalabs) || {};
    const pt = (prev && prev.tax0story) || {};

    grid.appendChild(statCard({
      icon: "📘", name: "bujalabs", tag: "든든파트너스",
      value: fmtNum(b.visitors_total), delta: diffOf(b.visitors_total, pb.visitors_total),
      meta: "누적 방문(명)",
      rows: [
        { k: "오늘 방문", v: fmtNum(b.visitors_today) },
        { k: "이웃", v: fmtNum(b.neighbors), delta: diffOf(b.neighbors, pb.neighbors) },
        { k: "신규 글", v: b.new_posts === null || b.new_posts === undefined ? "—" : b.new_posts + "건" },
      ],
    }));

    grid.appendChild(statCard({
      icon: "📗", name: "tax0story", tag: "달러파이프라인",
      value: fmtNum(t.visitors_total), delta: diffOf(t.visitors_total, pt.visitors_total),
      meta: "누적 방문(명)",
      rows: [
        { k: "오늘 방문", v: fmtNum(t.visitors_today) },
        { k: "이웃", v: fmtNum(t.neighbors), delta: diffOf(t.neighbors, pt.neighbors) },
        { k: "신규 글", v: t.new_posts === null || t.new_posts === undefined ? "—" : t.new_posts + "건" },
      ],
    }));

    const dd = latest.threads_ddpartners || {};
    const pdd = (prev && prev.threads_ddpartners) || {};
    grid.appendChild(statCard({
      icon: "🧵", name: "스레드 @your_ddpartners",
      value: fmtNum(dd.followers), delta: diffOf(dd.followers, pdd.followers),
      meta: "팔로워(명) · 최근 조회 " + (dd.recent_views_text || "—"),
      rows: [
        { k: "최고 반응 글", v: dd.top_post_likes === null || dd.top_post_likes === undefined ? "—" : "좋아요 " + fmtNum(dd.top_post_likes), delta: diffOf(dd.top_post_likes, pdd.top_post_likes) },
      ],
    }));

    const bl = latest.threads_bujalab || {};
    const pbl = (prev && prev.threads_bujalab) || {};
    grid.appendChild(statCard({
      icon: "🧵", name: "스레드 @buja.lab",
      value: fmtNum(bl.followers), delta: diffOf(bl.followers, pbl.followers),
      meta: "팔로워(명) · 최근 30일 조회 " + fmtNum(bl.recent_views),
      rows: [
        { k: "30일 순 팔로워", v: bl.net_followers_30d === null || bl.net_followers_30d === undefined ? "—" : fmtNum(bl.net_followers_30d) + "명" },
      ],
    }));

    const igLast = lastWith(hist, (e) => (e.instagram && e.instagram.bujalab_followers));
    const igLatest = latest.instagram || {};
    const igKnown = igLatest.bujalab_followers !== null && igLatest.bujalab_followers !== undefined;
    grid.appendChild(statCard({
      icon: "📸", name: "인스타 2계정", tag: igKnown ? null : (igLast ? shortDate(igLast.entry.date) + " 확인" : "미확인"),
      value: igKnown ? fmtNum(igLatest.bujalab_followers) + " / " + fmtNum(igLatest.ddpartners_followers)
        : igLast ? fmtNum(igLast.value) + " / " + fmtNum(igLast.entry.instagram.ddpartners_followers) : "—",
      meta: igKnown ? "@buja.lab / @your_ddpartners 팔로워" : "@buja.lab / @your_ddpartners · 최근 확인치",
      rows: [{ k: "이번 회차", v: igKnown ? "확인됨" : "로그인 벽" }],
    }));

    const yt = latest.youtube || {};
    const pyt = (prev && prev.youtube) || {};
    grid.appendChild(statCard({
      icon: "▶️", name: "유튜브 텍스머니랩", tag: "@taxmoneylabs",
      value: fmtNum(yt.total_views), delta: diffOf(yt.total_views, pyt.total_views),
      meta: "총 조회수(회)",
      rows: [
        { k: "동영상", v: yt.video_count === null || yt.video_count === undefined ? "—" : fmtNum(yt.video_count) + "개" },
        { k: "신규 업로드", v: yt.new_uploads === null || yt.new_uploads === undefined ? "—" : yt.new_uploads + "건" },
      ],
    }));
  }

  function renderSnsMetrics(hist) {
    const box = $("#snsMetrics");
    if (!box) return;
    box.innerHTML = "";
    SNS_METRICS.forEach((m) => {
      const btn = el("button", "metricchip" + (sub.sns.metric === m.key ? " is-active" : ""), m.label);
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", sub.sns.metric === m.key ? "true" : "false");
      btn.addEventListener("click", () => {
        sub.sns.metric = m.key;
        renderSnsMetrics(hist);
        renderSnsChart(hist);
      });
      box.appendChild(btn);
    });
  }

  function renderSnsChart(hist) {
    const host = $("#snsChart");
    const legend = $("#snsLegend");
    if (!host) return;
    const m = SNS_METRICS.find((x) => x.key === sub.sns.metric) || SNS_METRICS[0];
    const labels = hist.map((e) => shortDate(e.date));
    const series = m.series.map((s) => {
      const values = hist.map((e) => {
        const v = s.get(e);
        return v === undefined ? null : v;
      });
      let lastText = "";
      for (let i = values.length - 1; i >= 0; i--) {
        if (values[i] !== null) { lastText = fmtNum(values[i]); break; }
      }
      return { name: s.name, color: s.color, values, lastText };
    });
    drawChart(host, { labels, series, kind: m.kind, zeroBase: !!m.zeroBase, title: m.label + " 추이" });
    renderLegend(legend, series);
  }

  function renderSnsTable(hist) {
    const table = $("#snsTable");
    if (!table) return;
    table.innerHTML = "";
    const heads = ["날짜", "bujalabs 누적", "이웃", "tax0story 누적", "이웃", "@your_ddpartners", "@buja.lab", "유튜브 조회", "신규 글(bujalabs/tax0story)"];
    const thead = el("thead");
    const hr = el("tr");
    heads.forEach((h, i) => {
      const th = el("th", i === 0 ? "stick-col" : null, h);
      th.scope = "col";
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = el("tbody");
    const asc = hist.slice();
    for (let i = asc.length - 1; i >= 0; i--) {
      const e = asc[i];
      const p = i > 0 ? asc[i - 1] : null;
      const tr = el("tr");

      const td0 = el("td", "stick-col");
      td0.appendChild(el("b", null, shortDate(e.date)));
      td0.appendChild(el("small", "td-sub", String(e.date).slice(2, 4) + "년"));
      tr.appendChild(td0);

      const cell = (cur, prevV, unit) => {
        const td = el("td");
        td.appendChild(document.createTextNode(fmtNum(cur)));
        const d = diffOf(cur, prevV);
        if (d !== null) td.appendChild(deltaChip(d, true));
        return td;
      };

      tr.appendChild(cell(e.bujalabs && e.bujalabs.visitors_total, p && p.bujalabs && p.bujalabs.visitors_total));
      tr.appendChild(cell(e.bujalabs && e.bujalabs.neighbors, p && p.bujalabs && p.bujalabs.neighbors));
      tr.appendChild(cell(e.tax0story && e.tax0story.visitors_total, p && p.tax0story && p.tax0story.visitors_total));
      tr.appendChild(cell(e.tax0story && e.tax0story.neighbors, p && p.tax0story && p.tax0story.neighbors));
      tr.appendChild(cell(e.threads_ddpartners && e.threads_ddpartners.followers, p && p.threads_ddpartners && p.threads_ddpartners.followers));
      tr.appendChild(cell(e.threads_bujalab && e.threads_bujalab.followers, p && p.threads_bujalab && p.threads_bujalab.followers));
      tr.appendChild(cell(e.youtube && e.youtube.total_views, p && p.youtube && p.youtube.total_views));

      const tdLast = el("td", "td-soft");
      const np = (e.bujalabs && e.bujalabs.new_posts);
      const nt = (e.tax0story && e.tax0story.new_posts);
      tdLast.textContent = (np === null || np === undefined ? "—" : np) + " / " + (nt === null || nt === undefined ? "—" : nt);
      tr.appendChild(tdLast);

      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
  }

  function renderSnsInsight(latest) {
    const box = $("#snsInsight");
    if (!box) return;
    box.innerHTML = "";
    const card = el("div", "insight-card");
    const head = el("div", "insight-head");
    head.appendChild(el("p", "insight-date", latest.date + " 기준 핵심"));
    card.appendChild(head);
    card.appendChild(el("p", "insight-text", latest.highlights || "요약이 아직 없어요."));
    box.appendChild(card);

    const topics = latest.recommended_topics || [];
    if (topics.length) {
      const wrap = el("div", "topic-list");
      topics.forEach((tp, i) => {
        const c = el("article", "topic-card");
        const h = el("h3", "topic-title");
        h.appendChild(el("span", "topic-no", String(i + 1)));
        h.appendChild(document.createTextNode(tp.title || ""));
        const hrow = el("div", "topic-head");
        hrow.appendChild(h);
        c.appendChild(hrow);
        if (tp.channel) c.appendChild(el("p", "topic-channel", tp.channel));
        if (tp.why) c.appendChild(el("p", "topic-line", "왜: " + tp.why));
        if (tp.format) c.appendChild(el("p", "topic-line", "형식: " + tp.format));
        wrap.appendChild(c);
      });
      box.appendChild(wrap);
    }
    if (latest.recommended_note) box.appendChild(el("p", "footnote", latest.recommended_note));
    const s = $("#snsInsightSub");
    if (s) s.textContent = shortDate(latest.date) + " 기준";
  }

  /* ── 🎁 기프티콘 ───────────────────────────────────── */
  function renderGifti() {
    const d = sub.gifti.data;
    const asOf = $("#giftiAsOf");
    if (!d || !Array.isArray(d.items)) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    const s = d.summary || {};
    if (asOf) {
      asOf.textContent = (d.asOfLabel || d.updatedAt || "") +
        (s.usableCount !== undefined ? " · 사용 가능 " + s.usableCount + "건 " + fmtWon(s.usableValueApprox) : "");
    }

    const grid = $("#giftiSummary");
    grid.innerHTML = "";
    grid.appendChild(statCard({
      icon: "🎁", name: "보유 전체", value: (s.totalCount || 0) + "건", meta: "가액 약 " + fmtWon(s.totalValueApprox),
    }));
    grid.appendChild(statCard({
      icon: "💬", name: "카카오 선물함", value: (s.kakaoCount || 0) + "건", meta: "약 " + fmtWon(s.kakaoValue),
      rows: [{ k: "조회 상태", v: "4주 연속 막힘" }],
    }));
    grid.appendChild(statCard({
      icon: "📷", name: "테라박스 발굴", value: (s.teraboxCount || 0) + "건", meta: "약 " + fmtWon(s.teraboxValue),
      rows: [{ k: "만료 지난 건", v: (s.expiredCount || 0) + "건" }],
    }));
    grid.appendChild(statCard({
      icon: "⏳", name: "사용 가능", value: (s.usableCount || 0) + "건",
      meta: "약 " + fmtWon(s.usableValueApprox),
      rows: [{ k: "가액 미표기", v: "1건" }],
    }));

    const hiddenIds = giftHiddenIds();
    const items = d.items
      .filter((it) => hiddenIds.indexOf(it.id) === -1)
      .slice()
      .sort((a, b) => {
        const da = ddayOf(a.expiresAt);
        const db = ddayOf(b.expiresAt);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return da - db;
      });

    const list = $("#giftList");
    list.innerHTML = "";
    let soon = 0;
    items.forEach((it) => {
      const n = ddayOf(it.expiresAt);
      const expired = it.status === "expired" || (n !== null && n < 0);
      if (!expired && n !== null && n <= 7) soon += 1;
      const doneKey = "gifti:" + it.id;

      const row = el("article", "gift-row" + (expired ? " is-expired" : n !== null && n <= 7 ? " is-soon" : ""));
      const left = el("div", "gift-left");
      const badge = el("span", "gift-dday" + (expired ? " bad" : n !== null && n <= 7 ? " warn" : ""), expired ? "만료" : ddayText2(n));
      left.appendChild(badge);

      const body = el("div", "gift-body");
      const top = el("div", "gift-top");
      top.appendChild(el("b", null, it.brand || ""));
      top.appendChild(el("span", "gift-val", it.value === null || it.value === undefined ? "가액 미표기" : fmtWon(it.value)));
      body.appendChild(top);
      body.appendChild(el("p", "gift-title", it.title || ""));

      const metaBits = [it.expiresAt + "까지"];
      metaBits.push(it.source === "kakao" ? "카카오 선물함" : "테라박스");
      if (it.barcodeOrOrder) metaBits.push(it.barcodeOrOrder);
      body.appendChild(el("p", "gift-meta", metaBits.join(" · ")));
      if (it.note) body.appendChild(el("p", "gift-note", it.note));

      left.appendChild(body);

      const acts = el("div", "gift-actions");
      acts.appendChild(checkBtn(doneKey, renderGifti));
      const del = el("button", "gift-del", "삭제");
      del.type = "button";
      del.title = "사용 완료된 기프티콘을 목록에서 지우기";
      del.setAttribute("aria-label", (it.title || it.brand || "기프티콘") + " 삭제");
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        hideGift(it.id);
      });
      acts.appendChild(del);

      row.append(left, acts);
      markChecked(row, doneKey);
      list.appendChild(row);
    });

    if (!items.length) {
      list.appendChild(el("p", "gift-empty", "목록에 남은 기프티콘이 없어요. 아래에서 삭제한 항목을 되살릴 수 있어요."));
    }

    const restore = $("#giftRestore");
    const restoreCount = $("#giftRestoreCount");
    if (restore) restore.hidden = hiddenIds.length === 0;
    if (restoreCount) restoreCount.textContent = String(hiddenIds.length);

    const cnt = $("#giftiCountSub");
    if (cnt) {
      cnt.textContent = items.length + "건" + (hiddenIds.length ? " (삭제 " + hiddenIds.length + ")" : "") +
        " · 임박 " + soon + "건 · 만료 " + (s.expiredCount || 0) + "건";
    }
    const note = $("#giftiNote");
    if (note) {
      note.textContent = [s.kakaoStatusNote, s.valueNote].filter(Boolean).join(" ");
    }
  }

  /* ── ✈️ 마일리지·포인트 ────────────────────────────── */
  function pointPrograms() {
    const d = sub.points.data;
    return (d && d.meta && d.meta.programs) || {};
  }
  function pointHistory() {
    const d = sub.points.data;
    if (!d || !Array.isArray(d.history)) return [];
    return d.history.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }

  function renderPoints() {
    const d = sub.points.data;
    const asOf = $("#pointsAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    const progs = pointPrograms();
    const hist = pointHistory();
    const keys = Object.keys(progs);
    if (asOf) asOf.textContent = "확인된 잔액 " + hist.length + "개 날짜" +
      (d.meta.updated_at ? " · 기록 갱신 " + d.meta.updated_at.slice(0, 10) : "") + " · 빈칸은 미확인";

    const grid = $("#pointCards");
    grid.innerHTML = "";
    keys.forEach((k) => {
      const p = progs[k];
      const found = lastWith(hist, (e) => e.balances && e.balances[k]);
      const prevFound = found ? (() => {
        const idx = hist.indexOf(found.entry);
        for (let i = idx - 1; i >= 0; i--) {
          const v = hist[i].balances && hist[i].balances[k];
          if (v !== null && v !== undefined) return v;
        }
        return null;
      })() : null;
      const unit = p.unit || "";
      grid.appendChild(statCard({
        icon: p.icon || "•",
        name: p.label || k,
        tag: p.estimated ? "추정" : (found ? shortDate(found.entry.date) + " 기준" : "미확인"),
        value: found ? fmtNum(found.value) + (unit === "원" ? "원" : unit === "마일" ? "마일" : "P") : "—",
        delta: found ? diffOf(found.value, prevFound) : null,
        meta: p.note || "",
      }));
    });

    renderPointMetrics(hist, progs);
    renderPointChart(hist, progs);
    renderPointTable(hist, progs);
    renderPointExpiry(d);

    const note = $("#pointsNote");
    if (note) note.textContent = d.meta.note || "";
  }

  function renderPointMetrics(hist, progs) {
    const box = $("#pointMetrics");
    if (!box) return;
    box.innerHTML = "";
    Object.keys(progs).forEach((k) => {
      const has = hist.some((e) => e.balances && e.balances[k] !== null && e.balances[k] !== undefined);
      if (!has) return;
      const btn = el("button", "metricchip" + (sub.points.metric === k ? " is-active" : ""), progs[k].label || k);
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", sub.points.metric === k ? "true" : "false");
      btn.addEventListener("click", () => {
        sub.points.metric = k;
        renderPointMetrics(hist, progs);
        renderPointChart(hist, progs);
      });
      box.appendChild(btn);
    });
  }

  function renderPointChart(hist, progs) {
    const host = $("#pointChart");
    const legend = $("#pointLegend");
    if (!host) return;
    let key = sub.points.metric;
    if (!progs[key]) key = Object.keys(progs)[0];
    const p = progs[key] || {};
    const values = hist.map((e) => {
      const v = e.balances && e.balances[key];
      return v === undefined ? null : v;
    });
    let lastText = "";
    for (let i = values.length - 1; i >= 0; i--) {
      if (values[i] !== null) { lastText = fmtNum(values[i]); break; }
    }
    const series = [{ name: p.label || key, color: "var(--accent)", values, lastText }];
    const mustLabel = {};
    values.forEach((v, i) => { if (v !== null && v !== undefined) mustLabel[i] = true; });
    drawChart(host, {
      labels: hist.map((e) => shortDate(e.date)),
      series, kind: "line", title: (p.label || key) + " 잔액 추이", mustLabel,
    });
    renderLegend(legend, series);
  }

  function renderPointTable(hist, progs) {
    const table = $("#pointTable");
    if (!table) return;
    table.innerHTML = "";
    const keys = Object.keys(progs);
    const thead = el("thead");
    const hr = el("tr");
    const th0 = el("th", "stick-col", "날짜");
    th0.scope = "col";
    hr.appendChild(th0);
    keys.forEach((k) => {
      const th = el("th", null, (progs[k].label || k) + (progs[k].unit ? "(" + progs[k].unit + ")" : ""));
      th.scope = "col";
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = el("tbody");
    const asc = hist.slice();
    for (let i = asc.length - 1; i >= 0; i--) {
      const e = asc[i];
      const p = i > 0 ? asc[i - 1] : null;
      const tr = el("tr");
      const td0 = el("td", "stick-col");
      td0.appendChild(el("b", null, shortDate(e.date)));
      tr.appendChild(td0);
      keys.forEach((k) => {
        const cur = e.balances && e.balances[k];
        const prev = p && p.balances ? p.balances[k] : null;
        const td = el("td");
        if (cur === null || cur === undefined) {
          td.textContent = "—";
          td.className = "td-muted";
        } else {
          td.appendChild(document.createTextNode(fmtNum(cur)));
          const dd = diffOf(cur, prev);
          if (dd !== null) td.appendChild(deltaChip(dd, true));
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
  }

  function renderPointExpiry(d) {
    const box = $("#pointExpiry");
    if (!box) return;
    box.innerHTML = "";
    const progs = d.meta.programs || {};
    const rows = (d.meta.expirations || [])
      .filter((r) => !isHidden("points:exp", r.program + ":" + r.date))
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    rows.forEach((r) => {
      const n = ddayOf(r.date);
      const expKey = r.program + ":" + r.date;
      const expLabel = ((progs[r.program] && progs[r.program].label) || r.program) + " " + r.date;
      const item = el("div", "note-row" + (n !== null && n <= 7 ? " is-soon" : ""));
      const left = el("div", "note-left");
      left.appendChild(el("b", null, (progs[r.program] && progs[r.program].label) || r.program));
      left.appendChild(el("p", "note-text", r.note || ""));
      const right = el("div", "note-right");
      right.appendChild(el("span", "note-date", r.date + "까지"));
      right.appendChild(el("span", "gift-dday" + (n !== null && n <= 7 ? " warn" : ""), ddayText2(n)));
      if (r.amount !== null && r.amount !== undefined) right.appendChild(el("span", "note-amount", fmtNum(r.amount) + "마일"));
      item.append(left, right, delBtn("points:exp", expKey, expLabel, renderPoints));
      box.appendChild(item);
    });

    const todo = d.meta.todo || [];
    if (todo.length) {
      const wrap = el("div", "todo-card");
      wrap.appendChild(el("p", "todo-head", "다가오는 확인"));
      const ul = el("ul", "todo-list");
      todo.forEach((t) => {
        const li = el("li");
        li.appendChild(el("b", null, shortDate(t.date)));
        li.appendChild(document.createTextNode(t.label));
        ul.appendChild(li);
      });
      wrap.appendChild(ul);
      box.appendChild(wrap);
    }

    const deleted = deletedBlock(["points:exp"], renderPoints);
    if (deleted) box.appendChild(deleted);
  }

  /* ── 📰 보험·경제·연금 뉴스 브리핑 ──────────────────── */
  function newsDayList() {
    const d = sub.news.data;
    if (!d) return [];
    if (Array.isArray(d.days)) return d.days.slice();
    if (Array.isArray(d.categories) || Array.isArray(d.items)) return [d];
    return [];
  }

  function renderNews() {
    const d = sub.news.data;
    const asOf = $("#newsAsOf");
    const headline = $("#newsHeadline");
    const daysWrap = $("#newsDays");
    const cats = $("#newsCats");
    const note = $("#newsNote");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAt || "";
    if (note) note.textContent = d.note || "";

    const days = newsDayList();
    if (!days.length) {
      if (headline) headline.hidden = true;
      if (daysWrap) daysWrap.innerHTML = "";
      if (cats) {
        cats.innerHTML = "";
        cats.appendChild(el("p", "news-empty", "아직 뉴스 브리핑이 없어요. 다음 브리핑 때 올라와요."));
      }
      return;
    }
    let idx = sub.news.dayIndex || 0;
    if (idx < 0 || idx >= days.length) idx = 0;
    sub.news.dayIndex = idx;
    const day = days[idx];

    if (headline) {
      if (day.headline) {
        headline.textContent = day.headline;
        headline.hidden = false;
      } else {
        headline.hidden = true;
      }
    }

    if (daysWrap) {
      daysWrap.innerHTML = "";
      days.forEach((x, i) => {
        const b = el("button", "news-day" + (i === idx ? " is-active" : ""));
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", i === idx ? "true" : "false");
        b.appendChild(el("span", "news-day-date", x.dateLabel || x.date || ""));
        if (x.slot === "morning" || x.slot === "evening") {
          b.appendChild(el("span", "news-day-slot", x.slot === "evening" ? "저녁" : "오전"));
        }
        b.addEventListener("click", () => {
          sub.news.dayIndex = i;
          renderNews();
        });
        daysWrap.appendChild(b);
      });
    }

    if (cats) {
      cats.innerHTML = "";
      if (day.slotLabel) cats.appendChild(el("p", "news-slot", day.slotLabel));
      const list = Array.isArray(day.categories) ? day.categories : [];
      list.forEach((cat) => {
        const block = el("div", "news-block news-block--" + (cat.key || "etc"));
        const head = el("div", "news-block-head");
        head.appendChild(el("span", "news-block-icon", cat.icon || "•"));
        head.appendChild(el("h3", "news-block-name", cat.name || ""));
        block.appendChild(head);
        if (cat.summary) block.appendChild(el("p", "news-block-summary", cat.summary));

        const cards = el("div", "news-list");
        (cat.items || []).forEach((it) => {
          const card = el("article", "news-card");
          card.appendChild(el("h4", "news-title", it.title || ""));
          if (it.summary) card.appendChild(el("p", "news-summary", it.summary));
          if (Array.isArray(it.points) && it.points.length) {
            const ul = el("ul", "news-points");
            it.points.forEach((pt) => ul.appendChild(el("li", null, pt)));
            card.appendChild(ul);
          }
          const foot = el("p", "news-source");
          if (it.source) foot.appendChild(el("span", "news-source-name", it.source));
          if (it.link) {
            const a = el("a", "news-link", "원문 보기 ↗");
            a.href = it.link;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            foot.appendChild(a);
          }
          card.appendChild(foot);
          cards.appendChild(card);
        });
        block.appendChild(cards);
        cats.appendChild(block);
      });
    }
  }

  /* ── ✍️ 블로그 SEO · 글감 ──────────────────────────── */
  function seoKeywordChips(keywords) {
    const wrap = el("div", "seo-keywords");
    (keywords || []).forEach((k) => {
      const clean = String(k).replace(/^#+/, "").trim();
      if (clean) wrap.appendChild(el("span", "seo-kw", "#" + clean));
    });
    return wrap;
  }

  function seoLine(label, text) {
    const p = el("p", "seo-line");
    p.appendChild(el("b", null, label));
    p.appendChild(document.createTextNode(text));
    return p;
  }

  function seoCard(item, index) {
    const rank = item.rank || index + 1;
    const card = el("article", "seo-card" + (rank === 1 ? " is-top" : ""));

    const head = el("div", "seo-head");
    head.appendChild(el("span", "seo-rank" + (rank === 1 ? " is-top" : ""), rank + "순위"));
    if (item.blogLabel || item.blog) head.appendChild(el("span", "seo-blog", item.blogLabel || item.blog));
    card.appendChild(head);

    card.appendChild(el("h3", "seo-title", item.title || ""));
    if (Array.isArray(item.keywords) && item.keywords.length) {
      card.appendChild(seoKeywordChips(item.keywords));
    }
    if (item.priorityWhy) card.appendChild(seoLine("왜 이 순서인가 · ", item.priorityWhy));
    if (item.format) card.appendChild(seoLine("형식 · ", item.format));
    if (item.reuse) card.appendChild(seoLine("재활용 · ", item.reuse));
    if (item.est) card.appendChild(seoLine("예상 ", item.est));
    return card;
  }

  function renderSeo() {
    const d = sub.seo.data;
    const asOf = $("#seoAsOf");
    if (!d || !Array.isArray(d.items)) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAt || "";

    const orderSub = $("#seoOrderSub");
    if (orderSub) orderSub.textContent = d.orderNote || "";

    const list = $("#seoList");
    list.innerHTML = "";
    d.items
      .slice()
      .sort((a, b) => (a.rank || 99) - (b.rank || 99))
      .forEach((item, i) => list.appendChild(seoCard(item, i)));

    const secBlock = $("#seoSecondaryBlock");
    const secList = $("#seoSecondary");
    const secondary = Array.isArray(d.secondary) ? d.secondary : [];
    if (secBlock && secList) {
      secList.innerHTML = "";
      secBlock.hidden = secondary.length === 0;
      secondary.forEach((item, i) => secList.appendChild(seoCard(item, d.items.length + i)));
    }

    const note = $("#seoNote");
    if (note) note.textContent = d.note || "";
  }

  /* ── 📣 메타 광고 ──────────────────────────────────── */
  function metaRows(rows) {
    const dl = el("dl", "meta-rows");
    (rows || []).forEach((r) => {
      const row = el("div", "meta-row");
      row.appendChild(el("dt", null, r.k || ""));
      const dd = el("dd");
      if (r.href) {
        const a = el("a", null, r.v || r.href);
        a.href = r.href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        dd.appendChild(a);
      } else {
        dd.textContent = r.v || "";
      }
      row.appendChild(dd);
      dl.appendChild(row);
    });
    return dl;
  }

  function metaSetupCard(item) {
    const isCreative = item.kind === "creative";
    const card = el("article", "meta-card" + (isCreative ? " meta-card--creative" : ""));

    const main = el("div", "meta-card-main");
    if (isCreative && item.image) {
      const fig = el("figure", "meta-creative");
      const link = el("a");
      link.href = item.image;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const img = el("img", "meta-creative-img");
      img.src = item.image;
      img.alt = item.imageAlt || item.name || "";
      img.loading = "lazy";
      link.appendChild(img);
      fig.appendChild(link);
      main.appendChild(fig);
    }

    const body = el("div", "meta-card-body");
    const head = el("div", "meta-head");
    head.appendChild(el("span", "meta-kind", item.badge || ""));
    body.appendChild(head);
    body.appendChild(el("h3", "meta-name", item.name || ""));
    if (item.rows && item.rows.length) body.appendChild(metaRows(item.rows));
    if (item.highlights && item.highlights.length) {
      const hl = el("div", "meta-highlights");
      item.highlights.forEach((h) => hl.appendChild(el("span", "meta-hl", "✓ " + h)));
      body.appendChild(hl);
    }
    main.appendChild(body);
    card.appendChild(main);

    if (item.quote) {
      const det = el("details", "meta-quote");
      det.appendChild(el("summary", null, "광고 기본 문구 보기"));
      det.appendChild(el("p", "meta-quote-text", item.quote));
      card.appendChild(det);
    }
    if (isCreative && item.imagePreview) {
      const p = el("p", "meta-preview-link");
      const a = el("a", null, "광고 미리보기 화면 보기 ↗");
      a.href = item.imagePreview;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      p.appendChild(a);
      card.appendChild(p);
    }
    if (item.note) card.appendChild(el("p", "meta-note", item.note));
    return card;
  }

  function metaCheckCard(item) {
    const key = String(item.no || item.title || "");
    const card = el("article", "meta-check");
    const head = el("div", "meta-check-head");
    head.appendChild(el("span", "meta-check-no", String(item.no || "")));
    head.appendChild(el("h3", "meta-check-title", item.title || ""));
    if (item.tag) head.appendChild(el("span", "meta-check-tag", item.tag));
    head.appendChild(delBtn("meta:check", key, item.title, renderMetaAds));
    card.appendChild(head);

    if (item.body) card.appendChild(el("p", "meta-check-body", item.body));

    if (Array.isArray(item.options) && item.options.length) {
      const opts = el("ul", "meta-options");
      item.options.forEach((o) => {
        const li = el("li", "meta-option");
        li.appendChild(el("b", "meta-option-key", "(" + (o.key || "") + ")"));
        li.appendChild(document.createTextNode(o.label || ""));
        opts.appendChild(li);
      });
      card.appendChild(opts);
    }

    if (item.note) card.appendChild(el("p", "meta-check-note", item.note));

    if (item.link) {
      const p = el("p", "meta-check-link");
      const a = el("a", null, (item.linkLabel || item.link) + " ↗");
      a.href = item.link;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      p.appendChild(a);
      card.appendChild(p);
    }
    return card;
  }

  /* 📣 메타·리드 통합 탭 — 두 자료(광고 현황 · 리드 응대)의 기준 시각을 히어로에 합쳐 보여 준다. */
  function updateMetaLeadsHero() {
    const h = $("#metaLeadsAsOf");
    if (!h) return;
    const m = sub.metaads && sub.metaads.data;
    const l = sub.leads && sub.leads.data;
    if (!m && !l) {
      const failed = (sub.metaads && sub.metaads.failed) || (sub.leads && sub.leads.failed);
      h.textContent = failed ? "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요." : "불러오는 중…";
      return;
    }
    const short = (s) => String(s || "").split(" · ")[0].trim();
    const parts = [];
    if (m) parts.push("📣 광고 " + short(m.asOfLabel || m.updatedAt || ""));
    if (l) parts.push("📞 리드 " + short(l.asOfLabel || l.updatedAtLabel || ""));
    h.textContent = parts.join(" · ");
  }

  function renderMetaAds() {
    const d = sub.metaads.data;
    const asOf = $("#metaAdsAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      updateMetaLeadsHero();
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAt || "";

    const summary = $("#metaAdsSummary");
    if (summary) {
      summary.innerHTML = "";
      (d.summary || []).forEach((cfg) => summary.appendChild(statCard(cfg)));
    }

    const setupBox = $("#metaSetup");
    if (setupBox) {
      setupBox.innerHTML = "";
      (d.setup || []).forEach((item) => setupBox.appendChild(metaSetupCard(item)));
    }

    const checkBox = $("#metaChecklist");
    const checklist = (Array.isArray(d.checklist) ? d.checklist : [])
      .filter((item) => !isHidden("meta:check", String(item.no || item.title || "")));
    if (checkBox) {
      checkBox.innerHTML = "";
      checklist.forEach((item) => checkBox.appendChild(metaCheckCard(item)));
      const deleted = deletedBlock(["meta:check"], renderMetaAds);
      if (deleted) checkBox.appendChild(deleted);
    }
    const checkSub = $("#metaChecklistSub");
    if (checkSub) checkSub.textContent = checklist.length ? checklist.length + "건 · 확인 사항" : "";

    const note = $("#metaNote");
    if (note) note.textContent = d.note || "";
    updateMetaLeadsHero();
  }

  /* ── 💬 비서팅 ─────────────────────────────────────── */
  /* biseoting.my(외부 AI 비서 소개팅)의 프로필·매칭방·탐색 현황을 요약한다.
     data/biseoting.json 에는 토큰·연락처·실명 같은 민감정보를 담지 않는다. */
  const BISO_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  const bisoConvDesc = {};   // 대화 원문 정렬 상태 (false=시간순, true=최신순)
  const BISO_DRAFT_PREFIX = "pickle-daily-biso-draft-";

  function bisoDateLabel(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || "");
    if (!m) return ymd || "";
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return (+m[2]) + "월 " + (+m[3]) + "일 (" + BISO_WEEKDAYS[d.getUTCDay()] + ")";
  }

  function bisoConvKey(room, conv) {
    return (room.handle || "") + ":" + (conv.id || conv.title || "conv");
  }

  /* 대화 원문 1블록 — 축약하지 않고 메시지 단위 말풍선으로 그대로 보여 준다. */
  function bisoConvBlock(room, conv) {
    const key = bisoConvKey(room, conv);
    const msgs = Array.isArray(conv.messages) ? conv.messages : [];
    const desc = !!bisoConvDesc[key];
    const meCount = conv.meCount !== undefined ? conv.meCount : msgs.filter((m) => m.from === "me").length;
    const partnerCount = conv.partnerCount !== undefined ? conv.partnerCount : msgs.filter((m) => m.from !== "me").length;

    const det = el("details", "biso-conv");
    det.open = true;
    const summary = el("summary", "biso-conv-head");
    summary.appendChild(el("span", "biso-conv-title", "💬 " + (conv.title || "대화 원문")));
    summary.appendChild(el("span", "biso-conv-count", (conv.count !== undefined ? conv.count : msgs.length) + "건"));
    det.appendChild(summary);

    const sub = el("div", "biso-conv-sub");
    sub.appendChild(el("span", "biso-conv-subtext", conv.sub || ""));
    const orderBtn = el("button", "btn-soft btn-mini biso-conv-order", desc ? "↕ 최신순" : "↕ 시간순");
    orderBtn.type = "button";
    orderBtn.title = "대화 원문 정렬 바꾸기";
    orderBtn.addEventListener("click", (e) => {
      e.preventDefault();
      bisoConvDesc[key] = !bisoConvDesc[key];
      det.replaceWith(bisoConvBlock(room, conv));
    });
    sub.appendChild(orderBtn);
    det.appendChild(sub);

    const counts = el("div", "biso-conv-counts");
    counts.appendChild(el("span", "biso-count-chip is-me", (conv.meLabel || "내 비서") + " " + meCount + "건"));
    counts.appendChild(el("span", "biso-count-chip is-partner", (conv.partnerLabel || "상대 비서") + " " + partnerCount + "건"));
    if (conv.firstAtLabel && conv.lastAtLabel) {
      counts.appendChild(el("span", "biso-conv-range", conv.firstAtLabel + " ~ " + conv.lastAtLabel));
    }
    det.appendChild(counts);

    const chat = el("div", "biso-chat");
    const ordered = desc ? msgs.slice().reverse() : msgs;
    let lastDate = "";
    ordered.forEach((m) => {
      const at = m.at || "";
      const date = at.slice(0, 10);
      if (date && date !== lastDate) {
        lastDate = date;
        chat.appendChild(el("div", "biso-chat-date", bisoDateLabel(date)));
      }
      const isMe = m.from === "me";
      const row = el("div", "biso-msg-row " + (isMe ? "is-me" : "is-partner"));
      const bubble = el("div", "biso-bubble");
      const meta = el("div", "biso-bubble-meta");
      meta.appendChild(el("span", "biso-bubble-who", isMe ? (conv.meLabel || "내 비서") : (conv.partnerLabel || "상대 비서")));
      meta.appendChild(el("span", "biso-bubble-at", m.atLabel || at));
      bubble.appendChild(meta);
      bubble.appendChild(el("p", "biso-bubble-text", m.text || ""));
      row.appendChild(bubble);
      chat.appendChild(row);
    });
    det.appendChild(chat);
    return det;
  }

  function copyLegacy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => copyLegacy(text));
    }
    return Promise.resolve(copyLegacy(text));
  }

  /* 답장 작성기 — 정적 페이지라 직접 발송 대신 문구를 복사해 피클 채팅으로 보낸다. */
  function bisoComposer(room) {
    const cfg = room.composer || {};
    const box = el("section", "biso-composer");
    box.appendChild(el("h3", "biso-composer-title", "✍️ " + (cfg.title || "답장 작성기 (복사 후 전송)")));

    const ta = document.createElement("textarea");
    ta.className = "biso-composer-input";
    ta.rows = 3;
    ta.maxLength = 1000;
    ta.placeholder = cfg.placeholder || "전할 답장을 적어 보세요…";
    ta.setAttribute("aria-label", "답장 작성");
    const draftKey = BISO_DRAFT_PREFIX + (room.handle || "room");
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) ta.value = saved;
    } catch (e) { /* 저장소 접근 불가 시 무시 */ }
    ta.addEventListener("input", () => {
      try { localStorage.setItem(draftKey, ta.value); } catch (e) { /* 무시 */ }
    });
    box.appendChild(ta);

    const acts = el("div", "biso-composer-acts");
    const copyBtn = el("button", "btn-primary biso-composer-copy", "📋 전달 문구 복사");
    copyBtn.type = "button";
    acts.appendChild(copyBtn);
    const rawBtn = el("button", "btn-soft biso-composer-copy-raw", "📝 내용만 복사");
    rawBtn.type = "button";
    acts.appendChild(rawBtn);
    if (cfg.telegramUrl) {
      const tg = el("a", "btn-soft biso-composer-tg", "✈️ 텔레그램 열기");
      tg.href = cfg.telegramUrl;
      tg.target = "_blank";
      tg.rel = "noopener noreferrer";
      acts.appendChild(tg);
    }
    box.appendChild(acts);

    const status = el("p", "biso-composer-status", "");
    status.setAttribute("role", "status");
    box.appendChild(status);
    if (cfg.hint) box.appendChild(el("p", "biso-composer-hint", cfg.hint));

    let timer = null;
    function flash(msg, tone) {
      status.textContent = msg;
      status.className = "biso-composer-status" + (tone ? " is-" + tone : "");
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { status.textContent = ""; status.className = "biso-composer-status"; }, 4000);
    }
    function doCopy(kind) {
      const raw = ta.value.trim();
      if (!raw) {
        flash("답장 내용을 먼저 입력해 주세요.", "warn");
        ta.focus();
        return;
      }
      const prefix = cfg.copyPrefix || ((room.pickleId || room.handle || "") + "께 답장 전달해줘:");
      const text = kind === "raw" ? raw : prefix + "\n" + raw;
      copyTextSafe(text).then((ok) => {
        if (ok) flash("✅ 복사했어요! 피클 채팅에 붙여넣어 보내면 돼요.", "ok");
        else flash("복사가 막혔어요. 입력칸의 글을 길게 눌러 직접 복사해 주세요.", "warn");
      });
    }
    copyBtn.addEventListener("click", () => doCopy("wrapped"));
    rawBtn.addEventListener("click", () => doCopy("raw"));
    return box;
  }

  function bisoRoomCard(room) {
    const st = room.status || "";
    const card = el("article", "biso-room" + (st === "matched" ? " is-matched" : st === "passed" ? " is-passed" : ""));
    const head = el("div", "biso-room-head");
    head.appendChild(el("span", "biso-room-ico", st === "matched" ? "💞" : "💬"));
    const title = el("div", "biso-room-title");
    title.appendChild(el("strong", null, room.handle || ""));
    if (room.pickleId) title.appendChild(el("span", "biso-pickle", room.pickleId));
    head.appendChild(title);
    head.appendChild(el("span", "biso-state " + (st === "matched" ? "is-matched" : "is-passed"), room.statusLabel || st));
    card.appendChild(head);

    if (room.chemistry !== null && room.chemistry !== undefined) {
      const chem = el("div", "biso-room-chem");
      chem.appendChild(document.createTextNode("케미 점수"));
      chem.appendChild(el("b", null, room.chemistry + "점"));
      card.appendChild(chem);
    }

    const metaParts = [room.profileLine, room.createdAtLabel].filter(Boolean);
    if (metaParts.length) card.appendChild(el("p", "biso-room-meta", metaParts.join(" · ")));
    if (room.summary) card.appendChild(el("p", "biso-room-summary", room.summary));
    if (room.reportLine) card.appendChild(el("p", "biso-room-report", "📋 " + room.reportLine));

    const convs = Array.isArray(room.conversations) ? room.conversations : [];
    if (convs.length) {
      const wrap = el("div", "biso-convs");
      convs.forEach((conv) => wrap.appendChild(bisoConvBlock(room, conv)));
      card.appendChild(wrap);
    }

    if (st === "matched" && room.composer) card.appendChild(bisoComposer(room));

    if (Array.isArray(room.timeline) && room.timeline.length) {
      const det = el("details", "biso-tl");
      det.open = false;
      det.appendChild(el("summary", null, "주요 경과 타임라인 " + room.timeline.length + "건"));
      const ol = el("ol", "biso-tl-list");
      room.timeline.slice().forEach((t) => {
        const li = el("li", "biso-tl-item");
        li.appendChild(el("span", "biso-tl-date", t.date || ""));
        li.appendChild(el("span", "biso-tl-text", t.text || ""));
        ol.appendChild(li);
      });
      det.appendChild(ol);
      card.appendChild(det);
    }
    return card;
  }

  function bisoProfileCard(profile) {
    const card = el("article", "biso-profile-card");
    const head = el("div", "biso-profile-head");
    head.appendChild(el("strong", null, profile.handle || ""));
    if (profile.pickleId) head.appendChild(el("span", "biso-pickle", profile.pickleId));
    card.appendChild(head);

    const dl = el("dl", "biso-rows");
    (profile.rows || []).forEach((r) => {
      const row = el("div", "biso-row");
      row.appendChild(el("dt", null, r.k || ""));
      row.appendChild(el("dd", null, r.v || ""));
      dl.appendChild(row);
    });
    card.appendChild(dl);

    if (profile.complete === false) {
      const warn = el("p", "biso-warn");
      warn.appendChild(el("b", null, "⚠️ " + (profile.completeLabel || "프로필 미완성")));
      warn.appendChild(el("span", null, " " + (profile.completeNote || "")));
      card.appendChild(warn);
    }
    return card;
  }

  function bisoExploreCard(ex) {
    const card = el("article", "biso-explore-card");
    const grid = el("div", "biso-explore-grid");
    [
      ["마지막 탐색", ex.lastExploredAt || "—"],
      ["탐색 간격", ex.intervalHours ? ex.intervalHours + "시간" : "—"],
      ["후보", ex.candidateCount !== undefined ? ex.candidateCount + "명" : "—"],
    ].forEach((pair) => {
      const box = el("div", "biso-explore-stat");
      box.appendChild(el("span", null, pair[0]));
      box.appendChild(el("b", null, pair[1]));
      grid.appendChild(box);
    });
    card.appendChild(grid);
    if (ex.candidateLine) card.appendChild(el("p", "biso-explore-line", ex.candidateLine));
    if (ex.regionLine) card.appendChild(el("p", "biso-explore-line", ex.regionLine));
    if (ex.verdict) card.appendChild(el("span", "biso-verdict", ex.verdict));
    if (ex.note) card.appendChild(el("p", "biso-explore-note", ex.note));
    return card;
  }

  function renderBiseoting() {
    const d = sub.biseoting.data;
    const asOf = $("#biseotingAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAtLabel || d.updatedAt || "";

    const summary = $("#bisoSummary");
    if (summary) {
      summary.innerHTML = "";
      (d.summary || []).forEach((cfg) => summary.appendChild(statCard(cfg)));
    }

    const roomsBox = $("#bisoRooms");
    const rooms = Array.isArray(d.rooms) ? d.rooms : [];
    if (roomsBox) {
      roomsBox.innerHTML = "";
      rooms.forEach((room) => roomsBox.appendChild(bisoRoomCard(room)));
    }
    const roomSub = $("#bisoRoomSub");
    if (roomSub) {
      const matched = rooms.filter((r) => r.status === "matched").length;
      const passed = rooms.filter((r) => r.status === "passed").length;
      roomSub.textContent = "총 " + rooms.length + "방 · 성사 " + matched + " · 종료 " + passed;
    }

    const profBox = $("#bisoProfile");
    if (profBox) {
      profBox.innerHTML = "";
      if (d.profile) profBox.appendChild(bisoProfileCard(d.profile));
    }
    const profSub = $("#bisoProfileSub");
    if (profSub) profSub.textContent = (d.profile && d.profile.complete === false) ? "프로필 미완성 · 입력할 항목 있음" : "등록 프로필";

    const exBox = $("#bisoExplore");
    if (exBox) {
      exBox.innerHTML = "";
      if (d.explore) exBox.appendChild(bisoExploreCard(d.explore));
    }
    const exSub = $("#bisoExploreSub");
    if (exSub && d.explore) exSub.textContent = d.explore.lastExploredAt ? "마지막 " + d.explore.lastExploredAt : "";

    const note = $("#bisoNote");
    if (note) note.textContent = d.note || "";
  }

  /* ── 📋 김미경님 코칭 ─────────────────────────────── */
  /* data/coaching.json — 노션 고객 보장분석·비교설계 코칭 DB의 고객명·단계·일정·코멘트 상태만 담는다.
     주민번호·병력·보험·재무 등 민감정보는 넣지 않는다. 초안·완료·단계 변경은 이 브라우저에만 저장. */
  const coachState = { filter: "all", stage: "all", open: new Set() };

  function kstYmdToday() {
    const d = new Date(Date.now() + 9 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, "0");
    return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate());
  }
  function dayDiffKst(value) {
    if (!value) return null;
    const ymd = String(value).slice(0, 10);
    const t0 = Date.parse(kstYmdToday() + "T00:00:00Z");
    const t1 = Date.parse(ymd + "T00:00:00Z");
    if (isNaN(t1)) return null;
    return Math.round((t1 - t0) / 86400000);
  }
  function shortDday(n) {
    if (n === null || n === undefined) return "";
    if (n === 0) return "D-DAY";
    if (n > 0) return "D-" + n;
    return "D+" + Math.abs(n);
  }
  function kstDateLong(ymd) {
    const s = String(ymd || "").slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return s;
    const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
    return (+m[2]) + "월 " + (+m[3]) + "일 " + wd + "요일";
  }
  function kstWhen(iso) {
    if (!iso) return "";
    const s = String(iso);
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) return s;
    const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
    const t = s.length > 10 ? s.slice(11, 16) : "";
    return (+m[2]) + "/" + (+m[3]) + "(" + wd + ")" + (/^\d{2}:\d{2}$/.test(t) ? " " + t : "");
  }

  function coachGet(key, def) {
    try { const v = localStorage.getItem("pickle-daily-kmk-" + key); return v === null ? def : v; } catch (e) { return def; }
  }
  function coachSet(key, val) {
    try { localStorage.setItem("pickle-daily-kmk-" + key, val); } catch (e) { /* ignore */ }
  }
  function coachStageOf(c) { return coachGet("stage-" + c.key, "") || c.stage || ""; }
  function coachDirOf(c) { const v = coachGet("dir-" + c.key, null); return v === null ? (c.dirR || "") : v; }
  function coachMemoOf(c) { return coachGet("memo-" + c.key, ""); }
  function coachDoneOf(c) {
    const s = coachGet("done-" + c.key, null);
    if (s === "1") return true;
    if (s === "0") return false;
    return !!(c.dirR && c.dirR.trim());
  }
  function coachNeeds(c) { return coachStageOf(c) !== "보류" && !coachDoneOf(c); }
  function coachUpcoming(c) {
    const arr = [];
    if (c.pc) arr.push({ kind: "pc", at: c.pc });
    if (c.ap) arr.push({ kind: "ap", at: c.ap });
    arr.sort((a, b) => (String(a.at) < String(b.at) ? -1 : String(a.at) > String(b.at) ? 1 : 0));
    const today = kstYmdToday();
    for (let i = 0; i < arr.length; i++) {
      if (String(arr[i].at).slice(0, 10) >= today) return arr[i];
    }
    return null;
  }
  function coachUrgent(c) {
    const st = coachStageOf(c);
    if (st === "보류" || st === "청약" || st === "CS") return false;
    const u = coachUpcoming(c);
    if (!u) return false;
    const n = dayDiffKst(u.at);
    return n !== null && n <= 3;
  }
  /* 2026-12-30 R 님: D-Day 가 가까울수록 더 눈에 띄게 — 긴급도 4단계.
     critical(마감 지남 D+N · D-0 · D-1) > warn(D-2~3) > soon(D-4~7) > calm(D-8+) / 보류는 강조 없음(hold). */
  function coachDday(c) {
    const held = coachStageOf(c) === "보류";
    let at = null;
    const u = coachUpcoming(c);
    if (u) at = u.at;
    else {
      const dates = [c.pc, c.ap].filter(Boolean).map((x) => String(x).slice(0, 10)).sort();
      if (dates.length) at = dates[dates.length - 1];
    }
    if (!at) return null;
    const n = dayDiffKst(at);
    if (n === null) return null;
    let tier, cls;
    if (n < 0) { tier = "critical"; cls = "is-over"; }
    else if (n <= 1) { tier = "critical"; cls = "is-hot"; }
    else if (n <= 3) { tier = "warn"; cls = "is-soon"; }
    else if (n <= 7) { tier = "soon"; cls = "is-week"; }
    else { tier = "calm"; cls = "is-soft"; }
    if (held) { tier = "hold"; cls = n < 0 ? "is-past" : "is-soft"; }
    return { cls: cls, tier: tier, n: n, label: n < 0 ? "D+" + Math.abs(n) + " 지남" : shortDday(n) };
  }
  /* 2026-12-30 R 님: 방향성 초안을 복사하면 누구의 코멘트인지 헤더를 자동으로 붙인다. */
  const COACH_COMMENT_AUTHOR = "전경일";
  function coachCopyHeader(c) {
    const nm = String((c && c.name) || "").trim();
    return "[" + COACH_COMMENT_AUTHOR + " 방향성 코멘트" + (nm ? " · " + nm + " 고객님" : "") + "]";
  }
  function coachMetaLine(c) {
    const parts = [coachStageOf(c) || "단계 미지정"];
    if (c.ap) parts.push("AP " + kstWhen(c.ap));
    if (c.pc) parts.push("PC 마감 " + kstWhen(c.pc));
    if (!c.ap && !c.pc) parts.push("일정 미정");
    return parts.join(" · ");
  }

  function coachCard(c) {
    const st = coachStageOf(c);
    const held = st === "보류";
    const done = coachDoneOf(c);
    const need = !held && !done;
    const urgent = coachUrgent(c);
    const dd = coachDday(c);
    const open = coachState.open.has(c.key);

    const card = el("article", "coach-card" + (need ? " is-need" : "") + (urgent ? " is-urgent" : "") + (dd && dd.tier !== "hold" ? " coach-tier-" + dd.tier : "") + (held ? " is-hold" : "") + (done ? " is-done" : "") + (open ? " is-open" : ""));
    const head = el("button", "coach-head");
    head.type = "button";
    head.setAttribute("aria-expanded", open ? "true" : "false");

    const main = el("span", "coach-main");
    const nmLine = el("span", "coach-nm-line");
    nmLine.appendChild(el("strong", "coach-nm", c.name || ""));
    if (c.tag) nmLine.appendChild(el("span", "coach-tag", c.tag));
    main.appendChild(nmLine);
    main.appendChild(el("span", "coach-meta", coachMetaLine(c)));
    head.appendChild(main);

    const side = el("span", "coach-side");
    if (dd) side.appendChild(el("span", "coach-dd " + dd.cls, dd.label));
    side.appendChild(el("span", "coach-st " + (held ? "is-hold" : done ? "is-done" : "is-need"), held ? "보류" : done ? "완료" : "코멘트 필요"));
    head.appendChild(side);
    card.appendChild(head);

    const detail = el("div", "coach-detail");
    if (c.note) detail.appendChild(el("p", "coach-note", "⚠ " + c.note));

    const copyHdr = coachCopyHeader(c);
    const fld = el("div", "coach-fld");
    fld.appendChild(el("span", "coach-lbl", "방향성 (전경일) 초안"));
    const ta = document.createElement("textarea");
    ta.className = "coach-draft";
    ta.rows = 3;
    ta.placeholder = "① 고객 상황 ② 기존 보장 공백·중복 ③ 우선순위 ④ 제안 논리·예상 보험료 ⑤ 다음 액션";
    ta.value = coachDirOf(c);
    ta.setAttribute("aria-label", (c.name || "") + " 방향성 초안");
    ta.addEventListener("input", () => coachSet("dir-" + c.key, ta.value));
    fld.appendChild(ta);
    fld.appendChild(el("span", "coach-copy-hint", "복사 시 맨 앞에 " + copyHdr + " 가 자동으로 붙어요"));

    const acts = el("div", "coach-actions");
    const copyBtn = el("button", "btn-primary coach-copy", "📋 초안 복사");
    copyBtn.type = "button";
    copyBtn.addEventListener("click", () => {
      const text = ta.value.trim();
      if (!text) { toast("먼저 방향성 초안을 적어 주세요."); ta.focus(); return; }
      copyTextSafe(copyHdr + "\n" + text).then((ok) => {
        if (ok) toast(copyHdr + " 초안을 복사했어요 · 노션에 붙여넣으세요");
        else { try { ta.focus(); ta.select(); } catch (e) { /* ignore */ } toast("자동 복사가 안 됐어요 · 길게 눌러 복사해 주세요"); }
      });
    });
    acts.appendChild(copyBtn);

    const chk = el("label", "coach-check");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = done;
    cb.addEventListener("change", () => { coachSet("done-" + c.key, cb.checked ? "1" : "0"); renderCoaching(); });
    chk.appendChild(cb);
    chk.appendChild(el("span", null, "코멘트 완료"));
    acts.appendChild(chk);
    fld.appendChild(acts);
    detail.appendChild(fld);

    if (c.dirM) {
      const dm = el("div", "coach-fld");
      dm.appendChild(el("span", "coach-lbl", "방향성 (실장님)"));
      dm.appendChild(el("div", "coach-readval", c.dirM));
      detail.appendChild(dm);
    }

    const row = el("div", "coach-row");
    const stFld = el("label", "coach-mini");
    stFld.appendChild(el("span", "coach-lbl", "영업단계 (이 브라우저에서만)"));
    const sel = document.createElement("select");
    const stages = (sub.coaching && sub.coaching.data && sub.coaching.data.stages) || [];
    stages.forEach((s) => {
      const o = document.createElement("option");
      o.value = s; o.textContent = s; if (s === st) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener("change", () => { coachSet("stage-" + c.key, sel.value); renderCoaching(); });
    stFld.appendChild(sel);
    row.appendChild(stFld);

    const memoFld = el("label", "coach-mini");
    memoFld.appendChild(el("span", "coach-lbl", "메모 (이 브라우저에만)"));
    const memo = document.createElement("textarea");
    memo.className = "coach-memo";
    memo.rows = 2;
    memo.placeholder = "후속 연락·확인할 내용을 적어 두세요";
    memo.value = coachMemoOf(c);
    memo.addEventListener("input", () => coachSet("memo-" + c.key, memo.value));
    memoFld.appendChild(memo);
    row.appendChild(memoFld);
    detail.appendChild(row);

    if (c.notionUrl) {
      const link = el("a", "btn-soft coach-notion", "노션 원문 열기 ↗");
      link.href = c.notionUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      detail.appendChild(link);
    }
    card.appendChild(detail);

    head.addEventListener("click", () => {
      if (coachState.open.has(c.key)) coachState.open.delete(c.key);
      else coachState.open.add(c.key);
      const on = coachState.open.has(c.key);
      card.classList.toggle("is-open", on);
      head.setAttribute("aria-expanded", on ? "true" : "false");
    });
    return card;
  }

  function renderCoachTimeline(d) {
    const box = $("#coachTimeline");
    if (!box) return;
    box.innerHTML = "";
    const customers = d.customers || [];
    const byKey = {};
    customers.forEach((c) => { byKey[c.key] = c; });
    const entries = [];
    customers.forEach((c) => {
      if (c.pc) {
        const t = String(c.pc).slice(11, 16);
        entries.push({ ymd: String(c.pc).slice(0, 10), sk: String(c.pc).slice(0, 10) + "T" + (/^\d{2}:\d{2}$/.test(t) ? t : "00:00"), key: c.key, name: c.name, text: "노션 · PC 마감" + (/^\d{2}:\d{2}$/.test(t) ? " " + t : ""), src: "db" });
      }
      if (c.ap) {
        const t = String(c.ap).slice(11, 16);
        entries.push({ ymd: String(c.ap).slice(0, 10), sk: String(c.ap).slice(0, 10) + "T" + (/^\d{2}:\d{2}$/.test(t) ? t : "00:00"), key: c.key, name: c.name, text: "노션 · AP 일정" + (/^\d{2}:\d{2}$/.test(t) ? " " + t : ""), src: "db" });
      }
    });
    (d.calendar || []).forEach((ev) => {
      const ymd = String(ev.start || "").slice(0, 10);
      if (!ymd) return;
      const t = String(ev.start).slice(11, 16);
      const te = String(ev.end || "").slice(11, 16);
      const range = /^\d{2}:\d{2}$/.test(t) ? t + (/^\d{2}:\d{2}$/.test(te) && te !== t ? "–" + te : "") : "";
      const calName = (ev.names && ev.names.length) ? ev.names.join(", ") : (ev.keys || []).map((k) => (byKey[k] ? byKey[k].name : k)).join(", ");
      entries.push({ ymd: ymd, sk: ymd + "T" + (/^\d{2}:\d{2}$/.test(t) ? t : "00:00"), key: (ev.keys || []).join(","), name: calName, text: "캘린더 · " + (ev.label || "") + (range ? " " + range : "") + (ev.loc ? " · " + ev.loc : ""), src: "cal" });
    });
    entries.sort((a, b) => (a.sk < b.sk ? -1 : a.sk > b.sk ? 1 : 0));
    if (!entries.length) { box.appendChild(el("p", "coach-empty", "일정이 없어요.")); return; }

    let cur = "";
    let dayBox = null;
    entries.forEach((e) => {
      if (e.ymd !== cur) {
        cur = e.ymd;
        dayBox = el("div", "coach-tlday");
        const hd = el("div", "coach-tlhead");
        hd.appendChild(el("span", "coach-tldate", kstDateLong(e.ymd)));
        const n = dayDiffKst(e.ymd);
        const past = n !== null && n < 0;
        hd.appendChild(el("span", "coach-dd " + (past ? "is-over" : n <= 1 ? "is-hot" : n <= 3 ? "is-soon" : n <= 7 ? "is-week" : "is-soft"), past ? "지남" : shortDday(n)));
        dayBox.appendChild(hd);
        box.appendChild(dayBox);
      }
      const row = el("div", "coach-tlrow" + (e.src === "cal" ? " is-cal" : ""));
      row.appendChild(el("span", "coach-tlname", e.name));
      row.appendChild(el("span", "coach-tltext", e.text));
      dayBox.appendChild(row);
    });
    const subEl = $("#coachTimelineSub");
    if (subEl) subEl.textContent = "일정 " + entries.length + "건 · 노션 AP·PC + 공유 캘린더";
  }

  /* 📋 김미경 코칭 상단 바로가기 링크 5개 (2026-12-24 R 님: 코드·고객정보·캘린더·구글드라이브·온보딩자료) */
  function renderCoachLinks(d) {
    const box = $("#coachLinks");
    if (!box) return;
    const links = Array.isArray(d && d.links) ? d.links : [];
    box.innerHTML = "";
    links.forEach((lk) => {
      if (!lk || !lk.url) return;
      const a = el("a", "coach-link");
      a.href = lk.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.setAttribute("aria-label", (lk.label || "링크") + " 열기 (새 창)");
      a.appendChild(el("span", "coach-link-ico", lk.icon || "🔗"));
      a.appendChild(el("span", "coach-link-label", lk.label || ""));
      box.appendChild(a);
    });
    box.hidden = !links.length;
  }

  function renderCoaching() {
    const d = sub.coaching && sub.coaching.data;
    const asOf = $("#coachingAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAtLabel || "";
    const mainNotion = $("#coachMainNotion");
    if (mainNotion) {
      const cu = (Array.isArray(d.links) ? d.links : []).find((lk) => lk && lk.key === "customer");
      if (cu && cu.url) mainNotion.href = cu.url;
    }
    renderCoachLinks(d);
    const customers = Array.isArray(d.customers) ? d.customers : [];
    const stages = Array.isArray(d.stages) ? d.stages : [];

    const need = customers.filter(coachNeeds).length;
    const urgent = customers.filter(coachUrgent).length;
    const done = customers.filter(coachDoneOf).length;

    const stats = $("#coachStats");
    if (stats) {
      stats.innerHTML = "";
      [
        { icon: "👥", name: "전체 고객", tag: "노션 DB", value: customers.length + "명", meta: "실제 고객 · 보류 1명 포함", tone: "" },
        { icon: "✍️", name: "코멘트 필요", tag: "방향성 (전경일)", value: need + "명", meta: "미작성 고객", tone: need ? "amber" : "green" },
        { icon: "⏰", name: "D-3 임박", tag: "AP·PC 마감", value: urgent + "명", meta: "3일 이내 마감", tone: urgent ? "red" : "green" },
        { icon: "✅", name: "코멘트 완료", tag: "초안·체크", value: done + "명", meta: "이 브라우저 기준", tone: done ? "green" : "" },
      ].forEach((cfg) => stats.appendChild(statCard(cfg)));
    }

    const fbox = $("#coachFilters");
    if (fbox) {
      fbox.innerHTML = "";
      const defs = [
        ["all", "전체", customers.length],
        ["need", "코멘트 필요", need],
        ["urgent", "D-3 임박", urgent],
        ["stage", "단계별", null],
      ];
      defs.forEach((pair) => {
        const key = pair[0], label = pair[1], num = pair[2];
        const b = el("button", "filter-chip" + (coachState.filter === key ? " is-active" : ""));
        b.type = "button";
        b.appendChild(el("span", null, label));
        if (num !== null) b.appendChild(el("b", null, String(num)));
        b.addEventListener("click", () => {
          coachState.filter = key;
          if (key !== "stage") coachState.stage = "all";
          renderCoaching();
        });
        fbox.appendChild(b);
      });
      const sbox = $("#coachStages");
      if (sbox) {
        if (coachState.filter === "stage") {
          sbox.hidden = false;
          sbox.innerHTML = "";
          const present = stages.filter((s) => customers.some((c) => coachStageOf(c) === s));
          const mk = (val, label) => {
            const b = el("button", "filter-chip" + (coachState.stage === val ? " is-active" : ""));
            b.type = "button";
            b.textContent = label;
            b.addEventListener("click", () => { coachState.stage = val; renderCoaching(); });
            sbox.appendChild(b);
          };
          mk("all", "모든 단계");
          present.forEach((s) => mk(s, s));
        } else {
          sbox.hidden = true;
          sbox.innerHTML = "";
        }
      }
    }

    let list = customers.slice();
    if (coachState.filter === "need") list = list.filter(coachNeeds);
    else if (coachState.filter === "urgent") list = list.filter(coachUrgent);
    else if (coachState.filter === "stage" && coachState.stage !== "all") list = list.filter((c) => coachStageOf(c) === coachState.stage);
    if (coachState.filter === "stage") {
      list.sort((a, b) => {
        const ia = stages.indexOf(coachStageOf(a)), ib = stages.indexOf(coachStageOf(b));
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
    } else {
      /* 2026-12-30: D-Day 긴급도 순으로 위에서부터 정렬 (보류·일정 미정은 아래로). */
      const tierRank = { critical: 0, warn: 1, soon: 2, calm: 3, hold: 8 };
      const rankOf = (c) => { const dd = coachDday(c); return dd ? (tierRank[dd.tier] ?? 4) : 5; };
      const sortKeyOf = (c) => { const dd = coachDday(c); if (!dd) return 1e9; return dd.n >= 0 ? dd.n : 1e6 + Math.abs(dd.n); };
      list.sort((a, b) => {
        const ra = rankOf(a), rb = rankOf(b);
        if (ra !== rb) return ra - rb;
        const ka = sortKeyOf(a), kb = sortKeyOf(b);
        if (ka !== kb) return ka - kb;
        return String(a.name || "").localeCompare(String(b.name || ""), "ko");
      });
    }

    const box = $("#coachList");
    if (box) {
      box.innerHTML = "";
      if (!list.length) box.appendChild(el("p", "coach-empty", "해당하는 고객이 없어요."));
      else list.forEach((c) => box.appendChild(coachCard(c)));
    }
    const lsub = $("#coachListSub");
    if (lsub) lsub.textContent = "표시 " + list.length + "명 · 전체 " + customers.length + "명 · 코멘트 필요 " + need + " · D-3 임박 " + urgent;

    renderCoachTimeline(d);
    const note = $("#coachNote");
    if (note) note.textContent = d.note || "";
  }

  /* ── 📞 치아·연금 리드 응대 ───────────────────────── */
  /* data/leads.json — 메타 치아보험 리드 128명(신규 7 + 기존 DB 121) · 전화번호는 가운데 4자리 마스킹.
     신규 7명의 응대 상태·메모·콜백·완료 체크는 이 브라우저(localStorage)에만 저장하고, 문자는 복사해서 휴대폰으로 보낸다.
     기존 DB(기존DB_메타) 121명은 시트의 2·3차 문자 발송 상태·메모·제외·보류 사유를 그대로 보여 준다. */
  const leadState = { src: "all", filter: "전체", sub: "all", q: "", open: new Set(), tplLead: "" };
  const LEAD_STATUS_FALLBACK = ["미착수", "문자/카톡", "통화중", "콜백예약", "상담완료", "보류"];

  /* 📣 메타·리드 통합 탭 내부 서브탭 (광고 현황 ↔ 리드 응대). 마지막으로 보던 서브탭을 기기에 기억한다. */
  const ML_TAB_KEY = "pickle-daily-ml-tab";
  function mlSavedTab() {
    try { return localStorage.getItem(ML_TAB_KEY) === "leads" ? "leads" : "ads"; } catch (e) { return "ads"; }
  }
  const mlState = { tab: mlSavedTab() };
  function syncMetaLeadsTabs() {
    $$("#mlSubNav .subnav-btn").forEach((b) => {
      const on = b.dataset.mltab === mlState.tab;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const pa = $("#mlPanelAds"), pl = $("#mlPanelLeads");
    if (pa) pa.hidden = mlState.tab !== "ads";
    if (pl) pl.hidden = mlState.tab !== "leads";
  }
  function setMetaLeadsTab(tab) {
    mlState.tab = tab === "leads" ? "leads" : "ads";
    try { localStorage.setItem(ML_TAB_KEY, mlState.tab); } catch (e) { /* ignore */ }
    syncMetaLeadsTabs();
    const sec = $("#viewMetaLeads");
    if (sec) {
      const top = sec.getBoundingClientRect().top;
      if (top < -30) window.scrollTo({ top: window.scrollY + top - 8, behavior: "smooth" });
    }
  }

  function leadGet(key, def) { try { const v = localStorage.getItem("pickle-daily-lead-" + key); return v === null ? def : v; } catch (e) { return def; } }
  function leadSet(key, val) { try { localStorage.setItem("pickle-daily-lead-" + key, val); } catch (e) { /* ignore */ } }
  function leadStatuses() { return (sub.leads && sub.leads.data && sub.leads.data.statuses) || LEAD_STATUS_FALLBACK; }
  function leadStatus(id) {
    const s = leadGet("status-" + id, "미착수");
    return leadStatuses().indexOf(s) >= 0 ? s : "미착수";
  }
  function leadMemo(id) { return leadGet("memo-" + id, ""); }
  function leadCB(id) { return leadGet("cb-" + id, ""); }
  function leadCBDone(id) { return leadGet("cbdone-" + id, "0") === "1"; }
  function leadStatusTone(st) { return st === "통화중" || st === "콜백예약" ? "is-amber" : st === "상담완료" ? "is-green" : ""; }
  function leadCBWhen(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || "");
    if (!m) return "";
    const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
    return (+m[2]) + "-" + m[3] + " (" + wd + ") " + m[4] + ":" + m[5];
  }
  function leadCBDayDiff(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || "");
    if (!m) return null;
    return dayDiffKst(m[1] + "-" + m[2] + "-" + m[3]);
  }
  function leadFillName(body, name) {
    if (!name) return body || "";
    return String(body || "").split("{이름}").join(name);
  }
  function leadCycleStatus(id) {
    const arr = leadStatuses();
    const cur = arr.indexOf(leadStatus(id));
    return arr[(cur + 1) % arr.length];
  }

  /* 🔗 구글 시트 직링크 — 리드의 sheet(탭)와 row(행)에 맞춰 해당 셀로 바로 간다.
     공개 저장소에는 시트 주소(공개 식별자)만 두고 전체 전화번호·토큰은 넣지 않는다. */
  const LEAD_SHEET_BASE = "https://docs.google.com/spreadsheets/d/1NV2rQoiy1bEhUpXXh2-0Animt839KJSiXilHpnfrYOU/edit";
  const LEAD_SHEET_GIDS = { "리드DB": "139966685", "리드DB_기존양식": "1814509999", "기존DB_메타": "1706069385" };
  function leadSheetUrl(l) {
    const gid = LEAD_SHEET_GIDS[l && l.sheet];
    const row = parseInt(l && l.row, 10);
    if (!gid) return LEAD_SHEET_BASE;
    return LEAD_SHEET_BASE + "#gid=" + gid + (row > 0 ? "&range=A" + row : "");
  }

  function leadCard(l) {
    const st = leadStatus(l.id);
    const open = leadState.open.has(l.id);
    const cb = leadCB(l.id);
    const d = sub.leads.data;
    const tpls = d.templates || [];

    const card = el("article", "lead-card" + (open ? " is-open" : "") + (st === "미착수" ? " is-misu" : ""));
    const head = el("button", "lead-head");
    head.type = "button";
    head.setAttribute("aria-expanded", open ? "true" : "false");

    const main = el("span", "lead-main");
    const top = el("span", "lead-topline");
    top.appendChild(el("strong", "lead-nm", l.name || ""));
    const g = l.gender || "미기재";
    const gBadge = el("span", "lead-gender " + (g === "남" ? "is-male" : g === "여" ? "is-female" : "is-none"), g === "미기재" ? "성별 미기재" : g);
    gBadge.title = g === "미기재" ? "신규 양식은 성별 문항이 없어 시트에 기록이 없어요" : "신청서 성별 응답 (시트 성별 열)";
    top.appendChild(gBadge);
    top.appendChild(el("span", "lead-form " + (l.form === "new" ? "is-new" : "is-old"), l.formLabel || l.form || ""));
    top.appendChild(el("span", "lead-tag " + leadStatusTone(st), st));
    main.appendChild(top);
    main.appendChild(el("span", "lead-sub", (l.channelLabel || l.channel || "") + " · " + (l.createdLabel || "") + " 접수 · 자동문자 " + (l.sms || "미발송")));

    const line2 = el("span", "lead-sub lead-phone-line");
    line2.appendChild(el("span", "lead-phone", l.phoneMasked || "연락처 없음"));
    const smsOk = (l.sms || "").indexOf("발송완료") >= 0;
    line2.appendChild(el("span", "lead-sms " + (smsOk ? "is-ok" : "is-wait"), smsOk ? "안내문자 발송완료" : (l.sms || "미발송")));
    main.appendChild(line2);

    const memo = leadMemo(l.id).trim();
    if (memo) main.appendChild(el("span", "lead-memo-line", "메모 · " + memo.replace(/\s+/g, " ").slice(0, 80)));
    if (cb) main.appendChild(el("span", "lead-cb-line", "콜백 " + leadCBWhen(cb) + (leadCBDone(l.id) ? " · 완료" : "")));
    head.appendChild(main);
    head.appendChild(el("span", "lead-chev", "▾"));
    card.appendChild(head);

    /* 🔗 시트 바로가기 — 카드마다 항상 보이는 한 줄(마스킹 유지, 전체 번호는 시트에서). */
    const sheetRow = el("div", "lead-sheet-row");
    sheetRow.appendChild(el("span", "lead-sheet-info", (l.sheet || "리드DB") + (l.row ? " " + l.row + "행" : "") + " · 전체 번호는 시트에서"));
    const sheetLink = el("a", "lead-sheet-btn", "시트에서 보기 ↗");
    sheetLink.href = leadSheetUrl(l);
    sheetLink.target = "_blank";
    sheetLink.rel = "noopener noreferrer";
    sheetLink.setAttribute("aria-label", (l.name || "리드") + " 구글 시트에서 보기 (새 창)");
    sheetRow.appendChild(sheetLink);
    card.appendChild(sheetRow);

    const detail = el("div", "lead-detail");

    detail.appendChild(el("span", "coach-lbl", "응대 상태 (이 브라우저에만)"));
    const grid = el("div", "lead-status-grid");
    leadStatuses().forEach((s) => {
      const b = el("button", "lead-stbtn" + (s === st ? " is-active" : "") + (leadStatusTone(s) ? " " + leadStatusTone(s) : ""));
      b.type = "button";
      b.textContent = s;
      b.setAttribute("aria-pressed", s === st ? "true" : "false");
      b.addEventListener("click", () => { leadSet("status-" + l.id, s); renderLeads(); });
      grid.appendChild(b);
    });
    detail.appendChild(grid);

    const cbRow = el("div", "lead-cb-row");
    const cbLbl = el("label", "lead-cb-fld");
    cbLbl.appendChild(el("span", "coach-lbl", "콜백 일시"));
    const cbInput = document.createElement("input");
    cbInput.type = "datetime-local";
    cbInput.className = "lead-cb-input";
    cbInput.value = cb || "";
    cbInput.addEventListener("change", () => { leadSet("cb-" + l.id, cbInput.value); renderLeads(); });
    cbLbl.appendChild(cbInput);
    cbRow.appendChild(cbLbl);
    if (cb) {
      const clr = el("button", "btn-soft lead-cb-clear", "지우기");
      clr.type = "button";
      clr.addEventListener("click", () => { leadSet("cb-" + l.id, ""); leadSet("cbdone-" + l.id, "0"); renderLeads(); });
      cbRow.appendChild(clr);
    }
    detail.appendChild(cbRow);

    const memoFld = el("label", "lead-memo-fld");
    memoFld.appendChild(el("span", "coach-lbl", "메모 (이 브라우저에만)"));
    const ta = document.createElement("textarea");
    ta.className = "lead-memo";
    ta.rows = 2;
    ta.placeholder = "통화 내용·다음 할 일을 적어 두세요";
    ta.value = leadMemo(l.id);
    ta.addEventListener("input", () => leadSet("memo-" + l.id, ta.value));
    memoFld.appendChild(ta);
    detail.appendChild(memoFld);

    if (tpls.length) {
      const pick = el("div", "lead-tpl-pick");
      const pickLbl = el("span", "coach-lbl", "이 리드 이름으로 멘트 복사");
      pick.appendChild(pickLbl);
      const row = el("div", "lead-detail-tplrow");
      const sel = document.createElement("select");
      sel.className = "lead-tpl-sel lead-detail-tplsel";
      tpls.forEach((t) => {
        const o = document.createElement("option");
        o.value = t.id; o.textContent = t.title + " · " + t.cat;
        sel.appendChild(o);
      });
      row.appendChild(sel);
      const copyBtn = el("button", "btn-primary lead-tpl-copy", "📋 복사");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", () => {
        const t = tpls.find((x) => x.id === sel.value) || tpls[0];
        copyTextSafe(leadFillName(t.body, l.name)).then((ok) => toast(ok ? "멘트를 복사했어요 · 문자 앱에 붙여넣으세요" : "복사가 막혔어요 · 길게 눌러 복사해 주세요"));
      });
      row.appendChild(copyBtn);
      pick.appendChild(row);
      const preview = el("p", "lead-tpl-preview", leadFillName(tpls[0].body, l.name));
      sel.addEventListener("change", () => {
        const t = tpls.find((x) => x.id === sel.value) || tpls[0];
        preview.textContent = leadFillName(t.body, l.name);
      });
      pick.appendChild(preview);
      detail.appendChild(pick);
    }

    card.appendChild(detail);
    head.addEventListener("click", () => {
      if (leadState.open.has(l.id)) leadState.open.delete(l.id);
      else leadState.open.add(l.id);
      const on = leadState.open.has(l.id);
      card.classList.toggle("is-open", on);
      head.setAttribute("aria-expanded", on ? "true" : "false");
    });
    return card;
  }

  /* 기존 DB(기존DB_메타) 121명 카드 — 2·3차 문자 발송 상태·메모·제외·보류 사유를 시트 그대로 보여 준다. */
  function leadMatchesQuery(l, q) {
    if (!q) return true;
    const s = [
      l.name, l.phoneMasked, l.formLabel, l.progress, l.design, l.smsNote,
      l.sms2Status, l.sms3Status, l.sms, l.createdLabel, l.alarm,
      (l.memos || []).join(" "),
    ].join(" ").toLowerCase();
    return q.toLowerCase().split(/\s+/).every((tok) => s.indexOf(tok) >= 0);
  }

  function leadLegacyCard(l) {
    const open = leadState.open.has(l.id);
    const isExcl = l.rowState === "excluded";
    const isHold = l.rowState === "hold";
    const s2 = l.sms2Status || "";
    const s3 = l.sms3Status || "";
    const sent2 = s2.indexOf("발송완료") >= 0;
    const card = el("article", "lead-card lead-card--legacy" + (isExcl ? " is-excluded" : isHold ? " is-hold" : "") + (open ? " is-open" : ""));

    const head = el("button", "lead-head");
    head.type = "button";
    head.setAttribute("aria-expanded", open ? "true" : "false");

    const main = el("span", "lead-main");
    const top = el("span", "lead-topline");
    top.appendChild(el("strong", "lead-nm", l.name || ""));
    top.appendChild(el("span", "lead-phone", l.phoneMasked || "연락처 없음"));
    top.appendChild(el("span", "lead-form is-legacy", l.formLabel || "기존 DB"));
    if (l.reply) top.appendChild(el("span", "lead-tag is-blue", "회신"));
    if (isExcl || isHold) top.appendChild(el("span", "lead-tag is-red", s2 || l.smsNote || "제외"));
    main.appendChild(top);

    if (l.rowState === "target") {
      const badges = el("span", "lead-badges");
      badges.appendChild(el("span", "lead-tag " + (sent2 ? "is-green" : "is-amber"),
        sent2 ? ("2차 " + s2) : ("2차 대기" + (l.sms2At ? " · " + l.sms2At.slice(5, 10) + " " + l.sms2At.slice(11, 16) : ""))));
      let s3txt = "3차 —";
      if (s3 === "대기(예정)") s3txt = "3차 예약" + (l.sms3At ? " · " + l.sms3At.slice(5, 10) + " " + l.sms3At.slice(11, 16) : "");
      else if (s3) s3txt = "3차 " + s3;
      badges.appendChild(el("span", "lead-tag " + (s3 === "대기(예정)" ? "is-muted" : "is-blue"), s3txt));
      main.appendChild(badges);
    }

    const subBits = [];
    if (l.createdLabel) subBits.push("일자 " + l.createdLabel);
    if (l.progress) subBits.push(l.progress);
    else if (l.memos && l.memos.length) subBits.push("메모 " + l.memos.length + "건");
    main.appendChild(el("span", "lead-sub", subBits.join(" · ") || "기존 DB 리드"));

    head.appendChild(main);
    head.appendChild(el("span", "lead-chev", "▾"));
    card.appendChild(head);

    const sheetRow = el("div", "lead-sheet-row");
    sheetRow.appendChild(el("span", "lead-sheet-info", (l.sheet || "기존DB_메타") + (l.row ? " " + l.row + "행" : "") + " · 전체 번호는 시트에서"));
    const sheetLink = el("a", "lead-sheet-btn", "시트에서 보기 ↗");
    sheetLink.href = leadSheetUrl(l);
    sheetLink.target = "_blank";
    sheetLink.rel = "noopener noreferrer";
    sheetLink.setAttribute("aria-label", (l.name || "리드") + " 구글 시트에서 보기 (새 창)");
    sheetRow.appendChild(sheetLink);
    card.appendChild(sheetRow);

    const detail = el("div", "lead-detail");
    if (isExcl || isHold) {
      detail.appendChild(el("p", "lead-excl-note" + (isHold ? " lead-hold-note" : ""),
        (isHold ? "보류 · " : "제외 · ") + (s2 || l.smsNote || "")));
    }
    const kv = el("dl", "lead-kv");
    const addKv = (k, v) => {
      kv.appendChild(el("dt", null, k));
      kv.appendChild(el("dd", null, v && String(v).trim() ? String(v) : "—"));
    };
    addKv("진행상태", l.progress);
    addKv("일자", l.createdLabel);
    addKv("설계여부", l.design);
    addKv("회신여부", l.reply ? "회신 TRUE" : "미회신(FALSE)");
    addKv("2차 예정", l.sms2At);
    addKv("2차 발송", l.sms2Status);
    addKv("3차 예정", l.sms3At);
    addKv("3차 발송", l.sms3Status);
    addKv("사전알람", l.alarm);
    addKv("R열 메모", l.smsNote);
    detail.appendChild(kv);

    if (l.memos && l.memos.length) {
      detail.appendChild(el("span", "coach-lbl", "시트 메모 (" + l.memos.length + "건)"));
      const ul = el("ul", "lead-memo-list");
      l.memos.forEach((m) => ul.appendChild(el("li", null, "· " + m)));
      detail.appendChild(ul);
    }

    card.appendChild(detail);

    head.addEventListener("click", () => {
      if (leadState.open.has(l.id)) leadState.open.delete(l.id);
      else leadState.open.add(l.id);
      const on = leadState.open.has(l.id);
      card.classList.toggle("is-open", on);
      head.setAttribute("aria-expanded", on ? "true" : "false");
    });
    return card;
  }

  function renderLeadTemplates(leads) {
    const d = sub.leads.data;
    const tpls = d.templates || [];
    const selBox = $("#leadTplSel");
    if (selBox) {
      selBox.innerHTML = "";
      const o0 = document.createElement("option");
      o0.value = ""; o0.textContent = "선택 안 함 ({이름} 그대로)";
      selBox.appendChild(o0);
      const groups = [
        ["신규 리드", leads.filter((l) => l.form !== "legacy")],
        ["기존 DB", leads.filter((l) => l.form === "legacy")],
      ];
      groups.forEach((pair) => {
        const arr = pair[1];
        if (!arr.length) return;
        const og = document.createElement("optgroup");
        og.label = pair[0] + " (" + arr.length + ")";
        arr.forEach((l) => {
          const o = document.createElement("option");
          o.value = l.id; o.textContent = l.name + " · " + (l.formLabel || "");
          if (l.id === leadState.tplLead) o.selected = true;
          og.appendChild(o);
        });
        selBox.appendChild(og);
      });
      selBox.onchange = () => { leadState.tplLead = selBox.value; renderLeads(); };
    }
    const box = $("#leadTemplates");
    if (!box) return;
    box.innerHTML = "";
    const selLead = leads.find((l) => l.id === leadState.tplLead);
    const nm = selLead ? selLead.name : "";
    tpls.forEach((t) => {
      const card = el("article", "lead-tpl");
      const head = el("div", "lead-tpl-head");
      head.appendChild(el("h3", "lead-tpl-title", t.title));
      head.appendChild(el("span", "lead-tpl-cat", t.cat));
      card.appendChild(head);
      const body = el("p", "lead-tpl-body", leadFillName(t.body, nm));
      card.appendChild(body);
      const acts = el("div", "lead-tpl-acts");
      const cb = el("button", "btn-primary lead-tpl-copy", "📋 복사");
      cb.type = "button";
      cb.addEventListener("click", () => {
        copyTextSafe(leadFillName(t.body, nm)).then((ok) => toast(ok ? "멘트를 복사했어요 · 문자 앱에 붙여넣으세요" : "복사가 막혔어요 · 길게 눌러 복사해 주세요"));
      });
      acts.appendChild(cb);
      card.appendChild(acts);
      box.appendChild(card);
    });
  }

  function renderLeadCallbacks(leads) {
    const box = $("#leadCallbacks");
    if (!box) return;
    box.innerHTML = "";
    const items = [];
    leads.forEach((l) => {
      const cb = leadCB(l.id);
      if (!cb) return;
      items.push({ lead: l, cb: cb, diff: leadCBDayDiff(cb), done: leadCBDone(l.id), ts: Date.parse(cb) || 0 });
    });
    items.sort((a, b) => (a.done === b.done ? a.ts - b.ts : a.done ? 1 : -1));

    if (!items.length) {
      const empty = el("div", "lead-cb-empty");
      empty.appendChild(el("p", null, "아직 잡힌 콜백이 없어요."));
      empty.appendChild(el("p", "lead-cb-empty-sub", "리드 카드를 눌러 콜백 일시를 정하면 여기에 날짜순으로 모여요."));
      box.appendChild(empty);
    } else {
      items.forEach((it) => {
        const row = el("div", "lead-cb-item" + (it.done ? " is-done" : ""));
        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.checked = it.done;
        chk.setAttribute("aria-label", it.lead.name + " 콜백 완료");
        chk.addEventListener("change", () => { leadSet("cbdone-" + it.lead.id, chk.checked ? "1" : "0"); renderLeads(); });
        row.appendChild(chk);
        const main = el("div", "lead-cb-main");
        main.appendChild(el("strong", "lead-cb-name", it.lead.name + " · " + leadCBWhen(it.cb)));
        let badge, cls;
        if (it.done) { badge = "완료"; cls = "is-done"; }
        else if (it.diff < 0) { badge = (-it.diff) + "일 지남"; cls = "is-overdue"; }
        else if (it.diff === 0) { badge = "오늘"; cls = "is-today"; }
        else { badge = "D-" + it.diff; cls = "is-soon"; }
        main.appendChild(el("span", "lead-cb-badge " + cls, badge));
        main.appendChild(el("span", "lead-cb-sub", leadStatus(it.lead.id) + " · " + (it.lead.phoneMasked || "")));
        row.appendChild(main);
        box.appendChild(row);
      });
    }
    const subEl = $("#leadCbSub");
    if (subEl) {
      const left = items.filter((i) => !i.done).length;
      subEl.textContent = items.length ? "예약 " + items.length + "건 · 남은 " + left + "건" : "예약된 콜백 없음";
    }
  }

  function renderLeads() {
    const d = sub.leads && sub.leads.data;
    const asOf = $("#leadsAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      updateMetaLeadsHero();
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAtLabel || "";
    const leads = Array.isArray(d.leads) ? d.leads : [];
    const statuses = leadStatuses();

    const newLeads = leads.filter((l) => l.form !== "legacy");
    const legacy = leads.filter((l) => l.form === "legacy");
    const legacyTarget = legacy.filter((l) => l.rowState === "target");
    const legacyExcl = legacy.filter((l) => l.rowState === "excluded");
    const legacyHold = legacy.filter((l) => l.rowState === "hold");
    const legacySkip = legacy.filter((l) => l.rowState !== "target");
    const legacySent = legacyTarget.filter((l) => (l.sms2Status || "").indexOf("발송완료") >= 0);
    const legacyWait = legacyTarget.filter((l) => (l.sms2Status || "").indexOf("대기") >= 0);

    const by = {};
    let active = 0, doneCount = 0;
    newLeads.forEach((l) => {
      const st = leadStatus(l.id);
      by[st] = (by[st] || 0) + 1;
      if (st === "통화중" || st === "콜백예약") active++;
      if (st === "상담완료") doneCount++;
    });
    const misu = by["미착수"] || 0;
    const cbDoneCount = newLeads.filter((l) => leadCB(l.id) && leadCBDone(l.id)).length;

    const stats = $("#leadStats");
    if (stats) {
      stats.innerHTML = "";
      [
        { icon: "📞", name: "전체 리드", tag: "신규 " + newLeads.length + " · 기존 DB " + legacy.length, value: leads.length + "명", meta: d.headline || "치아보험 메타 광고 리드", tone: "" },
        { icon: "⏳", name: "신규 리드 응대", tag: "새 " + newLeads.filter((l) => l.form === "new").length + " · 기존 " + newLeads.filter((l) => l.form === "old").length, value: newLeads.length + "명", meta: "미착수 " + misu + " · 진행 " + active + " · 상담완료 " + doneCount + " · 콜백완료 " + cbDoneCount, tone: misu ? "amber" : "green" },
        { icon: "📨", name: "기존 DB 발송 대상", tag: "기존DB_메타", value: legacyTarget.length + "명", meta: "2차 발송완료 " + legacySent.length + " · 대기 " + legacyWait.length, tone: "blue" },
        { icon: "🚫", name: "제외·보류", tag: "제외 " + legacyExcl.length + " · 보류 " + legacyHold.length, value: legacySkip.length + "명", meta: "문자 발송에서 제외", tone: legacySkip.length ? "amber" : "" },
      ].forEach((cfg) => stats.appendChild(statCard(cfg)));
    }

    /* 구분 필터: 전체 / 신규 리드 / 기존 DB / 제외·보류 */
    const fbox = $("#leadFilters");
    if (fbox) {
      fbox.innerHTML = "";
      [
        ["all", "전체", leads.length],
        ["new", "신규 리드", newLeads.length],
        ["legacy", "기존 DB", legacy.length],
        ["excl", "제외·보류", legacySkip.length],
      ].forEach((pair) => {
        const key = pair[0], label = pair[1], num = pair[2];
        const b = el("button", "filter-chip" + (leadState.src === key ? " is-active" : ""));
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", leadState.src === key ? "true" : "false");
        b.appendChild(el("span", null, label));
        b.appendChild(el("b", null, String(num)));
        b.addEventListener("click", () => {
          leadState.src = key;
          leadState.sub = "all";
          leadState.filter = "전체";
          renderLeads();
        });
        fbox.appendChild(b);
      });
    }

    /* 두 번째 줄 상태 필터 — 고른 구분에 맞춰 바뀐다 (신규 리드: 응대 상태 / 기존 DB: 2·3차 발송 상태 / 제외·보류: 제외·보류) */
    const sbox = $("#leadStatusFilters");
    if (sbox) {
      sbox.innerHTML = "";
      const mkSub = (key, label, num) => {
        const b = el("button", "filter-chip" + (leadState.sub === key ? " is-active" : ""));
        b.type = "button";
        b.appendChild(el("span", null, label));
        b.appendChild(el("b", null, String(num)));
        b.addEventListener("click", () => { leadState.sub = key; renderLeads(); });
        sbox.appendChild(b);
      };
      if (leadState.src === "new") {
        sbox.hidden = false;
        ["전체"].concat(statuses).forEach((f) => {
          const n = f === "전체" ? newLeads.length : (by[f] || 0);
          const b = el("button", "filter-chip" + (leadState.filter === f ? " is-active" : ""));
          b.type = "button";
          b.appendChild(el("span", null, f));
          b.appendChild(el("b", null, String(n)));
          b.addEventListener("click", () => { leadState.filter = f; renderLeads(); });
          sbox.appendChild(b);
        });
      } else if (leadState.src === "legacy") {
        sbox.hidden = false;
        mkSub("all", "전체", legacy.length);
        mkSub("target", "발송 대상", legacyTarget.length);
        mkSub("sent", "2차 발송완료", legacySent.length);
        mkSub("wait", "2차 대기", legacyWait.length);
        mkSub("excl", "제외·보류", legacySkip.length);
      } else if (leadState.src === "excl") {
        sbox.hidden = false;
        mkSub("all", "전체", legacySkip.length);
        mkSub("excluded", "제외", legacyExcl.length);
        mkSub("hold", "보류", legacyHold.length);
      } else {
        sbox.hidden = true;
      }
    }

    const searchEl = $("#leadSearch");
    if (searchEl) {
      if (searchEl.value !== leadState.q) searchEl.value = leadState.q;
      searchEl.oninput = () => { leadState.q = searchEl.value.trim(); renderLeads(); };
    }

    let list;
    if (leadState.src === "new") list = newLeads.slice();
    else if (leadState.src === "legacy") list = legacy.slice();
    else if (leadState.src === "excl") list = legacySkip.slice();
    else list = newLeads.concat(legacy);

    if (leadState.src === "new" && leadState.filter !== "전체") list = list.filter((l) => leadStatus(l.id) === leadState.filter);
    if (leadState.src === "legacy") {
      if (leadState.sub === "target") list = list.filter((l) => l.rowState === "target");
      else if (leadState.sub === "sent") list = list.filter((l) => (l.sms2Status || "").indexOf("발송완료") >= 0);
      else if (leadState.sub === "wait") list = list.filter((l) => l.rowState === "target" && (l.sms2Status || "").indexOf("대기") >= 0);
      else if (leadState.sub === "excl") list = list.filter((l) => l.rowState !== "target");
    }
    if (leadState.src === "excl") {
      if (leadState.sub === "excluded") list = list.filter((l) => l.rowState === "excluded");
      else if (leadState.sub === "hold") list = list.filter((l) => l.rowState === "hold");
    }
    if (leadState.q) list = list.filter((l) => leadMatchesQuery(l, leadState.q));

    const box = $("#leadList");
    if (box) {
      box.innerHTML = "";
      if (!list.length) box.appendChild(el("p", "coach-empty", leads.length ? "조건에 맞는 리드가 없어요." : "아직 리드가 없어요."));
      else list.forEach((l) => box.appendChild(l.form === "legacy" ? leadLegacyCard(l) : leadCard(l)));
    }
    const lsub = $("#leadListSub");
    if (lsub) {
      lsub.textContent = "표시 " + list.length + "명 · 전체 " + leads.length + "명 (신규 " + newLeads.length + " · 기존 DB " + legacy.length + ")"
        + " · 기존 DB 발송 대상 " + legacyTarget.length + "(2차 발송완료 " + legacySent.length + " · 대기 " + legacyWait.length + ")"
        + " · 제외 " + legacyExcl.length + " · 보류 " + legacyHold.length;
    }
    const tabLabel = $("#mlTabLeadsLabel");
    if (tabLabel) tabLabel.textContent = "리드 응대 (" + leads.length + "명)";
    const jump = $("#mlJumpLeads");
    if (jump) jump.textContent = "📞 리드 응대 " + leads.length + "명 · 미착수 " + misu + "명 보기 →";

    renderLeadTemplates(leads);
    renderLeadCallbacks(leads);
    const note = $("#leadsNote");
    if (note) note.textContent = d.note || "";
    updateMetaLeadsHero();
  }

  /* ── 🎨 제작물 ─────────────────────────────────────── */
  /* 새로 만든 이미지·영상·문서·웹앱을 한자리에 누적한다.
     data/creations.json 의 items[] 를 제작일 최신순으로 보여 주고,
     카드를 누르면 원본을 크게 보고 내려받거나 새 탭에서 열 수 있다. */
  const CREATION_KIND_LABEL = { image: "이미지", video: "영상", doc: "문서", app: "웹앱", other: "기타" };
  const CREATION_KIND_ICON = { image: "🖼️", video: "🎬", doc: "📄", app: "🧩", other: "📦" };

  function openCreationZoom(item) {
    const ttl = $("#creationModalTitle");
    const zoom = $("#creationZoom");
    const meta = $("#creationZoomMeta");
    const dl = $("#creationZoomDownload");
    const open = $("#creationZoomOpen");
    const src = item.file || "";
    const kind = item.kind || "other";

    if (ttl) ttl.textContent = item.title || "제작물";
    if (zoom) {
      zoom.innerHTML = "";
      if (src && kind === "image") {
        const img = el("img", "creation-zoom-img");
        img.src = src;
        img.alt = item.title || "";
        zoom.appendChild(img);
      } else if (src && kind === "video") {
        const v = document.createElement("video");
        v.className = "creation-zoom-video";
        v.src = src;
        v.controls = true;
        if (item.poster) v.poster = item.poster;
        zoom.appendChild(v);
      } else {
        const ico = el("span", "creation-zoom-ico", CREATION_KIND_ICON[kind] || "📦");
        zoom.appendChild(ico);
        zoom.appendChild(el("p", "creation-zoom-none", "이 유형은 화면 미리보기 없이 원본으로 열어요. 아래 버튼을 눌러 주세요."));
      }
    }
    if (meta) {
      meta.textContent = [item.typeLabel || CREATION_KIND_LABEL[kind], item.madeAtLabel || item.madeAt]
        .filter(Boolean).join(" · ");
    }
    if (dl) {
      dl.href = item.download || src || "#";
      dl.setAttribute("download", "");
      dl.hidden = !src;
    }
    if (open) {
      open.href = src || "#";
      open.hidden = !src;
    }
    openModal("#creationModal");
  }

  function creationCard(item) {
    const kind = item.kind || "other";
    const src = item.file || "";
    const card = el("article", "creation-card");

    const thumb = el("figure", "creation-thumb");
    const poster = kind === "video" ? (item.poster || "") : (kind === "image" ? src : "");
    if (poster) {
      const img = el("img", "creation-thumb-img");
      img.src = poster;
      img.alt = item.title || "";
      img.loading = "lazy";
      thumb.appendChild(img);
      if (kind === "video") thumb.appendChild(el("span", "creation-play", "▶"));
      thumb.appendChild(el("span", "creation-zoom-hint", "🔍 크게 보기"));
      thumb.setAttribute("role", "button");
      thumb.tabIndex = 0;
      thumb.addEventListener("click", () => openCreationZoom(item));
      thumb.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openCreationZoom(item); }
      });
    } else {
      thumb.classList.add("is-placeholder");
      thumb.appendChild(el("span", "creation-thumb-ico", CREATION_KIND_ICON[kind] || "📦"));
      thumb.appendChild(el("span", "creation-thumb-kind", CREATION_KIND_LABEL[kind] || "기타"));
    }
    card.appendChild(thumb);

    const body = el("div", "creation-body");
    const head = el("div", "creation-head");
    head.appendChild(el("span", "creation-badge", CREATION_KIND_ICON[kind] + " " + (item.kindLabel || CREATION_KIND_LABEL[kind] || "기타")));
    if (item.madeAt) head.appendChild(el("span", "creation-date", item.madeAtLabel || item.madeAt));
    body.appendChild(head);

    body.appendChild(el("h3", "creation-title", item.title || ""));
    const typeLine = item.typeLabel || item.fileLabel || "";
    if (typeLine) body.appendChild(el("p", "creation-type", typeLine));
    if (item.summary) body.appendChild(el("p", "creation-summary", item.summary));

    if (Array.isArray(item.captions) && item.captions.length) {
      const det = el("details", "creation-captions");
      det.appendChild(el("summary", null, "한 줄 멘트 " + item.captions.length + "개 보기"));
      const ul = el("ul", "creation-caption-list");
      item.captions.forEach((c) => {
        const li = el("li", "creation-caption");
        li.appendChild(el("b", "creation-caption-label", c.label || ""));
        li.appendChild(el("span", "creation-caption-text", c.text || ""));
        if (c.note) li.appendChild(el("span", "creation-caption-note", c.note));
        ul.appendChild(li);
      });
      det.appendChild(ul);
      body.appendChild(det);
    }

    if (Array.isArray(item.tags) && item.tags.length) {
      const tags = el("div", "creation-tags");
      item.tags.forEach((t) => tags.appendChild(el("span", "creation-tag", "#" + t)));
      body.appendChild(tags);
    }

    const acts = el("div", "creation-actions");
    if (src) {
      const dl = el("a", "btn-soft btn-mini", "⬇ 원본 내려받기");
      dl.href = item.download || src;
      dl.setAttribute("download", "");
      acts.appendChild(dl);
      const op = el("a", "btn-soft btn-mini", "↗ 새 탭");
      op.href = src;
      op.target = "_blank";
      op.rel = "noopener noreferrer";
      acts.appendChild(op);
    }
    acts.appendChild(delBtn("creations", item.id, item.title, renderCreations));
    body.appendChild(acts);
    card.appendChild(body);
    return card;
  }

  function renderCreations() {
    const d = sub.creations.data;
    const asOf = $("#creationsAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }

    const items = (Array.isArray(d.items) ? d.items : []).slice()
      .sort((a, b) => String(b.madeAt || "").localeCompare(String(a.madeAt || "")));
    const counts = { all: items.length };
    ["image", "video", "doc", "app", "other"].forEach((k) => {
      counts[k] = items.filter((i) => (i.kind || "other") === k).length;
    });
    const newest = items[0];

    if (asOf) {
      asOf.textContent = d.asOfLabel
        || (newest ? "최근 제작 " + (newest.madeAtLabel || newest.madeAt) : "아직 저장된 제작물이 없어요.");
    }

    /* ① 요약 카드 */
    const summary = $("#creationSummary");
    if (summary) {
      summary.innerHTML = "";
      summary.appendChild(statCard({
        icon: "🎨",
        name: "누적 제작물",
        tag: "저장됨",
        value: items.length + "건",
        meta: ["이미지 " + counts.image, "영상 " + counts.video, "문서 " + counts.doc, "웹앱 " + counts.app].join(" · "),
      }));
      if (newest) {
        summary.appendChild(statCard({
          icon: "🕒",
          name: "최근 제작",
          value: shortDate(newest.madeAt) || "—",
          meta: newest.title || "",
        }));
      }
      summary.appendChild(statCard({
        icon: "📁",
        name: "원본 보관",
        value: "assets/",
        meta: "원본 파일을 저장소에 함께 두고 카드에서 바로 내려받아요",
      }));
    }

    /* ② 유형 칩 */
    const kinds = ["all", "image", "video", "doc", "app", "other"].filter((k) => k === "all" || counts[k] > 0);
    if (kinds.indexOf(sub.creations.kind) === -1) sub.creations.kind = "all";
    const chips = $("#creationKinds");
    if (chips) {
      chips.innerHTML = "";
      kinds.forEach((k) => {
        const on = sub.creations.kind === k;
        const b = el("button", "metricchip" + (on ? " is-active" : ""),
          k === "all"
            ? "전체 " + counts.all
            : CREATION_KIND_ICON[k] + " " + CREATION_KIND_LABEL[k] + " " + counts[k]);
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.addEventListener("click", () => {
          sub.creations.kind = k;
          renderCreations();
        });
        chips.appendChild(b);
      });
    }

    /* ③ 카드 목록 */
    const list = $("#creationList");
    const shown = items
      .filter((it) => sub.creations.kind === "all" || (it.kind || "other") === sub.creations.kind)
      .filter((it) => !isHidden("creations", it.id));
    if (list) {
      list.innerHTML = "";
      shown.forEach((it) => list.appendChild(creationCard(it)));
      const deleted = deletedBlock(["creations"], renderCreations);
      if (deleted) list.appendChild(deleted);
      if (!items.length) {
        const empty = el("div", "creation-empty");
        empty.appendChild(el("p", "empty-emoji", "🎨"));
        empty.appendChild(el("p", null, "아직 저장된 제작물이 없어요."));
        empty.appendChild(el("p", "creation-empty-sub", "이미지·영상·문서를 만들면 여기에 차곡차곡 쌓여요."));
        list.appendChild(empty);
      }
    }

    const countSub = $("#creationCountSub");
    if (countSub) {
      countSub.textContent = items.length
        ? shown.length + "건 · 최신 제작순"
        : "";
    }

    const note = $("#creationsNote");
    if (note) note.textContent = d.note || "";
  }

  /* ── 🎯 체험단 ─────────────────────────────────────── */
  /* 선정된 건만 보여 준다 — 발표 대기·결과 대기·미선정은 숨김 */
  function trialIsSelected(p) {
    const s = String(p.state || "") + " " + String(p.dday || "") + " " + String(p.label || "");
    if (/발표\s*대기|발표\s*전|결과\s*대기|지원\s*결과|미선정|대기\s*중/.test(s)) return false;
    return /선정|배송|제출|리뷰\s*확정|진행/.test(s);
  }

  function renderTrials() {
    const d = sub.trials.data;
    const asOf = $("#trialsAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAt || "";

    const heads = $("#trialHeads");
    if (heads) {
      heads.innerHTML = "";
      (d.heads || []).forEach((t) => heads.appendChild(el("p", "trial-head", t)));
    }

    const sum = $("#trialSummary");
    if (sum) {
      sum.innerHTML = "";
      (d.summary || []).forEach((cfg) => sum.appendChild(statCard(cfg)));
    }

    /* ① 선정된 체험단 (발표 대기·미선정은 표시하지 않음) */
    const plist = $("#trialProgress");
    if (plist) {
      plist.innerHTML = "";
      const all = d.progress || [];
      const waitingOut = all.filter((p) => !trialIsSelected(p)).length;
      const hiddenOut = all.filter((p) => trialIsSelected(p) && isHidden("trials:progress", p.id)).length;
      const rows = all
        .filter((p) => trialIsSelected(p) && !isHidden("trials:progress", p.id))
        .sort((a, b) => {
          const na = a.date ? ddayOf(a.date) : null;
          const nb = b.date ? ddayOf(b.date) : null;
          if (na === null && nb === null) return 0;
          if (na === null) return 1;
          if (nb === null) return -1;
          return na - nb;
        });
      let submitted = 0;
      let live = 0;
      rows.forEach((p) => {
        const n = p.date ? ddayOf(p.date) : null;
        const isDone = p.dday === "완료" || !p.date;
        const row = el("article", "trial-row" + (p.bad && !isDone ? " is-alert" : ""));
        const body = el("div", "trial-body");
        const top = el("div", "trial-top");
        top.appendChild(el("span", "trial-platform", p.platform || ""));
        top.appendChild(el("b", "trial-name", p.name || ""));
        body.appendChild(top);
        body.appendChild(el("p", "trial-state", p.state || ""));
        if (p.note) body.appendChild(el("p", "trial-note", p.note));

        const right = el("div", "trial-right");
        if (p.label) right.appendChild(el("span", "trial-label", p.label));
        const big = el("span", "trial-dday-big");
        if (isDone) {
          big.textContent = "완료";
          big.classList.add("is-done");
        } else {
          big.textContent = ddayText2(n);
          big.classList.add(n !== null && n <= 0 ? "is-urgent" : n !== null && n <= 3 ? "is-soon" : "is-far");
        }
        right.appendChild(big);
        if (!isDone && p.date) right.appendChild(el("span", "trial-date", shortDate(p.date) + " 까지"));
        right.appendChild(delBtn("trials:progress", p.id, p.name, renderTrials));
        row.append(body, right);
        plist.appendChild(row);
        if (isDone) submitted += 1;
        else live += 1;
      });
      if (!rows.length) {
        plist.appendChild(el("p", "trial-empty", "지금 표시할 선정 건이 없어요. 발표를 기다리는 건은 숨기고 있어요."));
      }
      const deleted = deletedBlock(["trials:progress"], renderTrials);
      if (deleted) plist.appendChild(deleted);

      const psub = $("#trialProgressSub");
      if (psub) {
        psub.textContent = "선정 " + rows.length + "건" +
          (live ? " · 제출 기한 " + live : "") +
          (submitted ? " · 제출 완료 " + submitted : "") +
          (hiddenOut ? " · 삭제 " + hiddenOut : "") +
          (waitingOut ? " · 발표 대기 " + waitingOut + "건은 숨김" : "");
      }
    }

    /* ② 플랫폼별 현황 */
    const pflist = $("#trialPlatforms");
    if (pflist) {
      pflist.innerHTML = "";
      (d.platforms || []).forEach((p) => {
        const row = el("article", "trial-row trial-row--platform");
        const body = el("div", "trial-body");
        const top = el("div", "trial-top");
        top.appendChild(el("span", "trial-ico", p.icon || "•"));
        top.appendChild(el("b", "trial-name", p.name || ""));
        body.appendChild(top);
        body.appendChild(el("p", "trial-stats", p.stats || ""));
        if (p.status) body.appendChild(el("p", "trial-state", p.status));
        if (p.note) body.appendChild(el("p", "trial-note", p.note));
        row.appendChild(body);
        pflist.appendChild(row);
      });
    }

    /* ③ 오늘의 추천 후보 */
    const clist = $("#trialCandidates");
    if (clist) {
      clist.innerHTML = "";
      const list = (d.candidates || [])
        .filter((c) => !isHidden("trials:cand", c.id))
        .slice()
        .sort((a, b) => (a.pick || 99) - (b.pick || 99));
      list.forEach((c) => {
        const n = c.deadline ? ddayOf(c.deadline) : null;
        const card = el("article", "trial-cand");
        const head = el("div", "trial-cand-head");
        if (c.pick) head.appendChild(el("span", "trial-pick" + (c.pick === 1 ? " is-top" : ""), "추천 " + c.pick));
        head.appendChild(el("span", "trial-platform", c.platform || ""));
        head.appendChild(el("b", "trial-cand-name", c.name || ""));
        head.appendChild(el("span", "trial-ratio", c.ratio || ""));
        const dateWrap = el("span", "trial-date" + (n !== null && n <= 2 ? " warn" : ""));
        if (c.deadline) {
          dateWrap.appendChild(document.createTextNode(shortDate(c.deadline) + " 마감 · "));
          dateWrap.appendChild(el("b", "trial-dday-mid" + (n !== null && n <= 2 ? " warn" : ""), ddayText2(n)));
        } else {
          dateWrap.textContent = "마감일 미확인";
        }
        head.appendChild(dateWrap);
        head.appendChild(delBtn("trials:cand", c.id, c.name, renderTrials));
        card.appendChild(head);
        if (c.supply) {
          const p = el("p", "trial-supply");
          p.appendChild(el("b", null, "제공 "));
          p.appendChild(document.createTextNode(c.supply));
          card.appendChild(p);
        }
        if (c.requirements) card.appendChild(el("p", "trial-req", c.requirements));
        if (c.why) card.appendChild(el("p", "trial-why", "왜: " + c.why));
        if (c.link) {
          const p = el("p", "trial-link");
          const a = el("a", null, "캠페인 열기 ↗");
          a.href = c.link;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          p.appendChild(a);
          card.appendChild(p);
        }
        clist.appendChild(card);
      });
      const deleted = deletedBlock(["trials:cand"], renderTrials);
      if (deleted) clist.appendChild(deleted);
      const csub = $("#trialCandSub");
      if (csub) csub.textContent = list.length + "건 · 추천 순서";
    }

    const note = $("#trialsNote");
    if (note) note.textContent = [d.excluded, d.note].filter(Boolean).join(" ");
  }

/* ── 🛡️ 내 보험 ───────────────────────────────────── */
  /* data/insurance.json 의 계약 목록·월별 인출 이력·결제일 캘린더·확인할 것을 그린다.
     상태 4종: ok(정상 인출) / scheduled(출금 예정) / check(확인 필요) / overdue(미납·실효 주의)
     실효 예고일이 있으면 오늘 기준 D-day 를 계산해 배지로 붙인다.
     카드의 ✏️ 로 결제수단·갱신일·보장 등을 화면에서 고쳐 이 기기(localStorage)에 저장한다. */
  const INS_STATUS = {
    ok: { label: "정상 인출", tone: "ok" },
    scheduled: { label: "출금 예정", tone: "info" },
    check: { label: "확인 필요", tone: "warn" },
    overdue: { label: "미납·실효 주의", tone: "danger" },
  };
  const INS_ORDER = { overdue: 0, check: 1, scheduled: 2, ok: 3 };
  const INS_EDIT_KEY = "pickle-daily-ins-edit-v1";
  const INS_FIELDS = [
    { k: "premium", label: "월 보험료(원)", type: "number", ph: "예: 31720" },
    { k: "payDay", label: "결제일(1~31)", type: "number", ph: "예: 10" },
    { k: "method", label: "결제수단", type: "text", ph: "카드 / 계좌이체 / 현금" },
    { k: "methodDetail", label: "카드사·계좌", type: "text", ph: "모르면 비워두세요" },
    { k: "lastPaid", label: "최종 납입월", type: "text", ph: "예: 2026.10" },
    { k: "lapseDate", label: "실효 예정일", type: "date" },
    { k: "renewalDate", label: "갱신일", type: "date" },
    { k: "maturityDate", label: "만기일", type: "date" },
    { k: "coverage", label: "주요 보장 (한 줄에 하나)", type: "textarea", ph: "예: 암 진단비 3,000만원" },
    { k: "manager", label: "담당자", type: "text" },
    { k: "managerPhone", label: "담당자 연락처", type: "text" },
    { k: "memo", label: "메모", type: "textarea" },
  ];
  let insEditId = null;

  function insMeta(key) {
    return INS_STATUS[key] || INS_STATUS.check;
  }
  function insBadge(key, text) {
    const m = insMeta(key);
    return el("span", "ins-badge ins-badge--" + m.tone, text || m.label);
  }
  function insMonthLabel(m) {
    const p = String(m || "").split("-");
    if (p.length < 2) return String(m || "");
    return p[1].replace(/^0/, "") + "월";
  }
  function insDdayBadge(dateStr) {
    const n = ddayOf(dateStr);
    if (n === null) return null;
    const b = el("span", "ins-dday" + (n < 0 ? " is-past" : n <= 30 ? " is-soon" : ""), ddayText2(n));
    b.title = dateStr + " 기준";
    return b;
  }
  function insRow(dl, key, node) {
    const r = el("div", "ins-row");
    r.appendChild(el("dt", null, key));
    const dd = el("dd");
    if (typeof node === "string") dd.textContent = node;
    else if (node) dd.appendChild(node);
    r.appendChild(dd);
    dl.appendChild(r);
  }

  /* 이 기기에 저장한 수정값 */
  function insOverrides() {
    const o = readJSON(localStorage, INS_EDIT_KEY);
    return o && typeof o === "object" ? o : {};
  }
  function insMerged(c) {
    const o = insOverrides()[c.id];
    return o ? Object.assign({}, c, o) : Object.assign({}, c);
  }
  function insYmd(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  /* 매월 day 일 중 오늘 이후 가장 가까운 날짜 (없으면 다음 달) */
  function insNextForDay(day) {
    const n = Number(day);
    if (!n || n < 1) return null;
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const curLast = new Date(y, m + 1, 0).getDate();
    const cur = new Date(y, m, Math.min(n, curLast));
    if (startOfDay(cur) >= startOfDay(now)) return cur;
    const nextLast = new Date(y, m + 2, 0).getDate();
    return new Date(y, m + 1, Math.min(n, nextLast));
  }
  function insPayText(c) {
    const day = c.payDay ? "매월 " + c.payDay + "일" : "결제일 미확인";
    const method = c.method || "결제수단 미확인";
    const detail = c.methodDetail ? " · " + c.methodDetail : "";
    return day + " · " + method + detail;
  }
  function insNextRecharge(c) {
    const days = Array.isArray(c.rechargeDays) ? c.rechargeDays : [];
    let best = null;
    days.forEach((d) => {
      const dt = insNextForDay(d);
      if (dt && (!best || dt < best)) best = dt;
    });
    return best;
  }

  function insContractCard(base) {
    if (insEditId === base.id) return insEditForm(base);
    const c = insMerged(base);
    const card = el("article", "ins-card ins-card--" + insMeta(c.status).tone);
    card.id = "ins-" + String(base.id || "");

    const head = el("div", "ins-head");
    const who = el("div", "ins-who");
    who.appendChild(el("span", "ins-insurer", c.insurer || ""));
    who.appendChild(insBadge(c.status));
    head.appendChild(who);
    const right = el("div", "ins-head-right");
    const money = el("div", "ins-money");
    money.appendChild(el("strong", null, fmtWon(c.premium)));
    money.appendChild(el("span", null, "/월"));
    right.appendChild(money);
    const editBtn = el("button", "ins-edit-btn", "✏️");
    editBtn.type = "button";
    editBtn.title = "이 계약 정보 수정";
    editBtn.setAttribute("aria-label", (c.product || "") + " 정보 수정");
    editBtn.addEventListener("click", () => {
      insEditId = base.id;
      renderInsurance();
    });
    right.appendChild(editBtn);
    head.appendChild(right);
    card.appendChild(head);

    card.appendChild(el("h3", "ins-product", c.product || ""));
    const under = [c.policyNo ? "증권 " + c.policyNo : "", insPayText(c)].filter(Boolean).join(" · ");
    card.appendChild(el("p", "ins-sub", under));

    const dl = el("dl", "ins-rows");

    if (c.lastPaid || c.lastPaidNote) {
      const dd = el("span");
      if (c.lastPaid) dd.appendChild(el("b", "ins-strong", c.lastPaid));
      if (c.lastPaidNote) dd.appendChild(el("span", "ins-row-note", " " + c.lastPaidNote));
      insRow(dl, "최종 납입월", dd);
    }

    const next = insNextForDay(c.payDay);
    if (next) {
      const dd = el("span");
      dd.appendChild(document.createTextNode(insYmd(next) + " "));
      const b = insDdayBadge(insYmd(next));
      if (b) dd.appendChild(b);
      insRow(dl, "다음 정기 결제일", dd);
    }

    if (c.lapseDate) {
      const lapse = el("span", "ins-lapse");
      lapse.appendChild(document.createTextNode(c.lapseDate + " "));
      const b = insDdayBadge(c.lapseDate);
      if (b) lapse.appendChild(b);
      insRow(dl, c.lapseLabel || "실효 예정", lapse);
    }

    const rc = insNextRecharge(c);
    if (rc) {
      const dd = el("span");
      dd.appendChild(document.createTextNode(insYmd(rc) + " "));
      const b = insDdayBadge(insYmd(rc));
      if (b) dd.appendChild(b);
      dd.appendChild(el("span", "ins-row-note", " 재청구 " + (c.rechargeDays || []).join("·") + "일"));
      insRow(dl, "다음 재청구", dd);
    }

    if (c.lapseNote) insRow(dl, c.lapseDate ? "안내" : "확인 사항", c.lapseNote);

    const renew = [];
    if (c.renewalDate) {
      const b = insDdayBadge(c.renewalDate);
      const span = el("span");
      span.appendChild(document.createTextNode(c.renewalDate + " "));
      if (b) span.appendChild(b);
      renew.push(span);
    }
    if (c.maturityDate) {
      const span = el("span");
      span.appendChild(document.createTextNode(c.maturityDate));
      renew.push(span);
    }
    if (renew.length) {
      const dd = el("span", "ins-renew");
      renew.forEach((n, i) => {
        if (i) dd.appendChild(document.createTextNode(" · "));
        dd.appendChild(n);
      });
      insRow(dl, "갱신·만기", dd);
    } else {
      insRow(dl, "갱신·만기", "미확인 · ✏️ 에서 입력");
    }

    const cov = Array.isArray(c.coverage) ? c.coverage.filter(Boolean) : [];
    if (cov.length) {
      const ul = el("ul", "ins-cover");
      cov.forEach((t) => ul.appendChild(el("li", null, t)));
      insRow(dl, "주요 보장", ul);
    } else {
      insRow(dl, "주요 보장", "미확인 · ✏️ 에서 입력");
    }

    if (c.manager) {
      const mgr = el("span");
      mgr.appendChild(document.createTextNode(c.manager + " "));
      if (c.managerPhone) {
        const a = el("a", "ins-tel", c.managerPhone);
        a.href = "tel:" + String(c.managerPhone).replace(/[^0-9+]/g, "");
        mgr.appendChild(a);
      }
      insRow(dl, "담당자", mgr);
    }
    if (c.memo) insRow(dl, "메모", c.memo);
    card.appendChild(dl);

    const months = Object.keys(c.history || {}).sort();
    if (months.length) {
      const wrap = el("div", "ins-months");
      months.forEach((m) => {
        const v = c.history[m] || {};
        const chip = el("span", "ins-month ins-month--" + insMeta(v.state).tone);
        chip.appendChild(el("b", null, insMonthLabel(m)));
        chip.appendChild(document.createTextNode(v.text || insMeta(v.state).label));
        chip.title = m + " · " + (v.text || insMeta(v.state).label);
        wrap.appendChild(chip);
      });
      card.appendChild(wrap);
    }
    return card;
  }

  function insEditForm(base) {
    const c = insMerged(base);
    const form = el("form", "ins-card ins-card--edit");
    form.id = "ins-" + String(base.id || "");
    form.appendChild(el("h3", "ins-product", "✏️ " + (base.product || "") + " 수정"));
    form.appendChild(el("p", "ins-sub", "바꾼 값은 이 기기에만 저장돼요. [복사용 JSON]으로 피클에게 보내면 데이터 파일에도 반영해요."));

    const grid = el("div", "ins-edit-grid");
    INS_FIELDS.forEach((f) => {
      const wrap = el("label", "ins-edit-field" + (f.type === "textarea" ? " is-wide" : ""));
      wrap.appendChild(el("span", null, f.label));
      const input = document.createElement(f.type === "textarea" ? "textarea" : "input");
      input.className = "ins-edit-input";
      if (f.type !== "textarea") input.type = f.type;
      if (f.ph) input.placeholder = f.ph;
      if (f.type === "textarea") input.rows = f.k === "coverage" ? 3 : 2;
      let val = c[f.k];
      if (f.k === "coverage" && Array.isArray(val)) val = val.join("\n");
      input.value = val === null || val === undefined ? "" : String(val);
      input.dataset.k = f.k;
      wrap.appendChild(input);
      grid.appendChild(wrap);
    });

    const sw = el("label", "ins-edit-field");
    sw.appendChild(el("span", null, "상태"));
    const sel = document.createElement("select");
    sel.className = "ins-edit-input";
    sel.dataset.k = "status";
    Object.keys(INS_STATUS).forEach((k) => {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = INS_STATUS[k].label;
      if (k === c.status) opt.selected = true;
      sel.appendChild(opt);
    });
    sw.appendChild(sel);
    grid.appendChild(sw);
    form.appendChild(grid);

    const actions = el("div", "ins-edit-actions");
    const save = el("button", "btn-primary ins-edit-save", "저장");
    save.type = "button";
    const cancel = el("button", "btn-soft", "취소");
    cancel.type = "button";
    cancel.addEventListener("click", () => {
      insEditId = null;
      renderInsurance();
    });
    save.addEventListener("click", () => {
      const patch = {};
      Array.from(form.querySelectorAll("[data-k]")).forEach((input) => {
        const k = input.dataset.k;
        let v = String(input.value || "").trim();
        if (k === "coverage") {
          v = v ? v.split("\n").map((s) => s.trim()).filter(Boolean) : [];
        } else if (k === "premium" || k === "payDay") {
          v = v === "" ? "" : Number(v.replace(/[^0-9]/g, ""));
        }
        patch[k] = v;
      });
      const all = insOverrides();
      all[base.id] = Object.assign({}, all[base.id] || {}, patch);
      writeJSON(localStorage, INS_EDIT_KEY, all);
      insEditId = null;
      renderInsurance();
      toast("저장했어요 · 이 기기에 보관했어요");
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      save.click();
    });
    actions.appendChild(save);
    actions.appendChild(cancel);
    form.appendChild(actions);
    return form;
  }

  function insAlertCard(a) {
    const card = el("article", "ins-alert ins-alert--" + (a.tone || "warn"));
    const head = el("div", "ins-alert-head");
    head.appendChild(el("h3", null, a.title || ""));
    if (a.action) head.appendChild(el("span", "ins-alert-tag", a.action));
    card.appendChild(head);
    if (a.body) card.appendChild(el("p", "ins-alert-body", a.body));
    if (a.due) {
      const b = insDdayBadge(a.due);
      if (b) {
        const foot = el("div", "ins-alert-foot");
        foot.appendChild(document.createTextNode(a.due + " 기준 "));
        foot.appendChild(b);
        card.appendChild(foot);
      }
    }
    return card;
  }

  /* 매월 며칠에 어느 카드·계좌에서 얼마가 나가는지 */
  function renderInsCalendar(contracts) {
    const box = $("#insuranceCalendar");
    if (!box) return;
    box.innerHTML = "";
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    const todayD = now.getDate();

    const pays = contracts.filter((c) => Number(c.payDay) > 0);
    const total = pays.reduce((s, c) => s + (Number(c.premium) || 0), 0);
    let nextPay = null;
    pays.forEach((c) => {
      const d = insNextForDay(c.payDay);
      if (d && (!nextPay || d < nextPay.date)) nextPay = { date: d, c };
    });

    const sub = $("#insuranceCalSub");
    if (sub) {
      const bits = [(m + 1) + "월 예상 " + fmtWon(total)];
      if (nextPay) bits.push("다음 결제 " + insYmd(nextPay.date).slice(5) + " " + (nextPay.c.insurer || ""));
      bits.push("칸을 누르면 카드로 이동");
      sub.textContent = bits.join(" · ");
    }

    const grid = el("div", "ins-cal-grid");
    ["일", "월", "화", "수", "목", "금", "토"].forEach((w) => grid.appendChild(el("div", "ins-cal-w", w)));
    const firstDow = new Date(y, m, 1).getDay();
    for (let i = 0; i < firstDow; i++) grid.appendChild(el("div", "ins-cal-cell is-empty"));

    for (let d = 1; d <= lastDay; d++) {
      const cell = el("div", "ins-cal-cell" + (d === todayD ? " is-today" : ""));
      cell.appendChild(el("div", "ins-cal-day", String(d)));
      contracts.forEach((c) => {
        if (Number(c.payDay) === d) {
          const item = el("button", "ins-cal-item ins-cal-item--pay");
          item.type = "button";
          item.title = (c.product || "") + " · " + insPayText(c) + " · " + fmtWon(c.premium);
          item.appendChild(el("b", null, (c.insurer || "").replace("화재", "")));
          item.appendChild(el("span", "ins-cal-amt", fmtWon(c.premium)));
          item.appendChild(el("span", "ins-cal-method", c.method || ""));
          item.addEventListener("click", () => {
            const target = document.getElementById("ins-" + c.id);
            if (target) {
              target.scrollIntoView({ behavior: "smooth", block: "center" });
              target.classList.add("is-flash");
              setTimeout(() => target.classList.remove("is-flash"), 1400);
            }
          });
          cell.appendChild(item);
        }
      });
      const rcNames = contracts
        .filter((c) => (c.rechargeDays || []).indexOf(d) >= 0)
        .map((c) => (c.insurer || "").replace("화재", ""));
      if (rcNames.length) {
        const uniq = Array.from(new Set(rcNames));
        const label = rcNames.length > 1 ? "재청구 " + rcNames.length + "건" : "재청구 " + uniq.join("·");
        const rc = el("div", "ins-cal-item ins-cal-item--recharge", label);
        rc.title = "재청구 " + uniq.join("·") + " · " + d + "일";
        cell.appendChild(rc);
      }
      grid.appendChild(cell);
    }
    box.appendChild(grid);
  }

  function renderInsurance() {
    const d = sub.insurance.data;
    const asOf = $("#insuranceAsOf");
    if (!d) {
      if (asOf) asOf.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    if (asOf) asOf.textContent = d.asOfLabel || d.updatedAt || "";

    const legend = $("#insuranceLegend");
    if (legend) {
      legend.innerHTML = "";
      (d.statusLegend || []).forEach((s) => {
        const item = el("span", "ins-legend-item");
        item.appendChild(insBadge(s.key, s.label));
        if (s.desc) item.appendChild(el("span", "ins-legend-desc", s.desc));
        legend.appendChild(item);
      });
    }

    const banner = $("#insuranceBanner");
    if (banner) {
      banner.innerHTML = "";
      if (d.banner) {
        banner.hidden = false;
        banner.appendChild(el("p", "ins-banner-title", "📌 " + (d.banner.title || "")));
        if (d.banner.body) banner.appendChild(el("p", "ins-banner-body", d.banner.body));
      } else {
        banner.hidden = true;
      }
    }

    const alerts = Array.isArray(d.alerts) ? d.alerts : [];
    const alertBlock = $("#insuranceAlertsBlock");
    const alertBox = $("#insuranceAlerts");
    if (alertBlock && alertBox) {
      alertBox.innerHTML = "";
      alerts.forEach((a) => alertBox.appendChild(insAlertCard(a)));
      alertBlock.hidden = alerts.length === 0;
    }

    const rule = d.alertRule;
    const ruleBlock = $("#insuranceRuleBlock");
    const ruleBox = $("#insuranceRule");
    if (ruleBlock && ruleBox) {
      ruleBox.innerHTML = "";
      if (rule && (rule.items || []).length) {
        ruleBlock.hidden = false;
        const t = $("#insuranceRuleTitle");
        if (t) t.textContent = rule.title || "알림 규칙";
        const ul = el("ul", "ins-rule-list");
        rule.items.forEach((t2) => ul.appendChild(el("li", null, t2)));
        ruleBox.appendChild(ul);
        if (rule.note) ruleBox.appendChild(el("p", "ins-rule-note", rule.note));
      } else {
        ruleBlock.hidden = true;
      }
    }

    const summary = $("#insuranceSummary");
    if (summary) {
      summary.innerHTML = "";
      (d.summary || []).forEach((cfg) => summary.appendChild(statCard(cfg)));
    }

    const contracts = (Array.isArray(d.contracts) ? d.contracts : []).map(insMerged).slice().sort((a, b) => {
      const oa = INS_ORDER[a.status] === undefined ? 9 : INS_ORDER[a.status];
      const ob = INS_ORDER[b.status] === undefined ? 9 : INS_ORDER[b.status];
      if (oa !== ob) return oa - ob;
      return String(a.insurer || "").localeCompare(String(b.insurer || ""));
    });

    renderInsCalendar(contracts);

    const list = $("#insuranceList");
    if (list) {
      list.innerHTML = "";
      contracts.forEach((c) => list.appendChild(insContractCard(c)));
    }
    const countSub = $("#insuranceCountSub");
    if (countSub) {
      const total = contracts.reduce((s, c) => s + (Number(c.premium) || 0), 0);
      countSub.textContent = contracts.length + "건 · 월 " + fmtWon(total) + " · 주의 순";
    }

    const copyBtn = $("#insCopyJson");
    if (copyBtn) {
      copyBtn.onclick = () => {
        const json = JSON.stringify(insOverrides(), null, 2);
        const show = () => window.prompt("복사해서 피클에게 붙여 주세요", json);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(json).then(() => toast("수정 내용 JSON을 복사했어요")).catch(show);
        } else {
          show();
        }
      };
    }
    const resetBtn = $("#insResetEdits");
    if (resetBtn) {
      resetBtn.onclick = () => {
        if (!Object.keys(insOverrides()).length) {
          toast("되돌릴 수정이 없어요");
          return;
        }
        if (window.confirm("이 기기에 저장한 수정 내용을 모두 지울까요?")) {
          removeKey(localStorage, INS_EDIT_KEY);
          insEditId = null;
          renderInsurance();
          toast("수정 내용을 지웠어요");
        }
      };
    }

    const tbl = $("#insuranceHistory");
    const monthly = d.monthly || {};
    const months = Array.isArray(monthly.months) ? monthly.months : [];
    if (tbl) {
      tbl.innerHTML = "";
      const thead = el("thead");
      const htr = el("tr");
      htr.appendChild(el("th", "stick-col", "계약"));
      htr.appendChild(el("th", null, "결제"));
      months.forEach((m) => htr.appendChild(el("th", null, insMonthLabel(m))));
      thead.appendChild(htr);
      tbl.appendChild(thead);

      const tbody = el("tbody");
      (Array.isArray(monthly.rows) ? monthly.rows : []).forEach((r) => {
        const tr = el("tr");
        const nameCell = el("td", "stick-col");
        nameCell.appendChild(el("b", null, r.name || ""));
        tr.appendChild(nameCell);
        tr.appendChild(el("td", null, r.method || ""));
        months.forEach((m) => {
          const cell = (r.cells || {})[m] || {};
          const td = el("td");
          td.appendChild(insBadge(cell.state || "check", cell.text));
          tr.appendChild(td);
        });
        if (r.contractId) {
          tr.className = "is-clickable";
          tr.addEventListener("click", () => {
            const target = document.getElementById("ins-" + r.contractId);
            if (!target) return;
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.classList.add("is-flash");
            setTimeout(() => target.classList.remove("is-flash"), 1400);
          });
        }
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
    }
    const histSub = $("#insuranceHistorySub");
    if (histSub) histSub.textContent = monthly.note || "";

    const pending = d.pendingInsurers || null;
    const pendingBlock = $("#insurancePendingBlock");
    const pendingBox = $("#insurancePending");
    if (pendingBlock && pendingBox) {
      pendingBox.innerHTML = "";
      const names = pending && Array.isArray(pending.names) ? pending.names : [];
      names.forEach((n) => pendingBox.appendChild(el("span", "ins-chip", n)));
      pendingBlock.hidden = names.length === 0;
      const psub = $("#insurancePendingSub");
      if (psub) psub.textContent = names.length ? names.length + "곳" : "";
      const pnote = $("#insurancePendingNote");
      if (pnote) pnote.textContent = pending.note || "";
    }

    const ideas = Array.isArray(d.nextFeatures) ? d.nextFeatures : [];
    const ideasBlock = $("#insuranceIdeasBlock");
    const ideasBox = $("#insuranceIdeas");
    if (ideasBlock && ideasBox) {
      ideasBox.innerHTML = "";
      ideas.forEach((f) => {
        const card = el("article", "ins-idea");
        const head = el("div", "ins-idea-head");
        if (f.tag) head.appendChild(el("span", "ins-idea-tag", f.tag));
        head.appendChild(el("h3", null, f.title || ""));
        card.appendChild(head);
        if (f.body) card.appendChild(el("p", "ins-idea-body", f.body));
        ideasBox.appendChild(card);
      });
      ideasBlock.hidden = ideas.length === 0;
    }

    const note = $("#insuranceNote");
    if (note) note.textContent = d.note || "";
  }

  /* =========================================================
     📚 독서 · 책장정리  (v34)
     · data/books.json = 처음 보여 줄 예시/초기 데이터
     · 고친 내용은 이 기기 localStorage(pickle-daily-books-v1)에 통째로 저장
     · 하단 메뉴 3개: [🔖 독서록] [📚 소장 도서] [🎯 독파 챌린지]
     ========================================================= */
  const BOOKS_URL = "data/books.json";
  const BOOKS_KEY = "pickle-daily-books-v1";
  const BOOK_FORM_LABEL = { paper: "종이책", ebook: "전자책", webtoon: "웹소설·웹툰" };
  const BOOK_FORM_ICON = { paper: "📕", ebook: "📱", webtoon: "💬" };
  const BOOK_STATUS_LABEL = { unread: "안 읽음", reading: "읽는 중", done: "완독" };
  const BOOK_UNITS = ["권", "화", "쪽", "%"];

  const bookState = { tab: "log", status: "all", form: "all", stars: 0, editingId: null, logId: null };
  let bookStore = null;

  function bookYmd(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function bookToday() { return bookYmd(new Date()); }
  function bookNum(v, def) {
    const n = Number(v);
    return isFinite(n) && n >= 0 ? n : (def || 0);
  }
  function bookTotalOf(b) {
    const t = bookNum(b.total, 0);
    if (t > 0) return t;
    return b.unit === "%" ? 100 : 0;
  }
  function bookPctOf(b) {
    const t = bookTotalOf(b);
    if (t > 0) return Math.max(0, Math.min(100, Math.round((bookNum(b.current, 0) / t) * 100)));
    return b.status === "done" ? 100 : 0;
  }
  function bookProgLine(b) {
    const t = bookTotalOf(b);
    const c = bookNum(b.current, 0);
    return c + b.unit + " / " + (t ? t + b.unit : "전체 미정");
  }

  function bookNormalize(src) {
    const s = src && typeof src === "object" ? src : {};
    const books = (Array.isArray(s.books) ? s.books : [])
      .filter((b) => b && String(b.title || "").trim())
      .map((b) => {
        const o = Object.assign({}, b);
        o.id = String(o.id || ("bk-" + Math.random().toString(36).slice(2, 9)));
        o.title = String(o.title).trim();
        o.author = o.author ? String(o.author) : "";
        o.form = BOOK_FORM_LABEL[o.form] ? o.form : "paper";
        o.status = BOOK_STATUS_LABEL[o.status] ? o.status : "unread";
        o.unit = BOOK_UNITS.indexOf(o.unit) >= 0 ? o.unit : "권";
        o.current = bookNum(o.current, 0);
        o.total = bookNum(o.total, 0) || (o.unit === "%" ? 100 : 0);
        o.note = o.note ? String(o.note) : "";
        o.startedAt = o.startedAt || null;
        o.finishedAt = o.finishedAt || null;
        o.sample = o.sample === true;
        return o;
      });
    const logs = (Array.isArray(s.logs) ? s.logs : [])
      .filter((l) => l && (String(l.title || "").trim() || String(l.review || "").trim() || String(l.quote || "").trim()))
      .map((l) => {
        const o = Object.assign({}, l);
        o.id = String(o.id || ("log-" + Math.random().toString(36).slice(2, 9)));
        o.bookId = o.bookId ? String(o.bookId) : "";
        o.title = o.title ? String(o.title) : "";
        o.rating = Math.max(0, Math.min(5, bookNum(o.rating, 0)));
        o.quote = o.quote ? String(o.quote) : "";
        o.review = o.review ? String(o.review) : "";
        o.date = /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || "")) ? String(o.date) : bookToday();
        o.sample = o.sample === true;
        return o;
      });
    const ch = s.challenge && typeof s.challenge === "object" ? s.challenge : {};
    const goals = {};
    const srcGoals = ch.goals && typeof ch.goals === "object" ? ch.goals : {};
    Object.keys(srcGoals).forEach((k) => { if (/^\d{4}$/.test(k)) goals[k] = bookNum(srcGoals[k], 0); });
    const monthGoals = {};
    const srcM = ch.monthGoals && typeof ch.monthGoals === "object" ? ch.monthGoals : {};
    Object.keys(srcM).forEach((k) => { if (/^\d{4}-\d{2}$/.test(k)) monthGoals[k] = bookNum(srcM[k], 0); });
    const year = /^\d{4}$/.test(String(ch.year)) ? Number(ch.year) : new Date().getFullYear();
    return {
      note: s.note ? String(s.note) : "",
      updatedAt: s.updatedAt ? String(s.updatedAt) : "",
      books: books,
      logs: logs,
      challenge: { year: year, goals: goals, monthGoals: monthGoals },
    };
  }

  function bookEnsure() {
    if (bookStore) return bookStore;
    const saved = readJSON(localStorage, BOOKS_KEY);
    const src = (saved && Array.isArray(saved.books)) ? saved : sub.books.data;
    if (!src) return null;
    bookStore = bookNormalize(src);
    return bookStore;
  }
  function bookSave() {
    if (bookStore) writeJSON(localStorage, BOOKS_KEY, bookStore);
  }

  /* ── 렌더 ─────────────────────────────────────────── */
  function renderBooks() {
    const label = $("#booksAsOf");
    if (!bookEnsure()) {
      if (label) label.textContent = "자료를 불러오지 못했어요. 이 탭을 다시 눌러 주세요.";
      return;
    }
    const done = bookStore.books.filter((b) => b.status === "done").length;
    if (label) {
      label.textContent = "책 " + bookStore.books.length + "권 · 완독 " + done + "권 · 독서록 " +
        bookStore.logs.length + "편 · " + (bookStore.updatedAt ? bookStore.updatedAt + " 저장" : "이 기기에 저장");
    }
    renderBookHero();
    syncBookTabs();
    renderBookLogs();
    renderBookShelf();
    renderBookChallenge();
    const note = $("#booksNote");
    if (note) note.textContent = bookStore.note || "";
  }

  function bookPill(label, value, accent) {
    const n = el("span", "bhstat" + (accent ? " bhstat--accent" : ""));
    n.appendChild(document.createTextNode(label + " "));
    n.appendChild(el("b", null, value));
    return n;
  }

  function bookDoneInYear(year) {
    return bookStore.books.filter((b) => b.status === "done" && String(b.finishedAt || "").slice(0, 4) === String(year)).length;
  }
  function bookDoneInMonth(mk) {
    return bookStore.books.filter((b) => b.status === "done" && String(b.finishedAt || "").slice(0, 7) === String(mk)).length;
  }
  function bookGoalOf(year) {
    const g = bookStore.challenge.goals[year];
    return g === undefined ? 0 : bookNum(g, 0);
  }
  function bookMonthGoalOf(mk) {
    const g = bookStore.challenge.monthGoals[mk];
    return g === undefined ? 0 : bookNum(g, 0);
  }

  function renderBookHero() {
    const box = $("#bookHeroStats");
    if (!box) return;
    const books = bookStore.books;
    const year = bookStore.challenge.year || new Date().getFullYear();
    const goal = bookGoalOf(year);
    box.innerHTML = "";
    box.appendChild(bookPill("완독", books.filter((b) => b.status === "done").length + "권"));
    box.appendChild(bookPill("읽는 중", books.filter((b) => b.status === "reading").length + "권"));
    box.appendChild(bookPill("안 읽음", books.filter((b) => b.status === "unread").length + "권"));
    box.appendChild(bookPill("독서록", bookStore.logs.length + "편"));
    box.appendChild(bookPill(year + "년 목표", bookDoneInYear(year) + " / " + goal + "권", true));
  }

  function syncBookTabs() {
    $$("#bookSubNav .booksub-btn").forEach((b) => {
      const on = b.dataset.booktab === bookState.tab;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const panels = { log: "#bookPanelLog", shelf: "#bookPanelShelf", challenge: "#bookPanelChallenge" };
    Object.keys(panels).forEach((k) => {
      const node = $(panels[k]);
      if (node) node.hidden = k !== bookState.tab;
    });
  }

  function setBookTab(tab) {
    bookState.tab = tab;
    syncBookTabs();
    const section = $("#viewBooks");
    if (section) {
      const top = section.getBoundingClientRect().top;
      if (top < -30) window.scrollTo({ top: window.scrollY + top - 8, behavior: "smooth" });
    }
  }

  /* ── 🔖 독서록 ─────────────────────────────────────── */
  function bookStarsView(rating) {
    const r = Math.max(0, Math.min(5, Math.round(rating)));
    return el("span", "book-stars-view", "★★★★★".slice(0, r) + "☆☆☆☆☆".slice(0, 5 - r));
  }

  function renderBookLogs() {
    const list = $("#bookLogList");
    const empty = $("#bookLogEmpty");
    const subEl = $("#bookLogSub");
    if (!list) return;
    list.innerHTML = "";
    const logs = bookStore.logs.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const rated = logs.filter((l) => l.rating > 0);
    const avg = rated.length ? rated.reduce((s, l) => s + l.rating, 0) / rated.length : 0;
    if (subEl) subEl.textContent = logs.length + "편" + (rated.length ? " · 별점 평균 " + avg.toFixed(1) + "점" : "");
    logs.forEach((l) => list.appendChild(bookLogCard(l)));
    if (empty) empty.hidden = logs.length > 0;
  }

  function bookLogCard(l) {
    const card = el("article", "book-log");

    const head = el("div", "book-log-head");
    const main = el("div", "book-log-main");
    main.appendChild(el("h3", "book-log-title", l.title || "제목 없는 독서록"));
    const meta = el("p", "book-log-meta");
    if (l.rating > 0) meta.appendChild(bookStarsView(l.rating));
    meta.appendChild(el("span", null, l.date || ""));
    if (l.sample) meta.appendChild(el("span", "book-sample", "예시"));
    main.appendChild(meta);
    head.appendChild(main);

    const acts = el("div", "book-log-acts");
    const edit = el("button", "book-log-btn", "✏️");
    edit.type = "button";
    edit.dataset.logedit = l.id;
    edit.title = "독서록 수정";
    edit.setAttribute("aria-label", (l.title || "독서록") + " 수정");
    const del = el("button", "book-log-btn", "🗑");
    del.type = "button";
    del.dataset.logdel = l.id;
    del.title = "독서록 삭제";
    del.setAttribute("aria-label", (l.title || "독서록") + " 삭제");
    acts.append(edit, del);
    head.appendChild(acts);
    card.appendChild(head);

    if (l.quote) card.appendChild(el("blockquote", "book-quote", l.quote));
    if (l.review) card.appendChild(el("p", "book-review", l.review));
    return card;
  }

  function openLogModal(id) {
    if (!bookEnsure()) return;
    bookState.logId = id || null;
    const l = id ? bookStore.logs.find((x) => x.id === id) : null;
    $("#bookLogModalTitle").textContent = l ? "✏️ 독서록 수정" : "🔖 독서록 쓰기";

    const sel = $("#logBookSelect");
    sel.innerHTML = "";
    const books = bookStore.books.slice();
    const curBook = l && l.bookId ? books.find((b) => b.id === l.bookId) : null;
    const optBlank = el("option", null, "— 책 고르기 —");
    optBlank.value = "";
    sel.appendChild(optBlank);
    books.forEach((b) => {
      const o = el("option", null, b.title + (b.author ? " · " + b.author : ""));
      o.value = b.id;
      sel.appendChild(o);
    });
    const optCustom = el("option", null, "직접 입력");
    optCustom.value = "__custom";
    sel.appendChild(optCustom);
    const selVal = curBook ? curBook.id : (l ? "__custom" : (books[0] ? books[0].id : "__custom"));
    sel.value = selVal;

    $("#logTitleInput").value = l ? l.title : "";
    $("#logTitleWrap").hidden = selVal !== "__custom";
    $("#logQuoteInput").value = l ? l.quote : "";
    $("#logReviewInput").value = l ? l.review : "";
    $("#logDateInput").value = l ? l.date : bookToday();
    bookState.stars = l ? l.rating : 0;
    paintLogStars();
    $("#logDelete").hidden = !l;
    $("#logFormError").hidden = true;

    openModal("#bookLogModal");
  }

  function paintLogStars() {
    $$("#logStars button").forEach((b) => {
      b.classList.toggle("is-on", Number(b.dataset.star) <= bookState.stars);
    });
    const v = $("#logStarVal");
    if (v) v.textContent = bookState.stars ? bookState.stars + "점" : "0점";
  }

  function saveLogForm() {
    const err = $("#logFormError");
    const sel = $("#logBookSelect").value;
    const custom = sel === "__custom";
    const picked = !custom && sel ? bookStore.books.find((b) => b.id === sel) : null;
    const title = custom ? $("#logTitleInput").value.trim() : (picked ? picked.title : "");
    const quote = $("#logQuoteInput").value.trim();
    const review = $("#logReviewInput").value.trim();
    const rating = bookState.stars;
    const date = $("#logDateInput").value || bookToday();

    if (!title) { err.textContent = "책을 고르거나 제목을 넣어 주세요."; err.hidden = false; return; }
    if (!quote && !review && !rating) { err.textContent = "한 줄 감상·인상 깊은 문장·별점 중 하나는 남겨 주세요."; err.hidden = false; return; }
    err.hidden = true;

    if (bookState.logId) {
      const l = bookStore.logs.find((x) => x.id === bookState.logId);
      if (l) {
        l.bookId = picked ? picked.id : "";
        l.title = title;
        l.rating = rating;
        l.quote = quote;
        l.review = review;
        l.date = date;
        l.sample = false;
      }
    } else {
      bookStore.logs.push({
        id: "log-" + Date.now().toString(36),
        bookId: picked ? picked.id : "",
        title: title,
        rating: rating,
        quote: quote,
        review: review,
        date: date,
        sample: false,
      });
    }
    bookStore.updatedAt = bookToday();
    bookSave();
    closeAllModals();
    renderBooks();
    toast("독서록을 저장했어요");
  }

  function deleteLog(id) {
    const l = bookStore.logs.find((x) => x.id === id);
    if (!l) return false;
    if (!window.confirm("「" + (l.title || "독서록") + "」 독서록을 지울까요?")) return false;
    bookStore.logs = bookStore.logs.filter((x) => x.id !== id);
    bookStore.updatedAt = bookToday();
    bookSave();
    bookState.logId = null;
    renderBooks();
    toast("독서록을 지웠어요");
    return true;
  }

  /* ── 📚 소장 도서 ─────────────────────────────────── */
  function renderBookFilters() {
    const sBox = $("#bookStatusFilter");
    const fBox = $("#bookFormFilter");
    if (!sBox || !fBox) return;
    sBox.innerHTML = "";
    fBox.innerHTML = "";

    const statusDefs = [["all", "전체"], ["reading", "읽는 중"], ["done", "완독"], ["unread", "안 읽음"]];
    statusDefs.forEach((pair) => {
      const k = pair[0];
      const n = k === "all" ? bookStore.books.length : bookStore.books.filter((b) => b.status === k).length;
      const btn = el("button", "bookchip" + (bookState.status === k ? " is-active" : ""));
      btn.type = "button";
      btn.dataset.bookstatus = k;
      btn.setAttribute("aria-pressed", bookState.status === k ? "true" : "false");
      btn.appendChild(document.createTextNode(pair[1] + " "));
      btn.appendChild(el("b", null, String(n)));
      sBox.appendChild(btn);
    });

    const formDefs = [["all", "형태 전체"], ["paper", "📕 종이책"], ["ebook", "📱 전자책"], ["webtoon", "💬 웹소설·웹툰"]];
    formDefs.forEach((pair) => {
      const k = pair[0];
      const n = k === "all" ? bookStore.books.length : bookStore.books.filter((b) => b.form === k).length;
      const btn = el("button", "bookchip" + (bookState.form === k ? " is-active" : ""));
      btn.type = "button";
      btn.dataset.bookform = k;
      btn.setAttribute("aria-pressed", bookState.form === k ? "true" : "false");
      btn.appendChild(document.createTextNode(pair[1] + " " + n));
      fBox.appendChild(btn);
    });
  }

  function renderBookShelf() {
    const list = $("#bookShelfList");
    const empty = $("#bookShelfEmpty");
    const subEl = $("#bookShelfSub");
    if (!list) return;
    renderBookFilters();
    list.innerHTML = "";

    let books = bookStore.books.slice();
    if (bookState.status !== "all") books = books.filter((b) => b.status === bookState.status);
    if (bookState.form !== "all") books = books.filter((b) => b.form === bookState.form);

    const order = { reading: 0, unread: 1, done: 2 };
    books.sort((a, b) => {
      const d = (order[a.status] || 0) - (order[b.status] || 0);
      if (d) return d;
      if (a.status === "done") return String(b.finishedAt || "").localeCompare(String(a.finishedAt || ""));
      return 0;
    });

    if (subEl) {
      subEl.textContent = books.length + "권" + (books.length !== bookStore.books.length ? " / 전체 " + bookStore.books.length + "권" : "") +
        (bookStore.books.length ? " · 진도는 +1 버튼으로" : "");
    }

    books.forEach((b) => list.appendChild(bookCard(b)));
    if (empty) empty.hidden = books.length > 0;
  }

  function bookCard(b) {
    const card = el("article", "book-card book-card--" + b.status);
    card.id = "book-" + b.id;

    const top = el("div", "book-top");
    const spine = el("span", "book-spine", BOOK_FORM_ICON[b.form] || "📕");
    spine.dataset.form = b.form;
    top.appendChild(spine);

    const main = el("div", "book-main");
    main.appendChild(el("h3", "book-title", b.title));
    const metaBits = [];
    if (b.author) metaBits.push(b.author);
    metaBits.push(BOOK_FORM_LABEL[b.form] || "종이책");
    main.appendChild(el("p", "book-author", metaBits.join(" · ")));
    top.appendChild(main);

    if (b.sample) top.appendChild(el("span", "book-sample", "예시"));
    top.appendChild(el("span", "book-status book-status--" + b.status, BOOK_STATUS_LABEL[b.status] || "안 읽음"));
    card.appendChild(top);

    const pct = bookPctOf(b);
    const prog = el("div", "book-progress");
    const bar = el("div", "book-bar" + (b.status === "done" ? " is-done" : ""));
    const fill = el("i");
    fill.style.width = pct + "%";
    bar.appendChild(fill);
    prog.appendChild(bar);

    const meta = el("div", "book-prog-meta");
    const left = el("span");
    left.appendChild(el("b", null, String(bookNum(b.current, 0)) + b.unit));
    left.appendChild(document.createTextNode(" / " + (bookTotalOf(b) ? bookTotalOf(b) + b.unit : "전체 미정")));
    meta.appendChild(left);
    meta.appendChild(el("span", "book-pct", b.unit === "%" ? (pct >= 100 ? "완독" : (100 - pct) + "% 남음") : pct + "%"));
    prog.appendChild(meta);
    card.appendChild(prog);

    const steps = el("div", "book-steps");
    const plus1 = el("button", "book-step book-step--main", "+1" + b.unit);
    plus1.type = "button";
    plus1.dataset.bookstep = "1";
    plus1.dataset.bookid = b.id;
    plus1.setAttribute("aria-label", b.title + " 진도 1" + b.unit + " 올리기");
    steps.appendChild(plus1);

    const plus5 = el("button", "book-step", "+5" + b.unit);
    plus5.type = "button";
    plus5.dataset.bookstep = "5";
    plus5.dataset.bookid = b.id;
    plus5.setAttribute("aria-label", b.title + " 진도 5" + b.unit + " 올리기");
    steps.appendChild(plus5);

    const minus = el("button", "book-step book-step--minus", "−1");
    minus.type = "button";
    minus.dataset.bookstep = "-1";
    minus.dataset.bookid = b.id;
    minus.setAttribute("aria-label", b.title + " 진도 1" + b.unit + " 내리기");
    steps.appendChild(minus);

    if (b.status !== "done") {
      const doneBtn = el("button", "book-step book-step--done", "완독");
      doneBtn.type = "button";
      doneBtn.dataset.bookdone = b.id;
      doneBtn.title = "완독으로 표시";
      doneBtn.setAttribute("aria-label", b.title + " 완독으로 표시");
      steps.appendChild(doneBtn);
    }

    const edit = el("button", "book-edit-btn", "✏️");
    edit.type = "button";
    edit.dataset.bookedit = b.id;
    edit.title = "책 정보 수정";
    edit.setAttribute("aria-label", b.title + " 정보 수정");
    steps.appendChild(edit);
    card.appendChild(steps);

    if (b.note) card.appendChild(el("p", "book-note", b.note));
    return card;
  }

  function bookStepById(id, delta) {
    const b = bookStore.books.find((x) => x.id === id);
    if (!b || !delta) return;
    const t = bookTotalOf(b);
    let cur = bookNum(b.current, 0) + delta;
    if (cur < 0) cur = 0;
    if (t > 0 && cur > t) cur = t;
    b.current = cur;
    b.sample = false;

    if (t > 0 && cur >= t) {
      if (b.status !== "done") {
        b.status = "done";
        b.finishedAt = bookToday();
        toast("🎉 완독! " + b.title + " · 올해 " + bookDoneInYear(bookStore.challenge.year) + "권째");
      }
    } else if (b.status === "done") {
      b.status = "reading";
      b.finishedAt = null;
      if (!b.startedAt) b.startedAt = bookToday();
    } else if (cur > 0 && b.status === "unread") {
      b.status = "reading";
      if (!b.startedAt) b.startedAt = bookToday();
    }

    bookStore.updatedAt = bookToday();
    bookSave();
    renderBooks();
  }

  function bookMarkDone(id) {
    const b = bookStore.books.find((x) => x.id === id);
    if (!b) return;
    const t = bookTotalOf(b);
    if (t > 0) b.current = t;
    b.status = "done";
    b.finishedAt = bookToday();
    b.sample = false;
    bookStore.updatedAt = bookToday();
    bookSave();
    renderBooks();
    toast("🎉 완독으로 표시했어요 · " + b.title);
  }

  function setBookSeg(sel, attr, value) {
    const box = $(sel);
    if (!box) return;
    Array.from(box.querySelectorAll("button")).forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute(attr) === value);
    });
  }
  function bookSegValue(sel, attr) {
    const box = $(sel);
    if (!box) return "";
    const on = box.querySelector("button.is-active");
    return on ? on.getAttribute(attr) : "";
  }

  function openBookModal(id) {
    if (!bookEnsure()) return;
    bookState.editingId = id || null;
    const b = id ? bookStore.books.find((x) => x.id === id) : null;
    $("#bookModalTitle").textContent = b ? "✏️ 책 정보 수정" : "📚 새 책 추가";
    $("#bookTitleInput").value = b ? b.title : "";
    $("#bookAuthorInput").value = b ? b.author : "";
    $("#bookCurrentInput").value = b ? String(b.current) : "";
    $("#bookTotalInput").value = b ? String(b.total || "") : "";
    $("#bookNoteInput").value = b ? b.note : "";
    setBookSeg("#bookFormSeg", "data-form", b ? b.form : "paper");
    setBookSeg("#bookStatusSeg", "data-status", b ? b.status : "reading");
    setBookSeg("#bookUnitSeg", "data-unit", b ? b.unit : "권");
    $("#bookFormHint").textContent = "권·화·쪽은 숫자로 넣고, %는 전체를 100으로 두면 돼요. 현재가 전체에 닿으면 자동으로 완독이 돼요.";
    $("#bookFormError").hidden = true;
    $("#bookDelete").hidden = !b;
    openModal("#bookModal");
    setTimeout(() => { const t = $("#bookTitleInput"); if (t) t.focus(); }, 60);
  }

  function saveBookForm() {
    const err = $("#bookFormError");
    const title = $("#bookTitleInput").value.trim();
    if (!title) { err.textContent = "책 제목을 넣어 주세요."; err.hidden = false; return; }

    const author = $("#bookAuthorInput").value.trim();
    const form = bookSegValue("#bookFormSeg", "data-form") || "paper";
    const status = bookSegValue("#bookStatusSeg", "data-status") || "reading";
    const unit = bookSegValue("#bookUnitSeg", "data-unit") || "권";
    let total = bookNum($("#bookTotalInput").value, 0);
    let current = bookNum($("#bookCurrentInput").value, 0);
    if (unit === "%") { total = 100; current = Math.min(100, current); }
    if (total > 0) current = Math.min(current, total);
    const note = $("#bookNoteInput").value.trim();
    err.hidden = true;

    if (bookState.editingId) {
      const b = bookStore.books.find((x) => x.id === bookState.editingId);
      if (b) {
        b.title = title;
        b.author = author;
        b.form = form;
        b.unit = unit;
        b.current = current;
        b.total = total;
        b.note = note;
        b.status = status;
        b.sample = false;
        if (status === "done" && !b.finishedAt) b.finishedAt = bookToday();
        if (status !== "done") b.finishedAt = null;
        if (status === "reading" && !b.startedAt) b.startedAt = bookToday();
        bookStore.logs.forEach((l) => { if (l.bookId === b.id) l.title = title; });
      }
    } else {
      bookStore.books.push({
        id: "bk-" + Date.now().toString(36),
        title: title,
        author: author,
        form: form,
        unit: unit,
        current: current,
        total: total,
        note: note,
        status: status,
        startedAt: status === "unread" ? null : bookToday(),
        finishedAt: status === "done" ? bookToday() : null,
        sample: false,
      });
    }
    bookStore.updatedAt = bookToday();
    bookSave();
    closeAllModals();
    renderBooks();
    toast("책장에 저장했어요 · " + title);
  }

  function deleteEditingBook() {
    const id = bookState.editingId;
    if (!id) return;
    const b = bookStore.books.find((x) => x.id === id);
    if (!b) return;
    if (!window.confirm("「" + b.title + "」을 책장에서 지울까요? 독서록은 그대로 남아요.")) return;
    bookStore.books = bookStore.books.filter((x) => x.id !== id);
    bookStore.updatedAt = bookToday();
    bookSave();
    bookState.editingId = null;
    closeAllModals();
    renderBooks();
    toast("책장에서 지웠어요");
  }

  /* ── 🎯 독파 챌린지 ───────────────────────────────── */
  function bookStreakData() {
    const days = Array.from(new Set(bookStore.logs.map((l) => l.date).filter(Boolean))).sort();
    const set = {};
    days.forEach((d) => { set[d] = true; });

    let cur = 0;
    const d = new Date();
    if (!set[bookYmd(d)]) d.setDate(d.getDate() - 1);
    while (set[bookYmd(d)]) { cur += 1; d.setDate(d.getDate() - 1); }

    let best = 0;
    let run = 0;
    let prev = null;
    days.forEach((ds) => {
      if (prev) {
        const pd = new Date(prev + "T00:00:00");
        pd.setDate(pd.getDate() + 1);
        run = bookYmd(pd) === ds ? run + 1 : 1;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prev = ds;
    });
    return { cur: cur, best: best, days: set };
  }

  function renderBookChallenge() {
    const yearBox = $("#bookYearCard");
    const monthBox = $("#bookMonthCard");
    if (!yearBox || !monthBox) return;

    const ch = bookStore.challenge;
    const thisYear = new Date().getFullYear();
    const year = ch.year || thisYear;
    const goal = bookGoalOf(year);
    const doneYear = bookDoneInYear(year);
    const yearPct = goal > 0 ? Math.min(100, Math.round((doneYear / goal) * 100)) : 0;

    const now = new Date();
    const mk = bookYmd(now).slice(0, 7);
    const mGoal = bookMonthGoalOf(mk);
    const mDone = bookDoneInMonth(mk);
    const mPct = mGoal > 0 ? Math.min(100, Math.round((mDone / mGoal) * 100)) : 0;

    const noDate = bookStore.books.filter((b) => b.status === "done" && !b.finishedAt).length;

    /* 연간 카드 */
    yearBox.innerHTML = "";
    const yCard = el("div", "bk-card");
    const yHead = el("div", "bk-card-head");
    yHead.appendChild(el("h3", null, year + "년 연간 목표"));
    yHead.appendChild(el("span", "bk-tag" + (yearPct >= 100 ? " bk-tag--done" : ""), yearPct >= 100 ? "달성 🎉" : "진행 중"));
    yCard.appendChild(yHead);

    const seg = el("div", "bk-yearseg");
    const years = [2026, 2027];
    if (years.indexOf(year) === -1) years.push(year);
    years.forEach((y) => {
      const btn = el("button", null, y + "년");
      btn.type = "button";
      if (y === year) btn.classList.add("is-active");
      btn.dataset.bookyear = String(y);
      seg.appendChild(btn);
    });
    yCard.appendChild(seg);

    const goalRow = el("div", "bk-goal");
    goalRow.appendChild(el("span", "bk-goal-label", "목표"));
    const yInput = el("input", "bk-goal-input");
    yInput.type = "number";
    yInput.min = "0";
    yInput.step = "1";
    yInput.inputMode = "numeric";
    yInput.value = String(goal);
    yInput.id = "bookYearGoal";
    yInput.setAttribute("aria-label", year + "년 목표 권수");
    goalRow.appendChild(yInput);
    goalRow.appendChild(el("span", "bk-goal-unit", "권"));
    yCard.appendChild(goalRow);

    const yBig = el("div", "bk-big");
    yBig.appendChild(el("b", null, String(doneYear)));
    yBig.appendChild(el("span", null, "권 완독"));
    yBig.appendChild(el("span", "bk-big-pct", yearPct + "%"));
    yCard.appendChild(yBig);

    const yBar = el("div", "book-bar" + (yearPct >= 100 ? " is-done" : ""));
    const yFill = el("i");
    yFill.style.width = yearPct + "%";
    yBar.appendChild(yFill);
    yCard.appendChild(yBar);

    const yMeta = el("div", "bk-meta");
    const remain = Math.max(0, goal - doneYear);
    const monthsLeft = year === thisYear ? (12 - now.getMonth()) : 12;
    yMeta.appendChild(el("span", null, goal > 0 ? "남은 " + remain + "권" : "목표를 정해 주세요"));
    if (goal > 0 && remain > 0) {
      yMeta.appendChild(el("span", null, (year === thisYear ? "남은 " + monthsLeft + "개월" : "12개월") + " · 한 달 " + Math.ceil(remain / Math.max(1, monthsLeft)) + "권 페이스"));
    }
    if (noDate > 0) yMeta.appendChild(el("span", null, "완료일 없는 완독 " + noDate + "권은 집계 제외"));
    yCard.appendChild(yMeta);
    yearBox.appendChild(yCard);

    /* 월간 카드 */
    monthBox.innerHTML = "";
    const mCard = el("div", "bk-card");
    const mHead = el("div", "bk-card-head");
    mHead.appendChild(el("h3", null, now.getFullYear() + "년 " + (now.getMonth() + 1) + "월 목표"));
    mHead.appendChild(el("span", "bk-tag" + (mPct >= 100 ? " bk-tag--done" : ""), mPct >= 100 ? "달성 🎉" : "진행 중"));
    mCard.appendChild(mHead);

    const mGoalRow = el("div", "bk-goal");
    mGoalRow.appendChild(el("span", "bk-goal-label", "목표"));
    const mInput = el("input", "bk-goal-input");
    mInput.type = "number";
    mInput.min = "0";
    mInput.step = "1";
    mInput.inputMode = "numeric";
    mInput.value = String(mGoal);
    mInput.id = "bookMonthGoal";
    mInput.setAttribute("aria-label", "이번 달 목표 권수");
    mGoalRow.appendChild(mInput);
    mGoalRow.appendChild(el("span", "bk-goal-unit", "권"));
    mCard.appendChild(mGoalRow);

    const mBig = el("div", "bk-big");
    mBig.appendChild(el("b", null, String(mDone)));
    mBig.appendChild(el("span", null, "권 완독"));
    mBig.appendChild(el("span", "bk-big-pct", mPct + "%"));
    mCard.appendChild(mBig);

    const mBar = el("div", "book-bar" + (mPct >= 100 ? " is-done" : ""));
    const mFill = el("i");
    mFill.style.width = mPct + "%";
    mBar.appendChild(mFill);
    mCard.appendChild(mBar);

    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dLeft = lastDay - now.getDate() + 1;
    const mMeta = el("div", "bk-meta");
    mMeta.appendChild(el("span", null, mGoal > 0 ? "남은 " + Math.max(0, mGoal - mDone) + "권" : "목표를 정해 주세요"));
    mMeta.appendChild(el("span", null, "이번 달 " + dLeft + "일 남음"));
    mCard.appendChild(mMeta);
    monthBox.appendChild(mCard);

    /* 지금 읽는 책 */
    const nowBox = $("#bookNowList");
    if (nowBox) {
      nowBox.innerHTML = "";
      const reading = bookStore.books.filter((b) => b.status === "reading");
      if (!reading.length) {
        const p = el("div", "booknow-empty");
        p.appendChild(document.createTextNode("지금 읽는 중인 책이 없어요. "));
        const go = el("button", "link-btn", "소장 도서에서 '읽는 중'으로 바꾸기");
        go.type = "button";
        go.dataset.goshelf = "1";
        p.appendChild(go);
        nowBox.appendChild(p);
      } else {
        reading.forEach((b) => {
          const row = el("div", "booknow-row");
          const main = el("div", "booknow-main");
          main.appendChild(el("p", "booknow-title", b.title));
          const pct = bookPctOf(b);
          main.appendChild(el("p", "booknow-sub", b.unit === "%" ? (pct + "% 읽음") : (bookProgLine(b) + " · " + pct + "%")));
          const bar = el("div", "book-bar booknow-bar");
          const fill = el("i");
          fill.style.width = pct + "%";
          bar.appendChild(fill);
          main.appendChild(bar);
          row.appendChild(main);
          const step = el("button", "booknow-step", "+1" + b.unit);
          step.type = "button";
          step.dataset.nowstep = b.id;
          step.setAttribute("aria-label", b.title + " 진도 1" + b.unit + " 올리기");
          row.appendChild(step);
          nowBox.appendChild(row);
        });
      }
    }

    /* 연속 독서 */
    const streakBox = $("#bookStreakCard");
    if (streakBox) {
      streakBox.innerHTML = "";
      const st = bookStreakData();
      const card = el("div", "bk-streak");
      const top = el("div", "bk-streak-top");
      top.appendChild(el("b", null, String(st.cur)));
      top.appendChild(el("span", null, "일 연속"));
      top.appendChild(el("span", null, "· 최고 " + st.best + "일"));
      card.appendChild(top);

      const days = el("div", "bk-days");
      const labels = ["일", "월", "화", "수", "목", "금", "토"];
      for (let i = 13; i >= 0; i -= 1) {
        const dt = new Date();
        dt.setDate(dt.getDate() - i);
        const key = bookYmd(dt);
        const cell = el("div", "bk-day" + (st.days[key] ? " is-on" : "") + (i === 0 ? " is-today" : ""));
        cell.appendChild(el("i"));
        cell.appendChild(document.createTextNode(i === 0 ? "오늘" : labels[dt.getDay()]));
        cell.title = key;
        days.appendChild(cell);
      }
      card.appendChild(days);
      streakBox.appendChild(card);
    }

    /* 챌린지 목록 */
    const listBox = $("#bookChallengeList");
    if (listBox) {
      listBox.innerHTML = "";
      const rows = [];
      rows.push({ ico: "🎯", name: year + "년 연간", sub: goal + "권 목표 · " + doneYear + "권 완독", right: yearPct + "%", tone: yearPct >= 100 ? "done" : "" });
      rows.push({ ico: "🗓️", name: now.getFullYear() + "년 " + (now.getMonth() + 1) + "월 월간", sub: mGoal + "권 목표 · " + mDone + "권 완독", right: mPct + "%", tone: mPct >= 100 ? "done" : "" });
      const nextGoal = bookGoalOf(year + 1);
      rows.push({ ico: "🌱", name: (year + 1) + "년 연간", sub: nextGoal + "권 목표 · 시작 전", right: "준비", tone: "idle" });
      rows.forEach((r) => {
        const row = el("div", "bkcl-row");
        row.appendChild(el("span", "bkcl-ico", r.ico));
        const main = el("div", "bkcl-main");
        main.appendChild(el("p", "bkcl-name", r.name));
        main.appendChild(el("p", "bkcl-sub", r.sub));
        row.appendChild(main);
        const right = el("span", "bkcl-right" + (r.tone ? " is-" + r.tone : ""), r.right);
        row.appendChild(right);
        listBox.appendChild(row);
      });

      const doneBooks = bookStore.books
        .filter((b) => b.status === "done")
        .sort((a, b) => String(b.finishedAt || "").localeCompare(String(a.finishedAt || "")));
      doneBooks.forEach((b) => {
        const row = el("div", "bkcl-row");
        row.appendChild(el("span", "bkcl-ico", "🏁"));
        const main = el("div", "bkcl-main");
        main.appendChild(el("p", "bkcl-name", b.title));
        main.appendChild(el("p", "bkcl-sub", (b.finishedAt ? b.finishedAt + " 완독" : "완독") + (b.author ? " · " + b.author : "")));
        row.appendChild(main);
        row.appendChild(el("span", "bkcl-right is-done", "완독"));
        listBox.appendChild(row);
      });
    }

    const chSub = $("#bookChallengeSub");
    if (chSub) {
      chSub.textContent = year + "년 " + doneYear + "/" + goal + "권 · 이번 달 " + mDone + "/" + mGoal + "권";
    }
  }

  /* ── JSON 복사 · 불러오기 ──────────────────────────── */
  function bookExportJson() {
    if (!bookEnsure()) return;
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      note: bookStore.note,
      books: bookStore.books,
      logs: bookStore.logs,
      challenge: bookStore.challenge,
    };
    const json = JSON.stringify(payload, null, 2);
    const show = () => window.prompt("복사해서 메모장에 붙여 두세요 (다른 기기에서 [📥 불러오기])", json);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(json)
        .then(() => toast("📋 독서 기록 JSON을 복사했어요"))
        .catch(show);
    } else {
      show();
    }
  }

  function openBookImport() {
    $("#bookImportText").value = "";
    $("#bookImportError").hidden = true;
    openModal("#bookImportModal");
  }

  function runBookImport() {
    const err = $("#bookImportError");
    const raw = $("#bookImportText").value.trim();
    if (!raw) { err.textContent = "붙여넣은 내용이 없어요."; err.hidden = false; return; }
    let obj;
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      err.textContent = "JSON 형식이 아니에요. [📋 JSON 복사]한 내용을 그대로 붙여넣어 주세요.";
      err.hidden = false;
      return;
    }
    if (!obj || !Array.isArray(obj.books)) {
      err.textContent = "books 목록이 없는 JSON이에요. 복사한 내용인지 확인해 주세요.";
      err.hidden = false;
      return;
    }
    err.hidden = true;
    bookStore = bookNormalize(obj);
    bookSave();
    closeAllModals();
    renderBooks();
    toast("불러왔어요 · 책 " + bookStore.books.length + "권 · 독서록 " + bookStore.logs.length + "편");
  }

  /* ── 🧮 연금·세액공제 계산기 ─────────────────────────
     · 입력값은 pickle-daily-pension-calc-v1 에만 저장 (다른 키와 분리)
     · 세액공제: 연금저축 600 / 합산 900 / ISA 만기 전환 10%·최대 300 추가 (총 1,200)
       공제율 16.5%(총급여 5,500·종합소득 4,500 이하) / 13.2%(초과), 지방소득세 포함
     · 연금 갭: 단순 합산 또는 물가·운용 수익률 반영(실질수익률) */
  const CALC_KEY = "pickle-daily-pension-calc-v1";
  const CALC_TAB_VERSION = 2; // v2: 연금·은퇴 탭 통합 + 2대연금 서브탭 기본 활성
  const CALC_DEFAULTS = {
    tab: "twogen",
    tabVersion: CALC_TAB_VERSION,
    incomeType: "salary", income: 5000, pension: 600, irp: 300, isa: 0,
    age: 46, retireAge: 65, life: 90, goal: 300,
    nj: 120, dc: 80, pp: 40, etc: 0,
    gapMode: "simple", infl: 2.5, retRate: 4.0,
  };
  const CALC_INPUT_KEYS = {
    calcIncome: "income", calcPension: "pension", calcIrp: "irp", calcIsa: "isa",
    calcAge: "age", calcRetireAge: "retireAge", calcLife: "life", calcGoal: "goal",
    calcNj: "nj", calcDc: "dc", calcPp: "pp", calcEtc: "etc",
    calcInfl: "infl", calcReturn: "retRate",
  };
  const CALC_INPUT_IDS = {
    income: "calcIncome", pension: "calcPension", irp: "calcIrp", isa: "calcIsa",
    age: "calcAge", retireAge: "calcRetireAge", life: "calcLife", goal: "calcGoal",
    nj: "calcNj", dc: "calcDc", pp: "calcPp", etc: "calcEtc",
    infl: "calcInfl", retRate: "calcReturn",
  };
  const CALC_PANELS = { twogen: "#calcPanelTwoGen", compare: "#calcPanelCompare", credit: "#calcPanelCredit", gap: "#calcPanelGap", rules: "#calcPanelRules" };
  let calcData = null;

  function calcLoad() {
    const saved = readJSON(localStorage, shareKey(CALC_KEY));
    const d = Object.assign({}, CALC_DEFAULTS);
    let savedOk = false;
    if (saved && typeof saved === "object") {
      Object.keys(CALC_DEFAULTS).forEach((k) => {
        if (saved[k] !== undefined && saved[k] !== null) d[k] = saved[k];
      });
      savedOk = true;
    }
    // 기존(연금·세액공제 시절) 저장값은 한 번만 2대연금 서브탭 기본으로 옮긴다
    if (!savedOk || saved.tabVersion !== CALC_TAB_VERSION) {
      d.tab = "twogen";
      d.tabVersion = CALC_TAB_VERSION;
    }
    return d;
  }
  function calcSave() {
    if (calcData) writeJSON(localStorage, shareKey(CALC_KEY), calcData);
  }
  function fmtManwon(v, dec) {
    if (!isFinite(v)) return "—";
    const sign = v < 0 ? "−" : "";
    const a = Math.abs(v);
    if (dec) {
      const r = Math.round(a * 10) / 10;
      return sign + r.toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "만원";
    }
    const n = Math.round(a);
    const eok = Math.floor(n / 10000);
    const man = n % 10000;
    let s = "";
    if (eok > 0) s += eok.toLocaleString("ko-KR") + "억";
    if (man > 0 || eok === 0) s += (eok > 0 ? " " : "") + man.toLocaleString("ko-KR") + "만원";
    return sign + s;
  }
  function fmtMonthly(v) {
    if (!isFinite(v)) return "—";
    const r = v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
    return "약 " + r.toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "만원";
  }
  function calcSetText(sel, text) {
    const n = $(sel);
    if (n) n.textContent = text;
  }

  function calcApplyIncomeType() {
    const isSalary = calcData.incomeType !== "total";
    $$("#calcIncomeType .calc-seg-btn").forEach((b) => {
      const on = b.dataset.incometype === (isSalary ? "salary" : "total");
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const lbl = $("#calcIncomeLabel");
    if (lbl) lbl.innerHTML = (isSalary ? "총급여" : "종합소득금액") + " <small>만원</small>";
    calcSetText(
      "#calcIncomeHint",
      (isSalary ? "총급여 5,500만원 이하 → 16.5% · 초과 → 13.2%" : "종합소득금액 4,500만원 이하 → 16.5% · 초과 → 13.2%") + " (지방소득세 포함)"
    );
  }

  function calcApplyGapMode() {
    const isReal = calcData.gapMode === "real";
    $$("#calcGapMode .calc-seg-btn").forEach((b) => {
      const on = b.dataset.gapmode === (isReal ? "real" : "simple");
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const iw = $("#calcInflWrap");
    const rw = $("#calcReturnWrap");
    if (iw) iw.hidden = !isReal;
    if (rw) rw.hidden = !isReal;
  }

  function calcApplyForm() {
    Object.keys(CALC_INPUT_IDS).forEach((k) => {
      const n = $(`#${CALC_INPUT_IDS[k]}`);
      if (n) n.value = calcData[k];
    });
    calcApplyIncomeType();
    calcApplyGapMode();
  }

  function calcSetTab(tab) {
    if (!CALC_PANELS[tab]) tab = "twogen";
    calcData.tab = tab;
    $$("#calcSubNav .calc-sub-btn").forEach((b) => {
      const on = b.dataset.calctab === tab;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    Object.keys(CALC_PANELS).forEach((k) => {
      const n = $(CALC_PANELS[k]);
      if (n) n.hidden = k !== tab;
    });
    const rep = $("#twoGenReport");
    if (rep) rep.hidden = tab !== "twogen";
    const cmpRep = $("#compareReport");
    if (cmpRep) cmpRep.hidden = tab !== "compare";
    const cmpRepSimple = $("#compareReportSimple");
    if (cmpRepSimple) cmpRepSimple.hidden = tab !== "compare";
    if (tab === "twogen" && window.TwoGen) window.TwoGen.render();
    if (tab === "compare" && window.CmpVsIta) window.CmpVsIta.render();
    if (state.view === "calc") syncNav("calc"); // 상단 2대연금 · 2대 vs 카드납 월적립 · 연금 갭 활성 표시 동기화
  }

  function calcRenderCredit() {
    const d = calcData;
    const isSalary = d.incomeType !== "total";
    const threshold = isSalary ? 5500 : 4500;
    const income = Math.max(0, Number(d.income) || 0);
    const rate = income > threshold ? 0.132 : 0.165;
    const pct = (rate * 100).toFixed(1);
    const pensionIn = Math.max(0, Number(d.pension) || 0);
    const irpIn = Math.max(0, Number(d.irp) || 0);
    const isaIn = Math.max(0, Number(d.isa) || 0);

    const pensionOk = Math.min(pensionIn, 600);
    const irpOk = Math.min(Math.max(0, 900 - pensionOk), irpIn);
    const sumOk = pensionOk + irpOk;
    const isaExtra = Math.min(isaIn * 0.1, 300);
    const base = sumOk + isaExtra;
    const refundMan = base * rate; // 만원
    const refundWon = Math.round(base * 10000 * rate);

    const leftPension = Math.max(0, 600 - pensionOk);
    const leftSum = Math.max(0, 900 - sumOk);
    const leftIsa = Math.max(0, 300 - isaExtra);
    const extraRefund = leftSum * rate;
    const extraIsaRefund = leftIsa * rate;

    calcSetText("#calcCreditRefund", fmtManwon(refundMan, true));
    calcSetText("#calcCreditRefundSub", "공제대상 " + fmtManwon(base) + " × " + pct + "% = " + refundWon.toLocaleString("ko-KR") + "원");

    calcSetText("#calcCreditBase", fmtManwon(base));
    calcSetText("#calcCreditBaseSub", "연금저축 " + fmtNum(pensionOk) + "만 + IRP " + fmtNum(irpOk) + "만 + ISA 추가 " + fmtNum(isaExtra) + "만원");

    calcSetText("#calcCreditRate", pct + "%");
    if (income > 0) {
      calcSetText("#calcCreditRateSub", (isSalary ? "총급여 " : "종합소득 " ) + fmtNum(income) + "만원 " + (income > threshold ? "초과" : "이하"));
    } else {
      calcSetText("#calcCreditRateSub", "소득 입력 전 · 기본 16.5%로 계산");
    }

    calcSetText("#calcCreditLeft", "합산 " + fmtNum(leftSum) + "만원");
    calcSetText("#calcCreditLeftSub", "연금저축 " + fmtNum(leftPension) + "만 · ISA 추가 " + fmtNum(leftIsa) + "만원");

    calcSetText("#calcCreditExtra", (extraRefund > 0 ? "+" : "") + fmtManwon(extraRefund, true));
    const extraParts = [leftSum > 0 ? "남은 합산 한도 " + fmtNum(leftSum) + "만 × " + pct + "%" : "합산 한도 소진"];
    extraParts.push(leftIsa > 0 ? "ISA 전환 시 최대 +" + fmtManwon(extraIsaRefund, true) : "ISA 추가 한도 소진");
    calcSetText("#calcCreditExtraSub", extraParts.join(" · "));

    const barPension = $("#calcBarPension");
    if (barPension) barPension.style.width = Math.min(100, (pensionOk / 600) * 100).toFixed(1) + "%";
    calcSetText("#calcBarPensionVal", fmtNum(pensionOk) + " / 600만원");
    const barSum = $("#calcBarSum");
    if (barSum) barSum.style.width = Math.min(100, (sumOk / 900) * 100).toFixed(1) + "%";
    calcSetText("#calcBarSumVal", fmtNum(sumOk) + " / 900만원");
    const barIsa = $("#calcBarIsa");
    if (barIsa) barIsa.style.width = Math.min(100, (isaExtra / 300) * 100).toFixed(1) + "%";
    calcSetText("#calcBarIsaVal", fmtNum(isaExtra) + " / 300만원" + (isaIn > 0 ? " (전환 " + fmtNum(isaIn) + "만원)" : ""));

    const notes = [];
    const excess = Math.max(0, pensionIn + irpIn - sumOk);
    if (excess > 0) notes.push("한도 초과로 공제대상에서 빠진 금액: " + fmtNum(excess) + "만원");
    if (isaIn > 0) {
      notes.push("ISA 만기 후 60일 이내 연금저축·IRP로 전환해야 추가 공제 대상이에요");
      if (isaIn > 3000) notes.push("ISA 전환액이 3,000만원을 넘어 추가 공제대상은 300만원 상한을 적용했어요");
    } else {
      notes.push("ISA 만기 전환액은 연금저축·IRP 납입액과 별도로 추가 한도(전환액의 10%, 최대 300만원)에만 반영돼요. 전환금액을 납입액에 함께 적었다면 ISA 칸은 비워 두세요.");
    }
    calcSetText("#calcCreditNote", notes.join(" / "));
  }

  function calcRenderStack(selStack, selLegend, segs, scale) {
    const stack = $(selStack);
    const legend = $(selLegend);
    if (!stack || !legend) return;
    stack.innerHTML = "";
    legend.innerHTML = "";
    if (!segs.length || !(scale > 0)) {
      legend.appendChild(el("p", "calc-empty-msg", "목표 월생활비와 예상 월수령액을 입력하면 막대로 보여 드려요."));
      return;
    }
    segs.forEach((s) => {
      const w = Math.max(0, Math.min(100, (s.v / scale) * 100));
      const bar = el("span", s.cls);
      bar.style.width = w.toFixed(2) + "%";
      bar.title = s.name + " " + fmtManwon(s.v);
      stack.appendChild(bar);
      const item = el("span");
      item.appendChild(el("i", s.cls));
      item.appendChild(document.createTextNode(s.name + " "));
      item.appendChild(el("b", null, fmtManwon(s.v)));
      legend.appendChild(item);
    });
  }

  function calcRenderGap() {
    const d = calcData;
    const age = Math.max(0, Number(d.age) || 0);
    const retireAge = Math.max(0, Number(d.retireAge) || 0);
    const life = Math.max(0, Number(d.life) || 0);
    const goal = Math.max(0, Number(d.goal) || 0);
    const src = [
      { name: "국민연금", cls: "calc-seg-nj", v: Math.max(0, Number(d.nj) || 0) },
      { name: "퇴직연금", cls: "calc-seg-dc", v: Math.max(0, Number(d.dc) || 0) },
      { name: "개인연금", cls: "calc-seg-pp", v: Math.max(0, Number(d.pp) || 0) },
      { name: "해외·기타", cls: "calc-seg-etc", v: Math.max(0, Number(d.etc) || 0) },
    ];
    const incomeSum = src.reduce((a, s) => a + s.v, 0);
    const shortfall = Math.max(0, goal - incomeSum);
    const surplus = Math.max(0, incomeSum - goal);
    const yearsToRetire = Math.max(0, retireAge - age);
    const retireYears = Math.max(0, life - retireAge);
    const monthsToRetire = Math.round(yearsToRetire * 12);
    const simpleTotal = shortfall * 12 * retireYears;

    const isReal = d.gapMode === "real";
    const g = Math.max(0, Number(d.infl) || 0) / 100;
    const r = Math.max(0, Number(d.retRate) || 0) / 100;
    let needTotal = simpleTotal;
    let monthly = 0;
    let assetK = "필요 총자산 (단순 합산)";
    let assetSub = "";
    let monthlySub = "";
    let assume = "";

    if (isReal) {
      const rr = (1 + r) / (1 + g) - 1;
      const factor = Math.abs(rr) < 1e-9 ? retireYears : (1 - Math.pow(1 + rr, -retireYears)) / rr;
      const needReal = shortfall * 12 * factor;
      const nominal = shortfall * 12 * Math.pow(1 + g, yearsToRetire) * factor;
      needTotal = nominal;
      let monthlyReal = 0;
      if (monthsToRetire > 0 && nominal > 0) {
        const i = Math.pow(1 + r, 1 / 12) - 1;
        monthly = i === 0 ? nominal / monthsToRetire : (nominal * i) / (Math.pow(1 + i, monthsToRetire) - 1);
        monthlyReal = monthly / Math.pow(1 + g, yearsToRetire);
      }
      assetK = "필요 총자산 (물가·수익 반영)";
      assetSub = retireYears > 0
        ? "은퇴 시점 명목 · 오늘 물가 기준 " + fmtManwon(needReal)
        : "기대수명이 은퇴나이보다 짧아요";
      monthlySub = monthsToRetire > 0
        ? "은퇴까지 " + yearsToRetire + "년 · 현재 가치 월 " + fmtNum(Math.round(monthlyReal)) + "만원"
        : "이미 은퇴 나이예요";
      const firstYear = shortfall * Math.pow(1 + g, yearsToRetire);
      assume = "가정: 물가상승 연 " + (g * 100).toFixed(1) + "%, 운용수익 연 " + (r * 100).toFixed(1) +
        "% → 실질수익 연 " + (rr * 100).toFixed(2) + "%. 은퇴 첫해 생활비는 물가만큼 올라 월 " + fmtNum(Math.round(firstYear)) +
        "만원이 되고 매년 " + (g * 100).toFixed(1) + "%씩 오르며, 적립금과 은퇴자금은 연 " + (r * 100).toFixed(1) +
        "%씩 불어난다고 단순 계산했어요. 세금·건강보험료·의료비·수령액 변동은 반영하지 않았어요.";
    } else {
      monthly = monthsToRetire > 0 ? simpleTotal / monthsToRetire : 0;
      assetSub = retireYears > 0
        ? "월 부족 " + fmtManwon(shortfall) + " × 12개월 × " + retireYears + "년"
        : "기대수명이 은퇴나이보다 짧아요";
      monthlySub = monthsToRetire > 0
        ? "은퇴까지 " + yearsToRetire + "년(" + monthsToRetire + "개월) 동안 나눠 적립 · 수익 0% 가정"
        : "이미 은퇴 나이예요";
      assume = "가정: 물가상승·운용수익 0%. 은퇴 후 매월 부족액이 그대로 유지된다고 보고 (기대수명 " + life + "세 − 은퇴 " +
        retireAge + "세 = " + retireYears + "년) × 12개월을 단순 합산했어요. 세금·건강보험료·의료비는 반영하지 않았어요.";
    }

    calcSetText("#calcGapShortfall", fmtManwon(shortfall));
    if (shortfall > 0) {
      calcSetText("#calcGapShortfallSub", "목표 월생활비 " + fmtNum(goal) + "만원 − 예상 월수령액 " + fmtNum(incomeSum) + "만원");
    } else if (surplus > 0) {
      calcSetText("#calcGapShortfallSub", "예상 월수령액이 목표 월생활비보다 " + fmtManwon(surplus) + " 많아요");
    } else {
      calcSetText("#calcGapShortfallSub", "목표 월생활비와 예상 월수령액을 입력하세요");
    }

    calcSetText("#calcGapAssetK", assetK);
    calcSetText("#calcGapAsset", fmtManwon(needTotal));
    calcSetText("#calcGapAssetSub", assetSub);
    calcSetText("#calcGapMonthly", monthsToRetire > 0 && monthly > 0 ? fmtMonthly(monthly) : (monthsToRetire > 0 ? "0만원" : "—"));
    calcSetText("#calcGapMonthlySub", monthlySub);
    calcSetText("#calcGapYears", yearsToRetire + "년");
    calcSetText("#calcGapYearsSub", "은퇴 후 생활 " + retireYears + "년 · " + retireAge + "세 → " + life + "세");
    calcSetText("#calcGapIncome", fmtManwon(incomeSum));
    calcSetText("#calcGapIncomeSub", "국민 " + fmtNum(src[0].v) + " · 퇴직 " + fmtNum(src[1].v) + " · 개인 " + fmtNum(src[2].v) + " · 해외·기타 " + fmtNum(src[3].v) + "만원 (월)");

    const assumeEl = $("#calcGapAssume");
    if (assumeEl) assumeEl.textContent = assume;

    const flowSegs = src.filter((s) => s.v > 0).map((s) => ({ cls: s.cls, name: s.name, v: s.v }));
    if (shortfall > 0) flowSegs.push({ cls: "calc-seg-gap", name: "부족액", v: shortfall });
    calcRenderStack("#calcGapStackFlow", "#calcGapLegendFlow", flowSegs, Math.max(goal, incomeSum, 1));

    const assetSegs = src.filter((s) => s.v > 0 && retireYears > 0).map((s) => ({ cls: s.cls, name: s.name, v: s.v * 12 * retireYears }));
    if (shortfall > 0 && retireYears > 0) assetSegs.push({ cls: "calc-seg-gap", name: "준비 필요", v: simpleTotal });
    calcRenderStack("#calcGapStackAsset", "#calcGapLegendAsset", assetSegs, Math.max(goal * 12 * retireYears, 1));
  }

  function calcRender() {
    if (!calcData) return;
    calcRenderCredit();
    calcRenderGap();
    if (window.TwoGen) window.TwoGen.render();
    if (window.CmpVsIta) window.CmpVsIta.render();
  }

  function calcInit() {
    const box = $("#viewCalc");
    if (!box) return;
    calcData = calcLoad();
    calcApplyForm();
    if (window.TwoGen) window.TwoGen.init();
    if (window.CmpVsIta) window.CmpVsIta.init();
    calcSetTab(calcData.tab || "twogen");
    calcRender();

    box.addEventListener("input", (e) => {
      const key = CALC_INPUT_KEYS[e.target.id];
      if (!key) return;
      const raw = e.target.value;
      calcData[key] = raw === "" ? 0 : Math.max(0, Number(raw) || 0);
      calcSave();
      calcRender();
    });
    box.addEventListener("click", (e) => {
      const tabBtn = e.target.closest("[data-calctab]");
      if (tabBtn) { calcSetTab(tabBtn.dataset.calctab); calcSave(); return; }
      const typeBtn = e.target.closest("[data-incometype]");
      if (typeBtn) { calcData.incomeType = typeBtn.dataset.incometype; calcApplyIncomeType(); calcSave(); calcRender(); return; }
      const modeBtn = e.target.closest("[data-gapmode]");
      if (modeBtn) { calcData.gapMode = modeBtn.dataset.gapmode; calcApplyGapMode(); calcSave(); calcRender(); return; }
      const presetBtn = e.target.closest("[data-credit-preset]");
      if (presetBtn) {
        const p = presetBtn.dataset.creditPreset;
        if (p === "600") { calcData.pension = 600; calcData.irp = 0; calcData.isa = 0; }
        else if (p === "900") { calcData.pension = 600; calcData.irp = 300; calcData.isa = 0; }
        else if (p === "1200") { calcData.pension = 600; calcData.irp = 300; calcData.isa = 3000; }
        calcApplyForm(); calcSave(); calcRender();
      }
    });
  }

  /* =========================================================
     ✅ 모바일 모니터링 (완전판매 모니터링 사전 안내 가이드)
     · 상담 전 고객과 함께 훑어보는 카드형 가이드
     · 보험사가 늘어나면 MONITOR_SOURCES 배열에 company 필드와 함께
       항목을 추가하면 된다 (화면은 첫 번째 보험사 데이터를 렌더링).
     · 고객 실명·대리점명 등 개인정보는 적지 않는다(익명 처리).
     ========================================================= */
  const MONITOR_KEY = "pickle-daily-monitoring-v1";

  const MONITOR_SOURCES = [
    {
      company: "KB손해보험",
      title: "KB손해보험 완전판매 모니터링",
      updated: "2026-12-22",
      notice:
        "고객님의 계약관리 담당자는 ○○대리점입니다. 완전판매 모니터링은 고객님께 상품의 중요 사항이 정확하게 설명되었는지를 회사가 확인하는 제도입니다. 답변하신 내용은 향후 민원 발생 시 중요한 근거자료로 활용되오니 정확한 답변 부탁드립니다.",
      top: [
        { q: "중도해지 원금보장?", a: "중도해지시, 원금보장 안됨", note: "일부 상품 해지환급금 발생" },
        { q: "만기 원금보장?", a: "만기시 환급금 없음", note: "순수보장형 기준, 상품별 상이" },
        { q: "기존 / 6개월 내 소멸 계약 & 비교설명", a: "기존 계약 유무 + 비교설명 들었음", note: "세트 문항 주의!" },
        { q: "실손 자기부담률 (4세대)", a: "급여 20% / 중증비급여 30%", note: "세대별·상품별 확인" },
        { q: "갱신형 보험료 변동", a: "인상 또는 인하 될 수 있음", note: "'동일' 오답 주의!" },
        { q: "성형·비만·임신·한방 비급여", a: "보장받을 수 없음", note: "" },
        { q: "실손 중복가입 보상", a: "중복 불가, 실제 손해액 한도 비례보상", note: "" },
      ],
      sections: [
        {
          key: "basic",
          title: "① 기본문항",
          sub: "안내 확인 + 3문항",
          confirm: {
            title: "안내문구 확인",
            prompt: "완전판매 모니터링 안내문 확인 — 계약관리 담당자 ○○대리점",
            answer: "확인함",
            tip: "안내문 아래 [확인]을 눌러야 다음 문항으로 넘어가요.",
          },
          questions: [
            {
              id: "b1",
              no: 1,
              title: "우편물 수령지 확인",
              prompt: "고객님의 우편물 수령지는 오류 없이 맞는지 확인하셨습니까?",
              ok: ["예"],
              neutral: ["아니오"],
              tip: "주소가 바뀌었거나 틀렸으면 '아니오'를 고른 뒤 새 주소를 입력해요. 주소 변경 건은 재모니터링 대상에서 제외돼요.",
            },
            {
              id: "b2",
              no: 2,
              title: "설계사·대리점 등록증 제시 확인",
              prompt: "모집질서 문란행위를 확인할 수 있는 설계사·대리점 등록증을 고객님께 제시하도록 되어 있는데, 확인하셨나요?",
              ok: ["예"],
              neutral: ["아니오"],
              tip: "설계사·대리점 등록증을 직접 봤는지 확인해요.",
            },
            {
              id: "b3",
              no: 3,
              title: "보험사 명칭·업무내용·금지행위 등 고지의무 설명",
              prompt: "모집인은 보험회사의 명칭, 업무내용, 금지행위 등 고지하여야 할 의무를 알고 있으며, 해당 내용을 설명 들으셨나요?",
              ok: ["예"],
              neutral: ["아니오"],
              tip: "보험회사 명칭·업무내용·금지행위 등 고지의무를 설명 들었는지 확인해요.",
            },
          ],
        },
        {
          key: "sign",
          title: "② 자필서명",
          sub: "1문항",
          questions: [
            {
              id: "s1",
              no: 1,
              title: "계약자·피보험자 직접 서명",
              prompt: "청약서와 상품설명서에 계약자 ○○○, 피보험자 ○○○(법정대리인)께서 직접 서명하셨나요?",
              ok: ["예, 직접 서명하였습니다."],
              wrong: ["아니오, 직접 서명하지 않았습니다."],
              tip: "계약자·피보험자(법정대리인) 본인이 직접 서명해야 해요. 대리 서명·누락은 품질보증해지 사유예요.",
            },
          ],
        },
        {
          key: "product",
          title: "③ 상품설명",
          sub: "12문항 · 오답 주의",
          questions: [
            {
              id: "p1",
              no: 1,
              title: "금융소비자보호법 중요사항 설명",
              prompt: "설계사는 금융상품에 관한 중요사항을 설명하여야 하며, 관련 설명서를 제공하고 소비자가 설명 내용을 이해하였는지 확인하여야 합니다. 약관의 중요한 내용을 충분히 설명 들으셨나요?",
              ok: ["예, 설명 들었습니다."],
              wrong: ["아니오, 설명 듣지 못했습니다."],
              tip: "금소법상 설명의무 — 중요사항을 충분히 설명 들었음을 확인해요.",
            },
            {
              id: "p2",
              no: 2,
              hot: true,
              title: "중도해지 시 원금보장 여부",
              prompt: "중도해지 시 원금보장이 된다고 들으셨나요? 아니면 보증금·계약체결비용·관리비용·위험보험료·해지환급금 등을 안내받아 설명 들으셨나요?",
              ok: ["중도해지시, 원금보장 안된다고 설명들었습니다."],
              okNote: "일부 상품은 해지환급금이 발생하지만 '원금보장'이 아니에요.",
              wrong: ["원금보장이 된다고 설명 들었습니다.", "설명 듣지 못했습니다."],
              tip: "중도해지하면 원금이 보장되지 않아요. 해지환급금은 상품별 약관을 확인하세요.",
            },
            {
              id: "p3",
              no: 3,
              hot: true,
              title: "만기 시 원금보장 여부",
              prompt: "만기 시 내신 원금이 보장된다고 들으셨나요? 아니면 돌려받는 환급금이 없다고 들으셨나요?",
              ok: ["만기시 환급금 없음"],
              okNote: "순수보장형 기준 · 상품별 확인",
              wrong: ["원금보장이 된다고 설명 들었습니다.", "설명 듣지 못했습니다."],
              tip: "순수보장형은 만기 환급금이 없어요. 환급금이 있는 상품이면 약관의 환급금을 확인하세요.",
            },
            {
              id: "p4",
              no: 4,
              hot: true,
              title: "기존 유지중·6개월 내 소멸 계약 유무",
              prompt: "이번 신규계약을 가입할 때 기존에 유지 중이거나 6개월 이내에 소멸된 보험계약이 있으십니까?",
              ok: ["예"],
              neutral: ["아니오"],
              okNote: "해당 시 '예' · 없으면 '아니오' — 바로 다음 비교설명 문항(p5)과 연동",
              setWith: "p5",
              tip: "세트 문항! 기존 계약이 있으면 '예'를 고르고, 이어지는 비교설명 문항(p5)도 '예, 설명 들었습니다.'로 답해야 해요.",
            },
            {
              id: "p5",
              no: 5,
              title: "기존계약·신규계약 비교 설명",
              prompt: "기존계약과 이번 신규계약의 중요사항에 대해 비교 설명을 들으셨나요?",
              ok: ["예, 설명 들었습니다."],
              wrong: ["아니오, 설명 듣지 못했습니다."],
              setWith: "p4",
              tip: "p4에서 '예'라면 비교설명도 들었는지 반드시 확인해요 — p4와 세트 문항이에요.",
            },
            {
              id: "p6",
              no: 6,
              title: "계약 전 알릴의무 직접 작성",
              prompt: "고객님의 과거병력이나 건강상태 등 보험회사에 알려야 하는 계약 전 알릴의무 사항을 고객님께서 직접 작성하셨습니까?",
              ok: ["예"],
              neutral: ["아니오"],
              tip: "설계사가 대신 적은 게 아니라 고객 본인이 직접 작성·확인했는지 봐요.",
            },
            {
              id: "p7",
              no: 7,
              title: "설계사에게만 알리고 미기재 시 불이익 안내",
              prompt: "계약 전 알릴의무 사항을 설계사 등에게만 알리고 청약서에는 기재하지 않거나, 청약서에 사실과 다르게 기재한 경우 보험계약이 해지되거나 보험금 지급이 제한될 수 있다는 내용을 충분히 확인하고 작성하셨나요?",
              ok: ["예"],
              neutral: ["아니오"],
              tip: "설계사에게만 말하고 청약서에 빠뜨리면 해지·보험금 지급 제한 사유가 될 수 있어요.",
            },
            {
              id: "p8",
              no: 8,
              title: "보험금 청구권 소멸시효 3년",
              prompt: "보험금 청구권 소멸시효는 3년으로, 그 기간을 경과하면 청구권이 제한된다는 설명을 들으셨나요?",
              ok: ["예"],
              neutral: ["아니오"],
              tip: "보험금 청구권 소멸시효는 3년이에요.",
            },
            {
              id: "p9",
              no: 9,
              hot: true,
              tags: ["silson"],
              title: "실손 자기부담률 (급여·중증비급여)",
              prompt: "가입하신 실손의료비는 급여와 중증비급여의 자기부담률이 다르며, 각각 몇 %인지 알고 계십니까?",
              ok: ["급여 20% 중증비급여 30%"],
              okNote: "4세대 실손 기준, 타 세대는 별도 확인",
              wrong: ["급여 10% 중증비급여 20%", "급여 10%", "아예 모름"],
              tip: "4세대 실손은 급여 20%, 중증비급여 30%예요. 1~3세대는 자기부담률이 다르니 가입 상품 기준으로 확인하세요.",
            },
            {
              id: "p10",
              no: 10,
              hot: true,
              tags: ["silson"],
              title: "갱신형 특약 보험료 변동",
              prompt: "갱신형 특약(최초심사형·회복형/재심사형, 3년 후 갱신형 등)의 보험료는 갱신 시점에 변경될 수 있다고 설명 들으셨나요?",
              ok: ["인상 또는 인하 될 수 있다고 설명 들었습니다."],
              wrong: ["동일하다고 설명 들었습니다.", "설명 듣지 못했습니다."],
              tip: "'보험료 동일'은 오답! 갱신 시점에 인상 또는 인하될 수 있어요.",
            },
            {
              id: "p11",
              no: 11,
              hot: true,
              tags: ["silson"],
              title: "성형·비만·임신·한방 비급여 보장",
              prompt: "성형수술, 치료목적이 아닌 의료비나 비만·임신 관련 의료비, 한방 비급여 의료비도 보상받을 수 있다고 설명 들으셨나요?",
              ok: ["보장받을 수 없다고 설명 들었습니다."],
              wrong: ["보장받을 수 있다고 설명 들었습니다.", "설명 듣지 못했습니다."],
              tip: "치료목적 외(성형·교정·비만·임신·한방 비급여)는 보장 대상이 아니에요.",
            },
            {
              id: "p12",
              no: 12,
              hot: true,
              tags: ["silson"],
              title: "실손 중복가입 시 보상",
              prompt: "실손의료비는 실제 발생한 손해를 보장합니다. 중복 가입 시 보험금을 중복으로 받을 수 있는지, 아니면 실제 손해액을 한도로 비례보상되는지 설명 들으셨나요?",
              ok: ["중복으로 받을 수 없고, 실제 손해액을 한도로 비례보상된다고 설명 들었습니다."],
              wrong: ["중복으로 보험금을 받을 수 있다고 설명 들었습니다.", "설명 듣지 못했습니다."],
              tip: "여러 실손에 가입해도 실제 손해액 한도 내 비례보상 — 중복 보상은 안 돼요.",
            },
          ],
        },
        {
          key: "docs",
          title: "④ 서류전달",
          sub: "1문항 · 3세부",
          questions: [
            {
              id: "d1",
              no: 1,
              title: "상품설명서·약관·계약자보관용 청약서",
              prompt: "상품설명서와 약관, 계약자보관용 청약서를 모바일 또는 서류로 받으셨나요?",
              docs: ["상품설명서", "약관", "계약자보관용 청약서"],
              ok: ["받음"],
              wrong: ["못 받음"],
              tip: "세 서류 모두 받았는지 하나씩 확인해요. 모바일 수령도 '받음'이에요.",
            },
          ],
        },
      ],
      tips: [
        { icon: "📮", title: "우편물 수령지 주소", text: "주소가 바뀌었거나 틀렸으면 '아니오'를 선택한 뒤 새 주소를 입력하세요. 주소 변경 건은 재모니터링 대상에서 제외돼요." },
        { icon: "🔁", title: "불완전판매 항목은 재모니터링", text: "불완전판매에 해당하는 항목을 고르면 보완 절차를 거친 뒤 모니터링 상담원이 다시 안내해요." },
        { icon: "🛡", title: "품질보증해지 3대 기본원칙", text: "청약서류 미교부, 자필서명 누락, 중요내용 미설명에 해당하면 청약일로부터 3개월 내 청약 취소를 요청할 수 있어요." },
        { icon: "📄", title: "서류는 모바일 수령도 인정", text: "상품설명서·약관·계약자보관용 청약서를 모바일로 받았어도 '받음'이에요. 세 가지 모두 받았는지 확인하세요." },
        { icon: "🗣", title: "답변 기준", text: "실제로 설명 들으신 내용과 가입한 상품 조건에 맞게 답변해야 해요. 헷갈리면 추측하지 말고 약관·증권을 확인하세요." },
      ],
      checks: [
        { id: "c1", text: "우편물 수령지 주소가 맞는지 확인했다 (바뀌었으면 새 주소 입력)" },
        { id: "c2", text: "설계사·대리점 등록증과 고지의무 설명을 확인했다" },
        { id: "c3", text: "계약자·피보험자(법정대리인)가 직접 서명했다" },
        { id: "c4", text: "기존 계약(6개월 내 소멸 포함) 유무와 비교설명을 확인했다" },
        { id: "c5", text: "중도해지 시 원금보장이 안 된다는 점을 확인했다" },
        { id: "c6", text: "만기 환급금(순수보장형 기준 없음)을 확인했다" },
        { id: "c7", text: "계약 전 알릴의무를 고객이 직접 작성했다" },
        { id: "c8", text: "실손 자기부담률(4세대 급여 20%·중증비급여 30%)을 확인했다" },
        { id: "c9", text: "갱신형 보험료는 인상·인하될 수 있음을 확인했다" },
        { id: "c10", text: "성형·비만·임신·한방 비급여는 보장되지 않음을 확인했다" },
        { id: "c11", text: "실손 중복가입은 실제 손해액 한도 비례보상임을 확인했다" },
        { id: "c12", text: "상품설명서·약관·계약자보관용 청약서를 모두 받았다" },
      ],
    },
  ];

  function monSrc() {
    return MONITOR_SOURCES[0];
  }
  function monNorm(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").trim();
  }
  function monLoadChecked() {
    const saved = readJSON(localStorage, shareKey(MONITOR_KEY));
    return saved && typeof saved === "object" && saved.checked && typeof saved.checked === "object" ? saved.checked : {};
  }
  function monSaveChecked() {
    writeJSON(localStorage, shareKey(MONITOR_KEY), { checked: monState.checked });
  }
  function monAllQuestions() {
    const out = [];
    monSrc().sections.forEach((sec) => sec.questions.forEach((q) => out.push({ sec: sec, q: q })));
    return out;
  }
  function monCounts() {
    const all = monAllQuestions();
    return {
      all: all.length,
      hot: all.filter((x) => x.q.hot).length,
      silson: all.filter((x) => x.q.tags && x.q.tags.indexOf("silson") !== -1).length,
      basic: all.filter((x) => ["basic", "sign", "docs"].indexOf(x.sec.key) !== -1).length,
    };
  }

  const MON_FILTER_LABEL = { all: "전체", hot: "🔥 많이 틀리는 항목만", silson: "실손", basic: "기본·서명·서류" };

  function monConfirmMatches(sec, query) {
    if (!sec.confirm) return false;
    if (!query) return true;
    const c = sec.confirm;
    return monNorm([c.title, c.prompt, c.answer].join(" ")).indexOf(query) !== -1;
  }
  function monQuestionMatches(sec, q, filter, query) {
    if (filter === "hot" && !q.hot) return false;
    if (filter === "silson" && !(q.tags && q.tags.indexOf("silson") !== -1)) return false;
    if (filter === "basic" && ["basic", "sign", "docs"].indexOf(sec.key) === -1) return false;
    if (!query) return true;
    const hay = monNorm(
      [sec.title, q.title, q.prompt, q.tip, q.okNote]
        .concat(q.ok || [], q.neutral || [], q.wrong || [], q.docs || [])
        .join(" ")
    );
    return hay.indexOf(query) !== -1;
  }

  function monRenderConfirm(sec) {
    const c = sec.confirm;
    const row = el("div", "mon-q mon-q--confirm");
    const top = el("div", "mon-q-top");
    top.appendChild(el("span", "mon-q-no mon-q-no--confirm", "안내"));
    top.appendChild(el("span", "mon-q-title", c.title));
    row.appendChild(top);
    row.appendChild(el("p", "mon-q-prompt", c.prompt));
    const ans = el("div", "mon-answers");
    ans.appendChild(el("span", "mon-pill mon-pill--ok", "✓ " + c.answer));
    row.appendChild(ans);
    if (c.tip) row.appendChild(el("p", "mon-q-tip", "💡 " + c.tip));
    return row;
  }

  function monRenderQuestion(sec, q) {
    const card = el("div", "mon-q");
    card.dataset.monq = q.id;
    const top = el("div", "mon-q-top");
    if (q.no != null) top.appendChild(el("span", "mon-q-no", "Q" + q.no));
    top.appendChild(el("span", "mon-q-title", q.title));
    if (q.hot) top.appendChild(el("span", "mon-badge mon-badge--hot", "🔥 많이 틀림"));
    if (q.setWith) top.appendChild(el("span", "mon-badge mon-badge--set", "🔗 세트 문항"));
    if (q.tags && q.tags.indexOf("silson") !== -1) top.appendChild(el("span", "mon-badge mon-badge--silson", "실손"));
    card.appendChild(top);
    if (q.prompt) card.appendChild(el("p", "mon-q-prompt", q.prompt));

    if (q.docs) {
      const docs = el("div", "mon-docs");
      q.docs.forEach((name) => {
        const row = el("div", "mon-doc-row");
        row.appendChild(el("span", "mon-doc-name", name));
        const pills = el("div", "mon-doc-pills");
        (q.ok || []).forEach((t) => pills.appendChild(el("span", "mon-pill mon-pill--ok", "✓ " + t)));
        (q.wrong || []).forEach((t) => pills.appendChild(el("span", "mon-pill mon-pill--wrong", "✕ " + t)));
        row.appendChild(pills);
        docs.appendChild(row);
      });
      card.appendChild(docs);
    } else {
      const ans = el("div", "mon-answers");
      (q.ok || []).forEach((t) => ans.appendChild(el("span", "mon-pill mon-pill--ok", "✓ " + t)));
      (q.neutral || []).forEach((t) => ans.appendChild(el("span", "mon-pill mon-pill--neutral", t)));
      (q.wrong || []).forEach((t) => ans.appendChild(el("span", "mon-pill mon-pill--wrong", "✕ " + t)));
      card.appendChild(ans);
    }
    if (q.okNote) card.appendChild(el("p", "mon-pill-note", "※ " + q.okNote));
    if (q.tip) card.appendChild(el("p", "mon-q-tip", "💡 " + q.tip));
    return card;
  }

  function monRenderGuide() {
    const wrap = $("#monGuide");
    if (!wrap) return;
    const src = monSrc();
    const f = monState.filter;
    const query = monNorm(monState.q);
    wrap.innerHTML = "";
    let shown = 0;

    src.sections.forEach((sec) => {
      const qs = sec.questions.filter((q) => monQuestionMatches(sec, q, f, query));
      const showConfirm = !!sec.confirm && (f === "all" || f === "basic") && monConfirmMatches(sec, query);
      if (qs.length === 0 && !showConfirm) return;

      const card = el("article", "mon-sec");
      const head = el("div", "mon-sec-head");
      head.appendChild(el("h3", null, sec.title));
      head.appendChild(el("span", "mon-sec-sub", sec.sub));
      card.appendChild(head);
      if (showConfirm) card.appendChild(monRenderConfirm(sec));
      qs.forEach((q) => {
        card.appendChild(monRenderQuestion(sec, q));
        shown++;
      });
      wrap.appendChild(card);
    });

    if (shown === 0) {
      wrap.appendChild(el("div", "mon-empty", "검색 결과가 없어요. 다른 키워드로 찾아보세요. (예: 원금 · 실손 · 중복 · 성형 · 갱신 · 서류 · 알릴의무)"));
    }

    const sub = $("#monGuideSub");
    if (sub) sub.textContent = monCounts().all + "문항 · " + src.company;
    const note = $("#monResultNote");
    if (note) {
      if (f === "all" && !query) note.textContent = "전체 " + monCounts().all + "문항 · 검색어를 입력하면 바로 걸러져요";
      else {
        let s = shown + "문항 표시 · " + MON_FILTER_LABEL[f];
        if (query) s += " · '" + monState.q.trim() + "' 검색";
        note.textContent = s;
      }
    }
  }

  function monRenderTop() {
    const box = $("#monTopList");
    if (!box) return;
    box.innerHTML = "";
    monSrc().top.forEach((t, i) => {
      const card = el("div", "mon-top-card");
      card.appendChild(el("span", "mon-top-no", String(i + 1)));
      const body = el("div", "mon-top-body");
      body.appendChild(el("p", "mon-top-q", t.q));
      body.appendChild(el("span", "mon-top-a", t.a));
      if (t.note) body.appendChild(el("p", "mon-top-note", t.note));
      card.appendChild(body);
      box.appendChild(card);
    });
  }

  function monRenderTips() {
    const box = $("#monTips");
    if (!box) return;
    box.innerHTML = "";
    monSrc().tips.forEach((t) => {
      const card = el("article", "mon-tip");
      card.appendChild(el("h3", null, (t.icon ? t.icon + " " : "") + t.title));
      card.appendChild(el("p", null, t.text));
      box.appendChild(card);
    });
  }

  function monUpdateCounts() {
    const c = monCounts();
    const set = (sel, v) => { const n = $(sel); if (n) n.textContent = String(v); };
    set("#monCountAll", c.all);
    set("#monCountHot", c.hot);
    set("#monCountSilson", c.silson);
    set("#monCountBasic", c.basic);
  }

  function monRenderChecks() {
    const list = $("#monCheckList");
    if (!list) return;
    const src = monSrc();
    list.innerHTML = "";
    let done = 0;
    src.checks.forEach((c) => {
      const on = monState.checked[c.id] === true;
      if (on) done++;
      const li = el("li", "mon-check-item" + (on ? " is-on" : ""));
      const label = el("label", "mon-check-label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = on;
      input.dataset.moncheck = c.id;
      label.appendChild(input);
      label.appendChild(el("span", "mon-check-text", c.text));
      li.appendChild(label);
      list.appendChild(li);
    });
    const sub = $("#monCheckSub");
    if (sub) sub.textContent = "상담 전 고객과 함께 짚어보기 · " + done + " / " + src.checks.length;
  }

  function monOnCheckChange(e) {
    const input = e.target.closest("input[data-moncheck]");
    if (!input) return;
    const id = input.dataset.moncheck;
    if (input.checked) monState.checked[id] = true;
    else delete monState.checked[id];
    monSaveChecked();
    const li = input.closest(".mon-check-item");
    if (li) li.classList.toggle("is-on", input.checked);
    const src = monSrc();
    const done = src.checks.filter((c) => monState.checked[c.id] === true).length;
    const sub = $("#monCheckSub");
    if (sub) sub.textContent = "상담 전 고객과 함께 짚어보기 · " + done + " / " + src.checks.length;
  }

  function monCopyText() {
    const src = monSrc();
    const lines = [];
    lines.push("[" + src.company + " 완전판매 모니터링 사전 안내]");
    lines.push("곧 보험사에서 가입하신 상품을 제대로 설명 들으셨는지 확인하는 모니터링 전화가 옵니다.");
    lines.push("아래처럼 답하시면 돼요.");
    lines.push("");
    src.top.forEach((t) => {
      lines.push("✔ " + t.q.replace(/\?$/, "").trim() + " → " + t.a);
    });
    lines.push("");
    lines.push("✔ 서류: 상품설명서·약관·계약자보관용 청약서 모두 받음");
    lines.push("✔ 서명: 계약자·피보험자(법정대리인) 직접 서명");
    lines.push("✔ 주소가 바뀌었으면 우편물 수령지 문항은 '아니오' 선택 후 새 주소 입력");
    lines.push("");
    lines.push("※ 실제 설명 들으신 내용과 가입 상품 조건에 맞게 답변해 주세요. 불완전판매 항목은 보완 후 재모니터링이 진행됩니다.");
    return lines.join("\n");
  }

  function monCopyFallback(text, stateEl) {
    const fb = $("#monCopyFallback");
    if (!fb) return;
    fb.value = text;
    fb.hidden = false;
    try { fb.focus(); fb.select(); } catch (e) { /* ignore */ }
    let ok = false;
    try { ok = document.execCommand && document.execCommand("copy"); } catch (e) { ok = false; }
    if (ok) {
      if (stateEl) stateEl.textContent = "복사했어요 ✓";
      toast("고객 안내 멘트를 복사했어요.");
    } else if (stateEl) {
      stateEl.textContent = "자동 복사가 안 되면 아래 텍스트를 길게 눌러 복사하세요";
    }
  }

  function monCopy() {
    const text = monCopyText();
    const stateEl = $("#monCopyState");
    if (stateEl) stateEl.textContent = "";
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          () => {
            const fb = $("#monCopyFallback");
            if (fb) fb.hidden = true;
            if (stateEl) stateEl.textContent = "복사했어요 ✓";
            toast("고객 안내 멘트를 복사했어요.");
          },
          () => monCopyFallback(text, stateEl)
        );
        return;
      }
    } catch (e) { /* fall through */ }
    monCopyFallback(text, stateEl);
  }

  let monState = { filter: "all", q: "", checked: {} };

  function monInit() {
    const box = $("#viewMonitor");
    if (!box) return;
    monState.checked = monLoadChecked();
    monUpdateCounts();
    monRenderTop();
    monRenderTips();
    monRenderGuide();
    monRenderChecks();

    const note = $("#monNote");
    if (note) {
      const src = monSrc();
      note.textContent =
        "이 가이드는 " + src.company + " 완전판매 모니터링 문항을 고객 안내용으로 재구성한 참고 자료예요. 실제 문항·선택지는 보험사 화면 기준이며, 고객 실명·대리점명은 익명 처리했어요. 다른 보험사 샘플이 추가되면 같은 구조로 확장돼요. (" + src.updated + " 기준)";
    }

    const search = $("#monSearch");
    if (search) {
      search.addEventListener("input", () => {
        monState.q = search.value || "";
        monRenderGuide();
      });
    }
    const filters = $("#monFilters");
    if (filters) {
      filters.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-monfilter]");
        if (!btn) return;
        monState.filter = btn.dataset.monfilter;
        $$("#monFilters .mon-filter").forEach((b) => {
          const on = b === btn;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        monRenderGuide();
      });
    }
    const copyBtn = $("#monCopyBtn");
    if (copyBtn) copyBtn.addEventListener("click", monCopy);
    const list = $("#monCheckList");
    if (list) list.addEventListener("change", monOnCheckChange);
    const reset = $("#monCheckReset");
    if (reset) {
      reset.addEventListener("click", () => {
        monState.checked = {};
        monSaveChecked();
        monRenderChecks();
        toast("자가 점검 체크를 초기화했어요.");
      });
    }
  }

  /* ── 뷰 전환·불러오기 ──────────────────────────────── */
  const VIEW_SEL = { today: "#viewToday", news: "#viewNews", sns: "#viewSns", seo: "#viewSeo", trials: "#viewTrials", gifti: "#viewGifti", points: "#viewPoints", insurance: "#viewInsurance", calc: "#viewCalc", monitor: "#viewMonitor", metaleads: "#viewMetaLeads", coverage: "#viewCoverage", fincheck: "#viewFincheck", final: "#viewFinal", biseoting: "#viewBiseoting", coaching: "#viewCoaching", books: "#viewBooks", stocks: "#viewStocks", creations: "#viewCreations", guide: "#viewGuide" };
  /* ── 상단 메뉴 그룹 (2026-12-24 그룹 메뉴 → 2026-12-29 21:20 R 님 텔레그램 지시로 카테고리 개편 · 웹앱도 카테고리 안으로)
     그룹 버튼·하위 탭 버튼은 index.html(#viewSwitch · #subSwitch)에 있고, 여기서는 그룹↔화면 연결만 한다.
     · 그룹을 누르면 그 그룹에서 마지막으로 보던 하위 탭(없으면 첫 탭)으로 간다.
     · 하위 탭이 외부 웹앱이면 a.subswitch-ext(새 탭 · ↗) 라서 setView 대상이 아니다.
     · 🧮 노후준비, 은퇴의 2대연금·2대 vs 카드납 월적립·연금 갭은 모두 calc 화면의 내부 서브탭(data-calctab)을 바꾼다.
     · 브랜딩의 SNS, 블로그, SEO글감은 sns·seo 두 화면을 묶어 화면 안 2-pill(#contentSwitch)로 오간다. */
  const NAV_GROUPS = {
    daily: ["today", "news"],
    brand: ["sns", "seo", "creations"],
    coaching: ["coaching"],
    finance: ["metaleads", "fincheck", "coverage", "final", "monitor", "guide"],
    retire: ["calc", "stocks"],
    life: ["trials", "gifti", "points", "books", "biseoting", "insurance"],
  };
  const VIEW_GROUP = {};
  Object.keys(NAV_GROUPS).forEach((g) => NAV_GROUPS[g].forEach((v) => { VIEW_GROUP[v] = g; }));
  const groupLastView = {};
  const SUB_URL = { news: NEWS_URL, sns: SNS_URL, gifti: GIFT_URL, points: POINTS_URL, seo: SEO_URL, trials: TRIALS_URL, metaads: META_URL, biseoting: BISO_URL, coaching: COACH_URL, leads: LEADS_URL, creations: CREATIONS_URL, insurance: INS_URL, books: BOOKS_URL, stocks: STOCKS_URL };

  async function loadSub(name, url) {
    if (sub[name].loaded && sub[name].data) return sub[name].data;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 9000) : null;
    try {
      const res = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
      if (!res.ok) throw new Error("HTTP " + res.status);
      sub[name].data = await res.json();
      sub[name].loaded = true;
      sub[name].failed = false;
    } catch (err) {
      sub[name].data = null;
      sub[name].loaded = false; // 탭을 다시 누르면 재시도
      sub[name].failed = true;
    } finally {
      if (timer) clearTimeout(timer);
    }
    return sub[name].data;
  }

  function renderSub(name) {
    if (name === "news") renderNews();
    else if (name === "sns") renderSns();
    else if (name === "gifti") renderGifti();
    else if (name === "points") renderPoints();
    else if (name === "seo") renderSeo();
    else if (name === "trials") renderTrials();
    else if (name === "metaads") renderMetaAds();
    else if (name === "biseoting") renderBiseoting();
    else if (name === "coaching") renderCoaching();
    else if (name === "leads") renderLeads();
    else if (name === "creations") renderCreations();
    else if (name === "insurance") renderInsurance();
    else if (name === "books") renderBooks();
    else if (name === "stocks") { if (window.PickleStocks && window.PickleStocks.render) window.PickleStocks.render(sub.stocks.data); }
    else if (name === "calc") calcRender();
  }

  async function ensureSub(name) {
    const url = SUB_URL[name];
    if (!url) return;
    if (!sub[name].loaded || !sub[name].data) await loadSub(name, url);
    renderSub(name);
  }

  function syncNav(v) {
    const g = VIEW_GROUP[v] || "daily";
    $$("#viewSwitch .navgroup-btn").forEach((b) => {
      const on = b.dataset.group === g;
      b.classList.toggle("is-active", on);
      if (on) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
    $$("#subSwitch .subswitch-btn").forEach((b) => {
      const mine = b.dataset.group === g;
      b.hidden = !mine;
      let on = false;
      if (!b.classList.contains("subswitch-ext")) {
        const views = (b.dataset.views || b.dataset.view || "").split(",").filter(Boolean);
        on = views.indexOf(v) >= 0;
        // calc 화면의 세 탭(2대연금 · 2대 vs 카드납 월적립 · 연금 갭)은 지금 calcData.tab 으로 구분한다
        if (on && b.dataset.calctab) on = !!(calcData && calcData.tab === b.dataset.calctab);
      }
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const sub = $("#subSwitch");
    if (sub) sub.hidden = !((NAV_GROUPS[g] || []).length > 0);
    // 브랜딩 › SNS, 블로그, SEO글감 화면 안 2-pill 전환
    const cs = $("#contentSwitch");
    if (cs) {
      cs.hidden = !(v === "sns" || v === "seo");
      $$("#contentSwitch .content-switch-btn").forEach((b) => {
        const on = b.dataset.view === v;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
    }
  }

  function setView(v) {
    state.view = v;
    if (VIEW_GROUP[v]) groupLastView[VIEW_GROUP[v]] = v;
    syncNav(v);
    Object.keys(VIEW_SEL).forEach((k) => {
      const node = $(VIEW_SEL[k]);
      if (node) node.hidden = k !== v;
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (v === "metaleads") {
      // 통합 탭은 광고 현황(data/meta-ads.json)과 리드 응대(data/leads.json)를 함께 불러온다
      syncMetaLeadsTabs();
      ensureSub("metaads");
      ensureSub("leads");
    } else if (v === "coverage") {
      // 🛡️ 보장분석 (2026-12-28) — 고객 데이터는 localStorage 전용, JS 모듈이 자체 렌더
      if (window.PickleCoverage && window.PickleCoverage.render) window.PickleCoverage.render();
    } else if (v === "fincheck") {
      // 🧭 1분 재무진단 (2026-12-28) — 입력·결과는 localStorage 전용, JS 모듈이 자체 렌더
      if (window.PickleFincheck && window.PickleFincheck.render) window.PickleFincheck.render();
    } else if (v === "final") {
      // 🔗 ④ 전/후 & 은퇴 연동 (2026-12-29) — js/client-profile.js 가 자체 렌더
      if (window.PickleClientProfile && window.PickleClientProfile.renderFinal) window.PickleClientProfile.renderFinal();
    } else if (v !== "today") {
      ensureSub(v);
    }
    updateShareBar();
    // 🔗 고객 파이프라인 스텝 바(①→④) 활성 표시 동기화 (js/client-profile.js)
    if (window.PickleClientProfile && window.PickleClientProfile.syncSteps) window.PickleClientProfile.syncSteps();
  }

  /* 다른 모듈(js/client-profile.js 등)이 화면 전환을 부를 수 있게 공개 */
  window.PickleApp = { setView: setView, currentView: () => state.view };

  let subResizeTimer = null;
  function onResize() {
    clearTimeout(subResizeTimer);
    subResizeTimer = setTimeout(() => {
      if (state.view === "sns" && sub.sns.data) renderSnsChart(snsHistory());
      if (state.view === "points" && sub.points.data) renderPointChart(pointHistory(), pointPrograms());
    }, 180);
  }

  /* ── 이벤트 연결 ──────────────────────────────────── */
  function wire() {
    $("#lockForm").addEventListener("submit", handleLockSubmit);

    const vs = $("#viewSwitch");
    if (vs) {
      vs.addEventListener("click", (e) => {
        const btn = e.target.closest(".navgroup-btn");
        if (!btn) return;
        const g = btn.dataset.group;
        const views = NAV_GROUPS[g] || [];
        if (!views.length || VIEW_GROUP[state.view] === g) return; // 이미 그 그룹 안이면 그대로
        const last = groupLastView[g];
        setView(last && views.indexOf(last) >= 0 ? last : views[0]);
      });
    }
    const ss = $("#subSwitch");
    if (ss) {
      ss.addEventListener("click", (e) => {
        const btn = e.target.closest(".subswitch-btn");
        if (!btn || btn.hidden) return;
        if (btn.dataset.calctab) {
          // 🧮 노후준비, 은퇴 › 2대연금 · 2대 vs 카드납 월적립 · 연금 갭 → calc 화면 + 해당 내부 서브탭
          if (!CALC_PANELS[btn.dataset.calctab]) return;
          if (state.view !== "calc") setView("calc");
          calcSetTab(btn.dataset.calctab);
          calcSave();
          syncNav("calc");
          updateShareBar();
          return;
        }
        if (!btn.dataset.view) return; // 외부 웹앱 링크(a.subswitch-ext)는 새 탭으로 그대로 이동
        // 이미 SNS·SEO 묶음 안이면 그대로 둔다 (seo 보던 중 묶음 탭을 눌러도 sns 로 튀지 않게)
        const combo = (btn.dataset.views || "").split(",").filter(Boolean);
        if (combo.length && combo.indexOf(state.view) >= 0) return;
        setView(btn.dataset.view);
      });
    }
    const contentSwitch = $("#contentSwitch");
    if (contentSwitch) {
      contentSwitch.addEventListener("click", (e) => {
        const btn = e.target.closest(".content-switch-btn");
        if (btn && btn.dataset.view) setView(btn.dataset.view);
      });
    }
    syncNav(state.view); // 첫 화면(오늘)의 그룹·하위 탭 표시를 HTML 초기 상태와 맞춘다
    window.addEventListener("resize", onResize);
    $("#forgotBtn").addEventListener("click", showRecover);
    $("#recoverForm").addEventListener("submit", handleRecoverSubmit);
    $("#recBack").addEventListener("click", showLock);
    $("#recoverOpen").addEventListener("click", () => openApp());

    $("#settingsBtn").addEventListener("click", openSettings);
    $("#themeBtn").addEventListener("click", toggleTheme);

    /* 📣 메타·리드 통합 탭 내부 서브탭 전환 (광고 현황 ↔ 리드 응대) */
    const mlSection = $("#viewMetaLeads");
    if (mlSection) {
      mlSection.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-mltab]");
        if (btn) setMetaLeadsTab(btn.dataset.mltab);
      });
      syncMetaLeadsTabs();
    }

    /* 🔗 공유 링크 */
    const shareManageBtn = $("#shareManageBtn");
    if (shareManageBtn) {
      shareManageBtn.addEventListener("click", () => {
        openShareModal(isShareableView(state.view) ? state.view : null);
      });
    }
    const sharePageBtn = $("#sharePageBtn");
    if (sharePageBtn) sharePageBtn.addEventListener("click", () => openShareModal(state.view));
    bindShareCopy();

    $("#settingsSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-panel]");
      if (btn) selectSettingsPanel(btn.dataset.panel);
    });
    $("#lockNowBtn").addEventListener("click", lockNow);
    $("#pwInfoBtn").addEventListener("click", showPasswordInfo);
    $("#pwInfoOpen").addEventListener("click", () => { closeAllModals(); });

    $$("[data-close]").forEach((n) => n.addEventListener("click", closeAllModals));

    $("#tabs").addEventListener("click", (e) => {
      const tab = e.target.closest(".tab");
      if (!tab) return;
      state.cat = tab.dataset.cat;
      state.quick = null;
      renderChips();
      renderTabs();
      renderList();
    });

    const search = $("#search");
    let timer = null;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.q = search.value.trim();
        renderList();
      }, 120);
    });

    $("#doneToggle").addEventListener("click", () => {
      state.showDone = !state.showDone;
      renderList();
    });

    $("#emptyReset").addEventListener("click", () => {
      state.cat = "all";
      state.quick = null;
      state.q = "";
      search.value = "";
      renderChips();
      renderTabs();
      renderList();
    });

    $("#routineBtn").addEventListener("click", openRoutines);

    const giftRestore = $("#giftRestore");
    if (giftRestore) giftRestore.addEventListener("click", restoreGifts);

    /* 📚 독서 · 책장정리 */
    const bookSubNav = $("#bookSubNav");
    if (bookSubNav) {
      bookSubNav.addEventListener("click", (e) => {
        const btn = e.target.closest(".booksub-btn");
        if (btn) setBookTab(btn.dataset.booktab);
      });
    }
    const bookStatusFilter = $("#bookStatusFilter");
    if (bookStatusFilter) {
      bookStatusFilter.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-bookstatus]");
        if (!btn) return;
        bookState.status = btn.dataset.bookstatus;
        renderBookShelf();
      });
    }
    const bookFormFilter = $("#bookFormFilter");
    if (bookFormFilter) {
      bookFormFilter.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-bookform]");
        if (!btn) return;
        bookState.form = btn.dataset.bookform;
        renderBookShelf();
      });
    }
    const bookShelfList = $("#bookShelfList");
    if (bookShelfList) {
      bookShelfList.addEventListener("click", (e) => {
        const step = e.target.closest("[data-bookstep]");
        if (step) { bookStepById(step.dataset.bookid, Number(step.dataset.bookstep)); return; }
        const done = e.target.closest("[data-bookdone]");
        if (done) { bookMarkDone(done.dataset.bookdone); return; }
        const edit = e.target.closest("[data-bookedit]");
        if (edit) openBookModal(edit.dataset.bookedit);
      });
    }
    const bookLogList = $("#bookLogList");
    if (bookLogList) {
      bookLogList.addEventListener("click", (e) => {
        const edit = e.target.closest("[data-logedit]");
        if (edit) { openLogModal(edit.dataset.logedit); return; }
        const del = e.target.closest("[data-logdel]");
        if (del) deleteLog(del.dataset.logdel);
      });
    }
    ["#bookLogAdd", "#bookLogAddEmpty"].forEach((sel) => {
      const btn = $(sel);
      if (btn) btn.addEventListener("click", () => openLogModal(null));
    });
    ["#bookLogCopy", "#bookShelfCopy"].forEach((sel) => {
      const btn = $(sel);
      if (btn) btn.addEventListener("click", bookExportJson);
    });
    const bookAdd = $("#bookAdd");
    if (bookAdd) bookAdd.addEventListener("click", () => openBookModal(null));
    const bookImport = $("#bookImport");
    if (bookImport) bookImport.addEventListener("click", openBookImport);
    const bookImportRun = $("#bookImportRun");
    if (bookImportRun) bookImportRun.addEventListener("click", runBookImport);
    const bookImportCancel = $("#bookImportCancel");
    if (bookImportCancel) bookImportCancel.addEventListener("click", closeAllModals);
    const bookSaveBtn = $("#bookSave");
    if (bookSaveBtn) bookSaveBtn.addEventListener("click", saveBookForm);
    const bookDeleteBtn = $("#bookDelete");
    if (bookDeleteBtn) bookDeleteBtn.addEventListener("click", deleteEditingBook);
    const logSaveBtn = $("#logSave");
    if (logSaveBtn) logSaveBtn.addEventListener("click", saveLogForm);
    const logDeleteBtn = $("#logDelete");
    if (logDeleteBtn) {
      logDeleteBtn.addEventListener("click", () => {
        if (bookState.logId && deleteLog(bookState.logId)) closeAllModals();
      });
    }
    ["#bookFormSeg", "#bookStatusSeg", "#bookUnitSeg"].forEach((sel) => {
      const box = $(sel);
      if (!box) return;
      box.addEventListener("click", (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        Array.from(box.querySelectorAll("button")).forEach((x) => x.classList.toggle("is-active", x === btn));
        if (sel === "#bookUnitSeg" && btn.dataset.unit === "%") {
          const t = $("#bookTotalInput");
          if (t) t.value = "100";
        }
      });
    });
    const logStars = $("#logStars");
    if (logStars) {
      logStars.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-star]");
        if (!btn) return;
        bookState.stars = Number(btn.dataset.star);
        paintLogStars();
      });
    }
    const logBookSelect = $("#logBookSelect");
    if (logBookSelect) {
      logBookSelect.addEventListener("change", () => {
        $("#logTitleWrap").hidden = logBookSelect.value !== "__custom";
      });
    }
    const bookNowList = $("#bookNowList");
    if (bookNowList) {
      bookNowList.addEventListener("click", (e) => {
        const step = e.target.closest("[data-nowstep]");
        if (step) { bookStepById(step.dataset.nowstep, 1); return; }
        const go = e.target.closest("[data-goshelf]");
        if (go) setBookTab("shelf");
      });
    }
    const bookYearCard = $("#bookYearCard");
    if (bookYearCard) {
      bookYearCard.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-bookyear]");
        if (!btn) return;
        bookStore.challenge.year = Number(btn.dataset.bookyear);
        bookStore.updatedAt = bookToday();
        bookSave();
        renderBooks();
      });
      bookYearCard.addEventListener("change", (e) => {
        if (e.target.id !== "bookYearGoal") return;
        const y = bookStore.challenge.year || new Date().getFullYear();
        bookStore.challenge.goals[y] = bookNum(e.target.value, 0);
        bookStore.updatedAt = bookToday();
        bookSave();
        renderBooks();
      });
    }
    const bookMonthCard = $("#bookMonthCard");
    if (bookMonthCard) {
      bookMonthCard.addEventListener("change", (e) => {
        if (e.target.id !== "bookMonthGoal") return;
        const mk = bookYmd(new Date()).slice(0, 7);
        bookStore.challenge.monthGoals[mk] = bookNum(e.target.value, 0);
        bookStore.updatedAt = bookToday();
        bookSave();
        renderBooks();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== search && !$("#app").hidden) {
        e.preventDefault();
        search.focus();
      }
      if (e.key === "Escape") {
        const openM = $$(".modal").find((m) => !m.hidden);
        if (openM) {
          closeAllModals();
        } else if (document.activeElement === search) {
          search.value = "";
          state.q = "";
          search.blur();
          renderList();
        }
      }
    });
  }

  /* ── 🔗 외부 공유 ──────────────────────────────────
     · 공유 가능 탭 상단의 [이 페이지 공유] · 상단 🔗 버튼(공유 관리)에서 연다.
     · ?share=<view> 링크는 비밀번호 없이 그 탭 1개만 단독으로 보여 준다. */
  function isShareableView(view) {
    return typeof view === "string" && Object.prototype.hasOwnProperty.call(SHARE_VIEWS, view);
  }
  function shareUrl(view) {
    const base = location.origin + location.pathname;
    return base + "?share=" + encodeURIComponent(view);
  }
  function updateShareBar() {
    const bar = $("#shareBar");
    if (!bar) return;
    bar.hidden = !(!shareMode && isShareableView(state.view));
  }
  function fallbackShareCopy(text) {
    const ta = $("#shareCopyFallback");
    let ok = false;
    if (ta) {
      ta.value = text;
      ta.hidden = false;
      try { ta.focus(); ta.select(); } catch (e) { /* ignore */ }
      try { ok = document.execCommand && document.execCommand("copy"); } catch (e) { ok = false; }
    }
    if (!ok) {
      const input = $("#shareUrlInput");
      if (input) { try { input.focus(); input.select(); } catch (e) { /* ignore */ } }
    }
    return ok;
  }
  function copyShareText(text, onDone) {
    const done = (ok) => { if (onDone) onDone(ok); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => done(true), () => done(fallbackShareCopy(text)));
        return;
      }
    } catch (e) { /* fall through */ }
    done(fallbackShareCopy(text));
  }
  function renderShareList() {
    const ul = $("#shareList");
    if (!ul) return;
    ul.innerHTML = "";
    Object.keys(SHARE_VIEWS).forEach((v) => {
      const meta = SHARE_VIEWS[v];
      const li = el("li", "share-item");
      li.appendChild(el("span", "share-item-ico", meta.icon));
      const body = el("span", "share-item-body");
      body.appendChild(el("b", "share-item-title", meta.title));
      body.appendChild(el("span", "share-item-url", shareUrl(v)));
      li.appendChild(body);
      const copy = el("button", "btn-soft share-item-btn", "복사");
      copy.type = "button";
      copy.setAttribute("aria-label", meta.title + " 공유 링크 복사");
      copy.addEventListener("click", () => {
        copyShareText(shareUrl(v), (ok) => {
          copy.textContent = ok ? "복사됨 ✓" : "직접 복사";
          const hint = $("#shareCopyHint");
          if (hint) {
            hint.textContent = ok
              ? meta.title + " 링크를 복사했어요."
              : "자동 복사가 안 되면 선택된 주소를 길게 눌러 복사하세요.";
          }
          if (ok) toast(meta.title + " 링크를 복사했어요");
          setTimeout(() => { copy.textContent = "복사"; }, 1800);
        });
      });
      li.appendChild(copy);
      ul.appendChild(li);
    });
  }
  function openShareModal(view) {
    const cur = isShareableView(view) ? view : null;
    const box = $("#shareCurrent");
    const hint = $("#shareCopyHint");
    const fb = $("#shareCopyFallback");
    if (hint) hint.textContent = "";
    if (fb) { fb.hidden = true; fb.value = ""; }
    if (box) {
      box.hidden = !cur;
      if (cur) {
        const meta = SHARE_VIEWS[cur];
        $("#shareCurrentTitle").textContent = meta.icon + " " + meta.title + " 공유 링크";
        $("#shareUrlInput").value = shareUrl(cur);
        $("#sharePreviewLink").href = shareUrl(cur);
      }
    }
    renderShareList();
    openModal("#shareModal");
  }
  function bindShareCopy() {
    const btn = $("#shareCopyBtn");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const input = $("#shareUrlInput");
      const url = input ? input.value : "";
      if (!url) return;
      copyShareText(url, (ok) => {
        const hint = $("#shareCopyHint");
        if (hint) {
          hint.textContent = ok
            ? "링크를 복사했어요 ✓"
            : "자동 복사가 안 되면 위 주소를 길게 눌러 복사하세요";
        }
        toast(ok ? "공유 링크를 복사했어요" : "주소를 선택했어요 · 길게 눌러 복사하세요");
      });
    });
  }

  /* ── 공유 모드 부팅 (?share=<view>, 화이트리스트만) ─── */
  function wireShareUi() {
    $$("[data-close]").forEach((n) => n.addEventListener("click", closeAllModals));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const openM = $$(".modal").find((m) => !m.hidden);
        if (openM) closeAllModals();
      }
    });
  }

  function bootShare(view) {
    shareMode = view;
    const params = new URLSearchParams(location.search);
    const meta = SHARE_VIEWS[view];
    document.body.classList.add("is-share-mode");
    document.body.dataset.shareView = view;
    state.unlocked = true;
    document.body.style.overflow = "";

    // 잠금 화면은 띄우지 않고 앱 껍데기(상단 탭·설정·풋터)는 CSS 로 숨긴다
    const lock = $("#lockScreen");
    if (lock) { lock.hidden = true; lock.classList.remove("is-visible"); }
    const app = $("#app");
    if (app) app.hidden = false;

    // 공유 헤더·풋터
    const head = $("#shareHead");
    if (head) {
      const ico = $("#shareHeadIco");
      if (ico) ico.textContent = meta.icon;
      const title = $("#shareHeadTitle");
      if (title) title.textContent = meta.title;
      head.hidden = false;
    }
    const foot = $("#shareFoot");
    if (foot) foot.hidden = false;
    document.title = meta.icon + " " + meta.title + " · 든든한금융파트너스";

    applyTheme("light");
    wireShareUi();

    // 해당 탭 1개만 표시한다 — 다른 탭·개인 데이터 JSON(dashboard/sns/gifti/points/seo/trials/meta-ads/insurance/books)은 건드리지 않는다
    setView(view);
    if (view === "calc") {
      calcInit();
      // ?share=calc&sub=compare 처럼 하위 계산기 탭을 바로 열 수 있다 (화이트리스트 안에서만)
      const sub = params.get("sub");
      if (sub && CALC_PANELS[sub]) { calcSetTab(sub); calcSave(); }
    }
    else if (view === "monitor") monInit();
  }

  /* ── 시작 ─────────────────────────────────────────── */
  function boot() {
    const params = new URLSearchParams(location.search);
    const hasShare = params.has("share");
    const shareParam = hasShare ? params.get("share") : null;
    if (hasShare && isShareableView(shareParam)) {
      bootShare(shareParam);
      return;
    }

    let saved = "light";
    try { saved = localStorage.getItem(THEME_KEY) || "light"; } catch (e) { /* ignore */ }
    applyTheme(saved);
    wire();
    calcInit();
    monInit();

    renderHello();

    clearLegacyKeys();
    if (hasShare) {
      // 허용되지 않은 ?share=... 값 — 파라미터를 무시하고 무조건 1112 잠금 화면
      showLock();
      return;
    }
    if (isUnlocked()) openApp();
    else showLock();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
