/* ==========================================================================
   Compass · Lifestyle Plan
   A zero-build, local-first lifestyle planner.
   All data lives in localStorage under a single key.
   ========================================================================== */
(() => {
  "use strict";

  /* ----------------------------------------------------------------------
   * Constants & defaults
   * -------------------------------------------------------------------- */
  const STORAGE_KEY = "compass.lifestylePlan.v1";
  const DATA_VERSION = 1;

  const DEFAULT_AREAS = [
    { id: "health",  name: "Health",        icon: "\u{1F4AA}", colorVar: "--c-health" },
    { id: "career",  name: "Career",        icon: "\u{1F4BC}", colorVar: "--c-career" },
    { id: "finance", name: "Finances",      icon: "\u{1F4B0}", colorVar: "--c-finance" },
    { id: "love",    name: "Relationships", icon: "❤️", colorVar: "--c-love" },
    { id: "growth",  name: "Growth",        icon: "\u{1F4DA}", colorVar: "--c-growth" },
    { id: "fun",     name: "Leisure",       icon: "\u{1F3A8}", colorVar: "--c-fun" },
    { id: "home",    name: "Environment",   icon: "\u{1F3E1}", colorVar: "--c-home" },
    { id: "purpose", name: "Purpose",       icon: "\u{1F9ED}", colorVar: "--c-purpose" },
  ];

  const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  /* ----------------------------------------------------------------------
   * Tiny helpers
   * -------------------------------------------------------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  /* --- Local-date helpers (avoid UTC off-by-one issues) --- */
  function toISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  function fromISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const todayISO = () => toISO(new Date());
  function addDays(iso, n) {
    const d = fromISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }
  /** Monday of the week containing `iso`. */
  function startOfWeek(iso) {
    const d = fromISO(iso);
    const shift = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
    d.setDate(d.getDate() - shift);
    return toISO(d);
  }
  const fmtShort = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
  const fmtMedium = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
  const fmtLong = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  /** Paint a .fancy range input's filled-track percentage. */
  function paintRange(input) {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const pct = ((Number(input.value) - min) / (max - min)) * 100;
    input.style.setProperty("--pct", `${pct}%`);
  }

  function areaColor(area) {
    return getComputedStyle(document.documentElement).getPropertyValue(area.colorVar).trim() || "#888";
  }

  /* ----------------------------------------------------------------------
   * State (load / save / migrate)
   * -------------------------------------------------------------------- */
  function defaultState() {
    return {
      version: DATA_VERSION,
      onboarded: false,
      settings: { theme: "auto" },
      areas: DEFAULT_AREAS.map((a) => ({ ...a, score: 5 })),
      snapshots: [],          // [{ id, date, scores: {areaId: 1..10} }]
      goals: [],              // [{ id, areaId, title, why, target, progress, done, createdAt }]
      habits: [],             // [{ id, name, areaId, target, log: {iso: true}, createdAt }]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch {
      return defaultState();
    }
  }

  /** Defensive merge: tolerate missing keys from older/imported payloads. */
  function normalizeState(input) {
    const base = defaultState();
    if (!input || typeof input !== "object") return base;
    const s = { ...base, ...input };
    s.version = DATA_VERSION;
    s.settings = { ...base.settings, ...(input.settings || {}) };
    // Areas: keep the canonical 8, but adopt stored names/scores.
    s.areas = DEFAULT_AREAS.map((def) => {
      const found = Array.isArray(input.areas) ? input.areas.find((a) => a && a.id === def.id) : null;
      return {
        ...def,
        name: found && typeof found.name === "string" && found.name.trim() ? found.name.trim().slice(0, 40) : def.name,
        score: found ? clamp(Math.round(Number(found.score) || 5), 1, 10) : 5,
      };
    });
    s.snapshots = (Array.isArray(input.snapshots) ? input.snapshots : [])
      .filter((sn) => sn && sn.date && sn.scores)
      .map((sn) => ({ id: sn.id || uid(), date: sn.date, scores: { ...sn.scores } }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    s.goals = (Array.isArray(input.goals) ? input.goals : [])
      .filter((g) => g && g.title)
      .map((g) => ({
        id: g.id || uid(),
        areaId: DEFAULT_AREAS.some((a) => a.id === g.areaId) ? g.areaId : "growth",
        title: String(g.title).slice(0, 120),
        why: String(g.why || "").slice(0, 280),
        target: g.target || "",
        progress: clamp(Math.round(Number(g.progress) || 0), 0, 100),
        done: !!g.done,
        createdAt: g.createdAt || todayISO(),
      }));
    s.habits = (Array.isArray(input.habits) ? input.habits : [])
      .filter((h) => h && h.name)
      .map((h) => ({
        id: h.id || uid(),
        name: String(h.name).slice(0, 80),
        areaId: DEFAULT_AREAS.some((a) => a.id === h.areaId) ? h.areaId : "health",
        target: clamp(Math.round(Number(h.target) || 7), 1, 7),
        log: h.log && typeof h.log === "object" ? { ...h.log } : {},
        createdAt: h.createdAt || todayISO(),
      }));
    return s;
  }

  let state = loadState();

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      toast("Could not save — storage may be full");
    }
  }

  /* ----------------------------------------------------------------------
   * Sample data (for onboarding / exploration)
   * -------------------------------------------------------------------- */
  function sampleState() {
    const s = defaultState();
    s.onboarded = true;
    const today = todayISO();

    const scoresNow = { health: 6, career: 7, finance: 5, love: 8, growth: 6, fun: 4, home: 7, purpose: 5 };
    const scoresThen = { health: 5, career: 7, finance: 4, love: 7, growth: 5, fun: 4, home: 6, purpose: 4 };
    s.areas.forEach((a) => { a.score = scoresNow[a.id]; });
    s.snapshots = [
      { id: uid(), date: today, scores: { ...scoresNow } },
      { id: uid(), date: addDays(today, -28), scores: { ...scoresThen } },
    ];

    s.goals = [
      { id: uid(), areaId: "health", title: "Run a 10k without stopping", why: "Energy and confidence carry into everything else.", target: addDays(today, 75), progress: 40, done: false, createdAt: addDays(today, -30) },
      { id: uid(), areaId: "finance", title: "Build a 3-month emergency fund", why: "Breathing room turns crises into inconveniences.", target: addDays(today, 140), progress: 55, done: false, createdAt: addDays(today, -45) },
      { id: uid(), areaId: "fun", title: "Plan one proper adventure this quarter", why: "Leisure scored lowest on my wheel — time to fix that.", target: addDays(today, 40), progress: 15, done: false, createdAt: addDays(today, -10) },
      { id: uid(), areaId: "growth", title: "Finish the photography course", why: "", target: "", progress: 100, done: true, createdAt: addDays(today, -80) },
    ];

    const mkLog = (days, rate, seed) => {
      const log = {};
      let x = seed;
      for (let i = days; i >= 0; i -= 1) {
        x = (x * 48271) % 2147483647; // deterministic pseudo-random
        const iso = addDays(today, -i);
        if (x / 2147483647 < rate || i <= 2) log[iso] = true;
      }
      return log;
    };

    s.habits = [
      { id: uid(), name: "20-minute walk", areaId: "health", target: 7, log: mkLog(34, 0.85, 7), createdAt: addDays(today, -34) },
      { id: uid(), name: "Read 10 pages", areaId: "growth", target: 5, log: mkLog(28, 0.7, 99), createdAt: addDays(today, -28) },
      { id: uid(), name: "No-spend day", areaId: "finance", target: 4, log: mkLog(21, 0.5, 1234), createdAt: addDays(today, -21) },
      { id: uid(), name: "Call a friend", areaId: "love", target: 2, log: mkLog(28, 0.3, 55), createdAt: addDays(today, -28) },
    ];
    return s;
  }

  /* ----------------------------------------------------------------------
   * Derived data
   * -------------------------------------------------------------------- */
  const avgScore = (scores) => {
    const vals = Object.values(scores);
    if (!vals.length) return 0;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  };

  /** Consecutive-day streaks for a habit. Today not yet ticked doesn't break the run. */
  function habitStreaks(habit) {
    const days = Object.keys(habit.log).filter((k) => habit.log[k]).sort();
    if (!days.length) return { current: 0, best: 0 };
    let best = 1, run = 1;
    for (let i = 1; i < days.length; i += 1) {
      run = days[i] === addDays(days[i - 1], 1) ? run + 1 : 1;
      if (run > best) best = run;
    }
    let current = 0;
    let cursor = habit.log[todayISO()] ? todayISO() : addDays(todayISO(), -1);
    while (habit.log[cursor]) {
      current += 1;
      cursor = addDays(cursor, -1);
    }
    return { current, best };
  }

  function weekCount(habit, weekStart) {
    let n = 0;
    for (let i = 0; i < 7; i += 1) if (habit.log[addDays(weekStart, i)]) n += 1;
    return n;
  }

  /* ----------------------------------------------------------------------
   * Theme
   * -------------------------------------------------------------------- */
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function applyTheme() {
    const pref = state.settings.theme;
    const dark = pref === "dark" || (pref === "auto" && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }
  darkQuery.addEventListener("change", () => { if (state.settings.theme === "auto") { applyTheme(); renderAll(); } });

  $("#theme-toggle").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme === "dark";
    state.settings.theme = dark ? "light" : "dark";
    save();
    applyTheme();
    renderAll(); // wheel colours are resolved at render time
  });

  /* ----------------------------------------------------------------------
   * Toast
   * -------------------------------------------------------------------- */
  function toast(message) {
    const region = $("#toast-region");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    region.append(el);
    setTimeout(() => {
      el.classList.add("leaving");
      setTimeout(() => el.remove(), 300);
    }, 2400);
  }

  /* ----------------------------------------------------------------------
   * Confirm dialog (promise-based)
   * -------------------------------------------------------------------- */
  function confirmDialog(message, confirmLabel = "Confirm") {
    return new Promise((resolve) => {
      const dlg = $("#confirm-dialog");
      $("#confirm-message").textContent = message;
      const yes = $("#confirm-yes");
      yes.textContent = confirmLabel;
      const onYes = () => { cleanup(); dlg.close(); resolve(true); };
      const onClose = () => { cleanup(); resolve(false); };
      function cleanup() {
        yes.removeEventListener("click", onYes);
        dlg.removeEventListener("close", onClose);
      }
      yes.addEventListener("click", onYes);
      dlg.addEventListener("close", onClose);
      dlg.showModal();
    });
  }

  // Generic [data-close] buttons inside dialogs
  $$("dialog [data-close]").forEach((btn) =>
    btn.addEventListener("click", () => btn.closest("dialog").close()));

  /* ----------------------------------------------------------------------
   * Navigation / routing
   * -------------------------------------------------------------------- */
  const VIEWS = ["dashboard", "balance", "goals", "habits"];
  let currentView = "dashboard";

  function setView(name, pushHash = true) {
    if (!VIEWS.includes(name)) name = "dashboard";
    currentView = name;
    VIEWS.forEach((v) => { $(`#view-${v}`).hidden = v !== name; });
    $$(".nav-btn").forEach((b) => {
      if (b.dataset.view === name) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    if (pushHash && location.hash !== `#/${name}`) {
      history.replaceState(null, "", `#/${name}`);
    }
    renderView(name);
  }

  $$(".nav-btn").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-view-link]");
    if (link) setView(link.dataset.viewLink);
  });
  window.addEventListener("hashchange", () => setView(location.hash.replace("#/", ""), false));

  /* ----------------------------------------------------------------------
   * Wheel of life — hand-rolled SVG
   * -------------------------------------------------------------------- */
  const SVG_NS = "http://www.w3.org/2000/svg";

  function polar(cx, cy, r, angleDeg) {
    const a = ((angleDeg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }

  /**
   * Render the wheel into an <svg>.
   * opts: { interactive, compare: {areaId: score} | null, showLabels }
   */
  function renderWheel(svg, opts = {}) {
    const { interactive = false, compare = null, showLabels = true } = opts;
    const cx = 160, cy = 160, maxR = showLabels ? 132 : 148;
    const n = state.areas.length;
    const step = 360 / n;
    svg.textContent = "";

    const mk = (tag, attrs) => {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      return el;
    };

    const gridColor = getComputedStyle(document.documentElement).getPropertyValue("--border").trim();
    const mutedColor = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim();

    // Grid rings
    for (let ring = 2; ring <= 10; ring += 2) {
      svg.append(mk("circle", {
        cx, cy, r: (maxR * ring) / 10,
        fill: "none", stroke: gridColor, "stroke-width": ring === 10 ? 1.4 : 1,
      }));
    }

    // Filled segments
    state.areas.forEach((area, i) => {
      const a0 = i * step + 1.5;
      const a1 = (i + 1) * step - 1.5;
      const r = (maxR * area.score) / 10;
      const [x0, y0] = polar(cx, cy, r, a0);
      const [x1, y1] = polar(cx, cy, r, a1);
      const seg = mk("path", {
        d: `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`,
        fill: areaColor(area),
        "fill-opacity": "0.82",
        class: interactive ? "wheel-segment" : "",
        "data-area": area.id,
      });
      const title = mk("title", {});
      title.textContent = `${area.name}: ${area.score}/10`;
      seg.append(title);
      svg.append(seg);

      // Invisible full-wedge hit area so low scores stay easy to tap
      if (interactive) {
        const [hx0, hy0] = polar(cx, cy, maxR, a0);
        const [hx1, hy1] = polar(cx, cy, maxR, a1);
        const hit = mk("path", {
          d: `M ${cx} ${cy} L ${hx0.toFixed(2)} ${hy0.toFixed(2)} A ${maxR} ${maxR} 0 0 1 ${hx1.toFixed(2)} ${hy1.toFixed(2)} Z`,
          fill: "transparent",
          class: "wheel-segment",
          "data-area": area.id,
        });
        svg.append(hit);
      }
    });

    // Comparison outline (previous snapshot) — radar-style dashed polygon
    if (compare) {
      const pts = state.areas.map((area, i) => {
        const mid = i * step + step / 2;
        const r = (maxR * (compare[area.id] || 0)) / 10;
        const [x, y] = polar(cx, cy, r, mid);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      svg.append(mk("polygon", {
        points: pts.join(" "),
        fill: "none",
        stroke: mutedColor,
        "stroke-width": 1.6,
        "stroke-dasharray": "5 4",
        "stroke-linejoin": "round",
      }));
    }

    // Labels (emoji) around the rim
    if (showLabels) {
      state.areas.forEach((area, i) => {
        const mid = i * step + step / 2;
        const [x, y] = polar(cx, cy, maxR + 16, mid);
        const t = mk("text", {
          x: x.toFixed(1), y: y.toFixed(1),
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-size": "16",
          "aria-hidden": "true",
        });
        t.textContent = area.icon;
        const title = mk("title", {});
        title.textContent = area.name;
        t.append(title);
        svg.append(t);
      });
    }

    if (interactive) {
      svg.onclick = (e) => {
        const seg = e.target.closest("[data-area]");
        if (!seg) return;
        const pt = svg.createSVGPoint();
        pt.x = e.clientX; pt.y = e.clientY;
        const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
        const dist = Math.hypot(loc.x - cx, loc.y - cy);
        const score = clamp(Math.round((dist / maxR) * 10), 1, 10);
        const area = state.areas.find((a) => a.id === seg.dataset.area);
        if (!area) return;
        area.score = score;
        save();
        renderBalance();
        renderDashboard();
      };
    }
  }

  /* ----------------------------------------------------------------------
   * View: Dashboard
   * -------------------------------------------------------------------- */
  const CHECK_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" fill="currentColor"/></svg>`;

  function greeting() {
    const h = new Date().getHours();
    if (h < 5) return "Burning the midnight oil";
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  }

  function renderDashboard() {
    $("#dash-title").textContent = greeting();
    $("#dash-date").textContent = fmtLong.format(new Date());

    /* Today’s habits */
    const list = $("#dash-today-list");
    const today = todayISO();
    if (!state.habits.length) {
      $("#dash-today-count").textContent = "";
      list.innerHTML = `<li class="empty-state" style="display:block">
        <span class="empty-art" aria-hidden="true">\u{1F331}</span>
        <h3>No habits yet</h3>
        <p>Habits are the engine of your plan. Add your first one and check it off today.</p>
        <button type="button" class="btn primary" data-view-link="habits">Create a habit</button>
      </li>`;
    } else {
      const doneCount = state.habits.filter((h) => h.log[today]).length;
      $("#dash-today-count").textContent = `${doneCount} / ${state.habits.length} done`;
      list.innerHTML = state.habits.map((h) => {
        const area = state.areas.find((a) => a.id === h.areaId);
        const done = !!h.log[today];
        const { current } = habitStreaks(h);
        const streak = current > 0
          ? `<span class="streak-tag ${current >= 7 ? "hot" : ""}" title="Current streak">\u{1F525} ${current} day${current === 1 ? "" : "s"}</span>`
          : "";
        return `<li class="${done ? "done" : ""}" style="--area-color:${areaColor(area)}">
          <button type="button" class="check-circle" data-habit="${h.id}" aria-pressed="${done}"
            aria-label="${esc(h.name)} — mark ${done ? "not done" : "done"} for today">${CHECK_SVG}</button>
          <span class="today-name">${esc(h.name)}</span>
          ${streak}
        </li>`;
      }).join("");
      $$(".check-circle", list).forEach((btn) =>
        btn.addEventListener("click", () => toggleHabitDay(btn.dataset.habit, today)));
    }

    /* Balance mini-wheel */
    renderWheel($("#dash-wheel"), { showLabels: false });
    const avg = avgScore(Object.fromEntries(state.areas.map((a) => [a.id, a.score])));
    $("#dash-balance-avg").textContent = `${avg.toFixed(1)} / 10`;
    const lowest = [...state.areas].sort((a, b) => a.score - b.score)[0];
    $("#dash-balance-hint").textContent = state.snapshots.length
      ? `${lowest.name} is your lowest area (${lowest.score}/10) — a small goal there could lift the whole wheel.`
      : "Rate your areas in Balance and save your first snapshot.";

    /* Goals in motion */
    const active = state.goals
      .filter((g) => !g.done)
      .sort((a, b) => (a.target || "9999") < (b.target || "9999") ? -1 : 1)
      .slice(0, 3);
    const goalList = $("#dash-goal-list");
    if (!active.length) {
      goalList.innerHTML = `<li class="hint">Nothing in motion. <button type="button" class="text-btn" data-view-link="goals">Set a goal</button> for the area that needs you most.</li>`;
    } else {
      goalList.innerHTML = active.map((g) => {
        const area = state.areas.find((a) => a.id === g.areaId);
        return `<li style="--area-color:${areaColor(area)}">
          <span class="gm-title">${area.icon} ${esc(g.title)}</span>
          <div class="progress-track" role="progressbar" aria-valuenow="${g.progress}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(g.title)} progress">
            <div class="progress-fill" style="width:${g.progress}%"></div>
          </div>
        </li>`;
      }).join("");
    }

    /* Week stats */
    const ws = startOfWeek(today);
    let scheduled = 0, achieved = 0;
    state.habits.forEach((h) => {
      scheduled += h.target;
      achieved += Math.min(weekCount(h, ws), h.target);
    });
    const pct = scheduled ? Math.round((achieved / scheduled) * 100) : 0;
    const bestCurrent = state.habits.reduce((m, h) => Math.max(m, habitStreaks(h).current), 0);
    const activeGoals = state.goals.filter((g) => !g.done).length;
    const doneGoals = state.goals.filter((g) => g.done).length;
    $("#dash-week-stats").innerHTML = `
      <div class="stat"><div class="stat-value">${pct}%</div><div class="stat-label">weekly habit target met</div></div>
      <div class="stat"><div class="stat-value">\u{1F525} ${bestCurrent}</div><div class="stat-label">longest current streak (days)</div></div>
      <div class="stat"><div class="stat-value">${activeGoals}</div><div class="stat-label">goals in motion</div></div>
      <div class="stat"><div class="stat-value">${doneGoals}</div><div class="stat-label">goals completed</div></div>`;
  }

  /* ----------------------------------------------------------------------
   * View: Balance
   * -------------------------------------------------------------------- */
  let compareSnapshotId = null;

  /** Snapshot used for the dashed overlay: an explicit pick, else the most
   *  recent snapshot from before today (comparing against today's own
   *  snapshot would just trace the current wheel). */
  function comparisonSnapshot() {
    if (compareSnapshotId) {
      const sn = state.snapshots.find((s) => s.id === compareSnapshotId);
      if (sn) return sn;
    }
    return state.snapshots.find((s) => s.date < todayISO()) || null;
  }

  function renderBalance() {
    const compareSn = comparisonSnapshot();
    renderWheel($("#balance-wheel"), { interactive: true, compare: compareSn ? compareSn.scores : null });

    const stack = $("#area-sliders");
    stack.innerHTML = state.areas.map((a) => `
      <div class="slider-row" style="--area-color:${areaColor(a)}">
        <label for="slider-${a.id}"><span class="area-dot" aria-hidden="true"></span>${a.icon} ${esc(a.name)}</label>
        <output id="out-${a.id}" for="slider-${a.id}">${a.score}</output>
        <input type="range" class="fancy" id="slider-${a.id}" min="1" max="10" step="1" value="${a.score}"
          aria-label="${esc(a.name)} satisfaction, 1 to 10" data-area="${a.id}" />
      </div>`).join("");
    $$("input[type=range]", stack).forEach((input) => {
      paintRange(input);
      input.addEventListener("input", () => {
        paintRange(input);
        const area = state.areas.find((a) => a.id === input.dataset.area);
        area.score = Number(input.value);
        $(`#out-${area.id}`).textContent = area.score;
        const sn = comparisonSnapshot();
        renderWheel($("#balance-wheel"), { interactive: true, compare: sn ? sn.scores : null });
      });
      input.addEventListener("change", () => { save(); renderDashboard(); });
    });

    const hint = $("#wheel-hint");
    hint.textContent = compareSn
      ? `Dashed outline: snapshot from ${fmtMedium.format(fromISO(compareSn.date))}.`
      : "Tap a segment to set its score, or use the sliders.";

    /* Snapshot history */
    const ul = $("#snapshot-list");
    if (!state.snapshots.length) {
      ul.innerHTML = `<li class="hint" style="border:none">No snapshots yet. Adjust the wheel above, then press “Save snapshot” to record today’s balance.</li>`;
      return;
    }
    ul.innerHTML = state.snapshots.map((sn) => {
      const bars = state.areas.map((a) => {
        const v = sn.scores[a.id] || 0;
        return `<i style="--area-color:${areaColor(a)};height:${v * 10}%" title="${esc(a.name)}: ${v}"></i>`;
      }).join("");
      const comparing = compareSnapshotId === sn.id;
      return `<li data-comparing="${comparing}">
        <span class="snap-date">${fmtMedium.format(fromISO(sn.date))}</span>
        <span class="snap-avg">avg ${avgScore(sn.scores).toFixed(1)}</span>
        <span class="snap-spark" aria-hidden="true">${bars}</span>
        <span class="snap-actions">
          <button type="button" class="text-btn" data-compare="${sn.id}" aria-pressed="${comparing}">
            ${comparing ? "Comparing" : "Compare"}</button>
          <button type="button" class="text-btn" data-del-snap="${sn.id}" aria-label="Delete snapshot from ${fmtMedium.format(fromISO(sn.date))}">Delete</button>
        </span>
      </li>`;
    }).join("");
    $$("[data-compare]", ul).forEach((b) => b.addEventListener("click", () => {
      compareSnapshotId = compareSnapshotId === b.dataset.compare ? null : b.dataset.compare;
      renderBalance();
    }));
    $$("[data-del-snap]", ul).forEach((b) => b.addEventListener("click", async () => {
      if (await confirmDialog("Delete this snapshot? This can’t be undone.", "Delete")) {
        state.snapshots = state.snapshots.filter((s) => s.id !== b.dataset.delSnap);
        if (compareSnapshotId === b.dataset.delSnap) compareSnapshotId = null;
        save();
        renderBalance();
        toast("Snapshot deleted");
      }
    }));
  }

  $("#save-snapshot-btn").addEventListener("click", () => {
    const date = todayISO();
    const scores = Object.fromEntries(state.areas.map((a) => [a.id, a.score]));
    const existing = state.snapshots.find((s) => s.date === date);
    if (existing) existing.scores = scores;
    else state.snapshots.unshift({ id: uid(), date, scores });
    state.snapshots.sort((a, b) => (a.date < b.date ? 1 : -1));
    save();
    renderBalance();
    renderDashboard();
    toast(existing ? "Today’s snapshot updated" : "Snapshot saved");
  });

  /* Rename areas */
  $("#edit-areas-btn").addEventListener("click", () => {
    const wrap = $("#areas-fields");
    wrap.innerHTML = state.areas.map((a) => `
      <div class="field">
        <label for="area-name-${a.id}">${a.icon} ${esc(DEFAULT_AREAS.find((d) => d.id === a.id).name)}</label>
        <input type="text" id="area-name-${a.id}" data-area="${a.id}" value="${esc(a.name)}" maxlength="40" required />
      </div>`).join("");
    $("#areas-dialog").showModal();
  });
  $("#areas-form").addEventListener("submit", () => {
    $$("#areas-fields input").forEach((input) => {
      const area = state.areas.find((a) => a.id === input.dataset.area);
      const v = input.value.trim();
      if (v) area.name = v.slice(0, 40);
    });
    save();
    renderAll();
    toast("Areas renamed");
  });

  /* ----------------------------------------------------------------------
   * View: Goals
   * -------------------------------------------------------------------- */
  let goalFilter = "all";
  let editingGoalId = null;

  function renderGoals() {
    /* Filter chips */
    const chips = $("#goal-filters");
    const counts = {};
    state.goals.forEach((g) => { if (!g.done) counts[g.areaId] = (counts[g.areaId] || 0) + 1; });
    chips.innerHTML = [
      `<button type="button" class="chip" data-filter="all" aria-pressed="${goalFilter === "all"}">All</button>`,
      ...state.areas.map((a) =>
        `<button type="button" class="chip" data-filter="${a.id}" aria-pressed="${goalFilter === a.id}"
           style="--area-color:${areaColor(a)}">${a.icon} ${esc(a.name)}${counts[a.id] ? ` · ${counts[a.id]}` : ""}</button>`),
    ].join("");
    $$(".chip", chips).forEach((c) => c.addEventListener("click", () => {
      goalFilter = goalFilter === c.dataset.filter ? "all" : c.dataset.filter;
      renderGoals();
    }));

    const match = (g) => goalFilter === "all" || g.areaId === goalFilter;
    const active = state.goals.filter((g) => !g.done && match(g))
      .sort((a, b) => ((a.target || "9999") < (b.target || "9999") ? -1 : 1));
    const done = state.goals.filter((g) => g.done && match(g));

    const listEl = $("#goal-list");
    if (!active.length) {
      listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
        <span class="empty-art" aria-hidden="true">\u{1F3AF}</span>
        <h3>${state.goals.length ? "Nothing here" : "No goals yet"}</h3>
        <p>${state.goals.length
          ? "No active goals match this filter."
          : "Look at your wheel, pick the area that needs you most, and set one specific, dated goal."}</p>
        <button type="button" class="btn primary" id="empty-add-goal">+ New goal</button>
      </div>`;
      $("#empty-add-goal").addEventListener("click", () => openGoalDialog());
    } else {
      listEl.innerHTML = active.map(goalCardHTML).join("");
      wireGoalCards(listEl);
    }

    const doneWrap = $("#done-goals-wrap");
    doneWrap.hidden = !done.length;
    if (done.length) {
      $("#done-goals-summary").textContent = `Completed goals (${done.length})`;
      const doneEl = $("#done-goal-list");
      doneEl.innerHTML = done.map(goalCardHTML).join("");
      wireGoalCards(doneEl);
    }
  }

  function goalCardHTML(g) {
    const area = state.areas.find((a) => a.id === g.areaId);
    let dateLabel = "";
    if (g.target) {
      const days = Math.round((fromISO(g.target) - fromISO(todayISO())) / 86400000);
      const when = fmtMedium.format(fromISO(g.target));
      dateLabel = g.done ? `Target was ${when}`
        : days < 0 ? `<span class="overdue">${Math.abs(days)}d overdue · ${when}</span>`
        : days === 0 ? `<strong>Due today</strong>`
        : `${days}d left · ${when}`;
    }
    return `<article class="card goal-card ${g.done ? "completed" : ""}" style="--area-color:${areaColor(area)}">
      <span class="goal-area">${area.icon} ${esc(area.name)}</span>
      <h3>${esc(g.title)}</h3>
      ${g.why ? `<p class="goal-why">${esc(g.why)}</p>` : ""}
      ${dateLabel ? `<div class="goal-meta"><span>${dateLabel}</span></div>` : ""}
      ${g.done ? "" : `
      <div class="goal-progress-row">
        <input type="range" class="fancy" min="0" max="100" step="5" value="${g.progress}"
          aria-label="Progress for ${esc(g.title)}" data-progress="${g.id}" />
        <output>${g.progress}%</output>
      </div>`}
      <div class="goal-actions">
        <button type="button" class="btn ghost" data-toggle-done="${g.id}">${g.done ? "Reopen" : "Mark complete"}</button>
        <button type="button" class="text-btn" data-edit-goal="${g.id}">Edit</button>
        <button type="button" class="text-btn" data-del-goal="${g.id}" aria-label="Delete goal ${esc(g.title)}">Delete</button>
      </div>
    </article>`;
  }

  function wireGoalCards(root) {
    $$("[data-progress]", root).forEach((input) => {
      paintRange(input);
      input.addEventListener("input", () => {
        paintRange(input);
        input.nextElementSibling.textContent = `${input.value}%`;
      });
      input.addEventListener("change", () => {
        const g = state.goals.find((x) => x.id === input.dataset.progress);
        g.progress = Number(input.value);
        save();
        renderDashboard();
        if (g.progress === 100) toast("100% — mark it complete when you’re ready \u{1F389}");
      });
    });
    $$("[data-toggle-done]", root).forEach((b) => b.addEventListener("click", () => {
      const g = state.goals.find((x) => x.id === b.dataset.toggleDone);
      g.done = !g.done;
      if (g.done) g.progress = 100;
      save();
      renderGoals();
      renderDashboard();
      toast(g.done ? "Goal completed — well earned \u{1F389}" : "Goal reopened");
    }));
    $$("[data-edit-goal]", root).forEach((b) => b.addEventListener("click", () =>
      openGoalDialog(state.goals.find((x) => x.id === b.dataset.editGoal))));
    $$("[data-del-goal]", root).forEach((b) => b.addEventListener("click", async () => {
      if (await confirmDialog("Delete this goal? This can’t be undone.", "Delete")) {
        state.goals = state.goals.filter((x) => x.id !== b.dataset.delGoal);
        save();
        renderGoals();
        renderDashboard();
        toast("Goal deleted");
      }
    }));
  }

  function fillAreaSelect(select, selectedId) {
    select.innerHTML = state.areas.map((a) =>
      `<option value="${a.id}" ${a.id === selectedId ? "selected" : ""}>${a.icon} ${esc(a.name)}</option>`).join("");
  }

  function openGoalDialog(goal = null) {
    editingGoalId = goal ? goal.id : null;
    $("#goal-dialog-title").textContent = goal ? "Edit goal" : "New goal";
    $("#goal-save-btn").textContent = goal ? "Save changes" : "Save goal";
    fillAreaSelect($("#goal-area-input"), goal ? goal.areaId : (goalFilter !== "all" ? goalFilter : "health"));
    $("#goal-title-input").value = goal ? goal.title : "";
    $("#goal-why-input").value = goal ? goal.why : "";
    $("#goal-date-input").value = goal ? goal.target : "";
    $("#goal-form-error").hidden = true;
    $("#goal-dialog").showModal();
  }

  $("#add-goal-btn").addEventListener("click", () => openGoalDialog());

  $("#goal-form").addEventListener("submit", (e) => {
    const title = $("#goal-title-input").value.trim();
    if (!title) {
      e.preventDefault();
      const err = $("#goal-form-error");
      err.textContent = "Give your goal a name.";
      err.hidden = false;
      $("#goal-title-input").focus();
      return;
    }
    const data = {
      title: title.slice(0, 120),
      areaId: $("#goal-area-input").value,
      why: $("#goal-why-input").value.trim().slice(0, 280),
      target: $("#goal-date-input").value,
    };
    if (editingGoalId) {
      Object.assign(state.goals.find((g) => g.id === editingGoalId), data);
      toast("Goal updated");
    } else {
      state.goals.push({ id: uid(), ...data, progress: 0, done: false, createdAt: todayISO() });
      toast("Goal added");
    }
    save();
    renderGoals();
    renderDashboard();
  });

  /* ----------------------------------------------------------------------
   * View: Habits
   * -------------------------------------------------------------------- */
  let weekOffset = 0; // 0 = current week
  let editingHabitId = null;

  function toggleHabitDay(habitId, iso) {
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit) return;
    if (habit.log[iso]) delete habit.log[iso];
    else habit.log[iso] = true;
    save();
    renderDashboard();
    if (currentView === "habits") renderHabits();
  }

  function renderHabits() {
    const weekStart = addDays(startOfWeek(todayISO()), weekOffset * 7);
    const weekEnd = addDays(weekStart, 6);
    const today = todayISO();

    $("#week-range").textContent =
      `${fmtShort.format(fromISO(weekStart))} – ${fmtMedium.format(fromISO(weekEnd))}`;
    $("#week-today").disabled = weekOffset === 0;

    /* Header row */
    const head = $("#habit-table-head");
    head.innerHTML = `<th scope="col" class="habit-cell-name"><span class="visually-hidden">Habit</span></th>` +
      DAY_LABELS.map((label, i) => {
        const iso = addDays(weekStart, i);
        const isToday = iso === today;
        return `<th scope="col" class="${isToday ? "today-col" : ""}">${label}<span class="dom">${fromISO(iso).getDate()}</span></th>`;
      }).join("");

    const body = $("#habit-table-body");
    const empty = $("#habits-empty");
    if (!state.habits.length) {
      body.innerHTML = "";
      $("#habit-table").style.display = "none";
      empty.hidden = false;
      empty.innerHTML = `
        <span class="empty-art" aria-hidden="true">\u{1F331}</span>
        <h3>Build your week</h3>
        <p>Pick one or two small, repeatable actions — a walk, ten pages, a call. Consistency beats intensity.</p>
        <button type="button" class="btn primary" id="empty-add-habit">+ New habit</button>`;
      $("#empty-add-habit").addEventListener("click", () => openHabitDialog());
      return;
    }
    $("#habit-table").style.display = "";
    empty.hidden = true;

    body.innerHTML = state.habits.map((h) => {
      const area = state.areas.find((a) => a.id === h.areaId);
      const { current, best } = habitStreaks(h);
      const count = weekCount(h, weekStart);
      const met = count >= h.target;
      const cells = DAY_LABELS.map((label, i) => {
        const iso = addDays(weekStart, i);
        const checked = !!h.log[iso];
        const future = iso > today;
        const isToday = iso === today;
        return `<td class="${isToday ? "today-col" : ""}">
          <button type="button" class="day-toggle" data-habit="${h.id}" data-date="${iso}"
            aria-pressed="${checked}" ${future ? "disabled" : ""}
            aria-label="${esc(h.name)}, ${label} ${fromISO(iso).getDate()}${checked ? ", completed" : ""}">${CHECK_SVG}</button>
        </td>`;
      }).join("");
      return `<tr style="--area-color:${areaColor(area)}">
        <th scope="row" class="habit-cell-name">
          <button type="button" class="habit-name-btn" data-edit-habit="${h.id}" title="Edit ${esc(h.name)}">${area.icon} ${esc(h.name)}</button>
          <span class="habit-sub">
            <span class="${met ? "met" : ""}">${count}/${h.target} this week${met ? " ✓" : ""}</span>
            <span title="Current streak">\u{1F525} ${current}</span>
            <span title="Best streak">best ${best}</span>
          </span>
        </th>
        ${cells}
      </tr>`;
    }).join("");

    $$(".day-toggle", body).forEach((btn) =>
      btn.addEventListener("click", () => toggleHabitDay(btn.dataset.habit, btn.dataset.date)));
    $$("[data-edit-habit]", body).forEach((btn) =>
      btn.addEventListener("click", () => openHabitDialog(state.habits.find((h) => h.id === btn.dataset.editHabit))));
  }

  $("#week-prev").addEventListener("click", () => { weekOffset -= 1; renderHabits(); });
  $("#week-next").addEventListener("click", () => { weekOffset += 1; renderHabits(); });
  $("#week-today").addEventListener("click", () => { weekOffset = 0; renderHabits(); });

  function openHabitDialog(habit = null) {
    editingHabitId = habit ? habit.id : null;
    $("#habit-dialog-title").textContent = habit ? "Edit habit" : "New habit";
    $("#habit-save-btn").textContent = habit ? "Save changes" : "Save habit";
    $("#habit-delete-btn").hidden = !habit;
    fillAreaSelect($("#habit-area-input"), habit ? habit.areaId : "health");
    $("#habit-name-input").value = habit ? habit.name : "";
    $("#habit-target-input").value = habit ? habit.target : 7;
    paintRange($("#habit-target-input"));
    $("#habit-target-output").textContent = `${habit ? habit.target : 7}×`;
    $("#habit-form-error").hidden = true;
    $("#habit-dialog").showModal();
  }

  $("#add-habit-btn").addEventListener("click", () => openHabitDialog());
  $("#habit-target-input").addEventListener("input", (e) => {
    paintRange(e.target);
    $("#habit-target-output").textContent = `${e.target.value}×`;
  });

  $("#habit-form").addEventListener("submit", (e) => {
    const name = $("#habit-name-input").value.trim();
    if (!name) {
      e.preventDefault();
      const err = $("#habit-form-error");
      err.textContent = "Give your habit a name.";
      err.hidden = false;
      $("#habit-name-input").focus();
      return;
    }
    const data = {
      name: name.slice(0, 80),
      areaId: $("#habit-area-input").value,
      target: clamp(Number($("#habit-target-input").value), 1, 7),
    };
    if (editingHabitId) {
      Object.assign(state.habits.find((h) => h.id === editingHabitId), data);
      toast("Habit updated");
    } else {
      state.habits.push({ id: uid(), ...data, log: {}, createdAt: todayISO() });
      toast("Habit added — see you tomorrow too");
    }
    save();
    renderHabits();
    renderDashboard();
  });

  $("#habit-delete-btn").addEventListener("click", async () => {
    $("#habit-dialog").close();
    if (await confirmDialog("Delete this habit and its whole history?", "Delete")) {
      state.habits = state.habits.filter((h) => h.id !== editingHabitId);
      save();
      renderHabits();
      renderDashboard();
      toast("Habit deleted");
    }
  });

  /* ----------------------------------------------------------------------
   * Settings, export / import, reset
   * -------------------------------------------------------------------- */
  $("#settings-btn").addEventListener("click", () => {
    $("#theme-select").value = state.settings.theme;
    $("#settings-dialog").showModal();
  });

  $("#theme-select").addEventListener("change", (e) => {
    state.settings.theme = e.target.value;
    save();
    applyTheme();
    renderAll();
  });

  $("#export-btn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lifestyle-plan-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Backup exported");
  });

  $("#import-btn").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || (!parsed.areas && !parsed.habits && !parsed.goals)) {
        throw new Error("not a Compass backup");
      }
      if (!(await confirmDialog("Importing will replace everything currently stored here. Continue?", "Import"))) return;
      state = normalizeState(parsed);
      state.onboarded = true;
      save();
      applyTheme();
      $("#settings-dialog").close();
      renderAll();
      toast("Backup imported");
    } catch {
      toast("That file doesn’t look like a Compass backup");
    }
  });

  $("#sample-btn").addEventListener("click", async () => {
    if (state.habits.length || state.goals.length || state.snapshots.length) {
      if (!(await confirmDialog("Loading sample data will replace your current plan. Continue?", "Replace"))) return;
    }
    const theme = state.settings.theme;
    state = sampleState();
    state.settings.theme = theme;
    save();
    $("#settings-dialog").close();
    renderAll();
    toast("Sample plan loaded");
  });

  $("#reset-btn").addEventListener("click", async () => {
    if (await confirmDialog("Erase all areas, goals, habits and snapshots stored in this browser? Export a backup first if in doubt.", "Erase everything")) {
      const theme = state.settings.theme;
      state = defaultState();
      state.onboarded = true;
      state.settings.theme = theme;
      save();
      $("#settings-dialog").close();
      renderAll();
      toast("Fresh start — the compass is yours");
    }
  });

  /* ----------------------------------------------------------------------
   * Onboarding
   * -------------------------------------------------------------------- */
  function maybeOnboard() {
    if (state.onboarded) return;
    const dlg = $("#onboard-dialog");
    $("#onboard-sample").addEventListener("click", () => {
      state = sampleState();
      save();
      applyTheme();
      renderAll();
      dlg.close();
      toast("Sample plan loaded — make it yours");
    });
    $("#onboard-fresh").addEventListener("click", () => {
      state.onboarded = true;
      save();
      dlg.close();
      setView("balance");
      toast("Start by rating your wheel");
    });
    dlg.showModal();
  }

  /* ----------------------------------------------------------------------
   * Render orchestration & boot
   * -------------------------------------------------------------------- */
  function renderView(name) {
    if (name === "dashboard") renderDashboard();
    else if (name === "balance") renderBalance();
    else if (name === "goals") renderGoals();
    else if (name === "habits") renderHabits();
  }

  function renderAll() {
    renderDashboard();
    renderBalance();
    renderGoals();
    renderHabits();
  }

  applyTheme();
  renderAll();
  setView(location.hash.replace("#/", "") || "dashboard", false);
  maybeOnboard();

  // Keep "today" fresh if the tab stays open across midnight or regains focus.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) renderView(currentView);
  });
})();
