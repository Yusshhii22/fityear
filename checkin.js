// ===== FitYear daily check-in + personal plan (5 questions) =====
// All data stays on the device (localStorage). Streak is derived from check-ins, never stored.
// Loaded before app.js; uses app.js globals (state, render, esc, toast, confetti…) only at call time.

/* ================= Storage wrapper ================= */

const QP_KEYS = {
  answers: "fityear_qp_answers",   // the 5 answers + targets
  plan: "fityear_qp_plan",         // the current 7-day week
  checkins: "fityear_checkins",    // { "YYYY-MM-DD": { workout, protein, logged_at } }
  weights: "fityear_weightlog",    // { "YYYY-MM-DD": kg }
  meta: "fityear_ci_meta",         // small UI flags (e.g. install tip dismissed)
};

const FYStore = {
  get(key, fallback = null) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch { return false; }
  },
  // Ask the browser not to evict our data (best effort, silent).
  persist() {
    try { navigator.storage?.persist?.(); } catch { /* not supported */ }
  },
  // Snapshot for backups (merged into the existing Backup file).
  dump() {
    return Object.fromEntries(Object.entries(QP_KEYS).map(([k, key]) => [k, this.get(key)]));
  },
  restore(data) {
    if (!data) return;
    Object.entries(QP_KEYS).forEach(([k, key]) => {
      if (data[k] == null) localStorage.removeItem(key);
      else this.set(key, data[k]);
    });
  },
};

/* ================= Dates (device local date) ================= */

function ciDateStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function ciParse(str) {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d, 12); // noon avoids DST edge cases
}
function ciAddDays(str, n) {
  const d = ciParse(str);
  d.setDate(d.getDate() + n);
  return ciDateStr(d);
}
function ciWeekStart(str) { // Monday of that week
  const dow = (ciParse(str).getDay() + 6) % 7; // Mon = 0
  return ciAddDays(str, -dow);
}
function ciDow(str) { return (ciParse(str).getDay() + 6) % 7; }
const CI_DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/* ================= Check-ins & streak ================= */

const CI_WORKOUT = [["done", "Done"], ["rest", "Rest day"], ["skipped", "Skipped"]];
const CI_PROTEIN = [["hit", "Hit"], ["close", "Close"], ["missed", "Missed"]];
const CI_MILESTONES = [7, 21, 30, 100, 365];
const CI_GRACE_HOUR = 12; // yesterday can be logged until 12 noon today

function ciAll() { return FYStore.get(QP_KEYS.checkins, {}); }

function ciSave(date, workout, protein) {
  const all = ciAll();
  all[date] = { workout, protein, logged_at: new Date().toISOString() }; // a second check-in overwrites
  FYStore.set(QP_KEYS.checkins, all);
  FYStore.persist();
}

function ciCounts(c) {
  return !!c && (QP_SETTINGS.skippedCountsForStreak || c.workout !== "skipped");
}

function ciGraceOpen(now = new Date()) { return now.getHours() < CI_GRACE_HOUR; }

// Walk every day from the first check-in to today.
// Rules: any counted check-in extends the streak; one missed day per Mon–Sun week is
// forgiven (grey dot, streak holds); a second miss that week resets it.
// Today (and yesterday before noon) are "pending" — not a miss yet.
function ciStreak(now = new Date()) {
  const all = ciAll();
  const today = ciDateStr(now);
  const yesterday = ciAddDays(today, -1);
  const dates = Object.keys(all).filter((d) => d <= today).sort();
  const status = {};
  if (!dates.length) return { current: 0, best: 0, status, total: 0, brokeThisWeek: false, first: null };
  let run = 0, best = 0, total = 0, lastBreak = null;
  const freezeUsed = {};
  for (let d = dates[0]; d <= today; d = ciAddDays(d, 1)) {
    if (ciCounts(all[d])) {
      run++; total++; status[d] = "logged";
    } else if (d === today || (d === yesterday && ciGraceOpen(now))) {
      status[d] = "pending";
    } else {
      const wk = ciWeekStart(d);
      if (run > 0 && !freezeUsed[wk]) { freezeUsed[wk] = true; status[d] = "frozen"; }
      else { if (run > 0) lastBreak = d; run = 0; status[d] = "missed"; }
    }
    best = Math.max(best, run);
  }
  return {
    current: run, best, status, total, first: dates[0],
    brokeThisWeek: !!lastBreak && ciWeekStart(lastBreak) === ciWeekStart(today) && run === 0,
  };
}

function ciWeekScores(now = new Date()) {
  const all = ciAll();
  const start = ciWeekStart(ciDateStr(now));
  let workouts = 0, protein = 0;
  for (let i = 0; i < 7; i++) {
    const c = all[ciAddDays(start, i)];
    if (c?.workout === "done") workouts++;
    if (c?.protein === "hit") protein++;
  }
  return { workouts, protein, sessions: QP_SETTINGS.sessionsPerWeek };
}

/* ================= Personal plan: targets & generator ================= */

function qpAnswers() { return FYStore.get(QP_KEYS.answers); }
function qpPlan() { return FYStore.get(QP_KEYS.plan); }

function qpRound(v, step) { return Math.round(v / step) * step; }

function qpTargets(a) {
  const r = QP_TARGET_RULES[a.goal];
  return { kcal: qpRound(a.weight * r.kcal, 50), protein: qpRound(a.weight * r.protein, 5) };
}

function qpDietOk(mealDiet, userDiet) {
  if (mealDiet === "veg") return true;
  if (mealDiet === "egg") return userDiet === "egg" || userDiet === "nonveg";
  return userDiet === "nonveg";
}

// Meals that fit, highest protein first (ties: fewer kcal first).
function qpCandidates(slot, a) {
  const lib = slot === "topup" ? TOPUP_LIB : MEAL_LIB.filter((m) => m.slot === slot);
  return lib
    .filter((m) => qpDietOk(m.diet, a.diet) && m.tier <= QP_TIER[a.budget])
    .sort((x, y) => y.protein - x.protein || x.kcal - y.kcal);
}

const QP_ALL = () => [...MEAL_LIB, ...TOPUP_LIB];
function qpMeal(id) { return QP_ALL().find((m) => m.id === id); }

// Day totals + the protein top-up (added when protein falls >10% short).
function qpFinishDay(mealIds, a, t) {
  const meals = mealIds.map(qpMeal).filter(Boolean);
  let kcal = meals.reduce((s, m) => s + m.kcal, 0);
  let protein = meals.reduce((s, m) => s + m.protein, 0);
  let topup = null;
  if (protein < t.protein * 0.9) {
    const room = t.kcal * 1.1 - kcal;
    const tops = qpCandidates("topup", a);
    topup = tops.find((m) => m.kcal <= room)
      || [...tops].sort((x, y) => y.protein / y.kcal - x.protein / x.kcal)[0] || null;
    if (topup) { kcal += topup.kcal; protein += topup.protein; }
  }
  return { topup: topup?.id || null, kcal, protein, short: protein < t.protein * 0.9 };
}

// Build one day. seed rotates choices among the top-protein fits so the week has variety;
// prevIds keeps a meal from repeating on back-to-back days in the same slot.
function qpBuildDay(dayIdx, a, t, seed, prevIds) {
  const cands = QP_SLOTS.map((s) => qpCandidates(s, a));
  const minLeft = (k) => cands.slice(k + 1).reduce((s, list) => s + (list.length ? Math.min(...list.map((m) => m.kcal)) : 0), 0);
  const ids = [];
  let used = 0;
  QP_SLOTS.forEach((slot, k) => {
    const list = cands[k];
    const N = Math.min(list.length, 4);
    const start = N ? (dayIdx + seed[k]) % N : 0;
    const order = [...list.slice(0, N).slice(start), ...list.slice(0, N).slice(0, start), ...list.slice(N)];
    const notPrev = order.filter((m) => m.id !== prevIds?.[k]);
    const pool = notPrev.length ? notPrev : order;
    const budget = t.kcal * 1.05 - used - minLeft(k);
    const pick = pool.find((m) => m.kcal <= budget) || [...pool].sort((x, y) => x.kcal - y.kcal)[0];
    ids.push(pick.id);
    used += pick.kcal;
  });
  // Protein first: while the day is >10% short, upgrade the slot that gains the most protein
  // (still no back-to-back repeat, still within ~10% of the calorie target).
  const sum = (key) => ids.reduce((s, id) => s + qpMeal(id)[key], 0);
  for (let guard = 0; guard < 8 && sum("protein") < t.protein * 0.9; guard++) {
    let best = null;
    QP_SLOTS.forEach((_, k) => {
      const cur = qpMeal(ids[k]);
      cands[k].forEach((m) => {
        const gain = m.protein - cur.protein;
        if (gain <= 0 || m.id === prevIds?.[k]) return;
        if (sum("kcal") - cur.kcal + m.kcal > t.kcal * 1.1) return;
        if (!best || gain > best.gain) best = { k, id: m.id, gain };
      });
    });
    if (!best) break;
    ids[best.k] = best.id;
  }
  return ids;
}

function qpWorkoutFor(a, dayIdx) {
  const layout = QP_LAYOUTS[a.location][QP_SETTINGS.sessionsPerWeek] || QP_LAYOUTS[a.location][4];
  return layout[dayIdx];
}

function qpRandomSeed() { return QP_SLOTS.map(() => Math.floor(Math.random() * 4)); }

// Generate (or regenerate from fromDay onward) the week that starts on weekStart.
function qpGenerate(a, { fromDay = 0, keep = null, weekStart = ciWeekStart(ciDateStr()), weekNum = 1, seed = qpRandomSeed() } = {}) {
  const t = qpTargets(a);
  const days = [];
  for (let i = 0; i < 7; i++) {
    if (keep && i < fromDay && keep.days[i]) { days.push(keep.days[i]); continue; }
    const prev = days[i - 1]?.meals;
    const meals = qpBuildDay(i, a, t, seed, prev);
    days.push({ meals, workout: qpWorkoutFor(a, i) });
  }
  return {
    plan_id: "p" + Date.now().toString(36),
    created_at: new Date().toISOString(),
    lib_version: QP_LIB_VERSION,
    week_start: weekStart, week_num: weekNum, seed, days,
  };
}

function qpSavePlan(plan) { FYStore.set(QP_KEYS.plan, plan); }

// Roll the plan forward to the current week (keeps answers, bumps week number for progression).
function qpEnsureCurrentWeek() {
  const a = qpAnswers();
  const plan = qpPlan();
  if (!a || !plan) return plan;
  const thisWeek = ciWeekStart(ciDateStr());
  if (plan.week_start >= thisWeek) return plan;
  const weeksPassed = Math.round((ciParse(thisWeek) - ciParse(plan.week_start)) / (7 * 86400000));
  const next = qpGenerate(a, { weekStart: thisWeek, weekNum: (plan.week_num || 1) + Math.max(1, weeksPassed) });
  qpSavePlan(next);
  return next;
}

function qpTodayIdx() { return ciDow(ciDateStr()); }

// Day view: meal objects, top-up, totals and workout.
function qpDayView(plan, a, i) {
  const t = qpTargets(a);
  const day = plan.days[i];
  const fin = qpFinishDay(day.meals, a, t);
  return {
    meals: day.meals.map(qpMeal),
    topup: fin.topup ? qpMeal(fin.topup) : null,
    kcal: fin.kcal, protein: fin.protein, short: fin.short,
    workout: { id: day.workout, ...QP_WORKOUTS[day.workout] },
    targets: t,
  };
}

// Swap: next fit in the same slot, avoiding the neighbours' meal in that slot.
function qpSwap(dayIdx, slotIdx) {
  const a = qpAnswers(), plan = qpPlan();
  const list = qpCandidates(QP_SLOTS[slotIdx], a);
  if (list.length < 2) return false;
  const cur = plan.days[dayIdx].meals[slotIdx];
  const avoid = new Set([cur, plan.days[dayIdx - 1]?.meals[slotIdx], plan.days[dayIdx + 1]?.meals[slotIdx]]);
  const at = list.findIndex((m) => m.id === cur);
  for (let step = 1; step <= list.length; step++) {
    const m = list[(at + step) % list.length];
    if (!avoid.has(m.id)) { plan.days[dayIdx].meals[slotIdx] = m.id; qpSavePlan(plan); return true; }
  }
  plan.days[dayIdx].meals[slotIdx] = list[(at + 1) % list.length].id; // only neighbours' meals left
  qpSavePlan(plan);
  return true;
}

function qpHeadline(plan, a, i) {
  const v = qpDayView(plan, a, i);
  const what = v.workout.kind === "strength" ? v.workout.title
    : v.workout.kind === "walk" ? `Walk day · ${QP_STEPS_TARGET}`
    : v.workout.title;
  return `${CI_DAY_SHORT[i]}: ${what} · ${v.targets.protein} g protein`;
}

/* ================= The 5 questions ================= */

const QP_QUESTIONS = [
  { id: "goal", title: "What's your goal?", opts: [["lose", "🔥", "Lose fat"], ["gain", "💪", "Build muscle"], ["fit", "⚖️", "Get fit and healthy"]] },
  { id: "weight", title: "Your weight?", type: "number" },
  { id: "diet", title: "How do you eat?", opts: [["veg", "🥦", "Veg"], ["egg", "🥚", "Veg + egg"], ["nonveg", "🍗", "Non-veg"]] },
  { id: "budget", title: "Daily food budget?", sub: "Rough per-day spend on food. Prices vary by city.", opts: [["low", "🪙", "Low", "up to ₹150"], ["mid", "💵", "Mid", "₹150 to 300"], ["high", "💳", "High", "₹300+"]] },
  { id: "location", title: "Where do you train?", opts: [["gym", "🏢", "Gym"], ["home", "🏠", "Home"]] },
];

// Prefill from the main FitYear profile where it maps cleanly.
function qpPrefill() {
  const saved = qpAnswers();
  if (saved) return { ...saved };
  const p = state.profile || {};
  return {
    goal: { lose: "lose", gain: "gain", maintain: "fit" }[p.goal],
    weight: p.weight,
    diet: { veg: "veg", nonveg: "nonveg" }[p.diet],
    location: p.equipment ? (p.equipment === "gym" ? "gym" : "home") : undefined,
  };
}

let qpWiz = null; // { step, data }

function qpWizardHtml() {
  if (!qpWiz) qpWiz = { step: 0, data: qpPrefill() };
  const total = QP_QUESTIONS.length;
  const done = qpWiz.step >= total;
  const pct = Math.min(qpWiz.step, total) / total * 100;
  let body = "", footer = "";
  if (!done) {
    const q = QP_QUESTIONS[qpWiz.step];
    const val = qpWiz.data[q.id];
    if (q.type === "number") {
      body = `
        <h2>${q.title}</h2>
        <p class="sub muted">Used only for your calorie and protein targets. It stays on this phone.</p>
        <label class="field qp-weight"><span>Weight (kg)</span>
          <input id="qpWeight" type="number" inputmode="decimal" min="30" max="200" step="0.1" placeholder="e.g. 70" value="${val ?? ""}" /></label>
        <div class="qp-err small" id="qpErr"></div>`;
      footer = `<button class="btn" id="qpNext">Next →</button>`;
    } else {
      body = `
        <h2>${q.title}</h2>
        ${q.sub ? `<p class="sub muted">${q.sub}</p>` : ""}
        <div class="wchoices">
          ${q.opts.map(([v, icon, label, sub]) => `
            <div class="wchoice ${val === v ? "selected" : ""}" data-qp="${v}">
              <span class="wicon">${icon}</span>
              <span class="wtext"><span class="wlabel">${label}</span>${sub ? `<span class="wsub">${sub}</span>` : ""}</span>
            </div>`).join("")}
        </div>`;
      if (val != null) footer = `<button class="btn" id="qpNext">Next →</button>`;
    }
  } else {
    const t = qpTargets(qpWiz.data);
    body = `
      <h2>Your targets</h2>
      <div class="stats mt">
        <div class="stat"><div class="val">${t.kcal.toLocaleString("en-IN")}</div><div class="lbl">kcal / day</div></div>
        <div class="stat"><div class="val">${t.protein} g</div><div class="lbl">protein / day</div></div>
      </div>
      <p class="small muted mt">Rough estimates from your bodyweight, not a prescription.</p>
      <div class="tnote mt">⚕️ ${QP_HEALTH_NOTE}</div>`;
    footer = `<button class="btn gold" id="qpBuild">Build my week →</button>`;
  }
  return `
    <div class="card qp-wiz">
      <div class="wiz-top">
        <button class="iconbtn" id="qpBack" title="Back">‹</button>
        <div class="wiz-meter">
          <div class="wiz-step-label">${done ? "Ready" : `Question ${qpWiz.step + 1} of ${total}`}</div>
          <div class="wizbar"><div style="width:${pct}%"></div></div>
        </div>
      </div>
      <div class="qp-wiz-body">${body}<div class="navrow">${footer}</div></div>
    </div>`;
}

function qpWireWizard(rerender) {
  const next = () => { qpWiz.step++; rerender(); };
  document.getElementById("qpBack")?.addEventListener("click", () => {
    if (qpWiz.step === 0) { qpWiz = null; state.ui.qpEditing = false; rerender(); return; }
    qpWiz.step--; rerender();
  });
  document.querySelectorAll("[data-qp]").forEach((c) => c.addEventListener("click", () => {
    qpWiz.data[QP_QUESTIONS[qpWiz.step].id] = c.dataset.qp;
    document.querySelectorAll("[data-qp]").forEach((x) => x.classList.remove("selected"));
    c.classList.add("selected");
    setTimeout(next, 220);
  }));
  const w = document.getElementById("qpWeight");
  const goWeight = () => {
    const v = parseFloat(w.value);
    if (!(v >= 30 && v <= 200)) {
      w.style.outline = "2px solid #ff5470";
      document.getElementById("qpErr").textContent = "Please enter a weight between 30 and 200 kg.";
      return;
    }
    qpWiz.data.weight = Math.round(v * 10) / 10;
    next();
  };
  if (w) {
    w.addEventListener("keydown", (e) => { if (e.key === "Enter") goWeight(); });
    document.getElementById("qpNext")?.addEventListener("click", goWeight);
  } else {
    document.getElementById("qpNext")?.addEventListener("click", next);
  }
  document.getElementById("qpBuild")?.addEventListener("click", () => {
    const prev = qpAnswers();
    const d = qpWiz.data;
    const a = {
      anon_id: prev?.anon_id || (crypto.randomUUID ? crypto.randomUUID() : "a" + Math.random().toString(36).slice(2)),
      created_at: prev?.created_at || new Date().toISOString(),
      goal: d.goal, weight_kg: d.weight, weight: d.weight, diet: d.diet, budget: d.budget, location: d.location,
    };
    Object.assign(a, { kcal_target: qpTargets(a).kcal, protein_target: qpTargets(a).protein });
    FYStore.set(QP_KEYS.answers, a);
    FYStore.persist();
    const old = qpEnsureCurrentWeek();
    // Edited mid-week: rebuild from today, keep the days already behind us.
    const plan = old && prev
      ? qpGenerate(a, { fromDay: qpTodayIdx(), keep: old, weekStart: old.week_start, weekNum: old.week_num })
      : qpGenerate(a);
    qpSavePlan(plan);
    qpWiz = null;
    state.ui.qpEditing = false;
    state.ui.qpDay = qpTodayIdx();
    rerender();
    window.scrollTo(0, 0);
    toast(prev ? "Plan updated from today" : "Your week is ready 🎉");
  });
}

/* ================= Plan → My week page ================= */

function qpWorkoutHtml(w, a, weekNum) {
  if (w.kind === "rest") return `<div class="restnote">Full rest. Easy walk if you like; aim for ${QP_STEPS_TARGET}.</div>`;
  if (w.kind === "walk") return `
    <div class="restnote">30–40 min brisk walk, or split it across the day. Daily goal: <strong>${QP_STEPS_TARGET}</strong>.</div>
    <div class="mt4">${qpExName("Brisk Walk / Jog")}</div>`;
  if (w.kind === "mobility") return `
    <div class="muted small">Hold each stretch 30–45 s, 2 rounds. Easy breathing.</div>
    <div class="cdlist mt4">${w.exercises.map((n) => `<span class="cditem">${n}</span>`).join("")}</div>`;
  const r = QP_REPS[a.goal];
  return `
    <div class="table-wrap"><table class="exercises">
      <tr><th>Exercise</th><th>Sets</th><th>Reps</th><th>Rest</th></tr>
      ${w.exercises.map((n) => `<tr><td>${qpExName(n)}</td><td>${r.sets}</td><td>${/plank/i.test(n) ? "30–45 s" : r.reps}</td><td>${r.rest}</td></tr>`).join("")}
    </table></div>
    <div class="muted small mt4">📈 Week ${weekNum}: add 1 rep or a little weight compared with last week. Also aim for ${QP_STEPS_TARGET} a day.</div>`;
}

function qpExName(n) {
  return typeof TUTORIALS !== "undefined" && TUTORIALS[n]
    ? `<button class="exname" data-ex="${esc(n)}" title="How to do this exercise"><strong>${n}</strong><span class="howto">📖 how-to</span></button>`
    : `<strong>${n}</strong>`;
}

function qpPageHtml() {
  const a = qpAnswers();
  if (!a || state.ui.qpEditing) return qpWizardHtml();
  const plan = qpEnsureCurrentWeek() || (qpSavePlan(qpGenerate(a)), qpPlan());
  const today = qpTodayIdx();
  if (state.ui.qpDay == null) state.ui.qpDay = today;
  const i = state.ui.qpDay;
  const v = qpDayView(plan, a, i);
  const pct = Math.min(100, Math.round((v.protein / v.targets.protein) * 100));
  const lbl = { goal: { lose: "Lose fat", gain: "Build muscle", fit: "Get fit" }, diet: { veg: "Veg", egg: "Veg + egg", nonveg: "Non-veg" }, budget: { low: "Low budget", mid: "Mid budget", high: "High budget" }, location: { gym: "Gym", home: "Home" } };
  return `
    <div class="card qp-head">
      <div class="fy-eyebrow">Your Indian week · Week ${plan.week_num}</div>
      <div class="qp-targets"><strong>${v.targets.kcal.toLocaleString("en-IN")}</strong> kcal · <strong>${v.targets.protein} g</strong> protein a day</div>
      <div class="sumchips mt4">${["goal", "diet", "budget", "location"].map((k) => `<span class="sumchip">${lbl[k][a[k]]}</span>`).join("")}<span class="sumchip">${a.weight} kg</span></div>
      <div class="qp-actions mt">
        <button class="btn secondary" id="qpEdit">✏️ Edit answers</button>
        <button class="btn secondary" id="qpRegen">↻ Regenerate week</button>
      </div>
    </div>
    <div class="qp-daytabs" role="tablist">
      ${CI_DAY_SHORT.map((d, k) => `<button class="${k === i ? "active" : ""} ${k === today ? "is-today" : ""}" data-qpday="${k}">${d}</button>`).join("")}
    </div>
    <div class="card">
      <div class="df-head"><h2>${v.workout.kind === "rest" ? "🌿" : v.workout.kind === "walk" ? "🚶" : v.workout.kind === "mobility" ? "🧘" : "🏋️"} ${v.workout.title}</h2>
        ${i === today ? `<span class="day-tag tag-train">Today</span>` : ""}</div>
      ${qpWorkoutHtml(v.workout, a, plan.week_num)}
    </div>
    <div class="card">
      <h3>🍽️ Meals</h3>
      <div class="qp-total mt4">
        <div class="small"><strong>${v.protein} g</strong> of ${v.targets.protein} g protein · ${v.kcal.toLocaleString("en-IN")} of ${v.targets.kcal.toLocaleString("en-IN")} kcal</div>
        <div class="fy-bar"><div style="width:${pct}%"></div></div>
      </div>
      <div class="meals mt">
        ${v.meals.map((m, k) => `
          <div class="meal qp-meal">
            <div class="qp-meal-main">
              <div class="mtime">${QP_SLOT_LABEL[m.slot]} · ${m.protein} g protein · ~${m.kcal} kcal${m.prep ? ` · ${m.prep} min` : ""}</div>
              <div class="mname">${m.name}</div>
            </div>
            <button class="btn tiny ghost qp-swap" data-swap="${k}" title="Swap for the next option">⇄ Swap</button>
          </div>`).join("")}
        ${v.topup ? `
          <div class="meal qp-meal topup">
            <div class="qp-meal-main">
              <div class="mtime">${QP_SLOT_LABEL.topup} · ${v.topup.protein} g protein · ~${v.topup.kcal} kcal</div>
              <div class="mname">${v.topup.name}</div>
            </div>
          </div>` : ""}
      </div>
      ${v.short ? `<div class="tnote mt">This budget gets you to about <strong>${v.protein} g</strong> protein today. A bigger portion of ${{ veg: "dal, curd, paneer or soy chunks", egg: "eggs, curd or soy chunks", nonveg: "chicken, eggs or curd" }[a.diet]} gets you closer.</div>` : ""}
      ${v.kcal > v.targets.kcal * 1.1 ? `<div class="tnote mt">A little over your calories today: take a slightly smaller rice or roti portion.</div>` : ""}
    </div>
    <footer class="note muted small">${QP_HEALTH_NOTE}</footer>`;
}

function qpWirePage(rerender) {
  if (!qpAnswers() || state.ui.qpEditing) { qpWireWizard(rerender); return; }
  document.querySelectorAll("[data-qpday]").forEach((b) => b.addEventListener("click", () => {
    state.ui.qpDay = +b.dataset.qpday; rerender();
  }));
  document.querySelectorAll("[data-swap]").forEach((b) => b.addEventListener("click", () => {
    const y = window.scrollY;
    qpSwap(state.ui.qpDay, +b.dataset.swap);
    rerender();
    window.scrollTo(0, y);
  }));
  document.getElementById("qpEdit").addEventListener("click", () => {
    qpWiz = { step: 0, data: qpPrefill() };
    state.ui.qpEditing = true; rerender(); window.scrollTo(0, 0);
  });
  document.getElementById("qpRegen").addEventListener("click", () => {
    const a = qpAnswers(), old = qpPlan();
    qpSavePlan(qpGenerate(a, { weekStart: old.week_start, weekNum: old.week_num }));
    rerender();
    toast("Fresh week generated");
  });
}

/* ================= Today card ================= */

let ciPick = null; // { date, workout, protein } while tapping

function ciLabel(list, v) { return (list.find(([k]) => k === v) || [, v])[1]; }

function ciCardHtml() {
  const a = qpAnswers();
  const now = new Date();
  const today = ciDateStr(now);
  const yesterday = ciAddDays(today, -1);
  const all = ciAll();
  const s = ciStreak(now);
  const ws = ciWeekScores(now);
  const dayNum = typeof todayInfo === "function" && state.profile ? todayInfo().dayNum : s.total || 1;

  if (!a) {
    return `
      <div class="card ci-card ci-empty">
        <div class="fy-eyebrow">Daily check-in</div>
        <h2>First, your personal plan</h2>
        <p class="muted small mt4">Answer 5 quick questions to get your Indian diet and workout week. Then log each day in two taps.</p>
        <button class="btn gold" id="ciStartPlan">Answer 5 questions →</button>
      </div>`;
  }

  const plan = qpEnsureCurrentWeek();
  const protein = qpTargets(a).protein;
  const graceYesterday = ciGraceOpen(now) && !all[yesterday] && s.first && yesterday >= s.first;
  const date = ciPick?.date || today;
  const logged = all[date];
  const editing = ciPick && ciPick.date === date;
  const isToday = date === today;

  let main;
  if (logged && !editing) {
    const tmr = ciAddDays(today, 1);
    const tIdx = ciDow(tmr);
    const headline = plan && tIdx > 0 ? qpHeadline(plan, a, tIdx)
      : `Mon: ${QP_WORKOUTS[qpWorkoutFor(a, 0)].title} · ${protein} g protein`;
    main = `
      <div class="ci-logged ${state.ui.ciJustLogged ? "flip" : ""}">
        <div class="ci-logged-top"><span class="ci-tick">✓</span> Logged${isToday ? "" : " for yesterday"}</div>
        <div class="small muted">Workout: <strong>${ciLabel(CI_WORKOUT, logged.workout)}</strong> · Protein: <strong>${ciLabel(CI_PROTEIN, logged.protein)}</strong>
          <button class="linkbtn" id="ciChange">Change</button></div>
        <div class="ci-next small">Tomorrow · ${headline.replace(/^\w+: /, "")}</div>
      </div>`;
  } else {
    const p = ciPick && ciPick.date === date ? ciPick : { date, ...(logged || {}) };
    main = `
      ${!isToday ? `<div class="ci-for small">Logging <strong>yesterday</strong> (open until 12 noon) · <button class="linkbtn" id="ciBackToday">back to today</button></div>` : ""}
      <div class="ci-q">
        <div class="ci-qlabel">Workout ${isToday ? "today" : "yesterday"}?</div>
        <div class="ci-opts">${CI_WORKOUT.map(([v, l]) => `<button class="ci-opt ${p.workout === v ? "on" : ""}" data-ciw="${v}">${l}</button>`).join("")}</div>
      </div>
      <div class="ci-q">
        <div class="ci-qlabel">Protein target (${protein} g)?</div>
        <div class="ci-opts">${CI_PROTEIN.map(([v, l]) => `<button class="ci-opt ${p.protein === v ? "on" : ""}" data-cip="${v}">${l}</button>`).join("")}</div>
      </div>`;
  }

  const wkStart = ciWeekStart(today);
  const dots = CI_DAY_SHORT.map((d, k) => {
    const day = ciAddDays(wkStart, k);
    const st = day > today ? "future" : (s.status[day] || "none");
    return `<div class="ci-dot-wrap"><span class="ci-dot ${st}" title="${d}: ${st}"></span><span class="ci-dot-lbl">${d[0]}</span></div>`;
  }).join("");

  const nextMs = CI_MILESTONES.find((m) => m > s.current);
  const earned = CI_MILESTONES.filter((m) => m <= s.best);

  return `
    <div class="card ci-card">
      <div class="ci-head">
        <div class="fy-eyebrow">Daily check-in</div>
        ${graceYesterday && isToday && !editing ? `<button class="linkbtn small" id="ciYesterday">Log yesterday</button>` : ""}
      </div>
      ${main}
      <div class="ci-stats">
        <div class="ci-streak ${state.ui.ciJustLogged ? "pop" : ""}"><span class="ci-num">${s.current}</span><span class="small muted">day streak</span></div>
        <div class="ci-dayx"><span class="ci-num">Day ${dayNum}</span><span class="small muted">of 365</span></div>
      </div>
      <div class="ci-dots">${dots}</div>
      <div class="ci-legend small muted"><span class="ci-dot logged"></span> logged <span class="ci-dot frozen"></span> forgiven <span class="ci-dot missed"></span> missed</div>
      <div class="ci-scores small">This week: workouts <strong>${ws.workouts}/${ws.sessions}</strong> · protein days <strong>${ws.protein}/7</strong></div>
      ${s.current === 0 && s.total > 0 ? `<div class="ci-reset small">${s.brokeThisWeek ? "Two missed days this week reset the streak. " : ""}Start again today 💪</div>` : ""}
      <div class="ci-badges small">${CI_MILESTONES.map((m) => `<span class="ci-badge ${earned.includes(m) ? "on" : ""}" title="${m}-day streak">🏅 ${m}</span>`).join("")}
        ${nextMs ? `<span class="muted"> · ${nextMs - s.current} to go</span>` : ""}</div>
      ${ciDow(today) === 6 ? ciWeighInHtml(today) : ""}
      ${ciInstallTipHtml(s)}
    </div>`;
}

function ciWeighInHtml(today) {
  const w = FYStore.get(QP_KEYS.weights, {})[today];
  return `
    <div class="ci-weigh">
      <div class="small"><strong>Sunday weigh-in</strong> <span class="muted">(optional)</span></div>
      <div class="weight-row mt4">
        <input id="ciWeight" type="number" inputmode="decimal" step="0.1" min="30" max="200" placeholder="kg" value="${w ?? ""}" />
        <button class="btn tiny" id="ciSaveWeight">${w ? "Update" : "Save"}</button>
      </div>
    </div>`;
}

function ciInstallTipHtml(s) {
  const meta = FYStore.get(QP_KEYS.meta, {});
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone;
  if (installed || meta.installTipDismissed || s.total < 1) return "";
  return `
    <div class="ci-install small">📲 Add FitYear to your Home Screen so your streak is never lost (iPhone Safari can clear data for sites that aren't installed). Backup lives in Progress.
      <button class="linkbtn" id="ciInstallDismiss">Got it</button></div>`;
}

function ciWire(rerender) {
  document.getElementById("ciStartPlan")?.addEventListener("click", () => {
    state.ui.tab = "plan"; state.ui.planPage = "my"; render(); window.scrollTo(0, 0);
  });
  const today = ciDateStr();
  const tap = () => {
    if (ciPick?.workout && ciPick?.protein) {
      const before = ciStreak().current;
      ciSave(ciPick.date, ciPick.workout, ciPick.protein);
      ciPick = null;
      const after = ciStreak().current;
      state.ui.ciJustLogged = true;
      rerender();
      state.ui.ciJustLogged = false;
      if (CI_MILESTONES.includes(after) && after > before) { confetti(); toast(`🏅 ${after}-day streak badge unlocked!`); }
      else if (after > before) confetti();
    } else rerender();
  };
  document.querySelectorAll("[data-ciw]").forEach((b) => b.addEventListener("click", () => {
    ciPick = { date: ciPick?.date || today, ...(ciPick || {}), workout: b.dataset.ciw };
    tap();
  }));
  document.querySelectorAll("[data-cip]").forEach((b) => b.addEventListener("click", () => {
    ciPick = { date: ciPick?.date || today, ...(ciPick || {}), protein: b.dataset.cip };
    tap();
  }));
  document.getElementById("ciChange")?.addEventListener("click", () => {
    const d = ciPick?.date || today;
    ciPick = { date: d, ...ciAll()[d] };
    rerender();
  });
  document.getElementById("ciYesterday")?.addEventListener("click", () => {
    ciPick = { date: ciAddDays(today, -1) }; rerender();
  });
  document.getElementById("ciBackToday")?.addEventListener("click", () => { ciPick = null; rerender(); });
  document.getElementById("ciSaveWeight")?.addEventListener("click", () => {
    const el = document.getElementById("ciWeight");
    const v = parseFloat(el.value);
    if (!(v >= 30 && v <= 200)) { el.style.outline = "2px solid #ff5470"; return; }
    const log = FYStore.get(QP_KEYS.weights, {});
    log[today] = Math.round(v * 10) / 10;
    FYStore.set(QP_KEYS.weights, log);
    // Also feed the existing weekly weigh-in so the weight chart and coach keep working.
    if (state.profile && state.progress) {
      state.progress.weights[todayInfo().week] = log[today];
      save(STORE.progress, state.progress);
      runAdaptation();
    }
    toast("Weight saved");
    rerender();
  });
  document.getElementById("ciInstallDismiss")?.addEventListener("click", () => {
    const meta = FYStore.get(QP_KEYS.meta, {});
    meta.installTipDismissed = true;
    FYStore.set(QP_KEYS.meta, meta);
    rerender();
  });
}
