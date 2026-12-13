/* =========================================================
   피클 데일리 · app.js (v10)
   · data/dashboard.json 렌더링 (meta / schedule / items / automations)
   · 비밀번호 잠금: Web Crypto SHA-256(솔트) + fallback 해시
   ========================================================= */
(function () {
  "use strict";

  /* ── 상수 ───────────────────────────────────────────── */
  const DATA_URL = "data/dashboard.json";
  const DONE_KEY = "pickle-daily-done-v1";
  const THEME_KEY = "pickle-daily-theme";
  const LOCK_KEY = "pickle-daily-lock-v1";     // {v,salt,hash,updatedAt}
  const KEEP_KEY = "pickle-daily-keep-v1";     // 이 브라우저 자동 잠금 해제
  const SESSION_KEY = "pickle-daily-session-v1"; // 이 탭 세션

  const CAT_LABEL = {
    today: "오늘 일정",
    content: "체험단·블로그",
    finance: "금융·보험·청약",
    life: "관심사·생활",
    apps: "내 웹앱",
  };

  const state = {
    data: null,
    cat: "all",
    quick: null,      // null | 'urgent' | 'active'
    q: "",
    showDone: false,
    done: loadDone(),
    open: new Set(),
    unlocked: false,
    lockRec: null,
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

  /* ── 비밀번호 해시 ────────────────────────────────── */
  function hex(bytes) {
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function randomSalt() {
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        const a = new Uint8Array(16);
        window.crypto.getRandomValues(a);
        return hex(a);
      }
    } catch (e) { /* ignore */ }
    let s = "";
    for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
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

  async function hashPassword(password, salt) {
    const input = salt + ":" + password;
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      try {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
        return "sha256:" + hex(new Uint8Array(buf));
      } catch (e) { /* 아래 fallback */ }
    }
    return "fallback:" + fallbackHash(input);
  }

  async function verifyPassword(password, rec) {
    if (!rec || !rec.salt || !rec.hash) return false;
    const h = await hashPassword(password, rec.salt);
    return h === rec.hash;
  }

  /* ── 잠금 상태 ────────────────────────────────────── */
  function loadLock() {
    const rec = readJSON(localStorage, LOCK_KEY);
    return rec && rec.hash && rec.salt ? rec : null;
  }
  function saveLock(rec) {
    return writeJSON(localStorage, LOCK_KEY, rec);
  }
  function clearLock() {
    removeKey(localStorage, LOCK_KEY);
    clearUnlock();
  }

  function saveUnlock(rec, keep) {
    const marker = { h: rec.hash, t: Date.now() };
    writeJSON(sessionStorage, SESSION_KEY, marker);
    if (keep) writeJSON(localStorage, KEEP_KEY, marker);
    else removeKey(localStorage, KEEP_KEY);
  }
  function clearUnlock() {
    removeKey(sessionStorage, SESSION_KEY);
    removeKey(localStorage, KEEP_KEY);
  }
  function isUnlocked(rec) {
    if (!rec) return false;
    const s = readJSON(sessionStorage, SESSION_KEY);
    if (s && s.h === rec.hash) return true;
    const k = readJSON(localStorage, KEEP_KEY);
    if (k && k.h === rec.hash) {
      writeJSON(sessionStorage, SESSION_KEY, { h: rec.hash, t: Date.now() });
      return true;
    }
    return false;
  }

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
    return "D+" + Math.abs(n);
  }
  function ddayClass(item, done) {
    if (done) return "d-done";
    const n = daysLeft(item.due);
    if (n === null) return "d-soft";
    if (n < 0) return "d-past";
    if (n <= 3) return "d-urgent";
    if (n <= 10) return "d-soon";
    return "d-soft";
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

  /* ── 잠금 화면 ────────────────────────────────────── */
  function setLockMode(mode) {
    // mode: 'setup' | 'unlock'
    const setup = mode === "setup";
    $("#lockTitle").textContent = setup
      ? "🔒 비공개 대시보드 · 비밀번호 설정"
      : "🔒 비밀번호를 입력하세요";
    $("#lockSub").textContent = setup
      ? "R 님만 보는 화면이에요. 처음 한 번, 쓸 비밀번호를 정해 주세요."
      : "R 님 전용 피클 데일리예요. 설정한 비밀번호를 입력해 주세요.";
    $("#pwWrap").hidden = false;
    $("#pwConfirmWrap").hidden = !setup;
    $("#keepWrap").hidden = false;
    $("#lockSubmit").textContent = setup ? "설정하고 열기" : "열기";
    $("#forgotBtn").hidden = setup;
    $("#forgotHelp").hidden = true;
    $("#lockError").hidden = true;
    $("#pwInput").value = "";
    $("#pwConfirm").value = "";
    $("#pwInput").placeholder = setup ? "4자 이상" : "비밀번호";
    $("#pwInput").setAttribute("autocomplete", setup ? "new-password" : "current-password");
    $("#lockScreen").dataset.mode = mode;
  }

  function showLock(mode) {
    state.unlocked = false;
    clearUnlock();
    document.body.style.overflow = "hidden";
    $("#app").hidden = true;
    $("#lockScreen").hidden = false;
    $("#lockScreen").classList.add("is-visible");
    setLockMode(mode);
    closeAllModals();
    setTimeout(() => $("#pwInput").focus({ preventScroll: true }), 120);
  }

  function lockError(msg) {
    const box = $("#lockError");
    box.textContent = msg;
    box.hidden = false;
  }

  async function handleLockSubmit(e) {
    e.preventDefault();
    const mode = $("#lockScreen").dataset.mode || "unlock";
    const pw = $("#pwInput").value;
    const pw2 = $("#pwConfirm").value;
    const rec = state.lockRec;
    const keep = $("#keepSession").checked;

    if (!pw) return lockError("비밀번호를 입력해 주세요.");
    if (pw.length < 4) return lockError("비밀번호는 4자 이상으로 정해 주세요.");

    if (mode === "setup") {
      if (pw !== pw2) return lockError("두 입력이 서로 달라요. 같은 비밀번호를 한 번 더 입력해 주세요.");
      const salt = randomSalt();
      const hash = await hashPassword(pw, salt);
      const next = { v: 1, salt, hash, updatedAt: new Date().toISOString() };
      if (!saveLock(next)) {
        return lockError("이 브라우저에 비밀번호를 저장할 수 없어요. 사이트 저장 공간을 허용한 뒤 다시 시도해 주세요.");
      }
      state.lockRec = next;
      saveUnlock(next, keep);
      openApp();
      toast("비밀번호를 설정했어요. 🔒");
      return;
    }

    const ok = await verifyPassword(pw, rec);
    if (!ok) {
      $("#pwInput").value = "";
      lockError("비밀번호가 맞지 않아요. 다시 입력해 주세요.");
      $("#pwInput").focus();
      return;
    }
    saveUnlock(rec, keep);
    openApp();
  }

  function openApp() {
    state.unlocked = true;
    state.lockRec = loadLock();
    document.body.style.overflow = "";
    $("#lockScreen").hidden = true;
    $("#app").hidden = false;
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
    const items = (state.data && state.data.items) || [];
    const schedule = (state.data && state.data.schedule) || [];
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
    const items = ((state.data && state.data.items) || []).filter((it) => !isItemDone(it));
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
    const items = (state.data && state.data.items) || [];
    const schedule = (state.data && state.data.schedule) || [];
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
    const items = (state.data && state.data.items) || [];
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
      return;
    }

    const rows = filteredItems();
    rows.forEach((it) => list.appendChild(buildItem(it)));
    empty.hidden = rows.length > 0;
    updateDoneToggle();
  }

  function updateDoneToggle() {
    const items = (state.data && state.data.items) || [];
    const doneCount = items.filter(isItemDone).length;
    const btn = $("#doneToggle");
    btn.textContent = state.showDone ? "완료 숨기기" : "완료 " + doneCount + "건 보기";
    btn.hidden = !doneCount && !state.showDone;
  }

  function renderToday(list) {
    const schedule = ((state.data && state.data.schedule) || []).slice().sort((a, b) =>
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
      row.append(time, body);
      wrap.appendChild(row);
    });
    list.appendChild(wrap);
  }

  /* ── 낱개 카드 ────────────────────────────────────── */
  function buildItem(item, opts) {
    opts = opts || {};
    const done = isItemDone(item);
    const open = state.open.has(item.id);

    const card = el("article", "item" + (done ? " is-done" : "") + (open ? " is-open" : ""));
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
    const check = el("button", "check", "✓");
    check.type = "button";
    check.setAttribute("aria-pressed", done ? "true" : "false");
    check.setAttribute("aria-label", done ? "완료 취소" : "완료 표시");
    check.title = done ? "완료 취소" : "완료 표시";
    check.addEventListener("click", (e) => {
      e.stopPropagation();
      state.done[item.id] = !done;
      saveDone();
      renderChips();
      renderUrgent();
      renderList();
    });
    right.append(badge, check);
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
    $("#changeError").hidden = true;
    $("#resetError").hidden = true;
    const firstInput = $('#settingsModal .settings-panel[data-panel="' + name + '"] input');
    if (firstInput) setTimeout(() => firstInput.focus({ preventScroll: true }), 60);
  }

  function openSettings() {
    $("#curPw").value = "";
    $("#newPw").value = "";
    $("#newPw2").value = "";
    $("#resetPw").value = "";
    selectSettingsPanel("change");
    openModal("#settingsModal");
  }

  async function handleChange(e) {
    e.preventDefault();
    const rec = state.lockRec || loadLock();
    const cur = $("#curPw").value;
    const n1 = $("#newPw").value;
    const n2 = $("#newPw2").value;
    const box = $("#changeError");
    const fail = (msg) => { box.textContent = msg; box.hidden = false; };

    if (!rec) return fail("설정된 비밀번호가 없어요.");
    if (!(await verifyPassword(cur, rec))) return fail("현재 비밀번호가 맞지 않아요.");
    if (n1.length < 4) return fail("새 비밀번호는 4자 이상으로 정해 주세요.");
    if (n1 !== n2) return fail("새 비밀번호 두 입력이 서로 달라요.");

    const salt = randomSalt();
    const hash = await hashPassword(n1, salt);
    const next = { v: 1, salt, hash, updatedAt: new Date().toISOString() };
    if (!saveLock(next)) return fail("비밀번호를 저장하지 못했어요. 다시 시도해 주세요.");
    state.lockRec = next;
    saveUnlock(next, true);
    closeAllModals();
    toast("비밀번호를 바꿨어요. 🔒");
  }

  async function handleReset() {
    const rec = state.lockRec || loadLock();
    const box = $("#resetError");
    const fail = (msg) => { box.textContent = msg; box.hidden = false; };
    if (!rec) return fail("설정된 비밀번호가 없어요.");
    if (!(await verifyPassword($("#resetPw").value, rec))) return fail("현재 비밀번호가 맞지 않아요.");
    clearLock();
    state.lockRec = null;
    closeAllModals();
    showLock("setup");
    toast("비밀번호를 초기화했어요. 새로 정해 주세요.");
  }

  function lockNow() {
    closeAllModals();
    showLock("unlock");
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

  /* ── 이벤트 연결 ──────────────────────────────────── */
  function wire() {
    $("#lockForm").addEventListener("submit", handleLockSubmit);
    $("#forgotBtn").addEventListener("click", () => {
      const help = $("#forgotHelp");
      help.hidden = !help.hidden;
    });

    $("#settingsBtn").addEventListener("click", openSettings);
    $("#themeBtn").addEventListener("click", toggleTheme);

    $("#settingsSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-panel]");
      if (btn) selectSettingsPanel(btn.dataset.panel);
    });
    $("#changeForm").addEventListener("submit", handleChange);
    $("#lockNowBtn").addEventListener("click", lockNow);
    $("#resetBtn").addEventListener("click", handleReset);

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

  /* ── 시작 ─────────────────────────────────────────── */
  function boot() {
    let saved = "light";
    try { saved = localStorage.getItem(THEME_KEY) || "light"; } catch (e) { /* ignore */ }
    applyTheme(saved);
    wire();

    renderHello();

    state.lockRec = loadLock();
    if (!state.lockRec) {
      showLock("setup");
      return;
    }
    if (isUnlocked(state.lockRec)) {
      openApp();
    } else {
      showLock("unlock");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
