/* =========================================================
   피클 데일리 · app.js
   데이터: data/dashboard.json (매일 아침 브리핑이 갱신)
   ========================================================= */
(function () {
  "use strict";

  const DATA_URL = "data/dashboard.json";
  const DONE_KEY = "pickle-daily-done-v1";
  const THEME_KEY = "pickle-daily-theme";

  const CAT_LABEL = {
    today: "오늘 일정",
    content: "체험단·블로그",
    finance: "금융·보험·청약",
    life: "관심사·생활",
    apps: "내 웹앱·프로젝트",
  };

  const state = {
    data: null,
    cat: "all",
    status: "all",
    q: "",
    done: loadDone(),
    open: new Set(),
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /* ---------------- storage ---------------- */
  function loadDone() {
    try {
      return JSON.parse(localStorage.getItem(DONE_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }
  function saveDone() {
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(state.done));
    } catch (e) {
      /* storage may be blocked — ignore */
    }
  }

  /* ---------------- date helpers ---------------- */
  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function parseDue(due) {
    if (!due) return null;
    const parts = String(due).split("T");
    const ymd = parts[0].split("-").map(Number);
    if (ymd.length !== 3 || ymd.some(isNaN)) return null;
    let h = 0, m = 0;
    if (parts[1]) {
      const hm = parts[1].split(":").map(Number);
      h = hm[0] || 0;
      m = hm[1] || 0;
    }
    return new Date(ymd[0], ymd[1] - 1, ymd[2], h, m);
  }
  function daysLeft(due) {
    const d = parseDue(due);
    if (!d) return null;
    const today = startOfDay(new Date());
    return Math.round((startOfDay(d) - today) / 86400000);
  }
  function ddayText(item, isDone) {
    if (isDone) return "완료";
    const n = daysLeft(item.due);
    if (n === null) return item.recurring || "상시";
    if (n === 0) return "D-DAY";
    if (n > 0) return "D-" + n;
    return "지남 " + Math.abs(n) + "일";
  }
  function ddayClass(item, isDone) {
    if (isDone) return "done";
    const n = daysLeft(item.due);
    if (n === null) return "soft";
    if (n <= 3) return "";
    if (n <= 10) return "mid";
    if (n < 0) return "past";
    return "soft";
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
    return (d.getMonth() + 1) + "월 " + d.getDate() + "일";
  }
  function fmtStamp(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const p = (n) => String(n).padStart(2, "0");
    return (
      d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
      " " + p(d.getHours()) + ":" + p(d.getMinutes())
    );
  }

  /* ---------------- item helpers ---------------- */
  function isItemDone(item) {
    if (Object.prototype.hasOwnProperty.call(state.done, item.id)) {
      return state.done[item.id] === true;
    }
    return item.status === "done";
  }
  function effectiveStatus(item) {
    return isItemDone(item) ? "done" : item.status;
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

  /* ---------------- render: hero ---------------- */
  function renderHero() {
    const m = state.data.meta || {};
    $("#briefing").textContent = m.briefing || "오늘도 피클이 옆에 있어요.";
    $("#todayLabel").textContent = fmtDate(m.generated_date || new Date(), true);
    const stamp = fmtStamp(m.generated_at);
    $("#updatedAt").textContent = stamp ? stamp.slice(5, 16).replace("-", ".") + " 갱신" : "갱신 시각 없음";
    $("#footStamp").textContent = "마지막 데이터 갱신 " + (stamp || "—") + " · 데이터 파일 data/dashboard.json";
    document.title = "피클 데일리 · " + fmtDate(m.generated_date || new Date(), true);
  }

  function renderChips() {
    const items = state.data.items || [];
    const soon = items.filter((it) => {
      const n = daysLeft(it.due);
      return !isItemDone(it) && n !== null && n >= 0 && n <= 7;
    }).length;
    const todayCount = (state.data.schedule || []).length;
    const routines = (state.data.automations || []).length;
    const apps = items.filter((it) => it.category === "apps").length;

    const chips = [
      { cls: "c1", ico: "⏰", num: soon, unit: "건", label: "마감 임박 · 7일 이내", action: "urgent" },
      { cls: "c2", ico: "📅", num: todayCount, unit: "개", label: "오늘 일정", action: "today" },
      { cls: "c3", ico: "🔁", num: routines, unit: "개", label: "자동화 루틴 가동 중", action: "routines" },
      { cls: "c4", ico: "🧩", num: apps, unit: "개", label: "운영 중인 웹앱", action: "apps" },
    ];

    const box = $("#chips");
    box.innerHTML = "";
    chips.forEach((c) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip " + c.cls;
      btn.innerHTML =
        '<span class="chip-ico" aria-hidden="true">' + c.ico + "</span>" +
        '<span class="chip-meta"><span class="chip-num">' + c.num + "<small>" + c.unit + "</small></span>" +
        '<span class="chip-label">' + c.label + "</span></span>";
      btn.addEventListener("click", () => {
        if (c.action === "routines") return openModal();
        if (c.action === "today") return setCategory("today");
        if (c.action === "apps") return setCategory("apps");
        state.status = "urgent";
        state.cat = "all";
        syncPills();
        renderTabs();
        renderList();
        scrollToWorkspace();
      });
      box.appendChild(btn);
    });
  }

  function scrollToWorkspace() {
    const el = $(".workspace");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------------- render: urgent ---------------- */
  function renderUrgent() {
    const items = (state.data.items || [])
      .filter((it) => !isItemDone(it) && it.pin)
      .sort((a, b) => (a.pin || 99) - (b.pin || 99))
      .slice(0, 3);

    const grid = $("#urgentGrid");
    grid.innerHTML = "";
    const rank = ["가장 급해요", "이번 주 마감", "곧 마감"];
    items.forEach((it, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ucard";
      const dl = daysLeft(it.due);

      const top = document.createElement("div");
      top.className = "ucard-top";
      top.innerHTML = '<span class="ucard-rank">' + (rank[i] || "체크") + "</span>" +
        '<span class="dday ' + ddayClass(it, false) + '"><b>' + ddayText(it, false) + "</b>" +
        (it.due ? " · " + fmtShort(it.due) : "") + "</span>";

      const h3 = document.createElement("h3");
      h3.textContent = it.title;

      const p = document.createElement("p");
      p.textContent = it.summary || "";

      const foot = document.createElement("div");
      foot.className = "ucard-foot";
      const cat = document.createElement("span");
      cat.className = "mini-tag";
      cat.textContent = CAT_LABEL[it.category] || "기타";
      foot.appendChild(cat);
      if (it.amount) {
        const a = document.createElement("span");
        a.className = "mini-tag";
        a.textContent = it.amount;
        foot.appendChild(a);
      }
      if (dl !== null && dl >= 0) {
        const d = document.createElement("span");
        d.className = "mini-tag";
        d.textContent = (dl === 0 ? "오늘" : fmtShort(it.due)) + " 마감";
        foot.appendChild(d);
      }

      btn.append(top, h3, p, foot);
      btn.addEventListener("click", () => {
        state.cat = "all";
        state.status = "all";
        state.q = "";
        $("#search").value = "";
        state.open.add(it.id);
        syncPills();
        renderTabs();
        renderList();
        scrollToWorkspace();
        const card = document.querySelector('[data-id="' + cssEscape(it.id) + '"]');
        if (card) setTimeout(() => card.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
      });
      grid.appendChild(btn);
    });
  }

  /* ---------------- render: tabs ---------------- */
  function renderTabs() {
    const items = state.data.items || [];
    const counts = {
      all: items.length,
      today: (state.data.schedule || []).length,
      content: 0, finance: 0, life: 0, apps: 0,
    };
    items.forEach((it) => {
      if (counts[it.category] !== undefined) counts[it.category] += 1;
    });
    $$("#tabs .tab").forEach((tab) => {
      const c = tab.dataset.cat;
      tab.classList.toggle("is-active", c === state.cat);
      tab.setAttribute("aria-selected", c === state.cat ? "true" : "false");
      const badge = tab.querySelector(".tab-count");
      if (badge) badge.textContent = counts[c] || "";
    });
  }

  function setCategory(cat) {
    state.cat = cat;
    renderTabs();
    renderList();
    scrollToWorkspace();
  }

  /* ---------------- render: list ---------------- */
  function filteredItems() {
    return (state.data.items || [])
      .filter((it) => (state.cat === "all" || it.category === state.cat))
      .filter((it) => (state.status === "all" ? true : effectiveStatus(it) === state.status))
      .filter((it) => matchesQuery(it, state.q))
      .sort((a, b) => {
        const ad = isItemDone(a), bd = isItemDone(b);
        if (ad !== bd) return ad ? 1 : -1;
        return sortByDue(a, b);
      });
  }

  function renderList() {
    const list = $("#list");
    const empty = $("#empty");
    list.innerHTML = "";
    list.classList.toggle("is-today", state.cat === "today");

    if (state.cat === "today") {
      renderToday(list);
    } else {
      const rows = filteredItems();
      rows.forEach((it, i) => list.appendChild(buildCard(it, i)));
      empty.hidden = rows.length > 0;
      list.hidden = rows.length === 0;
      updateProgress(rows);
    }

    if (state.cat === "today") {
      empty.hidden = true;
      list.hidden = false;
      $("#progressWrap").hidden = true;
    }
  }

  function buildCard(item, index) {
    const done = isItemDone(item);
    const card = document.createElement("article");
    card.className = "card" + (state.open.has(item.id) ? " is-open" : "");
    card.dataset.id = item.id;
    card.dataset.status = effectiveStatus(item);
    card.dataset.done = done ? "true" : "false";
    card.style.animationDelay = Math.min(index * 22, 220) + "ms";
    card.tabIndex = 0;
    card.setAttribute("role", "group");
    card.setAttribute("aria-expanded", state.open.has(item.id) ? "true" : "false");

    const top = document.createElement("div");
    top.className = "card-top";

    const left = document.createElement("div");
    const cat = document.createElement("div");
    cat.className = "card-cat";
    cat.textContent = CAT_LABEL[item.category] || "기타";
    const h3 = document.createElement("h3");
    h3.textContent = item.title;
    left.append(cat, h3);

    const dd = document.createElement("span");
    dd.className = "dday " + ddayClass(item, done);
    dd.innerHTML = "<b>" + ddayText(item, done) + "</b>";
    top.append(left, dd);

    const sum = document.createElement("p");
    sum.className = "card-sum";
    sum.textContent = item.summary || "";

    const foot = document.createElement("div");
    foot.className = "card-foot";

    const tags = document.createElement("div");
    tags.className = "tags";
    (item.tags || []).slice(0, 3).forEach((t) => {
      const s = document.createElement("span");
      s.className = "mini-tag";
      s.textContent = t;
      tags.appendChild(s);
    });
    foot.appendChild(tags);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const check = document.createElement("button");
    check.type = "button";
    check.className = "btn-soft btn-check";
    check.setAttribute("aria-pressed", done ? "true" : "false");
    check.textContent = done ? "✓ 완료됨" : "완료 표시";
    check.addEventListener("click", (e) => {
      e.stopPropagation();
      state.done[item.id] = !done;
      saveDone();
      renderChips();
      renderUrgent();
      renderList();
    });
    actions.appendChild(check);

    if (item.link) {
      const a = document.createElement("a");
      a.className = "btn-soft";
      a.href = item.link;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "열기 ↗";
      a.addEventListener("click", (e) => e.stopPropagation());
      actions.appendChild(a);
    }
    foot.appendChild(actions);

    const detail = document.createElement("div");
    detail.className = "card-detail";
    const inner = document.createElement("div");
    const p = document.createElement("p");
    p.textContent = item.detail || item.summary || "";
    if (item.action) {
      const tip = document.createElement("span");
      tip.className = "mini-tag";
      tip.textContent = "다음: " + item.action;
      tip.style.marginTop = "8px";
      tip.style.display = "inline-block";
      inner.appendChild(tip);
    }
    inner.insertBefore(p, inner.firstChild);
    detail.appendChild(inner);

    card.append(top, sum, foot, detail);

    const toggle = () => {
      if (state.open.has(item.id)) state.open.delete(item.id);
      else state.open.add(item.id);
      card.classList.toggle("is-open");
      card.setAttribute("aria-expanded", card.classList.contains("is-open") ? "true" : "false");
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

  function renderToday(list) {
    const all = (state.data.schedule || []).slice().sort((a, b) =>
      String(a.time || "").localeCompare(String(b.time || ""))
    );
    const schedule = all.filter((ev) =>
      matchesQuery({ title: ev.title, summary: ev.note, detail: ev.place, tags: [] }, state.q)
    );
    const day = all[0] ? all[0].date : null;
    const todayItems = (state.data.items || [])
      .filter((it) => it.due && String(it.due).slice(0, 10) === day)
      .filter((it) => matchesQuery(it, state.q));

    const wrap = document.createElement("div");
    wrap.className = "timeline";

    const now = new Date();
    const isToday = day && fmtDate(day) === fmtDate(now);

    schedule.forEach((ev) => {
      const row = document.createElement("div");
      row.className = "tl-item";

      const time = document.createElement("div");
      time.className = "tl-time";
      time.textContent = ev.time || "--:--";
      if (ev.time) {
        const hh = Number(ev.time.split(":")[0]);
        const ampm = hh < 12 ? "오전" : "오후";
        const small = document.createElement("small");
        small.textContent = ampm;
        time.appendChild(small);
      }

      const body = document.createElement("div");
      body.className = "tl-body";
      const h3 = document.createElement("h3");
      h3.textContent = ev.title;
      if (isToday && ev.time) {
        const hh = Number(ev.time.split(":")[0]);
        const mm = Number(ev.time.split(":")[1] || 0);
        const diff = now.getHours() * 60 + now.getMinutes() - (hh * 60 + mm);
        if (diff >= 0 && diff <= 60) {
          const badge = document.createElement("span");
          badge.className = "tl-now";
          badge.textContent = "지금";
          h3.appendChild(badge);
        }
      }
      const p = document.createElement("p");
      p.textContent = [ev.place, ev.note].filter(Boolean).join(" · ");
      body.append(h3, p);
      row.append(time, body);
      wrap.appendChild(row);
    });

    list.appendChild(wrap);

    if (todayItems.length) {
      const sub = document.createElement("div");
      sub.className = "sec-head";
      sub.style.margin = "22px 0 6px";
      const h = document.createElement("div");
      h.innerHTML = '<h2 style="font-size:15px">오늘 마감인 항목</h2>';
      sub.appendChild(h);
      list.appendChild(sub);
      todayItems.forEach((it, i) => list.appendChild(buildCard(it, i)));
    }

    if (!schedule.length && !todayItems.length) {
      const msg = state.q
        ? "검색어에 맞는 오늘 일정이 없어요."
        : "오늘은 잡힌 일정이 없어요.<br>여유로운 하루 보내세요.";
      list.innerHTML = '<div class="empty"><div class="empty-emoji">🌤️</div><p>' + msg + "</p></div>";
    }
  }

  function updateProgress(rows) {
    const wrap = $("#progressWrap");
    const dueSoon = (state.data.items || []).filter((it) => {
      const n = daysLeft(it.due);
      return n !== null && n >= 0 && n <= 14;
    });
    if (!dueSoon.length) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    const doneCount = dueSoon.filter((it) => isItemDone(it)).length;
    const pct = Math.round((doneCount / dueSoon.length) * 100);
    $("#progressText").textContent = "2주 안 마감 " + dueSoon.length + "건 중 " + doneCount + "건 완료";
    $("#progressPct").textContent = pct + "%";
    $("#progressFill").style.width = pct + "%";
  }

  /* ---------------- filters / tabs wiring ---------------- */
  function syncPills() {
    $$("#filters .pill").forEach((p) => {
      p.classList.toggle("is-active", p.dataset.status === state.status);
    });
  }

  function wire() {
    $$("#tabs .tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.cat = tab.dataset.cat;
        renderTabs();
        renderList();
      });
    });

    $$("#filters .pill").forEach((p) => {
      p.addEventListener("click", () => {
        state.status = p.dataset.status;
        syncPills();
        renderList();
      });
    });

    const search = $("#search");
    let t = null;
    search.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        state.q = search.value.trim();
        renderList();
      }, 120);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== search) {
        e.preventDefault();
        search.focus();
      }
      if (e.key === "Escape") {
        if (!$("#modal").hidden) closeModal();
        else if (document.activeElement === search) {
          search.value = "";
          state.q = "";
          search.blur();
          renderList();
        }
      }
    });

    $("#toAllBtn").addEventListener("click", () => {
      state.cat = "all";
      state.status = "all";
      state.q = "";
      $("#search").value = "";
      syncPills();
      renderTabs();
      renderList();
      scrollToWorkspace();
    });

    $("#resetBtn").addEventListener("click", () => {
      state.cat = "all";
      state.status = "all";
      state.q = "";
      $("#search").value = "";
      syncPills();
      renderTabs();
      renderList();
    });

    $("#themeBtn").addEventListener("click", toggleTheme);
    $$("#modal [data-close]").forEach((el) => el.addEventListener("click", closeModal));

    // smooth anchor for sticky header offset
    document.documentElement.style.scrollPaddingTop = "70px";
  }

  /* ---------------- modal ---------------- */
  function openModal() {
    const list = $("#routineList");
    list.innerHTML = "";
    (state.data.automations || []).forEach((name) => {
      const li = document.createElement("li");
      li.textContent = name;
      list.appendChild(li);
    });
    $("#modalSub").textContent = "총 " + (state.data.automations || []).length + "개 루틴이 정해진 시각에 돌고 있어요.";
    $("#modal").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    $("#modal").hidden = true;
    document.body.style.overflow = "";
  }

  /* ---------------- theme ---------------- */
  function applyTheme(mode) {
    document.documentElement.dataset.theme = mode;
    const dark = mode === "dark";
    $("#themeIcon").textContent = dark ? "☀️" : "🌙";
    const btn = $("#themeBtn");
    btn.setAttribute("aria-label", dark ? "라이트 모드로 전환" : "다크 모드로 전환");
    btn.title = dark ? "라이트 모드" : "다크 모드";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#201b17" : "#fbf4e8");
  }
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (e) { /* ignore */ }
  }

  /* ---------------- init ---------------- */
  function cssEscape(s) {
    return String(s).replace(/["\\]/g, "\\$&");
  }

  async function init() {
    let saved = "light";
    try {
      saved = localStorage.getItem(THEME_KEY) || "light";
    } catch (e) { /* ignore */ }
    applyTheme(saved);
    wire();

    try {
      const res = await fetch(DATA_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.data = await res.json();
    } catch (err) {
      $("#briefing").textContent =
        "데이터를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요. (" + err.message + ")";
      $("#updatedAt").textContent = "연결 오류";
      return;
    }

    renderHero();
    renderChips();
    renderUrgent();
    renderTabs();
    syncPills();
    renderList();

    // 다음 날짜가 되어도 D-day가 맞도록 자정에 한 번 더 그림
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 30);
    setTimeout(() => {
      renderHero();
      renderChips();
      renderUrgent();
      renderList();
    }, midnight - now);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
