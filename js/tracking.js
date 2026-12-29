// ---- progress charts ----
function renderLineChart(containerId, points, { yLabel = "", avg = null } = {}) {
  const el = document.getElementById(containerId);
  if (!points.length) { el.innerHTML = '<div class="empty">Not enough data yet.</div>'; return; }
  const w = 300, h = 140, pad = 24;
  const values = points.map(p => p.value);
  const min = Math.min(...values), max = Math.max(...values);
  const range = max - min || 1;
  const stepX = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const coords = points.map((p, i) => {
    const x = pad + i * stepX;
    const y = h - pad - ((p.value - min) / range) * (h - pad * 2);
    return { x, y, label: p.label, value: p.value };
  });
  const pathD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  // Optional rolling-average overlay: dashed line through the non-null
  // points of `avg` (aligned by index with `points`). Means always sit inside
  // the min/max of the raw values, so the same y-scale holds.
  let avgSvg = "";
  if (avg && avg.filter(v => v != null).length >= 2) {
    let started = false;
    const avgD = avg.map((v, i) => {
      if (v == null) return "";
      const x = pad + i * stepX;
      const y = h - pad - ((v - min) / range) * (h - pad * 2);
      const cmd = started ? "L" : "M";
      started = true;
      return `${cmd}${x.toFixed(1)},${y.toFixed(1)}`;
    }).filter(Boolean).join(" ");
    avgSvg = `<path d="${avgD}" fill="none" style="stroke:var(--gold);" stroke-width="2" stroke-dasharray="5 4"/>
      <text x="${w - pad}" y="14" font-size="11" style="fill:var(--gold);" text-anchor="end">- - 7-day avg</text>`;
  }
  const dots = coords.map(c => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3" fill="var(--accent)"/>`).join("");
  const firstLabel = coords[0]?.label || "";
  const lastLabel = coords[coords.length - 1]?.label || "";
  el.innerHTML = `
    <svg width="100%" viewBox="0 0 ${w} ${h + 20}" style="overflow:visible;">
      <path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2"/>
      ${avgSvg}
      ${dots}
      <text x="${pad}" y="${h + 16}" font-size="11" fill="var(--text-faint)">${firstLabel}</text>
      <text x="${w - pad}" y="${h + 16}" font-size="11" fill="var(--text-faint)" text-anchor="end">${lastLabel}</text>
      <text x="${pad}" y="14" font-size="11" fill="var(--text-faint)">${max.toFixed(0)}${yLabel}</text>
      <text x="${pad}" y="${h - pad + 4}" font-size="11" fill="var(--text-faint)">${min.toFixed(0)}${yLabel}</text>
    </svg>`;
}

function renderBarChart(containerId, bars) {
  const el = document.getElementById(containerId);
  if (!bars.length) { el.innerHTML = '<div class="empty">Not enough data yet.</div>'; return; }
  const w = 300, h = 140, pad = 24;
  const max = Math.max(...bars.map(b => b.value), 1);
  const barW = (w - pad * 2) / bars.length - 6;
  const barsSvg = bars.map((b, i) => {
    const x = pad + i * ((w - pad * 2) / bars.length);
    const barH = (b.value / max) * (h - pad * 2 - 10);
    const y = h - pad - barH;
    return `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" font-size="12" fill="var(--text)" text-anchor="middle" font-family="monospace">${b.value}</text>
            <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" fill="var(--accent)" rx="2"/>
            <text x="${(x + barW / 2).toFixed(1)}" y="${h + 4}" font-size="10" fill="var(--text-faint)" text-anchor="middle">${b.label}</text>`;
  }).join("");
  el.innerHTML = `<svg width="100%" viewBox="0 0 ${w} ${h + 16}" style="overflow:visible;">${barsSvg}</svg>`;
}

function isoWeekLabel(date) {
  const d = new Date(date);
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil((((d - onejan) / 86400000) + onejan.getDay() + 1) / 7);
  return `W${week}`;
}

// ---- cross-training (walks/rucks, independent of the workout rotation) ----
let cardioType = null;

function openCardioForm(type) {
  cardioType = type;
  document.getElementById("cardioForm").classList.remove("hidden");
  document.getElementById("cardioWeight").style.display = type === "ruck" ? "block" : "none";
  const form = document.getElementById("cardioForm");
  document.getElementById("cardioDistance").focus({ preventScroll: true });
  // The form sits at the bottom of Today; bring it clear of the tab bar and keyboard.
  setTimeout(() => form.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
}



document.getElementById("saveCardioBtn").addEventListener("click", async () => {
  const distance = parseFloat(document.getElementById("cardioDistance").value) || null;
  const duration = parseInt(document.getElementById("cardioDuration").value, 10) || null;
  const weight = cardioType === "ruck" ? (parseInt(document.getElementById("cardioWeight").value, 10) || null) : null;
  if (!distance && !duration) { alert("Enter at least a distance or duration."); return; }
  if (!tfSane("Distance", distance, 0, 60, "mi") || !tfSane("Duration", duration, 0, 720, "min") || !tfSane("Ruck weight", weight, 0, 120, "lb")) return;
  state.cardioLogs.push({ date: new Date().toISOString(), type: cardioType, distance, duration, weight });
  await persistNow();
  document.getElementById("cardioForm").classList.add("hidden");
  document.getElementById("cardioDistance").value = "";
  document.getElementById("cardioDuration").value = "";
  document.getElementById("cardioWeight").value = "";
  renderRecentCardio();
  renderProgressCharts();
  showToast(`${cardioType === "ruck" ? "Ruck" : "Walk"} saved${distance ? ` · ${distance} mi` : ""}${duration ? ` · ${duration} min` : ""}`);
});

function renderRecentCardio() {
  const el = document.getElementById("recentCardio");
  const all = state.cardioLogs || [];
  const recent = all.slice(-5).reverse();
  if (!recent.length) { el.innerHTML = ""; return; }
  el.innerHTML = recent.map((c, i) => `
    <div class="meta" style="padding:4px 0; display:flex; justify-content:space-between; align-items:center; gap:10px;">
      <span>${new Date(c.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })} ·
      ${c.type === "ruck" ? "Ruck" : "Walk"}${c.distance ? ` · ${c.distance}mi` : ""}${c.duration ? ` · ${c.duration}min` : ""}${c.steps ? ` · ~${Number(c.steps).toLocaleString()} steps` : ""}${c.weight ? ` · ${c.weight}lb` : ""}</span>
      <button type="button" class="danger-link" style="padding:8px 4px; min-width:56px; text-align:right;" data-cardio-del="${all.length - 1 - i}" aria-label="Delete this entry">Delete</button>
    </div>
  `).join("");
}
document.getElementById("recentCardio").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-cardio-del]");
  if (!btn) return;
  const idx = parseInt(btn.dataset.cardioDel, 10);
  const entry = (state.cardioLogs || [])[idx];
  if (!entry) return;
  state.cardioLogs.splice(idx, 1);
  renderRecentCardio();
  try { renderProgressCharts(); } catch (err) {}
  await persistNow();
  showToast("Entry deleted.", async () => {
    state.cardioLogs.splice(Math.min(idx, state.cardioLogs.length), 0, entry);
    renderRecentCardio();
    try { renderProgressCharts(); } catch (err) {}
    await persistNow();
  });
});

// ---- quick-add protein staples ----
const QUICK_PROTEIN_FOODS = [
  { name: "Greek yogurt (1 cup)", calories: 150, protein: 20, carbs: 8, fat: 4 },
  { name: "Cottage cheese (1 cup)", calories: 180, protein: 25, carbs: 8, fat: 5 },
  { name: "Protein bar", calories: 200, protein: 20, carbs: 22, fat: 7 },
  { name: "2 hard-boiled eggs", calories: 140, protein: 12, carbs: 1, fat: 10 },
  { name: "Whey protein shake", calories: 120, protein: 25, carbs: 3, fat: 2 },
  { name: "Chicken breast (4oz)", calories: 165, protein: 35, carbs: 0, fat: 4 },
];

let resolvedQuickProteinFoods = QUICK_PROTEIN_FOODS;

function findRecentLoggedFood(keywords) {
  const logs = (state.foodLogs || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  const match = logs.find(f => keywords.some(k => (f.name || "").toLowerCase().includes(k)));
  return match ? { name: match.name, calories: match.calories, protein: match.protein, carbs: match.carbs, fat: match.fat } : null;
}

function renderQuickProteinChips() {
  const el = document.getElementById("quickProteinChips");
  const barMatch = findRecentLoggedFood(["protein bar"]);
  const shakeMatch = findRecentLoggedFood(["protein shake", "whey", "protein powder"]);
  resolvedQuickProteinFoods = QUICK_PROTEIN_FOODS.map(f => {
    if (f.name === "Protein bar" && barMatch) return barMatch;
    if (f.name === "Whey protein shake" && shakeMatch) return shakeMatch;
    return f;
  });
  el.innerHTML = resolvedQuickProteinFoods.map((f, i) =>
    `<div class="chip" data-quick-protein="${i}">${f.name} · ${f.protein}g</div>`
  ).join("");
}

document.getElementById("quickProteinChips").addEventListener("click", async (e) => {
  const chip = e.target.closest("[data-quick-protein]");
  if (!chip) return;
  const food = resolvedQuickProteinFoods[parseInt(chip.dataset.quickProtein, 10)];
  await addFoodEntry({ ...food, source: "quick" });
});


// ---- quick-add drinks ----
// Typical per-serving values, deliberately round (IPAs run higher: roughly 6-7% ABV is about 190-210 cal per 12 oz). Tagged alcohol:true so the
// log can tell drinks apart later; they count toward calories like anything else.
const QUICK_DRINKS = [
  { name: "IPA pint (16 oz)", calories: 270, protein: 2, carbs: 20, fat: 0 },
  { name: "IPA (12 oz)", calories: 200, protein: 1, carbs: 15, fat: 0 },
  { name: "Lager (12 oz)", calories: 150, protein: 1, carbs: 13, fat: 0 },
  { name: "Wine (5 oz)", calories: 125, protein: 0, carbs: 4, fat: 0 },
  { name: "Liquor (1.5 oz)", calories: 100, protein: 0, carbs: 0, fat: 0 },
  { name: "Cocktail", calories: 200, protein: 0, carbs: 15, fat: 0 },
];
function renderQuickDrinkChips() {
  const el = document.getElementById("quickDrinkChips");
  if (!el) return;
  el.innerHTML = QUICK_DRINKS.map((f, i) => `<div class="chip" data-quick-drink="${i}">${f.name} · ${f.calories}</div>`).join("");
}
document.getElementById("quickDrinkChips").addEventListener("click", async (e) => {
  const chip = e.target.closest("[data-quick-drink]");
  if (!chip) return;
  await addFoodEntry({ ...QUICK_DRINKS[parseInt(chip.dataset.quickDrink, 10)], source: "quick", alcohol: true });
});

// toISOString() returns the UTC date, but todaysFoodLogs/foodLogsForDate filter
// using toDateString() (local time) — in US timezones during evening hours,
// the UTC date is already "tomorrow", so defaulting date inputs to the UTC
// date caused today's entries to appear missing. Always use local date instead.
function localDateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function todaysFoodLogs() {
  const todayStr = new Date().toDateString();
  return (state.foodLogs || []).filter(f => new Date(f.date).toDateString() === todayStr);
}

function foodLogsForDate(dateStr) {
  const targetStr = new Date(dateStr + "T00:00:00").toDateString();
  return (state.foodLogs || []).filter(f => new Date(f.date).toDateString() === targetStr);
}

// Computed fresh at render time (not a stored flag) so it's correct
// regardless of when the current pendingWorkout object was created —
// a pendingWorkout persisted before this check existed, or one that's sat
// around since yesterday, still gets the right answer today.
function hasLoggedWorkoutToday() {
  const today = localDateStr();
  return (state.logs || []).some(l => localDateStr(new Date(l.date)) === today);
}

// ---- weekly intake average + "not fully tracked" days ----
// The scale responds to what you eat over weeks, not on any single day, so the
// number worth watching is the 7-day average, not a daily pass/fail. Averages
// use the last 7 COMPLETED days (today is still in progress), skip days with
// nothing logged, and skip any day you've marked as not fully tracked, so a
// travel or partial-log day can't drag the average down.
function dayKeyOf(date) { return localDateStr(date instanceof Date ? date : new Date(date)); }
function isDayMarkedPartial(dateStr) { return !!(state.foodDayFlags && state.foodDayFlags[dateStr]); }
function computeWeeklyIntake(now = new Date()) {
  const byDay = {};
  (state.foodLogs || []).forEach(f => {
    const k = dayKeyOf(f.date);
    byDay[k] = (byDay[k] || 0) + (f.calories || 0);
  });
  const counted = [], complete = [];
  let partial = 0, untracked = 0;
  for (let i = 1; i <= 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = dayKeyOf(d);
    if (isDayMarkedPartial(k)) { partial++; continue; }
    if (byDay[k] === undefined) { untracked++; continue; }
    counted.push(byDay[k]);
    if (state.foodDayClosed && state.foodDayClosed[k]) complete.push(byDay[k]);
  }
  // Once 3 or more of the days were tapped "Day complete", only those days make the average.
  if (complete.length >= 3) { untracked += counted.length - complete.length; counted.length = 0; complete.forEach(v => counted.push(v)); }
  const avg = counted.length ? Math.round(counted.reduce((a, b) => a + b, 0) / counted.length) : null;
  return { avg, counted: counted.length, partial, untracked };
}
// Weekly calorie budget (Mon-Sun). Skipped days are NOT left out: they show as "not logged" so they can't hide.
const DEFAULT_WEEK_BUDGET = 14000;
function renderWeekBudget() {
  const el = document.getElementById("weekBudget");
  if (!el) return;
  const budget = state.settings.weeklyCalBudget || DEFAULT_WEEK_BUDGET;
  const now = new Date();
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  let eaten = 0, notLogged = 0, daysLeft = 0, satEaten = 0, satAhead = false;
  const satBudget = Number(state.settings.satCalBudget) > 0 ? Number(state.settings.satCalBudget) : 2800;
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon); d.setDate(mon.getDate() + i);
    const ds = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const logs = foodLogsForDate(ds);
    const cal = logs.reduce((n, f) => n + (f.calories || 0), 0);
    eaten += cal;
    const isToday = ds === localDateStr();
    if (i === 5) { satEaten = cal; satAhead = isToday || (d > now); }
    if (d > now && !isToday) daysLeft++;
    else if (!isToday && (logs.length === 0 || isDayMarkedPartial(ds))) notLogged++;
  }
  const left = budget - eaten;
  const frac = Math.min(1, eaten / budget);
  const daysLeftInclToday = daysLeft + 1;
  const big = left >= 0
    ? `<span style="font-family:var(--font-mono); font-size:30px; font-weight:600; color:var(--accent);">${left.toLocaleString()}</span> <span class="meta">Cal left this week</span>`
    : `<span style="font-family:var(--font-mono); font-size:30px; font-weight:600; color:var(--text-muted);">${Math.abs(left).toLocaleString()}</span> <span class="meta">cal over this week's budget</span>`;
  // Saturday gets its own budget (default 2,800); the other days share what is left of the week.
  const satReserve = satAhead ? Math.max(0, satBudget - satEaten) : 0;
  const restDays = daysLeftInclToday - (satAhead ? 1 : 0);
  const perDay = left > 0 && daysLeftInclToday > 1
    ? (satAhead && restDays > 0 && left > satReserve
        ? ` · about ${Math.round((left - satReserve) / restDays).toLocaleString()} a day, Saturday ${satBudget.toLocaleString()}`
        : ` · about ${Math.round(left / daysLeftInclToday).toLocaleString()} a day for the ${daysLeftInclToday} day${daysLeftInclToday === 1 ? "" : "s"} left`)
    : "";
  el.innerHTML = `<div class="field-label" style="text-transform:uppercase; letter-spacing:0.6px; display:flex; justify-content:space-between;"><span>This week (Mon to Sun)</span><button class="danger-link" id="editWeekBudget" style="color:var(--accent);">Budget ${budget.toLocaleString()}</button></div>
    <div class="mt6">${big}</div>
    <div style="height:8px; border-radius:4px; background:var(--border, var(--surface-neutral)); margin:8px 0; overflow:hidden;"><div style="height:100%; width:${Math.round(frac * 100)}%; background:var(--accent);"></div></div>
    <div class="meta">${eaten.toLocaleString()} logged${perDay}.${notLogged ? ` ${notLogged} day${notLogged === 1 ? "" : "s"} this week with nothing logged. A rough total counts.` : ""}</div>`;
  const cw = document.getElementById("coachWeekBudget");
  if (cw) {
    const pd = perDay.replace(/^ · /, "");
    cw.innerHTML = `<div class="k">This week</div><div class="big">${left >= 0 ? left.toLocaleString() + " <span>left</span>" : Math.abs(left).toLocaleString() + " <span>over</span>"}</div><div class="bar"><i style="width:${Math.round(frac * 100)}%"></i></div>${pd ? `<div class="s">${pd}</div>` : ""}`;
  }
}
document.addEventListener("click", async (e) => {
  if (!e.target.closest("#editWeekBudget")) return;
  const cur = state.settings.weeklyCalBudget || DEFAULT_WEEK_BUDGET;
  const v = parseInt(prompt("Weekly calorie budget (7 days)", String(cur)), 10);
  if (!v || v < 7000 || v > 25000) return;
  state.settings.weeklyCalBudget = v;
  await persistNow();
  renderWeekBudget();
});
function renderWeeklyIntake() {
  const el = document.getElementById("weeklyIntake");
  if (!el) return;
  const t = (state.settings.macroTargets || {}).calories;
  const w = computeWeeklyIntake();
  const notCounted = w.partial + w.untracked;
  let html = `<div class="field-label" style="text-transform:uppercase; letter-spacing:0.6px;">7-day average</div>`;
  if (w.counted < 3) {
    html += `<div class="meta mt6">Needs at least 3 tracked days out of the last 7 to show an average (${w.counted} so far). Days you skip or mark as not fully tracked are left out, so nothing here counts against you.</div>`;
  } else {
    html += macroBar("Calories per day", w.avg, t);
    const diff = t ? w.avg - t : null;
    html += `<div class="meta mt6">${diff === null ? "" : (Math.abs(diff) <= 75 ? "About on target. " : diff > 0 ? `${diff} cal/day above target. ` : `${Math.abs(diff)} cal/day below target. `)}Based on ${w.counted} of the last 7 days${notCounted ? ` (${notCounted} left out)` : ""}.</div>`;
  }
  el.innerHTML = html;
}
async function toggleDayPartial(dateStr) {
  state.foodDayFlags = state.foodDayFlags || {};
  if (state.foodDayFlags[dateStr]) delete state.foodDayFlags[dateStr];
  else state.foodDayFlags[dateStr] = "partial";
  await persistNow();
  renderMacroSummary();
  renderFoodLogList();
}
function renderPartialControls() {
  const todayStr = localDateStr();
  const btn = document.getElementById("markTodayPartialBtn");
  if (btn) btn.textContent = isDayMarkedPartial(todayStr) ? "Today is marked as not fully tracked. Undo" : "Mark today as not fully tracked";
  const row = document.getElementById("foodLogPartialRow");
  const dateInput = document.getElementById("foodLogDate");
  if (row && dateInput) {
    const d = dateInput.value || todayStr;
    const marked = isDayMarkedPartial(d);
    const closed = d === todayStr && state.foodDayClosed && state.foodDayClosed[todayStr];
    const canEnd = d === todayStr && !closed && todaysFoodLogs().length;
    row.innerHTML = `${marked ? '<span style="font-size:11px; color:var(--text-muted); margin-right:8px;">Not fully tracked</span>' : ""}<button type="button" class="danger-link" data-partial-more aria-label="Day options" style="color:var(--text-muted); font-size:18px; letter-spacing:2px; line-height:1; padding:0 4px; height:20px;">⋯</button>
      <div class="hidden" data-day-menu style="position:absolute; right:0; top:26px; z-index:20; min-width:220px; background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:6px; box-shadow:0 6px 20px rgba(0,0,0,.4); text-align:left;">
        <button class="danger-link" data-toggle-partial="${d}" style="display:block; width:100%; text-align:left; padding:10px; color:var(--text);">${marked ? "Undo: not fully tracked" : "Mark day as not fully tracked"}</button>
        ${canEnd ? '<button class="danger-link" data-food-end style="display:block; width:100%; text-align:left; padding:10px; color:var(--text);">Day complete</button>' : ""}
      </div>`;
  }
}
document.addEventListener("click", (e) => {
  const more = e.target.closest("[data-partial-more]");
  if (more) { more.parentElement.querySelector("[data-day-menu]").classList.toggle("hidden"); return; }
  if (!e.target.closest("[data-day-menu]")) document.querySelectorAll("[data-day-menu]").forEach(m => m.classList.add("hidden"));
  const t = e.target.closest("[data-toggle-partial]");
  if (t) toggleDayPartial(t.dataset.togglePartial);
});
document.getElementById("markTodayPartialBtn").addEventListener("click", () => toggleDayPartial(localDateStr()));

// ---- "right now" status: last meal, gentle nudge, end-of-day ----
const BANANA = { name: "Banana", calories: 105, protein: 1, carbs: 27, fat: 0 };
const APPLE = { name: "Apple", calories: 95, protein: 0, carbs: 25, fat: 0 };
// Quick pairings: a protein staple (resolved from QUICK_PROTEIN_FOODS so it
// picks up the person's own logged versions) plus a piece of fruit.
const SNACK_COMBOS = [
  { protein: "Whey protein shake", extra: BANANA },
  { protein: "Greek yogurt (1 cup)", extra: BANANA },
  { protein: "Cottage cheese (1 cup)", extra: BANANA },
  { protein: "Protein bar", extra: APPLE },
  { protein: "2 hard-boiled eggs", extra: BANANA },
];
function timeLabel(d) { return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
function gapLabel(ms) {
  const mins = Math.max(0, Math.round(ms / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
function lastFoodEntry() {
  const logs = (state.foodLogs || []).filter(f => f.date);
  if (!logs.length) return null;
  return logs.reduce((a, b) => (new Date(b.date) > new Date(a.date) ? b : a));
}
function comboItems(c) {
  const base = (typeof resolvedQuickProteinFoods !== "undefined" ? resolvedQuickProteinFoods : QUICK_PROTEIN_FOODS).find(f => f.name === c.protein)
    || QUICK_PROTEIN_FOODS.find(f => f.name === c.protein);
  return base ? [base, c.extra] : null;
}
// Pure so it can be tested: given the clock and logs, what (if anything) to nudge.
function foodNudge(now = new Date()) {
  const todayStr = localDateStr(now);
  if (state.foodDayClosed && state.foodDayClosed[todayStr]) return null;
  if (isDayMarkedPartial(todayStr)) return null;
  const last = lastFoodEntry();
  if (!last) return null;
  const hour = now.getHours();
  if (hour < 7 || hour >= 21) return null;
  const gapMs = now - new Date(last.date);
  const ateToday = localDateStr(new Date(last.date)) === todayStr;
  if (!ateToday && hour < 10) return null; // breakfast not expected yet
  if (gapMs < 5 * 3600000) return null;
  const t = state.settings.macroTargets || {};
  const totals = todaysFoodLogs().reduce((n, f) => n + (f.calories || 0), 0);
  const calLeft = (t.calories || 0) - totals;
  if (t.calories && calLeft < 150) return null; // already at or near target
  const options = SNACK_COMBOS.map(c => ({ c, items: comboItems(c) })).filter(o => o.items)
    .map(o => ({ ...o, cal: o.items.reduce((n, i) => n + i.calories, 0), pro: o.items.reduce((n, i) => n + i.protein, 0) }))
    .filter(o => !t.calories || o.cal <= calLeft)
    .sort((a, b) => b.pro - a.pro).slice(0, 2);
  if (!options.length) return null;
  return { gapMs, last, ateToday, options };
}
function renderFoodNow() {
  const el = document.getElementById("foodNow");
  if (!el) return;
  const now = new Date();
  const todayStr = localDateStr(now);
  const closedAt = state.foodDayClosed && state.foodDayClosed[todayStr];
  const todays = todaysFoodLogs();
  const last = lastFoodEntry();
  let html = "";
  if (closedAt) {
    const cal = todays.reduce((n, f) => n + (f.calories || 0), 0);
    const pro = todays.reduce((n, f) => n + (f.protein || 0), 0);
    html = `<div class="meta" style="color:var(--text);"><strong>Day complete</strong> · ${cal} cal · ${pro} g protein</div>
      <button class="danger-link" data-food-reopen style="color:var(--accent); margin-top:6px;">Reopen today</button>`;
  } else if (todays.length) {
    html = `<button class="primary w100" data-food-end>Day complete</button>`;
  }
  el.innerHTML = html;
}
document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-food-end]")) {
    document.querySelectorAll("[data-day-menu]").forEach(m => m.classList.add("hidden"));
    state.foodDayClosed = state.foodDayClosed || {};
    state.foodDayClosed[localDateStr()] = new Date().toISOString();
    await persistNow();
    renderFoodNow(); renderPartialControls();
    showToast("Day complete.", async () => {
      delete state.foodDayClosed[localDateStr()];
      await persistNow();
      renderFoodNow(); renderPartialControls();
    });
    return;
  }
  if (e.target.closest("[data-food-reopen]")) {
    delete state.foodDayClosed[localDateStr()];
    await persistNow();
    renderFoodNow();
    return;
  }
  const combo = e.target.closest("[data-food-combo]");
  if (combo) {
    const n = foodNudge();
    const o = n && n.options[parseInt(combo.dataset.foodCombo, 10)];
    if (!o) return;
    await addFoodEntries(o.items.map(i => ({ ...i, source: "quick" })), o.items.map(i => i.name).join(" + "));
  }
});
setInterval(renderFoodNow, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderFoodNow(); });

function macroBar(label, value, target) {
  const pct = target ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return `
    <div class="mt8">
      <div class="meta" style="display:flex; justify-content:space-between;">
        <span>${label}</span><span>${value} / ${target || "?"}</span>
      </div>
      <div style="background:var(--surface-2); border-radius:2px; height:6px; margin-top:4px; overflow:hidden;">
        <div style="background:var(--accent); height:100%; width:${pct}%;"></div>
      </div>
    </div>`;
}

function renderMacroSummary() {
  const el = document.getElementById("macroSummary");
  const proteinEl = document.getElementById("proteinRemaining");
  const today = todaysFoodLogs();
  const totals = today.reduce((acc, f) => ({
    calories: acc.calories + (f.calories || 0),
    protein: acc.protein + (f.protein || 0),
    carbs: acc.carbs + (f.carbs || 0),
    fat: acc.fat + (f.fat || 0),
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  const t = state.settings.macroTargets || {};

  const proteinLeft = Math.max(0, (t.protein || 0) - totals.protein);
  if (proteinEl) {
    proteinEl.innerHTML = proteinLeft > 0
      ? `<div style="font-family:var(--font-mono); font-size:32px; font-weight:600; color:var(--accent);">${proteinLeft}g</div><div class="meta">Protein left today</div>`
      : `<div style="font-family:var(--font-mono); font-size:32px; font-weight:600; color:var(--accent);">✓</div><div class="meta">protein target hit today</div>`;
  }

  el.innerHTML =
    macroBar("Calories", totals.calories, t.calories) +
    macroBar("Protein (g)", totals.protein, t.protein) +
    macroBar("Carbs (g)", totals.carbs, t.carbs) +
    macroBar("Fat (g)", totals.fat, t.fat);
  renderFoodHero(totals, t, today.length);
  if (window.renderFastCard) window.renderFastCard();
  renderRecentFoods();
  renderFoodHistory();
  renderWeeklyIntake();
  renderWeekBudget();
  try { renderWeekClose(); } catch (e) {}
  renderPartialControls();
  renderFoodNow();
}

// Protein is the headline; calories stay small and neutral (no red, no "over" wording).
let todayOpen = false;
function weekBudgetNumbers() {
  const budget = state.settings.weeklyCalBudget || DEFAULT_WEEK_BUDGET;
  const now = new Date(), mon = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  let eaten = 0;
  for (let i = 0; i < 7; i++) { const d = new Date(mon); d.setDate(mon.getDate() + i); eaten += foodLogsForDate(localDateStr(d)).reduce((n, f) => n + (f.calories || 0), 0); }
  return { budget, eaten, left: budget - eaten };
}
function foodRing(frac, centerTop, centerSub, color) {
  const C = 2 * Math.PI * 34;
  return `<svg class="fh-ring" width="80" height="80" viewBox="0 0 84 84" role="img"><circle cx="42" cy="42" r="34" fill="none" stroke="var(--track)" stroke-width="9"/><circle cx="42" cy="42" r="34" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - Math.max(0, Math.min(1, frac)))).toFixed(1)}" transform="rotate(-90 42 42)"/>${centerTop === "✓" ? `<path d="M30 43l9 9 16-18" fill="none" stroke="var(--accent)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` : `<text x="42" y="44" text-anchor="middle" font-family="Big Shoulders Display, sans-serif" font-size="${String(centerTop).length > 5 ? 17 : 21}" font-weight="600" fill="var(--text)">${centerTop}</text>`}<text x="42" y="58" text-anchor="middle" font-family="Manrope, sans-serif" font-size="8" fill="var(--text-muted)" letter-spacing="1">${centerSub}</text></svg>`;
}
function tfRingSvg(frac, top, sub, size) {
  const C = 289, f = Math.max(0.03, Math.min(1, frac));
  return `<svg class="tf-ring2" viewBox="0 0 112 112" width="${size}" height="${size}" role="img"><circle cx="56" cy="56" r="46" fill="none" stroke="var(--track)" stroke-width="12"/><circle cx="56" cy="56" r="46" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${Math.round(C * (1 - f))}" transform="rotate(-90 56 56)"/><text x="56" y="${sub ? 56 : 66}" fill="var(--text)" font-size="${sub ? 26 : 30}" font-weight="800" text-anchor="middle">${top}</text>${sub ? `<text x="56" y="76" fill="var(--text-muted)" font-size="13" text-anchor="middle">${sub}</text>` : ""}</svg>`;
}
function renderFoodHero(totals, t, entryCount) {
  const kick = document.getElementById("tfFoodKicker");
  if (kick) {
    const d = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    kick.textContent = d + " · " + entryCount + (entryCount === 1 ? " entry" : " entries");
  }
  const el = document.getElementById("foodHero");
  if (!el) return;
  const pT = t.protein || 0, cT = t.calories || 0;
  const pLeft = Math.max(0, pT - totals.protein);
  const pRing = foodRing(pT ? totals.protein / pT : 0, pT && pLeft === 0 ? "✓" : (pT ? pLeft + "g" : totals.protein + "g"), pT ? "LEFT" : "TODAY", "var(--accent)");
  const cLeft = cT - totals.calories;
  const cRing = foodRing(cT ? totals.calories / cT : 0, cT ? Math.abs(cLeft).toLocaleString() : totals.calories.toLocaleString(), cT ? (cLeft >= 0 ? "LEFT" : "OVER") : "TODAY", cLeft < 0 ? "var(--warn)" : "var(--accent)");
  const wk = weekBudgetNumbers();
  const wkPct = wk.budget ? Math.min(100, Math.round(wk.eaten / wk.budget * 100)) : 0;
  const side = (k, cur, goal, unit) => `<div class="fh-t"><span class="fh-k">${k}</span><b class="fh-v"><em>${cur}</em>${goal ? `<i>/ ${goal}${unit}</i>` : `<i>${unit}</i>`}</b></div>`;
  const wkTxt = wk.left >= 0 ? `<em>${wk.left.toLocaleString()}</em> left` : `<em class="over">${Math.abs(wk.left).toLocaleString()}</em> over`;
  const pPct = pT ? Math.min(100, Math.round(totals.protein / pT * 100)) : 0;
  el.innerHTML = `<div class="fh2"><div class="k">PROTEIN</div>
    <div class="pn"><b>${totals.protein}</b><span>${pT ? " / " + pT + " g" : " g today"}</span></div>
    <div class="pb"><i style="width:${pPct}%"></i></div>
    <div class="ps">${pT ? (pLeft === 0 ? "Target hit" : pLeft + " g to go") : ""}</div>${pT ? `<div class="pring">${tfRingSvg(pT ? totals.protein / pT : 0, pLeft === 0 ? "&#10003;" : pLeft, pLeft === 0 ? "" : "g to go", 76)}</div>` : ""}
    <div class="fh2-cal" data-today-toggle role="button" tabindex="0" aria-label="Calories and weekly budget"><span>Calories</span><b>${totals.calories.toLocaleString()}${cT ? ` <em>of ${cT.toLocaleString()} cal</em>` : ""} <span class="tf-chev">${todayOpen ? "▴" : "▾"}</span></b></div></div>`;
  const det = document.getElementById("todayDetails");
  if (det) det.classList.toggle("hidden", !todayOpen);
  const tm = document.getElementById("todayMacros");
  if (tm) tm.innerHTML = macroBar("Carbs (g)", totals.carbs, t.carbs) + macroBar("Fat (g)", totals.fat, t.fat);
}
document.getElementById("todayCard").addEventListener("click", (e) => {
  if (!e.target.closest("[data-today-toggle]")) return;
  todayOpen = !todayOpen;
  document.getElementById("todayDetails").classList.toggle("hidden", !todayOpen);
  const ch = document.querySelector("#foodHero .tf-chev"); if (ch) ch.textContent = todayOpen ? "▴" : "▾";
});

// Foods you log often, re-addable in one tap.
// Hidden foods are stored by lowercase name; "(×2)" servings suffixes count as the same food.
function isFoodHidden(k) { const h = state.hiddenRecentFoods || []; return h.includes(k) || h.includes(k.replace(/\s*\(×[\d.]+\)\s*$/, "")); }
let recentFoodList = [];
let recentFoodsOpen = false;
function renderRecentFoods() {
  const wrap = document.getElementById("recentWrap"), el = document.getElementById("recentFoods");
  if (!wrap || !el) return;
  const cutoff = Date.now() - 60 * 86400000;
  const map = {};
  // Skip anything already in the log for the day being viewed; those rows have their own "+1 serving".
  const dateInput = document.getElementById("foodLogDate");
  const viewDate = (dateInput && dateInput.value) || localDateStr();
  const loggedNow = new Set(foodLogsForDate(viewDate).map(f => String(f.name || "").trim().toLowerCase()));
  (state.foodLogs || []).forEach(f => {
    if (!f.name || new Date(f.date).getTime() < cutoff) return;
    const k = f.name.trim().toLowerCase();
    if (isFoodHidden(k) || loggedNow.has(k) || isAlcoholEntry(f)) return;
    const m = map[k] || (map[k] = { count: 0, last: f });
    m.count++;
    if (new Date(f.date) > new Date(m.last.date)) m.last = f;
  });
  recentFoodList = Object.values(map)
    .sort((a, b) => b.count - a.count || new Date(b.last.date) - new Date(a.last.date))
    .slice(0, 12).map(m => m.last)
    .sort((a, b) => (a.alcohol ? 1 : 0) - (b.alcohol ? 1 : 0)).slice(0, 3);
  wrap.classList.toggle("hidden", !recentFoodList.length && !(state.foodLogs || []).length);
  const shownRecent = recentFoodList.length;
  el.innerHTML = recentFoodList.slice(0, shownRecent).map((f, i) => `<div class="chip" data-recent-food="${i}"><span class="rn">${escapeHtml(f.name)}</span>${f.protein ? `<span class="rp">+${f.protein} g</span>` : (f.calories ? `<span class="rp">${f.calories}</span>` : "")}</div>`).join("") + '<div class="chip tf-all" data-my-foods-open role="button" tabindex="0">All ›</div>';
}
document.getElementById("recentFoods").addEventListener("click", async (e) => {
  if (e.target.closest("[data-recent-more]")) { recentFoodsOpen = !recentFoodsOpen; renderRecentFoods(); return; }
  if (e.target.closest("[data-my-foods-open]")) { toggleMyFoods(); return; }
  const hide = e.target.closest("[data-recent-hide]");
  if (hide) {
    e.stopPropagation();
    const hf = recentFoodList[parseInt(hide.dataset.recentHide, 10)];
    if (!hf) return;
    const key = hf.name.trim().toLowerCase();
    state.hiddenRecentFoods = (state.hiddenRecentFoods || []).concat(key);
    renderRecentFoods();
    await persistNow();
    showToast("Hidden from recent foods.", async () => {
      state.hiddenRecentFoods = state.hiddenRecentFoods.filter(k => k !== key);
      renderRecentFoods(); await persistNow();
    });
    return;
  }
  const chip = e.target.closest("[data-recent-food]");
  if (!chip) return;
  const f = recentFoodList[parseInt(chip.dataset.recentFood, 10)];
  if (!f) return;
  const { name, calories, protein, carbs, fat, alcohol } = f;
  await addFoodEntry({ name, calories: calories || 0, protein: protein || 0, carbs: carbs || 0, fat: fat || 0, ...(alcohol ? { alcohol: true } : {}), source: "recent" });
});

// My foods: everything you have logged before, most-used first. One tap logs it again with the
// exact same numbers, so repeat foods never need another scan (and never vary).
let myFoodsList = [];
function renderMyFoods() {
  const el = document.getElementById("myFoodsList");
  if (!el) return;
  const q = (document.getElementById("myFoodsSearch").value || "").trim().toLowerCase();
  const map = {};
  (state.foodLogs || []).forEach(f => {
    if (!f.name || !(f.calories || f.protein)) return;
    const k = f.name.trim().toLowerCase().replace(/\s*\(×[\d.]+\)\s*$/, "");
    if (isFoodHidden(k)) return;
    const m = map[k] || (map[k] = { count: 0, last: f });
    m.count++;
    if (new Date(f.date) > new Date(m.last.date)) m.last = f;
  });
  myFoodsList = Object.values(map)
    .filter(m => !q || m.last.name.toLowerCase().includes(q))
    .sort((a, b) => b.count - a.count || new Date(b.last.date) - new Date(a.last.date))
    .slice(0, 40).map(m => {
      // Show one unit: an entry saved as "Egg (×2)" is listed as "Egg" with half the numbers.
      const f = m.last, prev = parseFloat((f.name.match(/\(×([\d.]+)\)\s*$/) || [])[1]) || 1;
      return { ...f, name: f.name.replace(/\s*\(×[\d.]+\)\s*$/, ""), calories: Math.round((f.calories || 0) / prev), protein: Math.round((f.protein || 0) / prev), carbs: Math.round((f.carbs || 0) / prev), fat: Math.round((f.fat || 0) / prev), _count: m.count };
    });
  el.innerHTML = myFoodsList.length ? myFoodsList.map((f, i) => `
    <div class="tf-hist-row" style="gap:8px; align-items:center;">
      <div style="min-width:0; flex:1;"><div class="d" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(f.name)}</div><div class="s">${f.calories || 0} cal · ${f.protein || 0} g protein · logged ${f._count}×</div></div>
      <button class="danger-link" style="color:var(--accent);" data-my-add="${i}" data-mult="1">+1</button>
      <button class="danger-link" style="color:var(--accent);" data-my-add="${i}" data-mult="2">×2</button>
      <button class="danger-link tf-my-hide" data-my-hide="${i}" aria-label="Hide ${escapeHtml(f.name)} from my foods">Hide</button>
    </div>`).join("") : '<div class="empty">No matches.</div>';
}
function toggleMyFoods(force) {
  const p = document.getElementById("myFoodsPanel");
  const show = typeof force === "boolean" ? force : p.classList.contains("hidden");
  p.classList.toggle("hidden", !show);
  if (show) renderMyFoods();
}
document.getElementById("myFoodsOpen").addEventListener("click", () => toggleMyFoods());
document.getElementById("myFoodsSearch").addEventListener("input", renderMyFoods);
document.getElementById("myFoodsList").addEventListener("click", async (e) => {
  const hb = e.target.closest("[data-my-hide]");
  if (hb) {
    const hf = myFoodsList[parseInt(hb.dataset.myHide, 10)]; if (!hf) return;
    const key = hf.name.trim().toLowerCase();
    state.hiddenRecentFoods = (state.hiddenRecentFoods || []).concat(key);
    renderMyFoods(); renderRecentFoods();
    await persistNow();
    showToast("Hidden from your foods.", async () => {
      state.hiddenRecentFoods = state.hiddenRecentFoods.filter(k => k !== key);
      renderMyFoods(); renderRecentFoods(); await persistNow();
    });
    return;
  }
  const b = e.target.closest("[data-my-add]"); if (!b) return;
  const f = myFoodsList[parseInt(b.dataset.myAdd, 10)]; if (!f) return;
  const mult = parseFloat(b.dataset.mult) || 1;
  const base = f.name.replace(/\s*\(×[\d.]+\)\s*$/, "");
  // Entries already scaled earlier (name ends "(×2)") are brought back to one unit first.
  const prev = parseFloat((f.name.match(/\(×([\d.]+)\)\s*$/) || [])[1]) || 1;
  const u = mult / prev;
  await addFoodEntry({
    name: mult === 1 ? base : `${base} (×${mult})`,
    calories: Math.round((f.calories || 0) * u), protein: Math.round((f.protein || 0) * u),
    carbs: Math.round((f.carbs || 0) * u), fat: Math.round((f.fat || 0) * u),
    ...(f.alcohol ? { alcohol: true } : {}), source: "my",
  });
});

// Past days: totals per day for the last 14 days; tap one to open it in the log above.
function renderFoodHistory() {
  const el = document.getElementById("foodHistory");
  if (!el) return;
  const rows = [];
  const now = new Date();
  for (let i = 0; i < 14; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = localDateStr(d);
    const logs = foodLogsForDate(k);
    if (!logs.length) continue;
    const pro = logs.reduce((n, f) => n + (f.protein || 0), 0);
    const cal = logs.reduce((n, f) => n + (f.calories || 0), 0);
    const label = i === 0 ? "Today" : i === 1 ? "Yesterday" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    rows.push(`<div class="tf-hist-row" data-hist-date="${k}" role="button" tabindex="0"><div><div class="d">${label}</div><div class="s">${logs.length} ${logs.length === 1 ? "entry" : "entries"} · ${cal.toLocaleString()} cal${isDayMarkedPartial(k) ? " · partial day" : ""}</div></div><div class="p">${pro}<small> g protein</small></div></div>`);
  }
  el.innerHTML = rows.length ? rows.join("") : '<div class="empty">Nothing logged in the last 14 days.</div>';
  try { renderDayStrip(); } catch (e) {}
}
function renderDayStrip() {
  const el = document.getElementById("dayStrip");
  if (!el) return;
  const now = new Date();
  const pT = (state.settings.macroTargets && state.settings.macroTargets.protein) || 0;
  const sel = (document.getElementById("foodLogDate").value || localDateStr());
  const cols = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), k = localDateStr(d);
    const logs = foodLogsForDate(k), p = logs.reduce((n, f) => n + (f.protein || 0), 0);
    cols.push({ k, p, n: logs.length, lab: d.toLocaleDateString("en-US", { weekday: "short" })[0] });
  }
  const H = 34, top = Math.max(pT, ...cols.map(c => c.p), 1);
  const hits = cols.filter(c => pT && c.p >= pT * 0.9).length;
  const wk = weekBudgetNumbers();
  el.innerHTML = `<div class="k tf-ds-k">7 DAYS · PROTEIN</div><div style="display:flex; align-items:flex-end; gap:8px; height:${H}px;">${cols.map(c => {
    const h = c.n ? Math.max(4, Math.round(c.p / top * H)) : 4;
    const hit = pT && c.p >= pT * 0.9, col = !c.n ? "var(--border)" : hit ? "var(--blue-deep)" : "var(--surface-3)";
    return `<div data-strip-date="${c.k}" role="button" tabindex="0" aria-label="${c.lab} protein ${c.p} grams" style="flex:1; height:${H}px; display:flex; align-items:flex-end; cursor:pointer;"><i style="display:block; width:100%; height:${h}px; border-radius:4px; background:${c.k === localDateStr() && !hit ? "var(--blue)" : col};${c.k === sel ? " outline:2px solid var(--text); outline-offset:1px;" : ""}"></i></div>`;
  }).join("")}</div>
  <div style="display:flex; gap:8px; margin-top:4px;">${cols.map(c => `<div style="flex:1; text-align:center; font-size:11px; color:${c.k === sel ? "var(--text)" : "var(--text-muted)"};">${c.lab}</div>`).join("")}</div>
  <div class="tf-ds-s">${pT ? `Hit target ${hits} of 7 days` : "Set a protein target in Settings"}</div>`;
}
document.getElementById("foodHistoryOpen").addEventListener("click", () => {
  const d = document.getElementById("foodHistoryDetails"); d.open = !d.open;
  if (d.open) d.scrollIntoView({ behavior: "smooth", block: "nearest" });
});
document.getElementById("dayStrip").addEventListener("click", (e) => {
  const c = e.target.closest("[data-strip-date]");
  if (!c) return;
  document.getElementById("foodLogDate").value = c.dataset.stripDate === localDateStr() ? "" : c.dataset.stripDate;
  renderFoodLogList();
  document.getElementById("tfLogLabel").scrollIntoView({ behavior: "smooth", block: "start" });
});
document.getElementById("foodHistory").addEventListener("click", (e) => {
  const row = e.target.closest("[data-hist-date]");
  if (!row) return;
  document.getElementById("foodLogDate").value = row.dataset.histDate === localDateStr() ? "" : row.dataset.histDate;
  renderFoodLogList();
  document.getElementById("tfLogLabel").scrollIntoView({ behavior: "smooth", block: "start" });
});
function updatePhotoOptionsLabel() {
  const open = !document.getElementById("photoOptions").classList.contains("hidden");
  const names = { package: "Package", plated: "Plated", restaurant: "Restaurant", drink: "Drink" };
  const pt = document.getElementById("photoOptionsToggle");
  pt.setAttribute("aria-expanded", open ? "true" : "false");
  pt.setAttribute("aria-label", "Photo options" + (scanKind && names[scanKind] ? ": " + names[scanKind] : ""));
  pt.classList.toggle("open", open || !!(scanKind && names[scanKind]));
}
document.getElementById("photoOptionsToggle").addEventListener("click", () => {
  document.getElementById("photoOptions").classList.toggle("hidden");
  updatePhotoOptionsLabel();
});
document.getElementById("scanKindChips").addEventListener("click", () => setTimeout(updatePhotoOptionsLabel, 0));
document.getElementById("tfBackToday").addEventListener("click", () => {
  document.getElementById("foodLogDate").value = "";
  renderFoodLogList();
});
document.getElementById("pastDayBack").addEventListener("click", () => {
  document.getElementById("foodLogDate").value = "";
  renderFoodLogList();
});
document.getElementById("dayTotalBtn").addEventListener("click", () => {
  document.getElementById("manualName").value = "Day total (estimated)";
  document.getElementById("manualCalories").focus();
});
// Quick add / Exact numbers tiles open their panel below; tapping again closes it.
function toggleAddPanel(which) {
  const panels = { quick: ["quickAddPanel", "tfQuickTile"], exact: ["exactPanel", "tfExactTile"] };
  Object.keys(panels).forEach(k => {
    const [pid, tid] = panels[k];
    const show = k === which && document.getElementById(pid).classList.contains("hidden");
    document.getElementById(pid).classList.toggle("hidden", !show);
    document.getElementById(tid).classList.toggle("open", show);
  });
}
document.getElementById("tfQuickTile").addEventListener("click", () => toggleAddPanel("quick"));
document.getElementById("foodLogList").addEventListener("click", (e) => {
  if (e.target.closest("[data-empty-quick]")) { toggleAddPanel("quick"); document.getElementById("tfQuickTile").scrollIntoView({ behavior: "smooth", block: "center" }); }
});
document.getElementById("tfExactTile").addEventListener("click", () => toggleAddPanel("exact"));

let foodLogOpen = false;     // log starts collapsed: summary + latest entry
let foodRowOpen = null;      // which entry's actions are showing
function renderFoodLogList() {
  const el = document.getElementById("foodLogList");
  const dateInput = document.getElementById("foodLogDate");
  const selectedDate = dateInput.value || localDateStr();
  try { renderRecentFoods(); } catch (e) {}
  renderPartialControls();
  const isToday = selectedDate === localDateStr();
  const lab = document.getElementById("tfLogLabel");
  if (lab) lab.textContent = isToday ? "Today" : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const back = document.getElementById("tfBackToday");
  if (back) back.classList.toggle("hidden", isToday);
  const pb = document.getElementById("pastDayBanner");
  if (pb) {
    const t = foodAddTarget();
    pb.classList.toggle("hidden", !t.past);
    document.getElementById("pastDayBannerText").textContent = t.past ? "Adding to " + t.label + ", not today" : "";
  }
  try { renderDayStrip(); } catch (e) {}
  const dayLogs = foodLogsForDate(selectedDate).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  if (!dayLogs.length) {
    const c0 = document.getElementById("tfLogCount"); if (c0) c0.textContent = "";
    el.innerHTML = isToday
      ? '<div class="tf-foodempty"><div>Nothing logged.</div><button type="button" data-empty-quick>Quick add</button></div>'
      : '<div class="empty">Nothing logged for this day.</div>';
    return;
  }
  const totCal = dayLogs.reduce((n, f) => n + (f.calories || 0), 0);
  const totPro = dayLogs.reduce((n, f) => n + (f.protein || 0), 0);
  const newest = dayLogs.slice().reverse();                  // newest first
  const shown = foodLogOpen ? newest : newest.slice(0, 3);   // collapsed: the latest three entries
  const cnt = document.getElementById("tfLogCount");
  if (cnt) {
    const vd = (document.getElementById("foodLogDate") || {}).value || localDateStr();
    const open = vd === localDateStr() && !(state.foodDayClosed && state.foodDayClosed[vd]);
    if (open) cnt.innerHTML = '<button type="button" class="tf-dc" data-food-end>Day complete</button>';
    else cnt.textContent = dayLogs.length + (dayLogs.length === 1 ? " entry" : " entries");
  }
  const foodEmoji = (n) => { const t = String(n || "").toLowerCase(); const m = [[/egg|omelet|omelette/, "🍳"], [/chicken|turkey|beef|steak|pork|burger|meat|bacon|sausage/, "🍗"], [/fish|salmon|tuna|shrimp/, "🐟"], [/rice|pasta|noodle|bowl|burrito|oat|cereal|toast|bread|bagel|sandwich|wrap/, "🍚"], [/salad|veg|broccoli|spinach|greens/, "🥗"], [/shake|protein|smoothie|milk|yogurt|whey/, "🥤"], [/coffee|latte|tea/, "☕"], [/apple|banana|berry|fruit|orange/, "🍎"], [/pizza/, "🍕"], [/bar|snack|nut|cookie|chocolate/, "🍫"]].find(x => x[0].test(t)); return m ? m[1] : "🍽️"; };
  const rowHtml = (f) => {
    const realIndex = state.foodLogs.indexOf(f);
    const open = foodRowOpen === realIndex;
    return `
      <div class="tf-fl-row${open ? " open" : ""}">
        <div class="tf-fl-main" data-row-toggle="${realIndex}" role="button" tabindex="0">
          <span class="tf-fl-ic" aria-hidden="true">${foodEmoji(f.name)}</span>
          <div class="tf-fl-name"><div class="n">${f.name}</div>
          <div class="m">${timeLabel(new Date(f.date))}${f.source === "photo" && f.est !== false ? " · est." : ""}${open ? ` · ${f.carbs}c · ${f.fat}f` : ""}</div></div>
          <div class="tf-fl-pro">${f.calories}<small> cal · ${f.protein}g</small></div>
        </div>
        <div class="tf-fl-actions${open ? "" : " hidden"}">
          <button class="danger-link" style="color:var(--accent);" data-repeat-food="${realIndex}">+1 serving</button>
          <button class="danger-link" style="color:var(--accent);" data-edit-food="${realIndex}">Edit</button>
          <button class="danger-link" style="margin-left:auto;" data-del-food="${realIndex}">Delete</button>
        </div>
        <div class="hidden" data-edit-panel="${realIndex}" style="margin:8px 12px 12px;">
          <input type="text" data-field="name" value="${f.name.replace(/"/g,'&quot;')}" placeholder="Food name" style="margin-bottom:8px;">
          <div class="field mb8">
            <div class="field-label">Time eaten</div>
            <input type="time" data-field="time" value="${String(new Date(f.date).getHours()).padStart(2, "0")}:${String(new Date(f.date).getMinutes()).padStart(2, "0")}">
          </div>
          <div class="field mb8">
            <div class="field-label">Servings (scales the numbers below)</div>
            <input type="text" inputmode="decimal" data-servings="${realIndex}" value="1" data-base="${f.calories || 0},${f.protein || 0},${f.carbs || 0},${f.fat || 0}">
          </div>
          <div class="row">
            <div class="field"><div class="field-label">Calories</div><input type="text" inputmode="numeric" data-field="calories" value="${f.calories}"></div>
            <div class="field"><div class="field-label">Protein (g)</div><input type="text" inputmode="numeric" data-field="protein" value="${f.protein}"></div>
          </div>
          <div class="row mt8">
            <div class="field"><div class="field-label">Carbs (g)</div><input type="text" inputmode="numeric" data-field="carbs" value="${f.carbs}"></div>
            <div class="field"><div class="field-label">Fat (g)</div><input type="text" inputmode="numeric" data-field="fat" value="${f.fat}"></div>
          </div>
          <button class="primary" data-save-food="${realIndex}" style="margin-top:10px;">Save changes</button>
        </div>
      </div>`;
  };
  const more = dayLogs.length > 3 ? `<div class="tf-fl-more" data-log-toggle role="button" tabindex="0">${foodLogOpen ? "Show less" : "Show all " + dayLogs.length + " ›"}</div>` : "";
  el.innerHTML = `<div class="tf-fl-group">${shown.map(rowHtml).join("")}</div>` + more;
}

document.getElementById("foodLogList").addEventListener("click", (e) => {
  if (e.target.closest("[data-log-toggle]")) { foodLogOpen = !foodLogOpen; foodRowOpen = null; renderFoodLogList(); return; }
  const row = e.target.closest("[data-row-toggle]");
  if (row) { const i = parseInt(row.dataset.rowToggle, 10); foodRowOpen = foodRowOpen === i ? null : i; renderFoodLogList(); }
});
document.getElementById("foodLogDate").addEventListener("change", renderFoodLogList);

// Editing servings rescales the macro fields from the values the panel opened
// with (not from each other), so typing 2, then 1.5, never compounds.
document.getElementById("foodLogList").addEventListener("input", (e) => {
  const input = e.target.closest("[data-servings]");
  if (!input) return;
  const servings = parseFloat(input.value);
  if (!(servings >= 0)) return;
  const [cal, pro, carb, fat] = input.dataset.base.split(",").map(Number);
  const panel = input.closest("[data-edit-panel]");
  const set = (field, v) => { panel.querySelector(`[data-field="${field}"]`).value = Math.round(v * servings); };
  set("calories", cal); set("protein", pro); set("carbs", carb); set("fat", fat);
});

document.getElementById("foodLogList").addEventListener("click", async (e) => {
  const repeatIdx = e.target.dataset.repeatFood;
  if (repeatIdx !== undefined) {
    const original = state.foodLogs[parseInt(repeatIdx, 10)];
    if (original) {
      await addFoodEntry({
        name: original.name,
        calories: original.calories,
        protein: original.protein,
        carbs: original.carbs,
        fat: original.fat,
        source: original.source,
      });
    }
    return;
  }
  const editIdx = e.target.dataset.editFood;
  if (editIdx !== undefined) {
    document.querySelectorAll("[data-edit-panel]").forEach(p => {
      if (p.dataset.editPanel !== editIdx) p.classList.add("hidden");
    });
    document.querySelector(`[data-edit-panel="${editIdx}"]`).classList.toggle("hidden");
    return;
  }
  const saveIdx = e.target.dataset.saveFood;
  if (saveIdx !== undefined) {
    const panel = document.querySelector(`[data-edit-panel="${saveIdx}"]`);
    const idx = parseInt(saveIdx, 10);
    const getVal = (field) => panel.querySelector(`[data-field="${field}"]`).value;
    if (!tfSane("Calories", parseInt(getVal("calories"), 10), 0, 5000, "kcal")) return;
    for (const [f, l] of [["protein","Protein"],["carbs","Carbs"],["fat","Fat"]]) if (!tfSane(l, parseInt(getVal(f), 10), 0, 500, "g")) return;
    let newDate = state.foodLogs[idx].date;
    const timeVal = getVal("time");
    if (/^\d{2}:\d{2}$/.test(timeVal)) {
      const d = new Date(state.foodLogs[idx].date);
      const [hh, mm] = timeVal.split(":").map(Number);
      d.setHours(hh, mm, 0, 0);
      newDate = d.toISOString();
    }
    state.foodLogs[idx] = {
      ...state.foodLogs[idx],
      date: newDate,
      name: getVal("name").trim() || state.foodLogs[idx].name,
      calories: parseInt(getVal("calories"), 10) || 0,
      protein: parseInt(getVal("protein"), 10) || 0,
      carbs: parseInt(getVal("carbs"), 10) || 0,
      fat: parseInt(getVal("fat"), 10) || 0,
    };
    await persistNow();
    renderMacroSummary();
    renderFoodLogList();
    return;
  }
  const idx = e.target.dataset.delFood;
  if (idx === undefined) return;
  const delIdx = parseInt(idx, 10), removed = state.foodLogs[delIdx];
  state.foodLogs.splice(delIdx, 1);
  foodRowOpen = null;
  await persistNow();
  renderMacroSummary();
  renderFoodLogList();
  if (removed) showToast(`Deleted ${removed.name || "entry"}`, async () => {
    state.foodLogs.push(removed);
    await persistNow();
    renderMacroSummary();
    renderFoodLogList();
  });
});

// Small confirmation toast so a tap on a quick-add chip visibly registers.
// Undo removes exactly the entry that was just added.
let toastTimer = null;
function showToast(message, onUndo) {
  let el = document.getElementById("appToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "appToast";
    el.style.cssText = "position:fixed; left:16px; right:16px; bottom:96px; z-index:50; display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 14px; background:var(--surface-2); color:var(--text); border:1px solid var(--accent); border-radius:6px; font-size:14px; box-shadow:0 4px 16px rgba(0,0,0,0.4);";
    document.body.appendChild(el);
  }
  el.innerHTML = `<span>${escapeHtml(message)}</span>${onUndo ? `<button class="danger-link" id="appToastUndo" style="color:var(--accent); padding:0;">Undo</button>` : ""}`;
  el.style.display = "flex";
  if (onUndo) {
    document.getElementById("appToastUndo").addEventListener("click", async () => {
      el.style.display = "none";
      await onUndo();
    }, { once: true });
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = "none"; }, 4500);
}

// If you are viewing an earlier day in the log, new entries are saved to THAT day (at noon).
function foodAddTarget() {
  const v = (document.getElementById("foodLogDate").value || "").trim();
  const today = localDateStr();
  if (v && v < today) {
    return { past: true, dateStr: v, iso: new Date(v + "T12:00:00").toISOString(),
      label: new Date(v + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) };
  }
  return { past: false, dateStr: today, iso: null, label: "" };
}
async function addFoodEntries(entries, label) {
  const todayStr = localDateStr();
  const target = foodAddTarget();
  if (!target.past && state.foodDayClosed && state.foodDayClosed[todayStr]) {
    if (!confirm("You ended tracking for today. Add this anyway and reopen the day?")) return false;
    delete state.foodDayClosed[todayStr];
  }
  const records = entries.map(e => ({ date: target.past ? target.iso : new Date().toISOString(), ...e }));
  records.forEach(r => state.foodLogs.push(r));
  await persistNow();
  renderMacroSummary();
  renderFoodLogList();
  renderQuickProteinChips();
  const cal = records.reduce((n, r) => n + (r.calories || 0), 0);
  showToast(`Added ${label || (records.length === 1 ? records[0].name : records.length + " items")} · ${cal} cal${target.past ? " to " + target.label : ""}`, async () => {
    records.forEach(r => { const i = state.foodLogs.indexOf(r); if (i !== -1) state.foodLogs.splice(i, 1); });
    await persistNow();
    renderMacroSummary();
    renderFoodLogList();
    renderQuickProteinChips();
  });
  return true;
}
async function addFoodEntry(entry) {
  return addFoodEntries([entry]);
}

// -- photo scan --
let scanBaseValues = { calories: 0, protein: 0, carbs: 0, fat: 0 };
let scanKind = "";
document.getElementById("scanKindChips").addEventListener("click", (e) => {
  const c = e.target.closest("[data-kind]"); if (!c) return;
  scanKind = c.dataset.kind || "";
  document.querySelectorAll("#scanKindChips .chip").forEach(x => x.classList.toggle("active", x === c));
});
function setScanServings(n) {
  const el = document.getElementById("scanServings");
  el.value = String(n);
  el.dispatchEvent(new Event("input"));
}
document.getElementById("scanServingChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sv]"); if (b) setScanServings(parseFloat(b.dataset.sv));
});

document.getElementById("scanServings").addEventListener("input", (e) => {
  const servings = parseFloat(e.target.value) || 0;
  document.getElementById("scanCalories").value = Math.round(scanBaseValues.calories * servings);
  document.getElementById("scanProtein").value = Math.round(scanBaseValues.protein * servings);
  document.getElementById("scanCarbs").value = Math.round(scanBaseValues.carbs * servings);
  document.getElementById("scanFat").value = Math.round(scanBaseValues.fat * servings);
});

// Opening the camera sends the phone to its camera app, and Android may kill
// this PWA in the background to free memory. When that happens the page just
// reloads and the photo never arrives, with no error. Leave a breadcrumb
// before opening the camera and check for it on startup, so a reload shows
// a plain explanation (and keeps the typed note) instead of silence.
function scanBreadcrumb(action, value) {
  try {
    if (action === "set") sessionStorage.setItem("scanPendingAt", String(Date.now()));
    else if (action === "clear") sessionStorage.removeItem("scanPendingAt");
    else if (action === "note") sessionStorage.setItem("scanNote", value || "");
  } catch (e) {}
}
function checkScanInterrupted() {
  try {
    const at = parseInt(sessionStorage.getItem("scanPendingAt") || "", 10);
    if (!at) return;
    sessionStorage.removeItem("scanPendingAt");
    if (Date.now() - at > 15 * 60 * 1000) return;
    const note = sessionStorage.getItem("scanNote") || "";
    if (note) document.getElementById("scanNote").value = note;
    const el = document.getElementById("foodScanStatus");
    el.style.display = "block";
    el.textContent = "The app restarted while the camera was open (the phone ran low on memory), so the photo never reached the scan. Tap the box to retake it. Closing other apps first helps, and your note was kept.";
  } catch (e) {}
}
// The camera was closed without taking a photo: not an interruption.
document.getElementById("foodPhotoInput").addEventListener("cancel", () => scanBreadcrumb("clear"));
// Full-resolution camera photos (often 8-12+ MP) can exhaust memory when
// converted to base64 directly, especially on Android. Downscale via canvas
// first — plenty of detail survives for a food ID/macro estimate at 1200px.
function resizeImageFile(file, maxDim = 1200, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Couldn't decode the photo."));
    };
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) { height = Math.round(height * maxDim / width); width = maxDim; }
          else { width = Math.round(width * maxDim / height); height = maxDim; }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({ base64: dataUrl.split(",")[1], media_type: "image/jpeg" });
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.src = objectUrl;
  });
}

// Uses createImageBitmap (browser-native decode, more memory-efficient than
// an <img> element) + canvas.toBlob (binary output, not a base64 string) to
// shrink oversized camera photos before upload. Explicitly closes the bitmap
// to free memory right away rather than waiting on GC. Falls back to the
// original file untouched if anything here fails or isn't supported —
// worst case, upload just proceeds at full size like before.
//
// Critical detail: the resize target is passed straight into createImageBitmap
// via resizeWidth/resizeQuality, so the browser's native decoder downsamples
// WHILE decoding rather than materializing a full-resolution bitmap first and
// scaling after. Many current Android camera photos are 48MP+; decoding one of
// those to a full bitmap before shrinking it can spike memory by 150-200MB+,
// which is what was triggering Chrome's low-memory kill/reload mid-scan —
// a full page reload, not a JS error, so nothing ever reached the try/catch
// and the app just silently landed back on the default tab with the in-flight
// scan lost. Decoding pre-downscaled avoids ever creating that huge
// intermediate bitmap.
// THE BUG THIS REPLACES: the old catch block gave up by returning the raw,
// undownscaled file — which is exactly the near-guaranteed-to-fail path.
// Claude's API hard-rejects any image over 10MB base64-encoded, and a
// modern phone's full-res camera photo (48MP+ JPEGs commonly run
// 8-20MB) blows past that every time. So any time the resize step failed
// for ANY reason — a transient decode hiccup, an odd EXIF/format quirk,
// momentary memory pressure — the scan didn't just degrade, it silently
// switched to a payload that was essentially guaranteed to be rejected by
// the API a moment later. That's what "constantly stops working" actually
// was: not random, just a resize failure being masked as an unrelated
// upload failure every time it happened.
//
// Fix: retry the SAME safe resize-during-decode path (the thing that
// prevents the original low-memory crash) at progressively smaller
// targets instead of ever falling back to a full-resolution file. If every
// tier fails, refuse with a clear message rather than uploading something
// doomed — manual entry is right there as a fallback.
async function getUploadBlob(file, maxBytes = 3 * 1024 * 1024) {
  if (!("createImageBitmap" in window)) {
    if (file.size > maxBytes) {
      throw new Error("Your browser can't resize this photo and it's too large to upload as-is. Use manual entry below instead.");
    }
    return file;
  }
  if (file.size <= maxBytes) return file; // already small enough, skip processing entirely

  for (const maxDim of [1400, 900, 600]) {
    let bitmap;
    try {
      // resizeWidth alone (no resizeHeight) preserves aspect ratio per spec,
      // and decode+downsample happens as one native step — this is what
      // keeps a 48MP photo from ever being materialized at full resolution.
      bitmap = await createImageBitmap(file, { resizeWidth: maxDim, resizeQuality: "medium" });
      const { width, height } = bitmap;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);

      let q = 0.8;
      let blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", q));
      let attempts = 0;
      while (blob && blob.size > maxBytes && attempts < 6) {
        q = Math.max(0.3, q - 0.12);
        blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", q));
        attempts++;
      }
      if (blob && blob.size <= maxBytes) return blob;

      // Quality floor reached and still too big — shrink dimensions further
      // within this same already-downscaled bitmap (never redraws from the
      // original file) until it fits or gets too small to bother with.
      let w = width, h = height;
      while (blob && blob.size > maxBytes && w > 300) {
        w = Math.round(w * 0.75);
        h = Math.round(h * 0.75);
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
        blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.5));
      }
      if (blob && blob.size <= maxBytes) return blob;
      // Still oversized at this tier — fall through and try a smaller maxDim.
    } catch (err) {
      // This tier's decode/resize failed — try the next smaller target on
      // the same safe path rather than giving up or falling back to raw.
    } finally {
      if (bitmap) bitmap.close();
    }
  }
  throw new Error("Couldn't shrink this photo enough to upload safely. Try a different photo, or use manual entry below.");
}

// Plate, restaurant and drink guesses ran low against the scale, so they get a % added. Labels and packages stay exact.
function photoBoostPct() { const v = Number(state.settings && state.settings.photoBoostPct); return v >= 0 && v <= 100 ? v : 20; }
function fillScanReview(est) {
  const isLabel = scanKind === "package" || !!est.serving_note || parseFloat(est.servings_per_container) > 0;
  const boost = photoBoostPct();
  let boosted = false;
  if (!isLabel && boost > 0) {
    est = { ...est };
    ["calories", "protein", "carbs", "fat"].forEach(k => { if (est[k]) est[k] = Math.round(est[k] * (1 + boost / 100)); });
    boosted = true;
  }
  scanBaseValues = { calories: est.calories || 0, protein: est.protein || 0, carbs: est.carbs || 0, fat: est.fat || 0 };
  document.getElementById("scanName").value = est.name || "";
  document.getElementById("scanServings").value = "1";
  // Serving info: what one "serving" means, plus quick buttons when the package holds several.
  const spc = parseFloat(est.servings_per_container);
  document.getElementById("scanServingInfo").textContent = [est.serving_note, spc > 1 ? `Package holds about ${spc} servings.` : "", boosted ? `+${boost}% added` : ""].filter(Boolean).join(" · ");
  document.getElementById("scanServingChips").innerHTML = spc > 1
    ? `<div class="chip" data-sv="0.5">½</div><div class="chip" data-sv="1">1 serving</div><div class="chip" data-sv="${spc}">Whole package (×${spc})</div>`
    : "";
  document.getElementById("scanCalories").value = est.calories || "";
  document.getElementById("scanProtein").value = est.protein || "";
  document.getElementById("scanCarbs").value = est.carbs || "";
  document.getElementById("scanFat").value = est.fat || "";
  document.getElementById("foodScanReview").classList.remove("hidden");
  document.getElementById("scanNote").value = "";
}
async function scanFoodBlob(file) {
  const statusEl = document.getElementById("foodScanStatus");
  statusEl.style.display = "block";
  statusEl.textContent = "Analyzing photo…";
  document.getElementById("foodScanReview").classList.add("hidden");
  try {
    if (!WORKER_URL) throw new Error("no worker url configured");
    const uploadBlob = await getUploadBlob(file);
    console.log("Scanning photo, original:", file.size, "upload size:", uploadBlob.size);
    const note = document.getElementById("scanNote").value.trim();
    // Encoding happens here, not in the Worker — the blob is already small
    // (resized above) so this is fast and memory-safe, and it avoids the
    // Worker's 10ms free-tier CPU budget, which a server-side base64 loop
    // over even a couple MB can exceed on larger photos.
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(uploadBlob);
    });
    const resp = await fetchWithRetry(WORKER_URL.replace(/\/$/, "") + "/api/food-scan", withAuth({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: { media_type: uploadBlob.type || file.type || "image/jpeg", data: base64 },
        kind: scanKind || undefined,
        note: note ? `${note} (If this lists several foods, return one combined total for the whole meal. Always answer with the JSON object only.)` : note,
      }),
    }));
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      throw new Error(`${resp.status}: ${errBody.slice(0, 300)}`);
    }
    const data = await resp.json();
    const text = data.content?.[0]?.text || "{}";
    // The model sometimes answers in prose (or wraps the JSON in commentary)
    // when a note is attached, e.g. when the note lists several foods or asks
    // something. Pull the first {...} object out of whatever came back before
    // giving up, and if there's still nothing usable, show what it actually
    // said rather than a bare JSON parse error.
    let est;
    try {
      est = extractJson(text);
    } catch (parseErr) {
      const m = text.match(/\{[\s\S]*?\}/);
      try { est = m ? JSON.parse(m[0]) : null; } catch (e2) { est = null; }
      if (!est || typeof est !== "object") {
        throw new Error("the AI replied with text instead of an estimate: \"" + text.trim().slice(0, 160) + "\"");
      }
    }
    fillScanReview(est);
    statusEl.textContent = est.confidence === "low"
      ? "Low confidence: check the portion, or retake with a note like '2 slices'."
      : "Review the estimate below, then add it.";
  } catch (err) {
    statusEl.textContent = "Scan failed: " + err.message;
  }
}

document.getElementById("foodPhotoInput").addEventListener("change", (e) => {
  scanBreadcrumb("clear");
  const file = e.target.files[0];
  e.target.value = ""; // allow picking the same photo again
  if (file) scanFoodBlob(file);
});

// ---- In-app camera ----
// Launching the phone's camera app is what gets this app killed for memory
// on Android. Capturing from a live preview inside the page keeps the app in
// the foreground the whole time. Falls back to the file picker if the camera
// can't be opened (no permission, no camera, unsupported browser).
let cameraStream = null;
function closeCamera() {
  if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
  const ov = document.getElementById("cameraOverlay");
  if (ov) ov.remove();
}
async function openCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("no camera api");
  cameraStream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } },
    audio: false,
  });
  const ov = document.createElement("div");
  ov.id = "cameraOverlay";
  ov.style.cssText = "position:fixed; inset:0; z-index:9999; background:#000; display:flex; flex-direction:column;";
  ov.innerHTML = `
    <video id="cameraVideo" autoplay playsinline muted style="flex:1; min-height:0; width:100%; object-fit:contain; background:#000;"></video>
    <div style="display:flex; gap:12px; padding:16px; padding-bottom:max(16px, env(safe-area-inset-bottom)); background:#000;">
      <button class="secondary fx1" id="cameraCancelBtn">Cancel</button>
      <button class="primary" id="cameraSnapBtn" style="flex:2;">Take photo</button>
    </div>`;
  document.body.appendChild(ov);
  const video = document.getElementById("cameraVideo");
  video.srcObject = cameraStream;
  // Start at the widest view the camera offers, so a whole plate fits without backing away.
  try {
    const track = cameraStream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.zoom && typeof caps.zoom.min === "number") await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
  } catch (e) { /* zoom control not supported on this phone: ignore */ }
  document.getElementById("cameraCancelBtn").addEventListener("click", closeCamera);
  document.getElementById("cameraSnapBtn").addEventListener("click", async () => {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return; // preview not ready yet
    const scale = Math.min(1, 1400 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.85));
    closeCamera();
    if (blob) scanFoodBlob(blob);
  });
}
document.getElementById("foodPhotoDrop").addEventListener("click", async () => {
  try {
    await openCamera();
  } catch (err) {
    closeCamera();
    // Camera unavailable or blocked: use the phone's picker instead.
    scanBreadcrumb("note", document.getElementById("scanNote").value);
    scanBreadcrumb("set");
    document.getElementById("foodPhotoInput").click();
  }
});
document.getElementById("foodPhotoChoose").addEventListener("click", () => {
  scanBreadcrumb("note", document.getElementById("scanNote").value);
  scanBreadcrumb("set");
  document.getElementById("foodPhotoInput").click();
});

// ---- Barcode scan: exact label numbers for packaged food ----
// Uses the browser's BarcodeDetector when the phone has one; otherwise (or as a backup)
// you can type the number printed under the barcode. Lookup runs through the worker.
async function lookupBarcode(code) {
  const statusEl = document.getElementById("foodScanStatus");
  statusEl.style.display = "block";
  statusEl.textContent = "Looking up " + code + "…";
  document.getElementById("foodScanReview").classList.add("hidden");
  try {
    const ctl = new AbortController();
    const stop = setTimeout(() => ctl.abort(), 20000);
    let resp;
    try { resp = await fetchWithRetry(WORKER_URL.replace(/\/$/, "") + "/api/barcode?code=" + encodeURIComponent(code), withAuth({ method: "GET", signal: ctl.signal })); }
    finally { clearTimeout(stop); }
    if (!resp.ok) {
      let msg = "lookup failed (" + resp.status + ")";
      try { const e = await resp.json(); if (e && e.error) msg = e.error; } catch (x) {}
      throw new Error(msg + ". Try again, or use PHOTO on the package.");
    }
    const d = await resp.json();
    if (!d.found) { statusEl.textContent = "That barcode isn't in the food database. Use PHOTO on the package instead."; return; }
    fillScanReview({ ...d, name: d.name + (d.basis === "100g" ? " (100 g)" : " (1 serving)"), confidence: "high" });
    statusEl.textContent = d.basis === "100g"
      ? "Label numbers are per 100 g here. Set Servings to match what you ate (1 = 100 g)."
      : "Exact label numbers for one serving. Adjust servings if you ate more.";
  } catch (err) {
    statusEl.textContent = err && err.name === "AbortError" ? "Barcode lookup timed out. Try again, or use PHOTO on the package." : "Barcode lookup failed: " + err.message;
  }
}
async function openBarcodeScanner() {
  let stream = null, timer = null, done = false;
  const ov = document.createElement("div");
  ov.id = "barcodeOverlay";
  ov.style.cssText = "position:fixed; inset:0; z-index:9999; background:#000; display:flex; flex-direction:column;";
  ov.innerHTML = `
    <video id="barcodeVideo" autoplay playsinline muted style="flex:1; min-height:0; width:100%; object-fit:contain; background:#000;"></video>
    <div id="barcodeMsg" style="color:#fff; text-align:center; padding:8px 16px;">Point the camera at the barcode</div>
    <div style="display:flex; gap:8px; padding:0 16px 8px;"><input type="text" inputmode="numeric" id="barcodeTyped" placeholder="or type the number under the barcode" style="flex:1; border-radius:12px;"><button class="primary" id="barcodeGo">Look up</button></div>
    <div style="padding:8px 16px 16px; padding-bottom:max(16px, env(safe-area-inset-bottom));"><button class="secondary w100" id="barcodeCancel">Cancel</button></div>`;
  document.body.appendChild(ov);
  const finish = (code) => {
    if (done) return; done = true;
    clearInterval(timer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    ov.remove();
    if (code) lookupBarcode(code);
  };
  document.getElementById("barcodeCancel").addEventListener("click", () => finish(null));
  document.getElementById("barcodeGo").addEventListener("click", () => {
    const v = document.getElementById("barcodeTyped").value.replace(/\D/g, "");
    if (v.length >= 6) finish(v); else document.getElementById("barcodeMsg").textContent = "Enter the full barcode number (6 to 14 digits).";
  });
  if (!("BarcodeDetector" in window)) {
    document.getElementById("barcodeMsg").textContent = "This browser can't read barcodes with the camera. Type the number below.";
    document.getElementById("barcodeVideo").style.display = "none";
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false });
    if (done) { stream.getTracks().forEach(t => t.stop()); return; }
    const video = document.getElementById("barcodeVideo");
    video.srcObject = stream;
    const detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
    timer = setInterval(async () => {
      if (done || !video.videoWidth) return;
      try {
        const found = await detector.detect(video);
        if (found && found.length) finish(found[0].rawValue);
      } catch (e) { /* keep trying */ }
    }, 350);
  } catch (e) {
    document.getElementById("barcodeMsg").textContent = "Camera not available. Type the number below.";
  }
}
document.getElementById("barcodeBtn").addEventListener("click", openBarcodeScanner);

document.getElementById("saveScanBtn").addEventListener("click", async () => {
  let name = document.getElementById("scanName").value.trim();
  if (!name) { alert("Enter a food name."); return; }
  // If you changed the servings, say so in the name so the log reads honestly later.
  const sv = parseFloat(document.getElementById("scanServings").value);
  if (!tfSane("Servings", sv, 0, 50)) return;
  if (!tfSane("Calories", parseInt(document.getElementById("scanCalories").value, 10), 0, 5000, "kcal")) return;
  if (sv && sv !== 1 && !/×\s*[\d.]+\)?\s*$/.test(name)) name += ` (×${sv})`;
  await addFoodEntry({
    name,
    calories: parseInt(document.getElementById("scanCalories").value, 10) || 0,
    protein: parseInt(document.getElementById("scanProtein").value, 10) || 0,
    carbs: parseInt(document.getElementById("scanCarbs").value, 10) || 0,
    fat: parseInt(document.getElementById("scanFat").value, 10) || 0,
    source: "photo",
    est: scanKind !== "package", // plate/restaurant/drink guesses are estimates; a package label is not
  });
  ["scanName", "scanCalories", "scanProtein", "scanCarbs", "scanFat"].forEach(id => document.getElementById(id).value = "");
  document.getElementById("scanServings").value = "1";
  scanKind = "";
  try { updatePhotoOptionsLabel(); } catch (e) {}
  document.querySelectorAll("#scanKindChips .chip").forEach(x => x.classList.toggle("active", !x.dataset.kind));
  document.getElementById("scanServingInfo").textContent = "";
  document.getElementById("scanServingChips").innerHTML = "";
  document.getElementById("foodScanReview").classList.add("hidden");
  document.getElementById("foodScanStatus").style.display = "none";
});

// -- manual known-macro entry --
document.getElementById("saveManualBtn").addEventListener("click", async () => {
  const name = document.getElementById("manualName").value.trim();
  if (!name) { alert("Enter a food name."); return; }
  if (!tfSane("Calories", parseInt(document.getElementById("manualCalories").value, 10), 0, 5000, "kcal")) return;
  for (const [id, l] of [["manualProtein","Protein"],["manualCarbs","Carbs"],["manualFat","Fat"]]) if (!tfSane(l, parseInt(document.getElementById(id).value, 10), 0, 500, "g")) return;
  await addFoodEntry({
    name,
    calories: parseInt(document.getElementById("manualCalories").value, 10) || 0,
    protein: parseInt(document.getElementById("manualProtein").value, 10) || 0,
    carbs: parseInt(document.getElementById("manualCarbs").value, 10) || 0,
    fat: parseInt(document.getElementById("manualFat").value, 10) || 0,
    source: "manual",
  });
  ["manualName", "manualCalories", "manualProtein", "manualCarbs", "manualFat"].forEach(id => document.getElementById(id).value = "");
});

// -- ring strap setting (Settings) --
document.getElementById("saveRingStrapBtn").addEventListener("click", async () => {
  const clamp = (v) => v === "" || v == null || isNaN(v) ? null : Math.min(12, Math.max(1, Math.round(parseFloat(v) * 2) / 2));
  state.ringStrap = state.ringStrap || {};
  state.ringStrap.push = clamp(document.getElementById("ringStrapPush").value);
  await persistNow();
  alert("Ring strap setting saved.");
});

// -- body composition (Settings) --
document.getElementById("saveHeightBtn").addEventListener("click", async () => {
  const val = parseFloat(document.getElementById("heightInches").value);
  const goalWeightVal = parseFloat(document.getElementById("goalWeightInput").value);
  const goalBodyFatVal = parseFloat(document.getElementById("goalBodyFatInput").value);
  // Height is the one field this card always needed; goals are optional, so
  // only height is required to save at all. Each goal field is independently
  // optional — clearing one shouldn't require re-entering the other.
  if (isNaN(val) || val <= 0) { alert("Enter a height in inches first."); return; }
  if (!tfSane("Height", val, 40, 90, "in") || !tfSane("Goal weight", goalWeightVal, 60, 600, "lb") || !tfSane("Goal body fat", goalBodyFatVal, 3, 60, "%")) return;
  const boostVal = parseFloat(document.getElementById("photoBoostInput").value);
  state.settings.photoBoostPct = (!isNaN(boostVal) && boostVal >= 0 && boostVal <= 100) ? boostVal : 20;
  state.settings.heightInches = val;
  state.settings.goalWeight = (!isNaN(goalWeightVal) && goalWeightVal > 0) ? goalWeightVal : null;
  state.settings.goalBodyFatPct = (!isNaN(goalBodyFatVal) && goalBodyFatVal > 0) ? goalBodyFatVal : null;
  await persistNow();
  renderProgressCharts();
  alert("Saved.");
});

// -- macro targets (Settings) --
document.getElementById("saveTargetsBtn").addEventListener("click", async () => {
  if (!tfSane("Calories", parseInt(document.getElementById("targetCalories").value, 10), 0, 8000, "kcal")) return;
  for (const [id, l] of [["targetProtein","Protein"],["targetCarbs","Carbs"],["targetFat","Fat"]]) if (!tfSane(l, parseInt(document.getElementById(id).value, 10), 0, 800, "g")) return;
  if (!tfSane("Workouts per week", parseInt(document.getElementById("weeklyGoalInput").value, 10), 0, 7)) return;
  state.settings.macroTargets = {
    calories: parseInt(document.getElementById("targetCalories").value, 10) || 0,
    protein: parseInt(document.getElementById("targetProtein").value, 10) || 0,
    carbs: parseInt(document.getElementById("targetCarbs").value, 10) || 0,
    fat: parseInt(document.getElementById("targetFat").value, 10) || 0,
  };
  const wg = parseInt(document.getElementById("weeklyGoalInput").value, 10);
  state.settings.weeklyWorkoutGoal = wg > 0 && wg <= 7 ? wg : 3;
  await persistNow();
  try { renderSettingsTiles(); } catch (e) {}
  renderMacroSummary();
  alert("Targets saved.");
});

// "Workouts logged" and "Walks logged" are tap-to-expand, same as the
// chart tiles — the row shows a total, tapping it reveals every underlying
// entry. This container's HTML is fully rebuilt on every render (unlike the
// chart tiles, which have fixed containers), so the toggle uses one
// delegated click listener on the parent rather than per-row listeners that
// would be destroyed and need re-attaching each render.
const journeyDetailOpen = { workouts: false, cardio: false };
function renderJourneyStats() {
  const el = document.getElementById("journeyStats");
  if (!el) return;
  const s = computeJourneyStats();
  const rows = [];
  rows.push(`<div class="list-item"><div class="name">Current streak</div><div class="meta">${s.current} day${s.current === 1 ? "" : "s"}${s.longest > s.current ? ` (best: ${s.longest})` : ""}</div></div>`);

  rows.push(`<div class="list-item" data-journey-toggle="workouts" style="cursor:pointer;"><div class="name">Workouts logged (all time)</div><div class="meta">${s.totalWorkoutDays} · ${journeyDetailOpen.workouts ? "hide" : "see"} log</div></div>`);
  {
    const activeProg = programs.find(p => p.id === state.activeProgramId);
    if (activeProg && getProgramPace(activeProg).mode === "count") {
      rows.push(`<div class="list-item"><div class="name">This program</div><div class="meta">${getProgramPace(activeProg).completed} of ${totalProgramWorkouts(activeProg)} workouts</div></div>`);
    }
  }
  if (journeyDetailOpen.workouts) {
    const logs = (state.logs || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    rows.push(logs.length ? logs.map(l => `
      <div class="list-item"><div class="name">${new Date(l.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${l.exercise}</div><div class="meta">${l.result}</div></div>
    `).join("") : `<div class="empty">No workouts logged yet.</div>`);
  }

  if (s.totalCardioSessions) {
    rows.push(`<div class="list-item" data-journey-toggle="cardio" style="cursor:pointer;"><div class="name">Walks/rucks logged</div><div class="meta">${s.totalCardioSessions} sessions · ${s.totalCardioDistance.toFixed(1)}mi · ${s.totalCardioMinutes}min · ${journeyDetailOpen.cardio ? "hide" : "see"} log</div></div>`);
    if (journeyDetailOpen.cardio) {
      const cardio = (state.cardioLogs || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
      rows.push(cardio.map(c => `
        <div class="list-item"><div class="name">${new Date(c.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${c.type === "ruck" ? "Ruck" : "Walk"}</div><div class="meta">${c.distance ? `${c.distance}mi · ` : ""}${c.duration ? `${c.duration}min` : ""}${c.weight ? ` · ${c.weight}lb` : ""}</div></div>
      `).join(""));
    }
  }

  if (s.weightChange !== null) {
    const dir = s.weightChange < 0 ? "down" : s.weightChange > 0 ? "up" : "unchanged";
    rows.push(`<div class="list-item"><div class="name">Weight since you started</div><div class="meta">${Math.abs(s.weightChange).toFixed(1)}lb ${dir}${s.firstDate ? ` (since ${s.firstDate})` : ""}</div></div>`);
  }
  el.innerHTML = rows.join("");
}
document.getElementById("journeyStats").addEventListener("click", (e) => {
  const row = e.target.closest("[data-journey-toggle]");
  if (!row) return;
  journeyDetailOpen[row.dataset.journeyToggle] = !journeyDetailOpen[row.dataset.journeyToggle];
  renderJourneyStats();
});

function renderBodyFatSummary() {
  const el = document.getElementById("bodyFatSummary");
  const tiles = [];
  let notes = "";

  // --- Weight ---
  const wg = computeWeightGoalForecast();
  if (!wg) {
    notes += `<div class="tf-empty" style="padding:0 2px 8px;">Log a weigh-in to start tracking toward a goal.</div>`;
  } else {
    let frac = 0, sub = "now";
    if (wg.goalWeight) {
      const span = wg.startWeight - wg.goalWeight;
      frac = span !== 0 ? (wg.startWeight - wg.currentWeight) / span : 0;
      sub = "goal " + wg.goalWeight;
    }
    tiles.push(`<div class="tf-rt">${tfRing(frac, String(wg.currentWeight), "Weight " + wg.currentWeight + " pounds", "var(--accent)", 96)}<div class="rv">${wg.currentWeight}<small> lb</small></div><div class="rl">${sub}${wg.goalWeight ? "<br>started " + wg.startWeight : ""}</div></div>`);
    if (!wg.goalWeight) notes += `<div class="rl" style="color:var(--text-muted); font-size:13px; margin-top:8px;">Set a goal weight in Settings to see a forecast.</div>`;
    else if (wg.status === "reached") notes += `<div class="tf-hl"><span class="t" style="color:var(--accent);">Goal weight reached</span></div>`;
    else if (wg.status === "onTrack" && Math.abs(wg.weeksToGoal) <= 104) {
      const weeks = Math.abs(wg.weeksToGoal);
      const wl = weeks < 1 ? "under a week" : `~${Math.round(weeks)} wk`;
      notes += `<div class="tf-hl"><span class="t">${wl} to goal at ${wg.trendLbPerWeek >= 0 ? "+" : ""}${wg.trendLbPerWeek.toFixed(2)} lb/wk</span><span class="tf-pill2">on track</span></div>`;
    } else {
      notes += `<div class="tf-hl"><span class="t">Holding steady for now</span><span class="tf-pill2 gray">keep logging</span></div>`;
    }
  }

  // --- Body fat ---
  const bf = computeBodyFatTrend();
  if (!bf) {
    notes += `<div class="rl" style="color:var(--text-muted); font-size:13px; margin-top:10px;">Log neck + waist with a weigh-in to get a body-fat estimate here.</div>`;
    if (clearFlagType("bodyFatTrend")) { persistNow(); renderFlagsBanner(); }
  } else {
    const bfg = (typeof computeBodyFatGoalForecast === "function") ? computeBodyFatGoalForecast() : null;
    const goalPct = bfg && bfg.goalPct;
    const firstBf = (state.measurements || []).filter(m => typeof m.bodyFatPct === "number").sort((a, b) => new Date(a.date) - new Date(b.date))[0];
    let frac = 0;
    if (goalPct && firstBf && firstBf.bodyFatPct !== goalPct) frac = (firstBf.bodyFatPct - bf.latest) / (firstBf.bodyFatPct - goalPct);
    tiles.push(`<div class="tf-rt">${tfRing(frac, bf.latest + "%", "Body fat " + bf.latest + " percent", "var(--gold)", 96)}<div class="rv">${bf.latest}<small> % body fat</small></div><div class="rl">${goalPct ? "goal " + goalPct + "%" : "RFM estimate"}<br>${formatDateOnly(bf.latestDate)}</div></div>`);
    if (bf.ptsPerWeek === null) {
      notes += `<div class="tf-hl"><span class="t">Log again next weigh-in to start a trend</span></div>`;
      if (clearFlagType("bodyFatTrend")) { persistNow(); renderFlagsBanner(); }
    } else {
      const down = bf.ptsPerWeek <= -0.1, up = bf.ptsPerWeek >= 0.1;
      const word = down ? "Trending down" : up ? "Trending up" : "Holding steady";
      const message = `Body fat (RFM method): ${bf.latest}% as of ${formatDateOnly(bf.latestDate)} — ${word.toLowerCase()} (${bf.ptsPerWeek >= 0 ? "+" : ""}${bf.ptsPerWeek.toFixed(2)} pts/week).`;
      let extra = "";
      if (goalPct && bfg.status === "reached") extra = "goal reached";
      else if (goalPct && bfg.status === "onTrack" && Math.abs(bfg.weeksToGoal) <= 104) extra = "~" + Math.round(Math.abs(bfg.weeksToGoal)) + " wk to " + goalPct + "%";
      notes += `<div class="tf-hl"><span class="t">${word} · ${bf.ptsPerWeek >= 0 ? "+" : ""}${bf.ptsPerWeek.toFixed(2)} pts/wk</span>${extra ? `<span class="tf-pill2">${extra}</span>` : `<span class="tf-pill2 gray">${down ? "good" : "steady"}</span>`}</div>`;
      const flagChanged = Math.abs(bf.ptsPerWeek) >= 0.1 ? upsertFlag("bodyFatTrend", message, bf.ptsPerWeek > 0 ? "up" : "down") : clearFlagType("bodyFatTrend");
      if (flagChanged) { persistNow(); renderFlagsBanner(); }
    }
  }
  el.innerHTML = (tiles.length ? `<div class="tf-tiles">${tiles.join("")}</div>` : "") + notes;
}

// "7-day avg: 202.1 lb (down 0.6 vs the week before)". Needs 2+ readings in
// the latest week; the comparison is only added when the prior week has data.
function renderAvgLine(elId, entries, field, unit) {
  const el = document.getElementById(elId);
  if (!el) return;
  const w = weekOverWeek(entries, field);
  if (!w || w.nCurrent < 2) { el.textContent = ""; return; }
  let text = `7-day avg: ${w.current.toFixed(1)} ${unit}`;
  if (w.previous != null) {
    const d = w.current - w.previous;
    text += Math.abs(d) < 0.05
      ? " (same as the week before)"
      : ` (${d > 0 ? "up" : "down"} ${Math.abs(d).toFixed(1)} vs the week before)`;
  }
  el.textContent = text;
}

function renderWaistTrend(measurementsAsc) {
  const withWaist = measurementsAsc.filter(m => typeof m.waist === "number");
  const chartEl = document.getElementById("waistChart");
  if (!chartEl) return;
  const block = document.getElementById("waistTrendBlock");
  if (withWaist.length < 2) {
    document.getElementById("waistAvgLine").textContent = "";
    // Dismissed => hide the whole empty block; it returns on its own once
    // there are 2+ waist readings to chart.
    if (block) block.classList.toggle("hidden", !!state.dismissedWaistEmptyHint);
    chartEl.className = "empty";
    chartEl.innerHTML = `Log waist on a couple of days to see it here.
      <div><button class="danger-link mt6" data-dismiss-waist-hint="1">Got it, don't show this again</button></div>`;
    return;
  }
  if (block) block.classList.remove("hidden");
  chartEl.className = "";
  renderLineChart("waistChart", withWaist.map(m => ({ label: m.date.slice(5), value: m.waist })), {
    yLabel: "in",
    avg: rollingAverageSeries(withWaist, "waist"),
  });
  renderAvgLine("waistAvgLine", withWaist, "waist", "in");
}

// Same chart + 7-day average as waist. Hidden (no nag text) until there are
// 2+ body-fat readings, since the summary above already explains how to get one.
function renderBodyFatChart(measurementsAsc) {
  const block = document.getElementById("bodyFatChartBlock");
  if (!block) return;
  const withBf = measurementsAsc.filter(m => typeof m.bodyFatPct === "number");
  block.classList.toggle("hidden", withBf.length < 2);
  if (withBf.length < 2) return;
  renderLineChart("bodyFatChart", withBf.map(m => ({ label: m.date.slice(5), value: m.bodyFatPct })), {
    yLabel: "%",
    avg: rollingAverageSeries(withBf, "bodyFatPct"),
  });
  renderAvgLine("bodyFatAvgLine", withBf, "bodyFatPct", "%");
}

function renderBloatPatterns() {
  const el = document.getElementById("bloatPatterns");
  if (!el) return;
  const p = computeBloatPatterns();
  if (!p) { el.innerHTML = ""; return; }
  let html = `<div class="name">Bloat days</div>
    <div class="meta">Waist up ${BLOAT_WAIST_DELTA_IN}in+ vs your recent average while the scale stayed flat — ${p.total} so far.</div>`;
  if (p.total < 3) {
    html += `<div class="meta mt6">Need a few more before any pattern means much.</div>`;
  } else if (p.tags.length) {
    html += p.tags.map(t =>
      `<div class="meta mt6">${escapeHtml(t.tag)} — on ${t.count} of ${p.total} bloat days</div>`).join("");
    html += `<div class="meta" style="margin-top:6px; font-style:italic;">A pattern, not proof — a tag that shows up a lot can just be common in your week.</div>`;
  }
  if (p.foods.length) {
    html += `<div class="meta mt8">Foods you noted:</div>` + p.foods.map(f =>
      `<div class="meta">${escapeHtml(f.date.slice(5))}: ${escapeHtml(f.text)}</div>`).join("");
  }
  el.innerHTML = html;
}


// ---- One-tap walk tracker: timer + GPS distance, steps estimated from distance and height ----
(function tfWalkTracker() {
  const LS = "tf_walk";
  let w = null, watchId = null, tick = null, saveT = null, lock = null;
  const $ = id => document.getElementById(id);
  const strideM = () => ((state.settings && state.settings.heightInches) || 68) * 0.413 * 0.0254;
  const hav = (a, b) => {
    const R = 6371000, r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const fmt = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(ss).padStart(2, "0"); };
  function paint() {
    if (!w) return;
    $("tfWalkT").textContent = fmt(Date.now() - w.start);
    $("tfWalkD").textContent = (w.dist / 1609.344).toFixed(2);
    $("tfWalkS").textContent = Math.round(w.dist / strideM()).toLocaleString();
    overWarn();
  }
  function status(t) { const g = $("tfWalkG"); if (g) g.textContent = t; }
  function keep() { try { localStorage.setItem(LS, JSON.stringify({ start: w.start, dist: w.dist, last: w.last || null, warnAt: w.warnAt || 0 })); } catch (e) {} }
  function overWarn() {
    const el = $("tfWalkOver"); if (!el || !w) return;
    const ms = Date.now() - w.start, at = w.warnAt || 3 * 3600 * 1000;
    if (ms < at) return;
    const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000);
    el.innerHTML = `<div class="k">WALK STILL RUNNING</div><b>${h} h ${m} min</b><div>Still walking? Tap Stop to save it, or keep going.</div><button type="button" id="tfWalkKeep">Keep going</button>`;
    el.classList.remove("hidden");
    const k = $("tfWalkKeep"); if (k) k.onclick = () => { w.warnAt = ms + 3600 * 1000; el.classList.add("hidden"); keep(); };
  }
  async function wake() { try { if ("wakeLock" in navigator && !lock && !document.hidden) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } } catch (e) { lock = null; } }
  function onPos(p) {
    if (!w) return;
    const c = p.coords, pt = { lat: c.latitude, lon: c.longitude, t: p.timestamp };
    if (c.accuracy > 40) { status("Weak GPS signal. Distance pauses until it improves."); return; }
    status("GPS locked. Keep the screen on for distance.");
    if (w.last) {
      const d = hav(w.last, pt), dt = Math.max(1, (pt.t - w.last.t) / 1000);
      if (d < 4) return;                  // standing still or GPS jitter
      if (d / dt > 4.5) { w.last = pt; return; } // a jump, not walking
      w.dist += d;
    }
    w.last = pt;
    keep(); // every accepted point is saved, so a reload resumes with exact distance
  }
  function onErr(e) { status(e && e.code === 1 ? "Location is off, so only time is tracked." : "GPS not available right now. Time keeps running."); }
  function startWatch() {
    // GPS is off on purpose: the phone lives in a pocket, so it can't track a walk. Time only; steps come from the watch.
    return;
    if (!navigator.geolocation) { onErr({}); return; }
    try { watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 }); } catch (e) { onErr({}); }
  }
  function show(on) {
    $("tfWalk").classList.toggle("hidden", !on);
    $("logWalkChip").textContent = on ? "Walking..." : "Start walk";
    window.tfWalking = on;
    $("tfWalkCard").classList.toggle("walking", !!on);
  }
  function begin(resume) {
    w = resume || { start: Date.now(), dist: 0, last: null };
    show(true); status("Timing your walk. Enter watch steps when you stop."); paint(); startWatch(); wake();
    tick = setInterval(paint, 1000); saveT = setInterval(keep, 10000); keep();
  }
  function end() {
    if (watchId !== null) { try { navigator.geolocation.clearWatch(watchId); } catch (e) {} watchId = null; }
    clearInterval(tick); clearInterval(saveT);
    try { if (lock) { lock.release(); lock = null; } } catch (e) {}
    try { localStorage.removeItem(LS); } catch (e) {}
    w = null; show(false);
  }
  $("logWalkChip").addEventListener("click", async () => {
    if (w) return;
    begin(null);
  });
  $("tfWalkStop").addEventListener("click", async () => {
    if (!w) return;
    const ms = Date.now() - w.start, mi = Math.round(w.dist / 1609.344 * 100) / 100, steps = Math.round(w.dist / strideM());
    const mins = Math.max(1, Math.round(ms / 60000));
    end();
    state.cardioLogs = state.cardioLogs || [];
    // A phone with the screen off or in a pocket loses GPS, so a 44 min walk can come back as 0.29 mi. If the pace is slower than any real walk,
    // keep the time only (no made-up distance or steps) and point to the Steps tile for the watch count.
    // Steps per minute learned from past walks that have a step count (100/min until there is data). Added to the running daily total after every walk.
    const past = (state.cardioLogs || []).filter(c => c && c.type === "walk" && c.steps > 0 && c.duration >= 10).slice(-10);
    const rate = past.length ? past.reduce((a, c) => a + c.steps / c.duration, 0) / past.length : 100;
    const estimate = Math.round(rate * mins / 10) * 10;
    state.dailySteps = state.dailySteps || {};
    const todayKey = localDateStr(), baseTotal = Number(state.dailySteps[todayKey]) || 0;
    const e = { date: new Date().toISOString(), type: "walk", distance: null, duration: mins, weight: null, baseTotal };
    if (estimate > 0) {
      e.steps = estimate;
      e.distance = Math.round(estimate * ((state.settings && state.settings.heightInches) || 68) * 0.413 * 0.0254 / 1609.344 * 100) / 100;
      state.dailySteps[todayKey] = baseTotal + estimate;
    }
    state.cardioLogs.push(e);
    try { await persistNow(); } catch (err) {}
    try { renderRecentCardio(); renderProgressCharts(); renderTodayTop(); renderStepsCard(); } catch (err) {}
    try { const inp = document.getElementById("dailyStepsIn"); if (inp && estimate > 0) inp.value = (baseTotal + estimate).toLocaleString(); } catch (err) {}
    showToast(estimate > 0 ? `Walk saved · ${mins} min · +${estimate.toLocaleString()} steps added` : `Walk saved · ${mins} min · enter your steps total`);
    const open = () => { try { const card = document.getElementById("tfWalkCard"); if (card && !(estimate > 0)) card.classList.add("stepsopen"); } catch (err) {} }; open(); setTimeout(open, 500); setTimeout(open, 1500);
  });
  $("tfWalkCancel").addEventListener("click", () => { if (w && confirm("Discard this walk?")) end(); });
  document.addEventListener("visibilitychange", () => { if (w && !document.hidden) { wake(); paint(); } });
  setInterval(() => { if (w && !lock) wake(); }, 15000); // re-grab the screen lock if the phone dropped it
  try {
    const r = JSON.parse(localStorage.getItem(LS) || "null");
    if (r && r.start && Date.now() - r.start < 6 * 3600 * 1000) begin({ start: r.start, dist: r.dist || 0, last: r.last && r.last.lat != null ? r.last : null, warnAt: r.warnAt || 0 });
  } catch (e) {}
})();

(function tfDailySteps() {
  const inp = document.getElementById("dailyStepsIn"), btn = document.getElementById("dailyStepsSave");
  if (!inp || !btn) return;
  const day = () => localDateStr();
  function load() { const v = (state.dailySteps || {})[day()]; if (document.activeElement !== inp) inp.value = v ? Number(v).toLocaleString() : ""; }
  btn.addEventListener("click", async () => {
    const n = parseInt(String(inp.value).replace(/[^0-9]/g, ""), 10);
    state.dailySteps = state.dailySteps || {};
    const priorTotal = Number(state.dailySteps[day()]) || 0;
    if (!n) { delete state.dailySteps[day()]; } else state.dailySteps[day()] = Math.min(n, 100000);
    // Phone in a pocket: GPS lost the walk. If a walk with no distance was saved in the last 3 hours (or one with a lower GPS count), the watch count you type fills in its steps and distance.
    try {
      // Daily total is the watch total. A recent walk gets the steps added since the last total (needs an earlier total today).
      const last = (state.cardioLogs || []).slice().reverse().find(c => c && c.type === "walk" && Date.now() - new Date(c.date).getTime() < 3 * 3600000);
      const added = last ? n - (Number(last.baseTotal) || 0) : 0;
      if (last && n && Number(last.baseTotal) > 0 && added > 0) { last.steps = Math.min(added, 100000); last.distance = Math.round(last.steps * ((state.settings && state.settings.heightInches) || 68) * 0.413 * 0.0254 / 1609.344 * 100) / 100; }
    } catch (e) {}
    try { await persistNow(); } catch (e) {}
    load(); showToast(n ? "Steps saved · " + n.toLocaleString() : "Steps cleared");
    const card = document.getElementById("tfWalkCard"); if (card) card.classList.remove("stepsopen");
    try { renderTodayTop(); } catch (e) {}
    try { renderStepsCard(); } catch (e) {}
  });
  inp.addEventListener("focus", () => { inp.value = inp.value.replace(/[^0-9]/g, ""); });
  load(); setInterval(load, 30000);
})();


// ---- Steps that mean something: goal ring, 7-day average, 7-day bars (Coach tab). Phone total is manual; walk estimates are shown separately. ----
function stepsGoal() { const g = Number(state.settings && state.settings.stepGoal); return g >= 1000 ? g : 7000; }
function renderStepsCard() {
  const el = document.getElementById("tfStepsCard"); if (!el) return;
  const goal = stepsGoal(), days = [], now = new Date(localDateStr() + "T12:00:00");
  for (let i = 6; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i); days.push(localDateStr(d)); }
  const phone = d => Number((state.dailySteps || {})[d]) || 0;
  const walkEst = d => (state.cardioLogs || []).filter(c => c.type === "walk" && String(c.date).slice(0, 10) === d).reduce((a, c) => a + (Number(c.steps) || 0), 0);
  const val = d => phone(d) || walkEst(d);
  const vals = days.map(val), today = vals[6], logged = vals.filter(v => v > 0);
  const avg = logged.length ? Math.round(logged.reduce((a, b) => a + b, 0) / logged.length) : 0;
  const pct = Math.min(100, Math.round(today / goal * 100)), C = 2 * Math.PI * 42;
  const max = Math.max(goal, ...vals), L = ["S", "M", "T", "W", "T", "F", "S"];
  const bars = days.map((d, i) => `<div class="b"><i class="${i === 6 ? "t" : ""}${vals[i] >= goal ? " hit" : ""}" style="height:${Math.max(3, Math.round(vals[i] / max * 100))}%"></i><span>${L[new Date(d + "T12:00:00").getDay()]}</span></div>`).join("");
  const est = !phone(days[6]) && walkEst(days[6]) ? " (walk estimate)" : "", wk = walkEst(days[6]);
  const wr = weeklyReviewData(), open = el.querySelector(".tf-stepscard.open") ? " open" : "";
  el.innerHTML = `<div class="tf-stepscard${open}">
    <div class="pair"><button type="button" class="tl" data-steps="toggle" aria-expanded="${open ? "true" : "false"}"><div class="k">STEPS</div><b>${today.toLocaleString()}</b><div class="mb"><i style="width:${pct}%"></i></div><div class="s">${pct}% of goal${est}</div></button>
    <div class="tl"><div class="k">WORKOUTS</div><b>${calWeekWorkoutDays()} / ${wr.goal}</b><div class="mb"><i style="width:${wr.goal ? Math.min(100, Math.round(calWeekWorkoutDays() / wr.goal * 100)) : 0}%"></i></div><div class="s">this week</div></div></div>
    <div class="more"><div class="sr"><svg viewBox="0 0 100 100" width="84" height="84" role="img" aria-label="${pct}% of daily step goal"><circle cx="50" cy="50" r="42" fill="none" stroke="var(--track)" stroke-width="9"/><circle cx="50" cy="50" r="42" fill="none" stroke="var(--blue)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(C * pct / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/><text x="50" y="56" text-anchor="middle" font-size="22" font-weight="800" fill="currentColor">${pct}%</text></svg>
    <div><b>${today.toLocaleString()}</b><div class="s">of ${goal.toLocaleString()} goal today${est}</div><div class="s">7-day avg ${avg.toLocaleString()}</div></div></div>
    <div class="bars" aria-label="Steps, last 7 days">${bars}</div>
    <div class="rows"><button type="button" data-steps="goal"><span>Daily goal</span><b>${goal.toLocaleString()} &#9656;</b></button>
    <div class="row"><span>Source</span><b>Phone total${wk ? " · walks ~" + wk.toLocaleString() + " est." : ""}</b></div></div></div></div>`;
}
document.addEventListener("click", (e) => {
  const tg = e.target.closest('[data-steps="toggle"]'); if (!tg) return;
  const c = tg.closest(".tf-stepscard"); c.classList.toggle("open"); tg.setAttribute("aria-expanded", c.classList.contains("open"));
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest('[data-steps="goal"]'); if (!b) return;
  const v = prompt("Daily step goal (1,000 to 50,000):", stepsGoal()); if (v === null) return;
  const n = parseInt(String(v).replace(/[^0-9]/g, ""), 10);
  if (!(n >= 1000 && n <= 50000)) { alert("Enter a number from 1,000 to 50,000."); return; }
  state.settings = state.settings || {}; state.settings.stepGoal = n;
  try { await persistNow(); } catch (err) {}
  renderStepsCard();
});


// ---- Weekly review (Coach, shown Sunday and Monday): last 7 days at a glance plus one suggested focus ----
// Workout days in the calendar week (Mon to Sun), the same week the Today ring and Progress tile use.
function calWeekWorkoutDays() {
  const set = new Set(weekDayList(0).filter(d => d <= localDateStr()));
  return new Set((state.logs || []).map(l => dayKeyOf(l.date)).filter(d => set.has(d))).size;
}
// dayList: the dates to review (past or today only). With none given it is the last 7 days; the Coach cards pass a Mon-Sun week so every number on them covers the same days.
function weeklyReviewData(dayList) {
  const now = new Date(localDateStr() + "T12:00:00"), days = [];
  if (Array.isArray(dayList) && dayList.length) dayList.forEach(d => days.push(d));
  else for (let i = 6; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i); days.push(localDateStr(d)); }
  const set = new Set(days);
  const workoutDays = new Set((state.logs || []).map(l => dayKeyOf(l.date)).filter(d => set.has(d))).size;
  const goal = Number(state.settings && state.settings.weeklyWorkoutGoal) || 3;
  const m = (state.measurements || []).filter(x => x.weight && set.has(String(x.date).slice(0, 10))).sort((a, b) => String(a.date) < String(b.date) ? -1 : 1);
  const wdelta = m.length >= 2 ? Math.round((m[m.length - 1].weight - m[0].weight) * 10) / 10 : null;
  const st = days.map(d => Number((state.dailySteps || {})[d]) || 0).filter(v => v > 0);
  const avgSteps = st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : 0;
  const walkMin = (state.cardioLogs || []).filter(c => c.type === "walk" && set.has(String(c.date).slice(0, 10))).reduce((a, c) => a + (Number(c.duration) || 0), 0);
  const pt = Number(state.settings && state.settings.macroTargets && state.settings.macroTargets.protein) || 0;
  let pLogged = 0, pHit = 0;
  days.forEach(d => { const f = foodLogsForDate(d); if (!f.length) return; pLogged++; if (pt && f.reduce((a, x) => a + (x.protein || 0), 0) >= pt * 0.9) pHit++; });
  const s = soberState(), slips = (s.slips || []).filter(d => set.has(d)).length;
  const sinceStart = days.filter(d => d >= s.start).length;
  return { workoutDays, goal, wdelta, avgSteps, walkMin: Math.round(walkMin), pHit, pLogged, dry: Math.max(0, sinceStart - slips), sinceStart, stepGoal: stepsGoal() };
}
function renderCoachWeekReview() {
  const el = document.getElementById("tfWeeklyReview"); if (!el) return;
  const dow = new Date().getDay();
  if (dow !== 0 && dow !== 1) { el.innerHTML = ""; return; }
  // This card reviews the week that just ended: on Monday that is last Mon to Sun, on Sunday it is the current week. Every number on it uses those same days.
  const revList = weekDayList(dow === 1 ? -1 : 0).filter(d => d <= localDateStr());
  const r = weeklyReviewData(revList);
  if (!r.workoutDays && !r.avgSteps && !r.pLogged && r.wdelta === null) { el.innerHTML = ""; return; }
  let focus = "Keep the same plan. Consistency is the lever.";
  if (r.workoutDays < r.goal) focus = `Get ${r.goal - r.workoutDays} more ${r.goal - r.workoutDays === 1 ? "session" : "sessions"} in next week. Plan them now.`;
  else if (r.pLogged >= 3 && r.pHit < r.pLogged) focus = `Protein hit target on ${r.pHit} of ${r.pLogged} logged days. Add a shake or Greek yogurt on the short days.`;
  else if (r.avgSteps && r.avgSteps < r.stepGoal) focus = `Average steps ${r.avgSteps.toLocaleString()} vs a ${r.stepGoal.toLocaleString()} goal. One extra 20-minute walk closes most of it.`;
  const head = r.workoutDays >= r.goal ? "Strong week. Keep stacking it." : "Solid base. One thing to tighten.";
  const cell = (k, v, s) => `<div class="c"><div class="k">${k}</div><b>${v}</b><div class="s">${s}</div></div>`;
  el.innerHTML = `<div class="tf-label">Weekly review</div><div class="tf-wreview"><div class="h">${head}</div><div class="g">
    ${cell("WEIGHT", r.wdelta === null ? "&mdash;" : (r.wdelta > 0 ? "+" : r.wdelta < 0 ? "&minus;" : "") + Math.abs(r.wdelta) + " lb", "this week")}
    ${cell("WORKOUTS", r.workoutDays + " / " + r.goal, "done")}
    ${cell("AVG STEPS", r.avgSteps ? r.avgSteps.toLocaleString() : "&mdash;", "goal " + r.stepGoal.toLocaleString())}
    ${cell("ALCOHOL-FREE", r.dry + " / " + r.sinceStart, "days")}</div>
    <div class="p">Walks ${r.walkMin} min${r.pLogged ? " · Protein hit target " + r.pHit + " of " + r.pLogged + " logged days" : ""}</div>
    <div class="f"><div class="k">FOCUS NEXT WEEK</div>${escapeHtml(focus)}</div></div>`;
}


// Coach's note falls back to the weekly focus when there is no specific insight yet.
function renderCoachFocus() {
  const n = document.getElementById("coachNote"); if (!n) return;
  if (n.textContent.trim() && !/^Still gathering data/i.test(n.textContent.trim())) return;
  const r = weeklyReviewData(weekDayList(0).filter(d => d <= localDateStr()));
  let f = "";
  if (r.workoutDays < r.goal) f = `${r.workoutDays} of ${r.goal} workouts this week. Get the next one in today.`;
  else if (r.pLogged >= 3 && r.pHit < r.pLogged) f = `Protein hit target on ${r.pHit} of ${r.pLogged} logged days. Add a shake on your short days.`;
  else if (r.avgSteps && r.avgSteps < r.stepGoal) f = `Average steps ${r.avgSteps.toLocaleString()} vs a ${r.stepGoal.toLocaleString()} goal. One extra walk closes most of it.`;
  else if (r.workoutDays || r.avgSteps) f = "On track this week. Keep the same plan.";
  if (f) n.textContent = f;
}


// ---- Fasting timer: state.fast = { goal: hours, startedAt: ms|null, history: [{s, e}] } ----
(function () {
  const el = () => document.getElementById("tfFastCard");
  const fs = () => { if (!state.fast) state.fast = { goal: 16, startedAt: null, history: [] }; if (!state.fast.history) state.fast.history = []; return state.fast; };
  const dur = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m"; };
  const clock = ms => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(" ", " ").toLowerCase();
  const localDT = ms => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
  function render() {
    const c = el(); if (!c) return;
    const f = fs(), goalMs = f.goal * 3600000;
    c.classList.toggle("idle", !f.startedAt);
    if (f.startedAt) {
      const run = Date.now() - f.startedAt, done = run >= goalMs;
      c.innerHTML = `<div class="k">FASTING</div><div class="big">${dur(run)} <span>/ <button class="tf-fast-goal" data-fast="goal" aria-label="Change fasting goal">${f.goal}h</button></span></div>
        <div class="pring">${tfRingSvg(run / goalMs, done ? "&#10003;" : Math.round(run / goalMs * 100) + "%", "", 64)}</div><div class="bar"><i style="width:${Math.min(100, Math.round(run / goalMs * 100))}%"></i></div>
        <div class="row"><span><button class="tf-fast-goal" data-fast="edit" aria-label="Edit start time">Started ${clock(f.startedAt)} ✎</button><input type="datetime-local" class="tf-fast-dt" aria-label="Fast start time" value="${localDT(f.startedAt)}" max="${localDT(Date.now())}"></span><span>${done ? "Goal reached" : "Eat from " + clock(f.startedAt + goalMs)}</span></div>
        <button class="btn o" data-fast="end">End fast</button>`;
    } else {
      const h = f.history, last = h[h.length - 1], wk = h.filter(x => x.e > Date.now() - 7 * 86400000);
      const avg = wk.length ? wk.reduce((n, x) => n + (x.e - x.s), 0) / wk.length : 0;
      const hit = wk.filter(x => x.e - x.s >= goalMs).length;
      // Idle: one slim row. A running fast keeps the full card above.
      c.innerHTML = `<span class="fl">Fasting <button class="tf-fast-goal" data-fast="goal" aria-label="Change fasting goal">${f.goal}h</button>${last ? ` <em>last ${dur(last.e - last.s)}</em>` : ""}</span><button class="btn" data-fast="start">Start</button>`;
    }
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-fast]"); if (!b || !b.closest("#tfFastCard")) return;
    const f = fs(), a = b.dataset.fast;
    if (a === "start") f.startedAt = Date.now();
    else if (a === "end") {
      const dur = Date.now() - f.startedAt;
      if (dur >= 60000) { f.history.push({ s: f.startedAt, e: Date.now() }); f.history = f.history.slice(-60); }
      f.startedAt = null;
    } else if (a === "edit") {
      const i = b.parentElement.querySelector(".tf-fast-dt");
      if (i) { i.classList.add("show"); try { i.showPicker(); } catch (x) { i.focus(); } }
      return;
    } else if (a === "goal") {
      const v = parseFloat(prompt("Fasting goal in hours", f.goal));
      if (!(v >= 1 && v <= 72)) return;
      f.goal = Math.round(v * 2) / 2;
    }
    persist(); render();
  });
  document.addEventListener("change", e => {
    const i = e.target; if (!i.classList || !i.classList.contains("tf-fast-dt")) return;
    const t = new Date(i.value).getTime(), f = fs();
    if (!isFinite(t) || t > Date.now() || Date.now() - t > 72 * 3600000) { render(); return; }
    f.startedAt = t; persist(); render();
  });
  window.renderFastCard = render;
  render();
  setInterval(() => { const t = document.getElementById("tab-food"); if (t && !t.classList.contains("hidden") && !document.hidden && fs().startedAt) render(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
})();
