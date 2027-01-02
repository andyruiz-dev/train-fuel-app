// ---- week ribbon: this week as the plan sees it (Mon to Sun) ----
// Kind comes from the fixed DAY_PLAN; done comes from logged sessions.
// Today follows the Rest/Train switch. Past planned days with nothing logged are dimmed.
function renderWeekRibbon() {
  const el = document.getElementById("wkRibbon");
  if (!el) return;
  const days = weekDayList(0), todayS = localDateStr();
  const done = new Set((state.logs || []).map(l => dayKeyOf(l.date)));
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const letters = ["M", "T", "W", "T", "F", "S", "S"];
  const check = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
  let todayKind = "rest";
  el.innerHTML = '<div class="wr-row">' + days.map((d, i) => {
    let kind = DAY_PLAN[(i + 1) % 7] || "rest";
    const isToday = d === todayS;
    if (isToday) { const f = chestFocus(); kind = f === "chest" ? "rest" : "train"; todayKind = kind; }
    const isDone = done.has(d);
      const label = names[i] + ", " + (kind === "train" ? "training" : "rest") + (isDone ? ", done" : "") + (isToday ? ", today" : "");
    return `<div class="wr-d ${kind}${isDone ? " done" : ""}${isToday ? " today" : ""}" role="img" aria-label="${label}"><div class="wr-c">${isDone ? check : ""}</div><span>${letters[i]}</span></div>`;
  }).join("") + "</div>";
  renderDayHero(todayKind);
}


// Seven weekday circles for this week (trained days get a dot). Used on Today and Plan.
function tfWeekCircles() {
  const days = weekDayList(0), todayS = localDateStr();
  const done = new Set((state.logs || []).map(l => dayKeyOf(l.date)));
  const dn = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], full = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const strip = days.map((d, i) => `<div class="tf-wd${d === todayS ? " on" : ""}${done.has(d) ? " done" : ""}" role="img" aria-label="${full[i]} ${+d.slice(8)}${d === todayS ? ", today" : ""}${done.has(d) ? ", trained" : ""}"><span>${dn[i]}</span><b>${+d.slice(8)}</b><i></i></div>`).join("");
  return strip;
}
// Today's top block, Fitloop-style: this week's days, three tiles (weight, walking minutes today, workouts this week) and one coach line.
function renderTodayTop() {
  const el = document.getElementById("tfTodayTop"); if (!el) return;
  if (document.activeElement && document.activeElement.id === "tfHeadWeight") return; // don't wipe a weight being typed
  const strip = tfWeekCircles(), todayS = localDateStr();
  let weight = "—";
  try { const ws = sortedWeights(); if (ws.length) weight = String(Math.round(ws[ws.length - 1].weight * 10) / 10); } catch (e) {}
  let mins = 0; try { mins = (state.cardioLogs || []).filter(l => dayKeyOf(l.date) === todayS).reduce((n, l) => n + (parseFloat(l.duration) || 0), 0); } catch (e) {}
  let wk = 0, goal = 5; try { const c = consistencyStats(); wk = c.thisWeek; goal = c.goal || 5; } catch (e) {}
  const ring = (frac, col) => { const r = 19, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac)); return `<svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--border)" stroke-width="5"/><circle cx="26" cy="26" r="${r}" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 26 26)"/></svg>`; };
  let msg = "";
  try {
    const w = typeof currentWorkout !== "undefined" ? currentWorkout : null;
    msg = w && w.exercises && w.exercises.length ? (todayReasonText(w) || "Ready when you are.") : "Rest day. Recover well.";
  } catch (e) {}
  // Morning, no weigh-in yet: the weigh-in is the headline, with a one-line peek at what's next.
  const hour = new Date().getHours();
  let weighed = false; try { weighed = (state.measurements || []).some(m => m.date === todayS); } catch (e) {}
  let headHtml = "";
  if (!weighed && hour < 12) {
    let last = "", nextName = "";
    try { const ws = sortedWeights(); if (ws.length) { const l = ws[ws.length - 1]; last = `Last: ${Math.round(l.weight * 10) / 10} lb`; } } catch (e) {}
    try { const w = (typeof currentWorkout !== "undefined" && currentWorkout) || (state.pendingWorkout && state.pendingWorkout.workout); if (w && w.exercises && w.exercises.length) nextName = String(w.day || "").split(/[:·—-]/)[0].trim(); } catch (e) {}
    headHtml = `<div class="tf-headweigh"><div class="t">Weight</div>
      <div class="r"><input type="text" inputmode="decimal" id="tfHeadWeight" placeholder="${last ? last.replace("Last: ", "").replace(" lb", "") + " lb" : "lb"}" aria-label="Weight in pounds" autocomplete="off"><button type="button" data-gt="weigh-save">Save</button></div></div>${nextName ? `<div class="tf-chip" data-gt="plan"><span>Then: ${escapeHtml(nextName)}</span><em>Preview &#9656;</em></div>` : ""}`;
  }
  el.innerHTML = `<div class="tf-wk">${strip}</div>${headHtml}`;
  const wm = document.getElementById("tfWalkMins"); if (wm) wm.textContent = Math.round(mins) + " min today";
  // Evening: one line on food so far.
  let foodHtml = "";
  if (hour >= 16) {
    try {
      const eaten = Math.round(foodLogsForDate(todayS).reduce((n, f) => n + (f.calories || 0), 0));
      const tgt = state.settings && state.settings.macroTargets && state.settings.macroTargets.calories;
      foodHtml = `<div class="tf-chip" data-gt="food"><span>Food: ${eaten.toLocaleString()}${tgt ? " of " + Number(tgt).toLocaleString() : ""} cal</span><em>${hour >= 17 ? "Log dinner" : "Log food"} &#9656;</em></div>`;
    } catch (e) {}
  }
  let stepsToday = 0; try { stepsToday = Number((state.dailySteps || {})[todayS]) || 0; } catch (e) {}
  let bcDone = 0, bcAll = 0; try { bcDone = backCareDone().length; bcAll = backCareList().length; } catch (e) {}
  const tl = document.getElementById("tfTodayTiles");
  const walking = !!window.tfWalking;
  // Posture 20 is a tile on rest days only. On training days the posture moves are already in the cool-down.
  const postureTile = (typeof postureShort === "function" && !postureShort());
  if (tl) tl.innerHTML = `${foodHtml}<div class="tf-g4" style="grid-template-columns:repeat(${postureTile ? 4 : 3},1fr);">
      <button type="button" class="tf-gt go" data-gt="walk"><div class="k">WALK</div><b>${walking ? "Walking..." : "Start walk"}</b><div class="s">${Math.round(mins)} min today</div></button>
      <button type="button" class="tf-gt" data-gt="steps"><div class="k">STEPS</div><b>${stepsToday ? stepsToday.toLocaleString() : "&mdash;"}</b><div class="s">${stepsToday ? "today" : "Tap to enter"}</div></button>
      ${postureTile ? `<button type="button" class="tf-gt" data-gt="back"><div class="k">POSTURE</div><b>20 min</b><div class="s">${bcAll && bcDone ? bcDone + "/" + bcAll + " done" : "Optional"}</div></button>` : ""}
      ${!headHtml
        ? `<button type="button" class="tf-gt" data-gt="weight"><div class="k">WEIGHT</div><b>${weight}</b><div class="s">lb &middot; ${wk}/${goal} workouts</div></button>`
        : `<button type="button" class="tf-gt" data-gt="plan"><div class="k">WORKOUTS</div><b>${wk} / ${goal}</b><div class="s">this week</div></button>`}
    </div>
    ${typeof soberCardHtml === "function" ? soberCardHtml() : ""}`;
}

// The big word and one line of context at the top of Coach; also sets the colour of the whole top field.
function nextPlannedDay() {
  const dow = new Date().getDay();
  for (let j = 1; j <= 7; j++) {
    const k = DAY_PLAN[(dow + j) % 7];
    if (k && k !== "rest") {
      const when = j === 1 ? "tomorrow" : "on " + new Date(Date.now() + j * 864e5).toLocaleDateString(undefined, { weekday: "long" });
      return "Training is next, " + when + ".";
    }
  }
  return "";
}
function renderDayHero(kind) {
  const root = document.documentElement;
  root.dataset.kind = kind;
  try { localStorage.setItem("tf_kind", kind); } catch (e) {}
  try { syncThemeColor(); } catch (e) {}
  const w = document.getElementById("dayWord"), s = document.getElementById("daySub");
  if (!w || !s) return;
  const tab = document.documentElement.dataset.tab || "coach";
  w.textContent = tab === "food" ? "Food" : tab === "today" ? "Today" : ({ rest: "Rest", train: "Train" }[kind] || "Rest");
  let sub = "";
  if (kind === "rest") sub = "Recovery day. " + nextPlannedDay();
  else {
    const wk = state.pendingWorkout && state.pendingWorkout.workout;
    let mins = 0; try { if (wk && wk.exercises) mins = estimateWorkoutMinutes(wk); } catch (e) {}
    sub = wk && wk.day ? wk.day + (mins ? ". About " + mins + " minutes." : ".") : "Training day.";
  }
  s.textContent = sub;
  fitDayWord();
}
function fitDayWord() {
  const w = document.getElementById("dayWord"); if (!w || !w.textContent) return;
  const avail = Math.min(window.innerWidth, 640) - 44;
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;letter-spacing:-.005em";
  probe.textContent = w.textContent; document.body.appendChild(probe);
  const cap = 72; // compact masthead: content starts near the top of the screen
  let fs = cap;
  while (fs > 40) { probe.style.fontSize = fs + "px"; if (probe.offsetWidth <= avail) break; fs -= 2; }
  probe.remove();
  w.style.fontSize = fs + "px"; w.style.height = Math.round(fs * 0.8) + "px";
  fitHeroToScreen(fs);
}
// Make the open screen fit without page scroll where it can: drop the sub line first, then shrink the word (never below 48px).
function fitHeroToScreen(fs) {
  const m = document.querySelector("main"), hero = document.getElementById("dayHero"), w = document.getElementById("dayWord");
  if (!m || !hero || !w || hero.offsetParent === null) return;
  hero.classList.remove("tight");
  let over = m.scrollHeight - m.clientHeight;
  if (over > 0) { hero.classList.add("tight"); over = m.scrollHeight - m.clientHeight; }
  if (over > 0) {
    const nf = Math.max(48, fs - Math.ceil(over / 0.8));
    w.style.fontSize = nf + "px"; w.style.height = Math.round(nf * 0.8) + "px";
  }
}
// Fit to page: every screen must fit the display with nothing cut off. Tighten spacing, then drop secondary lines, then shrink slightly.
// tools/screens.js checks this on three phone sizes. Last resort only: if it still cannot fit, the screen scrolls.
let fitBusy = false;
function fitToScreen() {
  if (fitBusy) return; fitBusy = true;
  try {
    const m = document.querySelector("main"); if (!m) return;
    const sec = m.querySelector(".tab-panel:not(.hidden)"); if (!sec) return;
    const root = document.documentElement;
    sec.style.zoom = ""; root.dataset.fit = "0";
    // Today is a scrolling screen with its own Start button pinned above the tab bar; it is not squeezed to fit.
    // Every screen scrolls like a normal app screen now; nothing is shrunk to fit (shrinking made text small and blurry and fought with scrolling).
    return;
    if (root.dataset.tab === "today") return;
    // Fit-to-page only applies to the collapsed screen. Once something is opened (More, See all, a section) the page scrolls normally.
    if (sec.querySelector("details[open]:not(#todayWorkoutDetails), .tf-ph-main .tf-mv")) return;
    // How far the screen's content reaches under the tab bar (with 8px breathing room). Measured from real positions, not main's
    // scroll height, because main's bottom padding hides the problem when the tab bar is taller than that padding (gesture bar, safe area).
    const nav = document.querySelector("nav.tabs");
    const over = () => Math.ceil(sec.getBoundingClientRect().bottom + m.scrollTop + 8 - (nav ? nav.getBoundingClientRect().top : m.getBoundingClientRect().bottom));
    if (over() <= 1) return;
    for (const lvl of ["1", "2", "3"]) { root.dataset.fit = lvl; if (over() <= 1) return; }
    for (let i = 0; i < 6; i++) {
      const cur = parseFloat(sec.style.zoom) || 1;
      const secH = sec.getBoundingClientRect().height, avail = secH - over();
      const next = Math.max(0.7, cur * (avail / secH) * 0.995);
      if (Math.abs(next - cur) < 0.002) break;
      sec.style.zoom = String(next);
      if (over() <= 1) break;
    }
  } catch (e) {} finally { fitBusy = false; }
}
let fitTimer = null;
function scheduleFit() { clearTimeout(fitTimer); fitTimer = setTimeout(() => { try { fitToScreen(); } catch (e) {} }, 60); }
try {
  const fm = document.querySelector("main");
  if (fm) new MutationObserver(scheduleFit).observe(fm, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "open"] });
} catch (e) {}
// Re-fit whenever anything that changes the room available moves: the header or tab bar resizing, fonts arriving, rotation, window changes.
try {
  const ro = new ResizeObserver(scheduleFit);
  ["main", "nav.tabs", "#dayHero", "#wkRibbon"].forEach(sel => { const el = document.querySelector(sel); if (el) ro.observe(el); });
} catch (e) {}
try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit); } catch (e) {}
window.addEventListener("load", scheduleFit);
window.addEventListener("orientationchange", scheduleFit);
if (window.visualViewport) window.visualViewport.addEventListener("resize", scheduleFit);
window.addEventListener("resize", () => { try { fitDayWord(); scheduleFit(); } catch (e) {} });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { try { fitDayWord(); } catch (e) {} });

// ---- Back and Home: always a way out when you are in a menu ----
function tfDeepLevel(id) {
  const sheet = document.getElementById("tfPSheet");
  if (sheet && !sheet.classList.contains("hidden")) return "psheet";
  const ex = document.getElementById("tfExSheet");
  if (ex && ex.classList.contains("open")) return "exsheet";
  if (id === "settings") return "settings";
  if (id === "programs") { const on = document.querySelector("#tfPlanSeg button.on"); if (on && on.dataset.seg === "library") return "library"; }
  return "";
}
function syncNavButtons(id) {
  const back = document.getElementById("tfBackBtn"), home = document.getElementById("tfHomeBtn");
  if (!back || !home) return;
  back.hidden = !tfDeepLevel(id);
  home.hidden = id === "today" && !tfDeepLevel(id);
}
function tfGoBack() {
  const id = (document.querySelector(".tab-panel:not(.hidden)") || {}).id || "";
  const lvl = tfDeepLevel(id.replace("tab-", ""));
  if (lvl === "psheet") { if (typeof closeProgressSheet === "function") closeProgressSheet(); }
  else if (lvl === "exsheet") { if (typeof closeExerciseSheet === "function") closeExerciseSheet(); else document.getElementById("tfExSheet").classList.remove("open"); }
  else if (lvl === "settings") { const gear = document.getElementById("profileBtn"); if (gear) gear.click(); }
  else if (lvl === "library") { const b = document.querySelector('#tfPlanSeg button[data-seg="plan"]'); if (b) b.click(); }
  setTimeout(() => { try { syncHeaderTitle(); } catch (e) {} }, 30);
}
function tfGoHome() {
  try { const p = document.getElementById("tfPSheet"); if (p && !p.classList.contains("hidden") && typeof closeProgressSheet === "function") closeProgressSheet(); } catch (e) {}
  try { const x = document.getElementById("tfExSheet"); if (x) x.classList.remove("open"); } catch (e) {}
  const t = document.querySelector('nav.tabs .tab-btn[data-tab="today"]'); if (t) t.click();
  setTimeout(() => { try { syncHeaderTitle(); scrollMainTop(); } catch (e) {} }, 30);
}
document.getElementById("tfBackBtn").addEventListener("click", tfGoBack);
document.getElementById("tfHomeBtn").addEventListener("click", tfGoHome);
document.getElementById("tfPlanSeg").addEventListener("click", () => setTimeout(() => { try { syncHeaderTitle(); } catch (e) {} }, 30));
document.addEventListener("click", (e) => { if (e.target.closest("[data-ptile], #tfPSheet, #tfExSheet, [data-exinfo], [data-pexinfo]")) setTimeout(() => { try { syncHeaderTitle(); } catch (e2) {} }, 60); });

function scrollMainTop() { const m = document.querySelector("main"); if (m) m.scrollTop = 0; window.scrollTo(0, 0); }

// ---- header title follows the visible screen ----
function syncHeaderTitle() {
  const names = { coach: "Coach", food: "Food", today: "Today", programs: "Plan", settings: "Settings" };
  const open = document.querySelector(".tab-panel:not(.hidden)");
  const id = open ? open.id.replace("tab-", "") : "coach";
  document.documentElement.dataset.tab = id;
  const t = document.getElementById("hTitle"); if (t) t.textContent = names[id] || "Train & Fuel";
  try { fitDayWord(); } catch (e) {}
  const d = document.getElementById("hDate");
  const wr = document.getElementById("wkRibbon"); if (wr) { wr.hidden = id === "settings" || id === "programs"; try { renderWeekRibbon(); } catch (e) {} }
  try { syncNavButtons(id); } catch (e) {}
  if (d) d.textContent = id === "settings" ? "" : new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => { syncHeaderTitle(); scrollMainTop(); try { fitDayWord(); } catch (e) {} }));
document.getElementById("profileBtn").addEventListener("click", syncHeaderTitle);
syncHeaderTitle();
document.getElementById("setProgramsRow").addEventListener("click", () => document.getElementById("programsBtn").click());

// ---- duration chips ----
let selectedMonths = 6;
document.getElementById("durationChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#durationChips .chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  selectedMonths = parseInt(chip.dataset.months, 10);
});

let selectedDays = 4, selectedMinutes = "35-45";
document.getElementById("daysChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#daysChips .chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  selectedDays = parseInt(chip.dataset.days, 10);
});
document.getElementById("minutesChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#minutesChips .chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  selectedMinutes = chip.dataset.minutes;
});

// ---- generate program ----
document.getElementById("generateProgramBtn").addEventListener("click", async (e) => {
  const btn = e.target;
  const focus = document.getElementById("programFocus").value.trim();
  btn.disabled = true; btn.textContent = "Generating…";
  try {
    const program = await generateProgram(selectedMonths, focus, { days: selectedDays, minutes: selectedMinutes });
    await loadPrograms();
    renderPrograms();
    alert(`"${program.name}" saved to your library — it'll stay there until you delete it.`);
  } catch (err) {
    alert("Generation failed: " + err.message + (WORKER_URL ? "" : " (set your Worker URL in Settings first)"));
  } finally {
    btn.disabled = false; btn.textContent = "Generate program";
  }
});

document.getElementById("addKbProgramBtn").addEventListener("click", async (e) => {
  const btn = e.target;
  if (programs.some(p => p.source === "built-in" && /Kettlebell/.test(p.name)) && !confirm("You already have a kettlebell program saved. Add another copy?")) return;
  btn.disabled = true; btn.textContent = "Adding…";
  try {
    const program = kbProgram();
    await apiFetch("/api/programs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(program) });
    await loadPrograms();
    renderPrograms();
    alert(`"${program.name}" added. Open Saved programs and tap Use when your bell arrives.`);
  } catch (err) {
    alert("Couldn't add it: " + err.message);
  } finally {
    btn.disabled = false; btn.textContent = "Add kettlebell program";
  }
});

document.getElementById("addDailyProgramBtn").addEventListener("click", async (e) => {
  const btn = e.target;
  if (state.activeProgramId && !confirm("Switch to the daily short program? Your current program stays saved and you can switch back under Saved programs.")) return;
  btn.disabled = true; btn.textContent = "Adding…";
  try {
    const program = dailyShortProgram();
    await apiFetch("/api/programs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(program) });
    await loadPrograms();
    renderPrograms();
    state.activeProgramId = program.id;
    state.programStartedAt = state.programStartedAt || {};
    state.programStartedAt[program.id] = new Date().toISOString();
    state.settings.weeklyWorkoutGoal = 5;
    state.todayFocus = null;
    await applyStartingLevelsIfUntrained();
    renderActiveProgramInfo();
    document.getElementById("weeklyGoalInput").value = 5;
    alert(`"${program.name}" is now your active program. Open the Today tab for your first session.`);
  } catch (err) {
    alert("Couldn't add it: " + err.message);
  } finally {
    btn.disabled = false; btn.textContent = "Add and start daily short";
  }
});

// ---- upload / import program ----
document.getElementById("uploadDrop").addEventListener("click", () => document.getElementById("uploadInput").click());
document.getElementById("uploadInput").addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  const statusEl = document.getElementById("uploadStatus");
  statusEl.style.display = "block";
  statusEl.textContent = "Reading files…";
  try {
    const encoded = await Promise.all(files.map(async f => {
      if (f.type.startsWith("image/")) {
        const { base64, media_type } = await resizeImageFile(f, 1600, 0.85); // a bit higher res since these need to be read as text
        return { media_type, data: base64 };
      }
      return new Promise((res, rej) => {
        const reader = new FileReader();
        reader.onload = () => res({ media_type: f.type, data: reader.result.split(",")[1] });
        reader.onerror = rej;
        reader.readAsDataURL(f);
      });
    }));
    statusEl.textContent = "Parsing with AI…";
    const instructions = `Extract the structured training program from these file(s).
Determine the program's actual total duration from what's in the document itself
— don't assume any particular length (e.g. exactly a year); read the real number
of weeks/phases as written. Compress it into PHASES rather than writing out every
individual week — identify the distinct blocks/phases (e.g. foundation, build,
peak) and the day/slot template each phase uses, noting which weeks within each
phase are deload weeks. This keeps the output compact even for a long program.
For each slot, also capture the SPECIFIC exercise name the document actually
names for it (e.g. "Archer pull-up", not just "pull") — this is what the
person's original program prescribed, and it should be preserved and used
later, not replaced with something generic. Use exercise_name: null only if
the document genuinely doesn't specify one and leaves it open.
When a named exercise's equipment is clear from the document or the exercise
itself, also set "equipment" to exactly one of: "bodyweight", "rings",
"parallettes", "ab wheel", "dumbbell", "band". This person trains
calisthenics only — never guess "barbell" or any other gym-machine
equipment even if the document mentions one; use null instead if the
equipment genuinely isn't one of those six or isn't clear.
Output ONLY valid JSON: {"name": "string", "phases": [{"phase": "string", "week_start": 1, "week_end": 8, "deload_weeks": [4], "days": [{"day": "string", "slots": [{"muscle_group": "push|pull|legs|hinge|core|ruck", "sets": 3, "reps": "8-12", "exercise_name": "string or null", "equipment": "string or null"}]}]}]}`;
    const data = await apiFetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files: encoded, instructions }),
    });
    const text = data.content?.[0]?.text || "{}";
    const structure = extractJson(text);

    // Reconcile named exercises against the library — anything the document
    // specified that we don't already have gets added as a custom entry, so
    // generation can actually use what the original program prescribed
    // instead of silently falling back to a same-muscle-group substitute.
    // Equipment the AI reported must be one of these six (this person trains
    // calisthenics only) — anything else, including a stray "barbell" guess,
    // falls back to null rather than being trusted and stored.
    const IMPORT_ALLOWED_EQUIPMENT = new Set(["bodyweight", "rings", "parallettes", "ab wheel", "dumbbell", "band", "kettlebell"]);
    const namedExercises = new Map(); // name (lowercased) -> { name, muscle_group, equipment }
    (structure.phases || []).forEach(phase => {
      (phase.days || []).forEach(day => {
        (day.slots || []).forEach(slot => {
          if (slot.exercise_name && slot.exercise_name.trim()) {
            const equip = typeof slot.equipment === "string" ? slot.equipment.trim().toLowerCase() : null;
            namedExercises.set(slot.exercise_name.trim().toLowerCase(), {
              name: slot.exercise_name.trim(),
              muscle_group: slot.muscle_group,
              equipment: equip && IMPORT_ALLOWED_EQUIPMENT.has(equip) ? equip : null,
            });
          }
        });
      });
    });
    const existingNames = new Set(exercises.map(e => e.name.toLowerCase()));
    const toCreate = [...namedExercises.values()].filter(e => !existingNames.has(e.name.toLowerCase()));
    for (const ex of toCreate) {
      try {
        await apiFetch("/api/exercises", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: "imported-" + ex.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
            name: ex.name,
            muscle_group: ex.muscle_group,
            // null (not a hardcoded "bodyweight") when the document didn't
            // make the equipment clear — a wrong explicit guess would be
            // worse than leaving it unspecified for equipment filtering.
            equipment: ex.equipment,
            cue: "",
            source: "imported",
          }),
        });
      } catch (e) { /* skip on individual failure, don't block the whole import */ }
    }
    if (toCreate.length) await loadExercises();

    const maxWeek = Math.max(0, ...(structure.phases || []).map(p => p.week_end || 0));
    const program = {
      id: "prog-" + Date.now(),
      name: structure.name || "Imported program",
      duration_weeks: maxWeek,
      source: "uploaded",
      structure,
    };
    await apiFetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(program),
    });
    await loadPrograms();
    renderPrograms();
    statusEl.textContent = `"${program.name}" saved to your library — it'll stay there until you delete it.`;
  } catch (err) {
    statusEl.textContent = "Import failed: " + err.message;
  }
});

// ---- program list actions ----
document.getElementById("programList").addEventListener("click", async (e) => {
  const previewId = e.target.dataset.previewProgram;
  const useId = e.target.dataset.useProgram;
  const delId = e.target.dataset.delProgram;
  const paceId = e.target.dataset.paceProgram;
  if (paceId) {
    const prog = programs.find(p => p.id === paceId);
    if (!prog) return;
    const cur = getProgramPace(prog);
    state.programProgress = state.programProgress || {};
    // Keep the completed count either way, so switching back never loses it.
    state.programProgress[paceId] = { mode: cur.mode === "count" ? "calendar" : "count", completed: cur.completed };
    await persistNow();
    renderPrograms();
    return;
  }
  if (previewId) {
    const panel = document.querySelector(`[data-preview-panel="${previewId}"]`);
    const isHidden = panel.classList.contains("hidden");
    document.querySelectorAll(".preview-panel").forEach(p => p.classList.add("hidden"));
    if (isHidden) {
      const program = programs.find(p => p.id === previewId);
      panel.innerHTML = renderProgramPreview(program);
      panel.classList.remove("hidden");
    }
    return;
  }
  if (useId) {
    state.activeProgramId = useId;
    state.programStartedAt = state.programStartedAt || {};
    state.programStartedAt[useId] = new Date().toISOString();
    await applyStartingLevelsIfUntrained();
    renderActiveProgramInfo();
  }
  if (delId) {
    if (!confirm("Delete this program? This can't be undone.")) return;
    await apiFetch("/api/programs/" + delId, { method: "DELETE" });
    if (state.activeProgramId === delId) state.activeProgramId = null;
    await loadPrograms();
    renderPrograms();
    await persistNow();
  }
});

// ---- today workout generation ----
document.getElementById("genWorkoutBtn").addEventListener("click", async (e) => {
  const btn = e.target;
  const program = programs.find(p => p.id === state.activeProgramId);
  if (!program) return;
  btn.disabled = true; btn.textContent = "Generating…";
  try {
    const { phase } = currentPhaseFor(program);
    const key = phaseKeyFor(program, phase);
    const dayIndex = (state.pendingWorkout && state.pendingWorkout.programId === program.id && state.pendingWorkout.phaseKey === key)
      ? state.pendingWorkout.dayIndex : 0;
    const avoidNames = state.pendingWorkout?.workout?.exercises?.map(ex => ex.name) || [];
    const workout = await generateTodayWorkout(program, dayIndex, avoidNames);
    state.pendingWorkout = { programId: program.id, phaseKey: key, dayIndex, workout, completed: false };
    await persistNow();
    renderTodayWorkout(workout);
  } catch (err) {
    alert("Couldn't generate a workout: " + err.message);
  } finally {
    btn.disabled = false; btn.textContent = "Regenerate";
  }
});

// Travel mode: restricts today's-workout generation to gear likely to be on
// hand while traveling (see TRAVEL_EQUIPMENT in generateTodayWorkout). Full session,
// not minimum-day — the point is swapping out equipment you don't have on
// the road, not lowering the bar. Regenerates today's workout immediately
// so the toggle takes visible effect, same dayIndex-preserving pattern as
// the Regenerate button above.
function syncTravelModeLabel() {
  const el = document.getElementById("travelModeState");
  el.textContent = state.travelMode ? "On" : "Off";
  el.style.color = state.travelMode ? "var(--accent)" : "var(--text-muted)";
  const barLink = document.getElementById("findBarLink");
  if (barLink) barLink.classList.toggle("hidden", !state.travelMode);
  syncTravelModeLegendVisibility();
}
function syncTravelModeLegendVisibility() {
  const el = document.getElementById("travelModeExplainer");
  if (el) el.classList.toggle("hidden", state.dismissedTravelModeLegend || !state.travelMode); // only explain Travel while it is on, so Today fits the screen
}
document.getElementById("dismissTravelModeLegendBtn").addEventListener("click", async () => {
  state.dismissedTravelModeLegend = true;
  await persistNow();
  syncTravelModeLegendVisibility();
});
function syncWaistExplainerVisibility() {
  const el = document.getElementById("waistExplainer");
  if (el) el.classList.toggle("hidden", state.dismissedWaistExplainer);
}
document.getElementById("dismissWaistExplainerBtn").addEventListener("click", async () => {
  state.dismissedWaistExplainer = true;
  await persistNow();
  syncWaistExplainerVisibility();
});
document.getElementById("waistChart").addEventListener("click", async (e) => {
  if (!e.target.dataset.dismissWaistHint) return;
  state.dismissedWaistEmptyHint = true;
  await persistNow();
  renderProgressCharts();
});
function syncSkillPracticeIntroVisibility() {
  const el = document.getElementById("skillPracticeIntro");
  if (el) el.classList.toggle("hidden", state.dismissedSkillPracticeIntro);
}
document.getElementById("dismissSkillIntroBtn").addEventListener("click", async () => {
  state.dismissedSkillPracticeIntro = true;
  await persistNow();
  syncSkillPracticeIntroVisibility();
});

// ---- Appearance: Dark or Light. The top "field" takes its colour from today's plan (see renderDayHero). ----
const FIELD_COLORS = { rest: "#2A2C35", train: "#F2F0EA", chest: "#2A2C35" };
function syncThemeColor() {
  const k = document.documentElement.dataset.kind || "rest";
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#08090C");
}
function applyMode(m) {
  m = m === "light" ? "light" : "dark";
  document.documentElement.dataset.mode = m;
  try { localStorage.setItem("tf_mode", m); } catch (e) {}
  document.querySelectorAll("[data-mode-pick]").forEach(c => c.classList.toggle("active", c.dataset.modePick === m));
  syncThemeColor();
}
document.addEventListener("click", async (e) => {
  const pick = e.target.closest("[data-mode-pick]"); if (!pick) return;
  state.settings = state.settings || {};
  state.settings.mode = pick.dataset.modePick;
  applyMode(state.settings.mode);
  await persistNow();
});
function applyFeedbackSetting() { document.body.classList.toggle("tf-calm", state.settings?.feedback === false); }
function buzz(p) { try { if (state.settings?.feedback !== false && navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
document.getElementById("feedbackToggle").addEventListener("change", async (e) => {
  state.settings.feedback = e.target.checked; applyFeedbackSetting(); buzz(20); await persistNow();
});
function syncHiddenMovesLabel() { const el = document.getElementById("hiddenMovesState"); if (el) el.textContent = (state.hiddenWarmCool || []).length ? (state.hiddenWarmCool.length + " hidden") : "All on"; }
// Warm-up and cool-down library: tap a move to hide it everywhere (or bring it back).
function warmCoolLibrary() {
  const staples = ["Band pull-apart", "Towel pull-apart", "Glute bridge"];
  const seen = new Set();
  return exercises.filter(e => e.muscle_group === "mobility" || e.muscle_group === "prehab" || staples.includes(e.name))
    .filter(e => !seen.has(e.id) && seen.add(e.id)).sort((a, b) => a.name.localeCompare(b.name));
}
function renderWarmCoolLibrary() {
  const el = document.getElementById("tfLibSheet"); if (!el) return;
  const h = state.hiddenWarmCool || [];
  el.querySelector(".sheet").innerHTML = `<div class="grab"></div><h2 style="margin:4px 0 10px;">Warm-up and cool-down moves</h2>
    <div class="tf-lib">${warmCoolLibrary().map(e => { const off = h.includes(e.id);
      return `<button type="button" class="tf-lib-row${off ? " off" : ""}" data-lib-id="${e.id}"><span>${escapeHtml(e.name)}</span><b>${off ? "Hidden" : "On"}</b></button>`; }).join("")}</div>
    <button class="primary" data-libclose style="margin-top:12px; width:100%;">Done</button>`;
}
function openWarmCoolLibrary() {
  let el = document.getElementById("tfLibSheet");
  if (!el) {
    el = document.createElement("div"); el.id = "tfLibSheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    el.innerHTML = '<div class="sheet"></div>'; document.body.appendChild(el);
    el.addEventListener("click", async (e) => {
      const row = e.target.closest("[data-lib-id]");
      if (row) {
        const id = row.dataset.libId; if (!Array.isArray(state.hiddenWarmCool)) state.hiddenWarmCool = [];
        const k = state.hiddenWarmCool.indexOf(id);
        if (k >= 0) state.hiddenWarmCool.splice(k, 1); else state.hiddenWarmCool.push(id);
        const top = el.querySelector(".sheet").scrollTop; renderWarmCoolLibrary(); el.querySelector(".sheet").scrollTop = top;
        syncHiddenMovesLabel(); await persistNow(); return;
      }
      if (e.target === el || e.target.closest("[data-libclose]")) el.classList.remove("open");
    });
  }
  renderWarmCoolLibrary();
  requestAnimationFrame(() => el.classList.add("open"));
}
document.getElementById("hiddenMovesRow").addEventListener("click", openWarmCoolLibrary);
document.getElementById("travelModeToggle").addEventListener("click", async () => {
  state.travelMode = !state.travelMode;
  syncTravelModeLabel(); syncArmToolLabel();
  renderChestBoosters();
  await persistNow();
  const program = programs.find(p => p.id === state.activeProgramId);
  if (!program) return;
  const { phase } = currentPhaseFor(program);
  const key = phaseKeyFor(program, phase);
  const dayIndex = (state.pendingWorkout && state.pendingWorkout.programId === program.id && state.pendingWorkout.phaseKey === key)
    ? state.pendingWorkout.dayIndex : 0;
  const box = document.getElementById("todayWorkout");
  box.innerHTML = '<div class="empty">Regenerating for travel…</div>';
  try {
    const workout = await generateTodayWorkout(program, dayIndex);
    state.pendingWorkout = { programId: program.id, phaseKey: key, dayIndex, workout, completed: false };
    await persistNow();
    renderTodayWorkout(workout);
  } catch (err) {
    box.innerHTML = `<div class="empty">Couldn't regenerate (${err.message}). Use Regenerate below to retry.</div>`;
  }
});

// Arm finisher tool: kettlebell by default, rings when there's no bell handy (travel always uses rings).
function syncArmToolLabel() {
  const b = document.getElementById("armToolBtn"); if (!b) return;
  b.textContent = "Arms: " + (armToolNow() === "rings" ? "Rings" : "Kettlebell");
  b.disabled = !!state.travelMode;
}
document.getElementById("armToolBtn").addEventListener("click", async () => {
  state.armTool = state.armTool === "rings" ? "kb" : "rings";
  const pw = state.pendingWorkout, program = programs.find(p => p.id === state.activeProgramId);
  if (pw && !pw.completed && pw.workout && program) {
    stripArmFinisher(pw.workout); addArmFinisher(pw.workout, program);
    renderTodayWorkout(pw.workout);
  }
  syncArmToolLabel();
  await persistNow();
});

// ---- library search/filter ----
let currentMg = "all";
let currentLevel = "all";
let currentEquip = "all";
document.getElementById("exerciseSearch").addEventListener("input", (e) => renderExercises(e.target.value, currentMg, currentLevel, currentEquip));
document.getElementById("muscleFilterChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#muscleFilterChips .chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  currentMg = chip.dataset.mg;
  renderExercises(document.getElementById("exerciseSearch").value, currentMg, currentLevel, currentEquip);
});
document.getElementById("levelFilterChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#levelFilterChips .chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  currentLevel = chip.dataset.level;
  renderExercises(document.getElementById("exerciseSearch").value, currentMg, currentLevel, currentEquip);
});
document.getElementById("equipmentFilterChips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll("#equipmentFilterChips .chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  currentEquip = chip.dataset.equip;
  renderExercises(document.getElementById("exerciseSearch").value, currentMg, currentLevel, currentEquip);
});
document.getElementById("exerciseList").addEventListener("click", async (e) => {
  const howtoBtn = e.target.closest("[data-howto-open]");
  if (howtoBtn) {
    document.querySelector(`[data-howto-panel="${howtoBtn.dataset.howtoOpen}"]`)?.classList.toggle("hidden");
    return;
  }
  const hideId = e.target.dataset.hideEx;
  if (hideId) {
    if (!confirm("Remove this move from the library?")) return;
    if (!Array.isArray(state.hiddenWarmCool)) state.hiddenWarmCool = [];
    if (!state.hiddenWarmCool.includes(hideId)) state.hiddenWarmCool.push(hideId);
    syncHiddenMovesLabel(); await persistNow();
    renderExercises(document.getElementById("exerciseSearch").value, currentMg, currentLevel, currentEquip);
    return;
  }
  const id = e.target.dataset.delEx;
  if (!id) return;
  if (!confirm("Remove this exercise from the library?")) return;
  await apiFetch("/api/exercises/" + id, { method: "DELETE" });
  await loadExercises();
  renderExercises(document.getElementById("exerciseSearch").value, currentMg, currentLevel, currentEquip);
});

// ---- settings ----
document.getElementById("workerUrlInput").value = WORKER_URL;
document.getElementById("saveWorkerUrlBtn").addEventListener("click", async () => {
  WORKER_URL = document.getElementById("workerUrlInput").value.trim();
  localStorage.setItem(LS_WORKER_URL_KEY, WORKER_URL);
  await init();
  alert("Saved. Reconnected to " + (WORKER_URL || "local-only mode") + ".");
});

document.getElementById("tfTokenInput").value = tfToken();
document.getElementById("saveTfTokenBtn").addEventListener("click", async () => {
  try { localStorage.setItem(LS_TOKEN_KEY, document.getElementById("tfTokenInput").value.trim()); } catch (e) {}
  askedForToken = false;
  await init();
  alert("Saved. Reconnecting…");
});

document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ state, exercises, programs }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `train-fuel-backup-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
});
document.getElementById("importBtn").addEventListener("click", () => document.getElementById("importInput").click());
document.getElementById("importInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    let parsed;
    try { parsed = JSON.parse(reader.result); } catch (err) { alert("That file isn't a valid backup. Nothing was changed."); return; }
    const inc = parsed && parsed.state;
    if (!inc || typeof inc !== "object" || !Array.isArray(inc.logs) || !inc.settings) {
      alert("That file doesn't look like a Train & Fuel backup. Nothing was changed."); return;
    }
    const n = o => `${(o.logs || []).length} workouts, ${(o.foodLogs || []).length} food entries`;
    if (!confirm(`Replace what's on this phone and the server?\n\nBackup: ${n(inc)}\nCurrent: ${n(state)}\n\nThis can't be undone. Export a backup first if unsure.`)) return;
    state = inc;
    await persistNow();
    alert("Backup restored and synced.");
  };
  reader.readAsText(file);
});

// ---- Automatic backups list (Settings): newest snapshot per day, one-tap restore with a safety copy ----
async function loadBackupList() {
  const el = document.getElementById("tfBackupList"); if (!el) return;
  try {
    const r = await apiFetch("/api/backups");
    const list = (r && r.backups) || [];
    if (!list.length) { el.textContent = "No automatic backups yet. They appear after your data changes."; return; }
    el.innerHTML = list.map(b => {
      const d = new Date(b.snapped_at);
      const label = d.toDateString() === new Date().toDateString() ? "Today " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
      return `<div class="tf-bk"><span>${escapeHtml(label)}</span><button type="button" class="secondary" data-restore="${b.id}" data-label="${escapeHtml(label)}">Restore</button></div>`;
    }).join("");
  } catch (e) { el.textContent = "Backups are not available right now."; }
}
document.getElementById("setDataDetails").addEventListener("toggle", (e) => { if (e.target.open) loadBackupList(); });
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-restore]"); if (!b) return;
  const n = o => `${(o.logs || []).length} workouts, ${(o.foodLogs || []).length} food entries`;
  try {
    const peek = await apiFetch("/api/backups");
    if (!peek) return;
    // Download the current data first, then ask, then restore. The server also keeps a copy.
    if (!confirm(`Restore the ${b.dataset.label} backup?\n\nA copy of your current data (${n(state)}) is saved first, so you can undo this.`)) return;
    const blob = new Blob([JSON.stringify({ state, exercises, programs }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `train-fuel-before-restore-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    const r = await apiFetch("/api/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(b.dataset.restore) }) });
    if (!r || !r.state || !Array.isArray(r.state.logs)) { alert("That backup could not be read. Nothing was changed."); return; }
    state = r.state;
    await persistNow();
    alert(`Restored: ${n(state)}. The app will reload.`);
    location.reload();
  } catch (err) { alert("Could not restore. Nothing was changed."); }
});

document.getElementById("startDateInput").addEventListener("change", async (e) => {
  state.settings.startDate = e.target.value;
  await persistNow();
});

// ---- starting level per movement pattern ----
const STARTING_LEVEL_MAP = { beginner: 1, intermediate: 3, advanced: 5 };
const MUSCLE_GROUPS = ["legs", "hinge", "core", "ruck"];
// push/pull are calibrated per plane now, not as one flat group — see the
// movement-plane split in generateTodayWorkout/applyWorkoutResults.
const PLANE_GROUPS = ["push_h", "push_v", "pull_h", "pull_v"];
const PLANE_GROUP_LABELS = { push_h: "Push (horizontal)", push_v: "Push (vertical)", pull_h: "Pull (horizontal)", pull_v: "Pull (vertical)" };

function renderStartingLevelSettings() {
  const el = document.getElementById("startingLevelSettings");
  const rowHtml = (key, label) => `
    <div class="mt10">
      <div class="meta mb4">${label}</div>
      <div class="row">
        ${["beginner", "intermediate", "advanced"].map(lvl => `
          <div class="chip ${((state.settings && state.settings.startingLevels) || {})[key] === lvl ? "active" : ""}" data-start-mg="${key}" data-start-lvl="${lvl}">${lvl.charAt(0).toUpperCase() + lvl.slice(1)}</div>
        `).join("")}
      </div>
    </div>`;
  el.innerHTML = PLANE_GROUPS.map(key => rowHtml(key, PLANE_GROUP_LABELS[key])).join("")
    + MUSCLE_GROUPS.map(mg => rowHtml(mg, mg.charAt(0).toUpperCase() + mg.slice(1))).join("");
}

document.getElementById("startingLevelSettings").addEventListener("click", async (e) => {
  const chip = e.target.closest("[data-start-mg]");
  if (!chip) return;
  const mg = chip.dataset.startMg, lvl = chip.dataset.startLvl;
  state.settings.startingLevels = state.settings.startingLevels || {};
  state.settings.startingLevels[mg] = lvl;
  await persistNow();
  renderStartingLevelSettings();
});

// Applies the calibrated starting level to any muscle group/plane that has
// never actually been logged yet — protects already-earned progress on
// anything you've trained. For push/pull this checks per PLANE (have you
// ever logged a horizontal push specifically?), not just the muscle group,
// since a never-touched vertical pattern should still be calibratable even
// after you've logged plenty of horizontal work.
async function applyStartingLevelsIfUntrained() {
  const trainedGroups = new Set((state.logs || []).map(l => l.muscle_group));
  const trainedPlaneGroups = new Set((state.logs || [])
    .filter(l => l.muscle_group === "push" || l.muscle_group === "pull")
    .map(l => `${l.muscle_group}_${planeOf(l.exercise, l.muscle_group)}`));
  MUSCLE_GROUPS.forEach(mg => {
    if (!trainedGroups.has(mg)) {
      const lvl = state.settings.startingLevels?.[mg] || "beginner";
      state.progressLevels[mg] = STARTING_LEVEL_MAP[lvl];
    }
  });
  state.planeLevels = state.planeLevels || { push_h: 1, push_v: 1, pull_h: 1, pull_v: 1 };
  PLANE_GROUPS.forEach(key => {
    if (!trainedPlaneGroups.has(key)) {
      const lvl = state.settings.startingLevels?.[key] || "beginner";
      state.planeLevels[key] = STARTING_LEVEL_MAP[lvl];
    }
  });
  state.progressLevels.push = Math.max(state.planeLevels.push_h, state.planeLevels.push_v);
  state.progressLevels.pull = Math.max(state.planeLevels.pull_h, state.planeLevels.pull_v);
  await persistNow();
}

// ---- init ----
// ---- session notes / questions ----
// Stored in state (synced to the server like everything else) so they survive
// a device wipe. Each note keeps the exercise or day it was written on.
function notesContext(explicit) {
  if (explicit) return explicit;
  const pw = state.pendingWorkout;
  return pw && pw.workout && pw.workout.day ? dayTitle(pw.workout.day) : "";
}
async function addSessionNote(text, context) {
  const t = String(text || "").trim();
  if (!t) return false;
  state.sessionNotes = state.sessionNotes || [];
  state.sessionNotes.unshift({ id: "n" + Date.now(), at: new Date().toISOString(), text: t, context: notesContext(context), done: false });
  await persistNow();
  renderNotes();
  renderBellCoach();
  return true;
}
function renderNotes() {
  const list = document.getElementById("notesList");
  const sum = document.getElementById("notesSummary");
  if (!list) return;
  const notes = state.sessionNotes || [];
  const open = notes.filter(n => !n.done).length;
  if (sum) sum.innerHTML = open ? `Notes<span class="tf-sv">${open} open</span>` : "Notes";
  if (!notes.length) { list.innerHTML = '<div class="empty">No notes yet.</div>'; return; }
  list.innerHTML = notes.map(n => `
    <div class="list-item" style="flex-direction:column; align-items:stretch; ${n.done ? "opacity:0.55;" : ""}">
      <div class="meta">${new Date(n.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${n.context ? " · " + escapeHtml(n.context) : ""}</div>
      <div style="margin-top:2px; white-space:pre-wrap;">${escapeHtml(n.text)}</div>
      <div class="row mt6">
        <button class="secondary" data-note-done="${n.id}" style="padding:4px 10px; font-size:13px;">${n.done ? "Reopen" : "Mark answered"}</button>
        <button class="danger-link" data-note-del="${n.id}" style="margin-left:auto;">Delete</button>
      </div>
    </div>`).join("");
}
document.getElementById("noteSaveBtn").addEventListener("click", async () => {
  const input = document.getElementById("noteInput");
  if (await addSessionNote(input.value)) input.value = "";
});
document.getElementById("notesList").addEventListener("click", async (e) => {
  const doneId = e.target.dataset.noteDone, delId = e.target.dataset.noteDel;
  if (!doneId && !delId) return;
  if (delId) state.sessionNotes = (state.sessionNotes || []).filter(n => n.id !== delId);
  else (state.sessionNotes || []).forEach(n => { if (n.id === doneId) n.done = !n.done; });
  await persistNow();
  renderNotes();
  renderBellCoach();
});
// "Note" buttons inside the guided session (rest and exercise screens).
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-quick-note]");
  if (!b) return;
  const ctx = b.dataset.quickNote;
  const text = window.prompt(`Note or question${ctx ? " about " + ctx : ""}:`);
  if (text && await addSessionNote(text, ctx)) b.textContent = "Note saved ✓";
});

// ---- Keep the screen awake while a guided session is on screen ----
let tfWakeLock = null;
function sessionIsOnScreen() {
  const p = document.getElementById("sessionPanel");
  const sx = p && p.getAttribute("data-sx");
  return !!(p && !p.classList.contains("hidden") && sx && sx !== "done" && !(typeof session !== "undefined" && session && session.paused));
}
async function syncWakeLock() {
  try {
    if (!("wakeLock" in navigator)) return;
    if (sessionIsOnScreen() && document.visibilityState === "visible") {
      if (!tfWakeLock) {
        tfWakeLock = await navigator.wakeLock.request("screen");
        tfWakeLock.addEventListener("release", () => { tfWakeLock = null; });
      }
    } else if (tfWakeLock) {
      const l = tfWakeLock; tfWakeLock = null; await l.release();
    }
  } catch (e) { tfWakeLock = null; }
}
new MutationObserver(syncWakeLock).observe(document.getElementById("sessionPanel"), { attributes: true, attributeFilter: ["class", "data-sx"] });
document.addEventListener("visibilitychange", syncWakeLock);

// ---- Swipe left/right between the three main tabs ----
(function () {
  const ORDER = ["today", "programs", "coach", "food"];
  let sx = 0, sy = 0, st = 0, ok = false;
  function blocked(t) {
    if (!t || !t.closest) return true;
    if (t.closest("input, textarea, select, [contenteditable], svg[data-noswipe]")) return true;
    // Don't hijack horizontally scrollable strips (week tabs, chip rows).
    for (let el = t; el && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 2) return true;
    }
    const sp = document.getElementById("sessionPanel");
    if (sp && !sp.classList.contains("hidden") && sp.getAttribute("data-sx")) return true;
    const sheet = document.getElementById("tfExSheet");
    if (sheet && sheet.classList.contains("open")) return true;
    return false;
  }
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { ok = false; return; }
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY; st = Date.now();
    ok = !blocked(e.target);
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!ok) return;
    ok = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6 || Date.now() - st > 700) return;
    const cur = document.querySelector("nav.tabs .tab-btn.active");
    const i = cur ? ORDER.indexOf(cur.dataset.tab) : -1;
    if (i < 0) return;
    const next = ORDER[(i + (dx < 0 ? 1 : -1) + ORDER.length) % ORDER.length];
    if (!next) return;
    const btn = document.querySelector(`nav.tabs .tab-btn[data-tab="${next}"]`);
    if (btn) { btn.click(); scrollMainTop(); buzz(10); }
  }, { passive: true });
})();

// Start fast: draw straight from the copy saved on this phone, then fetch from the cloud in the
// background (all three requests at once) and redraw only if something actually changed.
async function init() {
  let fast = false, sig0 = "";
  try {
    const ep = localStorage.getItem("tf_ex_cache"), pp = localStorage.getItem("tf_prog_cache");
    if (localStorage.getItem(LS_KEY) && ep && pp) {
      await loadState(true);
      exercises = JSON.parse(ep); programs = JSON.parse(pp);
      try { applyMode(state.settings?.mode || localStorage.getItem("tf_mode") || "dark"); } catch (e) {}
      document.getElementById("foodLogDate").value = localDateStr();
      refreshViews();
      sig0 = tfSig(); fast = true;
      document.documentElement.classList.remove("tf-loading");
    }
  } catch (e) { fast = false; }
  await tfEnsureClaimed();
  await Promise.all([loadState(), loadExercises(), loadPrograms()]);
  try { applyMode(state.settings?.mode || localStorage.getItem("tf_mode") || "dark"); } catch (e) {}
  await migrateKbProgramArms();
  await migrateDailyPullSlot();
  await catchUpDemonstratedLevels();
  try { localStorage.setItem("tf_ex_cache", JSON.stringify(exercises)); localStorage.setItem("tf_prog_cache", JSON.stringify(programs)); } catch (e) {}
  document.getElementById("foodLogDate").value = localDateStr();
  try { const fl = document.getElementById("foodLogList"), fc = document.getElementById("tfFastCard"); const anchor = fl && fl.previousElementSibling && fl.previousElementSibling.classList.contains("tf-label") ? fl.previousElementSibling : fl; if (anchor && fc) anchor.parentNode.insertBefore(fc, anchor); } catch (e) {}
  if (!fast || tfSig() !== sig0) refreshViews();
  document.documentElement.classList.remove("tf-loading");
  checkScanInterrupted();
}
function tfSig() { try { return (state._savedAt || 0) + "|" + JSON.stringify(programs).length + "|" + (exercises || []).length + "|" + JSON.stringify(state.logs || []).length; } catch (e) { return String(Math.random()); } }
// Re-draws everything that shows saved data. Used on first load and after another device's changes are merged in.
function refreshViews() {
  try { renderWeekRibbon(); } catch (e) {}
  try { renderTodayTop(); } catch (e) {}
  setTimeout(() => { try { fitDayWord(); } catch (e) {} }, 0);
  renderExercises();
  renderPrograms();
  renderSkillPractice();
  renderCelebrations();
  renderNotes();
  renderFlagsBanner();
  renderCoachNote();
  renderCoachTeaser();
  renderDailyCheckin();
  renderWeighInDetailsState();
  renderProgressCharts();
  renderRecentCardio();
  renderStartingLevelSettings();
  try { renderWeekBudget(); } catch (e) {}
  renderMacroSummary();
  try { renderPhotos(); renderReminderSettings(); checkReminder(); syncPhotos(); } catch (e) {}
  renderQuickProteinChips();
  renderQuickDrinkChips();
  renderFoodLogList();
  if (state.settings?.startDate) document.getElementById("startDateInput").value = state.settings.startDate;
  document.getElementById("ringStrapPush").value = state.ringStrap?.push ?? "";
  document.getElementById("heightInches").value = state.settings.heightInches || "";
  document.getElementById("goalWeightInput").value = state.settings.goalWeight || "";
  document.getElementById("photoBoostInput").value = state.settings.photoBoostPct ?? 20;
  document.getElementById("goalBodyFatInput").value = state.settings.goalBodyFatPct || "";
  const t = state.settings.macroTargets || {};
  document.getElementById("targetCalories").value = t.calories || "";
  document.getElementById("targetProtein").value = t.protein || "";
  document.getElementById("targetCarbs").value = t.carbs || "";
  document.getElementById("targetFat").value = t.fat || "";
  document.getElementById("weeklyGoalInput").value = state.settings.weeklyWorkoutGoal || 3;
  document.getElementById("feedbackToggle").checked = state.settings.feedback !== false;
  try { renderSettingsTiles(); } catch (e) {}
  syncTravelModeLabel(); syncArmToolLabel(); syncHiddenMovesLabel();
  syncTravelModeLegendVisibility();
  syncSkillPracticeIntroVisibility();
  syncWaistExplainerVisibility();
  { const mt = document.querySelector('meta[name="tf-rev"]'), cs = String(getComputedStyle(document.documentElement).getPropertyValue("--tf-rev") || "").replace(/["'\s]/g, "");
    const bad = [mt && mt.content === APP_REV ? "" : "page", cs === APP_REV ? "" : "styles"].filter(Boolean);
    document.getElementById("appBuildInfo").textContent = `Build: ${APP_BUILD}` + (bad.length ? ` · old ${bad.join(" + ")}, close and reopen the app` : " · all parts match"); }
  renderMacroSuggestionHistory();
}
init();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
  // No automatic reload when a new version takes over: pages are fetched network-first, so this load already has the
  // latest files, and a second reload at launch looked like a double load screen.
}

// Pull down to refresh: the page itself no longer scrolls (the sheet does), so the browser's own gesture is off.
(function () {
  const m = document.querySelector("main"); if (!m) return;
  let y0 = null, pulled = 0;
  const bar = document.createElement("div"); bar.id = "ptr"; bar.setAttribute("aria-hidden", "true"); document.body.appendChild(bar);
  m.addEventListener("touchstart", e => { y0 = m.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null; pulled = 0; }, { passive: true });
  m.addEventListener("touchmove", e => {
    if (y0 == null) return;
    if (m.scrollTop > 0) { y0 = null; bar.style.opacity = 0; return; }
    pulled = Math.max(0, e.touches[0].clientY - y0);
    bar.style.opacity = Math.min(1, pulled / 90); bar.style.transform = "translateX(-50%) scaleX(" + Math.min(1, pulled / 90) + ")";
  }, { passive: true });
  m.addEventListener("touchend", () => {
    if (y0 != null && pulled > 90) { bar.classList.add("go"); location.reload(); }
    else { bar.style.opacity = 0; }
    y0 = null; pulled = 0;
  }, { passive: true });
})();

// On-screen keyboard: shrink the app to the visible area, hide the colour header so the sheet gets the room,
// and keep the field being typed in on screen (the page is fixed-height, so the browser won't scroll it for us).
(function () {
  const vv = window.visualViewport; if (!vv) return;
  const root = document.documentElement;
  let open = false, base = window.innerHeight;
  const keepInView = () => {
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) setTimeout(() => { try { a.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {} }, 60);
  };
  const sync = () => {
    base = Math.max(base, window.innerHeight);
    const kb = vv.height < base * 0.8;
    if (kb) { document.body.style.height = vv.height + "px"; window.scrollTo(0, 0); }
    if (kb !== open) {
      open = kb; root.classList.toggle("kbd", kb);
      if (!kb) { document.body.style.height = ""; try { fitDayWord(); } catch (e) {} }
    }
    if (kb) keepInView();
  };
  vv.addEventListener("resize", sync);
  document.addEventListener("focusin", () => { if (open) keepInView(); });
})();

// ---- In-app demo player + iOS-style swipe-down to close ----
// Exact YouTube video per move (found by video-only search; titles checked against the move).
const DEMO_IDS = {
  // Old-program spellings of moves that already have a checked video (same move, different name).
  "pushup": "zF0jbubK_jU", "chinup": "mRy9m2Q9_1I", "pike pushup": "XckEEwa1BPI", "diamond pushup": "8qo13azGWIY",
  "archer pushup": "rvHTofenk-Y", "pseudo planche pushup": "tCTdAf0iz_o", "wall slide": "HNe-bXL5OkA",
  "scap pushup": "N6jNuXZJn9s", "scap pull": "Bv6N_ddOFSA", "shoulder pushup": "N6jNuXZJn9s", "band pullup": "skcvzdCCpSo",
  "eccentric pullup": "-M2M_tTOB_4", "tricep dip": "n6F4t5PHEmM", "two arm hang": "OT-wTpxP9uo",
  "archer bodyweight row": "Ws9_paHK0so", "eccentric handstand pushup": "-vGiQQ1Tyqc", "handstand pushup": "h5m_DahOz7E",
  "ring row": "p2hMpnef698", "ring row (feet forward)": "p2hMpnef698", "ring row (feet elevated)": "p2hMpnef698",
  "ring push-up": "dSRY2IHqOsI", "ring push-up (feet forward)": "dSRY2IHqOsI",
  "ring dip": "vsw9_y0DEtk", "supported ring dip": "sY5avVhSKM8", "weighted ring dip": "sY5avVhSKM8", "ring negative dip": "vsw9_y0DEtk",
  "ring pull-up": "WfeIvkcDtBk", "ring pull-up (feet supported)": "WfeIvkcDtBk",
  "ring plank": "BcaaobXxRbM", "ring pike": "VIIMCgGXpaI", "ring plank hold": "md97ny1ZJ94",
  "ring support hold": "6IWGetY9qLw", "ring l-sit": "NUWs9n-U3SM", "ring l-sit (tucked)": "NeJDHqCt-Iw",
  "push-up": "zF0jbubK_jU", "pike push-up": "XckEEwa1BPI",
  "hollow body hold": "01iEknlpnVY", "hollow hold (tucked)": "01iEknlpnVY", "dead bug": "ZSYRZKYOf28", "plank": "HaH4JvdBCfE", "side plank": "KCOOVUh0enU",
  "hanging knee raise": "dDd2gMmbWJU", "hanging leg raise": "ByPKcOzBH1g",
  "chin-up": "mRy9m2Q9_1I", "scapular pull-up": "Bv6N_ddOFSA", "dead hang": "OT-wTpxP9uo", "muscle-up": "kBYUaWb9h-E",
  "bodyweight squat": "ZLJBfYF_oO0", "reverse lunge": "-HjB2x75haE", "bulgarian split squat": "_BfI_7IESm4", "pistol squat": "nGKFTLLRdGU",
  "glute bridge": "KI6fjDqGZh4", "single-leg glute bridge": "mB8apVKUWr8", "single-leg rdl": "5e9Bt1wKBHY",
  "frog stand (crow pose)": "99tU2BLRVgo", "tuck front lever": "EkdHh8DYlQ0", "wall handstand hold": "sdnSvETgPbU",
  "goblet squat": "3O77G_yiFUw", "kettlebell goblet squat": "bOSuODsyd6g", "kettlebell swing": "l4pTZYs2h-w", "one-hand kettlebell swing": "l4pTZYs2h-w",
  "kettlebell floor press": "eZYyC4IyJgc", "kettlebell halo": "z8f3M4xImto", "kettlebell single-leg romanian deadlift": "iRg5hGqs45s",
  "turkish get-up": "MA15oiX4XhE", "kettlebell snatch": "FXq3iLcb5P0", "kettlebell windmill": "2sD7p45DMhw",
  "kettlebell clean to rack": "6AIlgwod8cY", "kettlebell bent-over row": "BxASedqrj70", "kettlebell deadlift": "-N4NjwW7bGA",
  "kettlebell half-kneeling press": "Qf_czCGqu-8", "kettlebell dead high pull": "acHLSe2rsKw", "ring archer push-up": "xtnjc4WuuLI",
  "ring biceps curl": "HObU9DN4TQg", "ring biceps curl (feet elevated)": "HObU9DN4TQg", "ring triceps extension": "wACo_KKsfkI",
  "ring face pull": "2QKOZQehkcM", "ring ab rollout": "or7xH0BirKw", "skin the cat": "eAHkE3BfcAg",
  "german hang": "5KaDOUeMY98", "assisted german hang": "5KaDOUeMY98", "toes to rings": "yAHl-4aBr0I",
  "diamond push-up": "8qo13azGWIY", "knee push-up": "gpT42UP9YKU", "incline push-up": "y8I66lWtNB8",
  "incline push-up (high)": "y8I66lWtNB8", "decline push-up": "s0Ol3y_uA4I", "archer push-up": "rvHTofenk-Y",
  "bird dog": "LaLKNS7mxrk", "cat-cow": "LIVJZZyZ2qM", "lateral lunge": "jR4DigqJ3d0",
  "cossack squat": "Zi_x6s6YXHo", "v-up": "DfVArP2V6kg", "hollow rock": "gas_AFCRPxY",
  "burpee": "fZx6nxKMq4E", "bear crawl": "-9L3rTrYo4Q", "mountain climbers": "gW-q50V6Z_0",
  "nordic curl": "65UNd6ienHw", "dragon flag": "Q8OjRwJWPt8", "shrimp squat": "JNTnmMsnXNg",
  "wall sit": "JQ2JBphtUk8", "negative pull-up": "-M2M_tTOB_4", "ring archer pull-up": "qX8xmmmG4Q4",
  "wall push-up": "b01muAD0_NI", "pseudo planche push-up": "tCTdAf0iz_o", "one-arm push-up (assisted)": "j8XtNlo1VXw",
  "decline pike push-up": "B9DanCo-tnU", "wall walk-up practice": "4HcZRfeUcTw", "wall handstand hold (facing away)": "BlDo4CGKyCw",
  "freestanding handstand kick-ups": "TBaqt6hGCpY", "freestanding handstand hold": "nDY1jlI8k6U", "wall handstand push-up negative": "-vGiQQ1Tyqc",
  "wall handstand push-up": "h5m_DahOz7E", "dumbbell floor press": "Cl2qZCjwvso", "dumbbell overhead press": "ybRnTZJOdn4",
  "active hang": "TU0gd5eY4Jc", "band-assisted pull-up": "skcvzdCCpSo", "typewriter pull-up": "mDouY-BcgXU",
  "one-arm pull-up (band assisted)": "XJfl85VGohg", "band pull-apart": "smSSXITNpCI", "single-arm dumbbell row": "yMtKjtfK1PM",
  "renegade row": "kBm4doT5gSs", "weighted pull-up": "2m58VKBEQuo", "towel pull-apart": "BTK91EgOF5A",
  "prone t raise": "IfhnuPPuG_4", "prone y raise": "DQFTp5n0uh0", "superman pulldown": "SBBI7Z1TTuM",
  "reverse snow angel": "qTaGqpAmewg", "doorframe row": "KH1qPoZ4Klw", "single-arm backpack row": "bUil3qo9a9w",
  "towel door row": "gfbPulQmzT0", "table row": "7mNiAdNdcZs", "staggered-hands push-up": "Qq3iyzd9bKo",
  "hindu push-up": "YEo-CEjdEro", "sit-to-stand (chair)": "5eFJfMRaqsc", "step-up (low)": "Rw2G90nhgSg",
  "skater squat": "r8qdPURpsec", "hip hinge drill": "GNd0ic2b_iI", "prone leg raise": "vlPBtku8Sm8",
  "donkey kick": "pzcuhP0pKLE", "glute bridge march": "UEwJjVb_CD4", "towel hamstring curl": "IxWsh7KWEdA",
  "single-leg towel hamstring curl": "hV28TIwfjWs", "plank to pike": "mFKLFwLAlco", "side plank leg raise": "edTXNT-etYc",
  "long-lever plank": "ps4GjL_lKY0", "split squat": "hCRq06bYjdE", "ring-assisted pistol squat": "UOXwa4k-oaQ",
  "box pistol squat": "kc4YfSHjbYE", "jump squat": "lRKvpMSnYpo", "dumbbell lunge": "K5NhC44yuR8",
  "dumbbell step-up": "OxWZ-G-RdCM", "weighted pistol squat": "7rRXwdPs8Sk", "bodyweight hip thrust": "5eBDUIZ3Cio",
  "bodyweight good morning": "1TyvNj-nE2Q", "banded nordic curl": "8NAkZUODgsU", "dumbbell rdl": "JNUfJqmuti0",
  "dumbbell deadlift": "NGmIqJnoGHQ", "dumbbell swing": "uB-fq0HqGK0", "plank shoulder taps": "NV55raYCP0E",
  "one-leg l-sit": "3Yl_VTawZwM", "advanced tuck front lever": "sSt3chdjA3o", "single-leg front lever": "ac1P4PYJoWQ",
  "straddle front lever": "yUc5Lxe80c8", "full front lever": "7jGhQ2N7UeM", "weighted sit-up": "urWzvOMaeVE",
  "pallof press": "ShexJp4XmlQ", "bench dip": "n6F4t5PHEmM", "planche lean": "nTtrCcEjs8E",
  "tuck planche": "FRRGOpzui2g", "advanced tuck planche": "M65xGWsyPNY", "straddle planche": "jUWbYDcujBU",
  "full planche": "wlKJKjjjBs0", "archer row": "Ws9_paHK0so", "muscle-up negative": "vIGjrKlxs0U",
  "tuck back lever": "SZV1-ts76CM", "straddle back lever": "a7V2P1_ahfI", "full back lever": "ePStMMI5Ye4",
  "calf raise": "z5sDBgOU2Ng", "single-leg calf raise": "Ux47hU-ePXs", "supine heel taps": "pt4MJ5XPd4s",
  "plank reach-out": "sZOD1i-bpt0", "superman": "jBd6hklZwTo", "reverse plank": "2IvtoSnZa1Y",
  "copenhagen plank": "gsWpUFyVRyM", "windshield wipers": "Aa_63nr9dzc", "elbow lever": "GivsDj9Kdo8",
  "plyo push-up": "GR0ZL7f7u18", "clapping push-up": "IzXKJjpkvAY", "one-arm push-up": "7mD64neBas4",
  "handstand walk": "65bAfT9kUOg", "one-arm pull-up negative": "f4vjEWrv7Is", "one-arm pull-up": "vdjWgw98EeI",
  "broad jump": "CYlh2Y8IZm8", "jumping lunge": "dBRA6z01cnw", "inchworm": "H_YsTBL4Q-Q",
  "stand-to-stand bridge": "Pd0BU1ia_Hs", "arm circles": "RN40wyH6x9o", "shoulder dislocates": "NYVyypUABj0",
  "wall slides": "HNe-bXL5OkA", "scapular wall push-up": "8G9F4OZD19U", "doorway chest stretch": "YAtrTy1C2Fs",
  "thread the needle": "peTVrC5YXtg", "wrist circles": "IJvS9bYl_cs", "wrist flexor/extensor stretch": "rQlDHgTUbO0",
  "child's pose reach": "gsCflTpMDA8", "90/90 hip stretch": "t4Zz6-aG8Iw", "world's greatest stretch": "1oYRAjOG53I",
  "kneeling hip flexor stretch": "KT0HlPGCl6k", "ankle circles": "SG3aVv8bXd0", "wall ankle mobilization": "qaaU4EZpmE8",
  "deep squat hold": "0wzrgyAurT8", "pigeon pose": "Clco9PmIKhI", "standing hamstring stretch": "LVY692zJK0A",
  "neck circles": "j8Bm_Yyh1ug", "chin tucks": "PArDszfLTcg", "neck lateral stretch": "cu1d-DH4s2U",
  "prone y-t-w raise": "R6hm0NI_e58", "band external rotation": "KRmT2td4uQA", "wall angels": "kgiXvZ36_oI",
  "standing quad stretch": "kVWm8LubQy0", "wall calf stretch": "Na6Ns44AqgE", "figure-4 glute stretch": "2VE_NLcNMvQ",
  "butterfly stretch": "amblBIOKniA", "side lunge stretch": "nV3RsHokRqw", "thoracic extension over a chair": "4ZqOMX-18O0",
  "jumping jacks": "aknTmegKiIg", "high knees": "vhRc9loiUO8", "leg swings (front-to-back)": "0XvKtEZ4i38",
  "leg swings (side-to-side)": "U3Px6O-4M1E", "calf raises (dynamic)": "Wh8EXjjr6JU", "scorpion stretch": "fRwyki2yMI8",
  "seated spinal twist": "0hs1JY29Ggk", "band overhead stretch": "GdNST7plfpY", "side-lying open book": "fs8jrSgfcZo",
  "scapular shrugs and presses down": "jPsqaBMBfL0", "scapular push-up": "N6jNuXZJn9s", "cross-body shoulder stretch": "pD236y4-YRc",
  "levator scapulae stretch": "U9tijfMcfP8", "archer squat": "OHty2T5wY4Y", "hover lunge": "pxsZzN8LCyQ",
  "l-sit pull-up": "QHVbofO5SN8", "parallette push-up": "zl0YHnh7H3c", "parallette dip": "p3xV1hRwrWI",
  "parallette handstand hold": "Qoyxwu0i5Og", "parallette support hold": "hOn3BdiP-qo", "parallette l-sit (tucked)": "VJy6E4DPu8Q",
  "parallette l-sit": "SSObIetKzoE", "ab wheel rollout (kneeling)": "sXVwo9mek_k", "ab wheel rollout (standing)": "2zVNyi5Uk44",
  "kettlebell rack reverse lunge": "P7xJnKQ7WAU", "kettlebell two-handed row": "vjM-TVScoao", "kettlebell suitcase carry": "iq5D5SU2Oq4",
  "waiter carry": "wrxIk5pscUs", "kettlebell overhead reverse lunge": "GKxyeervxmY", "kettlebell figure-8": "mxDvhrMxuus",
  "kettlebell dead snatch": "oBlABIkucxw", "kettlebell racked squat": "doJ5fxfg0II", "kettlebell complex": "Z7c94LN216A",
  "kettlebell curl": "OfgQrQCLJsk", "kettlebell overhead triceps extension": "Q09iNPS4LSc", "ring reverse fly": "ix2Fy4XxYUY",
  "lean-away lateral raise": "u4BNqmk2TXU", "kettlebell hammer curl": "AM8FaFKEbBo", "kettlebell floor skull-crusher": "DadrKMWXEZg",
  "kettlebell pullover": "C9WHRsKJQ9k", "kettlebell goblet carry": "BE_R2xKTkug", "kettlebell push press": "cK4fCJY2yvM",
  "wheel bridge": "tSvmWU-0Zo0", "full bridge": "tSvmWU-0Zo0", "wall bridge": "_o5qdGJYXAs",
  "standing twist": "QQMri8bsjy8", "bodyweight complex": "ijLQEDhUTpg", "box squat (high box)": "IOP7RY8fQLE",
  "explosive high pull-up": "f69g4QA0aUo", "ring typewriter push-up": "UGQ_1e37j0E", "wall push-up (feet back)": "b01muAD0_NI",
  "pike push-up (hands elevated)": "XckEEwa1BPI", "push-up (3-second lower)": "zF0jbubK_jU", "step-up (high step)": "Rw2G90nhgSg",
  "ring close-grip push-up": "dSRY2IHqOsI", "ring pullover": "kBYUaWb9h-E", "advanced tuck l-sit": "NeJDHqCt-Iw",
  "assisted tuck front lever": "EkdHh8DYlQ0", "l-sit archer pull-up": "qX8xmmmG4Q4", "parallette pseudo planche push-up": "tCTdAf0iz_o",
  "bird-dog": "ZdAHe9_HeEw", "child's pose": "_ZX_zTOBgp8", "knees-to-chest hold": "nzBIEtLAUSQ",
  "band pull-aparts": "smSSXITNpCI", "floor scap push-ups": "LeMk15TN0No", "ring scap push-ups": "LeMk15TN0No",
  "slow wrist extension": "0-VJoF6Y4dU", "slow wrist curl": "O3a3K4y63mc", "forearm finger and wrist routine": "plhhkBFnB0M",
  "parallette plank shoulder taps": "NV55raYCP0E", "parallette l-sit compression": "SSObIetKzoE",
};
function openDemoPlayer(name) {
  const id = DEMO_IDS[String(name).trim().toLowerCase()];
  if (!id) return false;
  let el = document.getElementById("tfDemo");
  if (!el) {
    el = document.createElement("div"); el.id = "tfDemo"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    document.body.appendChild(el);
    el.addEventListener("click", (e) => { if (e.target === el || e.target.closest("[data-dclose]")) closeDemoPlayer(); });
  }
  const ext = "https://www.youtube.com/watch?v=" + encodeURIComponent(id);
  el.innerHTML = `<div class="sheet"><div class="grab"></div><div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&playsinline=1&modestbranding=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><a class="demo-ext" href="${ext}" target="_blank" rel="noopener">Not playing? Open on YouTube ↗</a><button type="button" class="close" data-dclose>Back to Train &amp; Fuel</button></div>`;
  requestAnimationFrame(() => el.classList.add("open"));
  return true;
}
function closeDemoPlayer() {
  const el = document.getElementById("tfDemo"); if (!el) return;
  el.classList.remove("open"); setTimeout(() => { if (!el.classList.contains("open")) el.innerHTML = ""; }, 250);
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-demo]"); if (!a) return;
  if (openDemoPlayer(a.getAttribute("data-demo"))) e.preventDefault();
}, true);
(function swipeDownClose() {
  let sheet = null, root = null, y0 = 0, dy = 0, closeFn = null;
  document.addEventListener("touchstart", (e) => {
    const s = e.target.closest("#tfExSheet .sheet, #tfDemo .sheet, #tfPSheet .tf-ppanel"); if (!s) return;
    if (s.scrollTop > 0 && !e.target.closest(".grab")) return;
    sheet = s; root = s.parentElement; y0 = e.touches[0].clientY; dy = 0;
    closeFn = root.id === "tfDemo" ? closeDemoPlayer : root.id === "tfPSheet" ? closeProgressSheet : closeExerciseSheet;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!sheet) return; dy = e.touches[0].clientY - y0;
    if (dy < 0) { dy = 0; } sheet.style.transition = "none"; sheet.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  document.addEventListener("touchend", () => {
    if (!sheet) return; const s = sheet; sheet = null;
    s.style.transition = ""; s.style.transform = "";
    if (dy > 90) closeFn();
  }, { passive: true });
})();

// Empty Today: "Choose a program" jumps to Plan.
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-goto-plan]")) return;
  const t = document.querySelector('nav.tabs .tab-btn[data-tab="programs"]'); if (t) t.click();
});

// Two-frame move photos: flip start/end every 0.8 s (script-driven so it still moves with Android's "remove animations" on).
setInterval(() => { if (document.hidden) return; document.querySelectorAll(".tf-exfig img.b").forEach(i => i.classList.toggle("on")); }, 800);

document.addEventListener("click", (e) => { if (e.target.closest("#coachWeekBudget")) { const f = document.querySelector('nav.tabs .tab-btn[data-tab="food"]'); if (f) f.click(); } });
document.addEventListener("click", (e) => { const t = e.target.closest("#ckToggle"); if (!t) return; const d = document.getElementById("dailyCheckinDetails"); const o = d.classList.toggle("ckopen"); t.querySelector(".ch").innerHTML = o ? "&#9652;" : "&#9662;"; });
// Today headline + grid taps
document.addEventListener("click", (e) => {
  const b = e.target.closest("#tab-today [data-gt]"); if (!b) return;
  const a = b.dataset.gt;
  if (a === "walk") { if (window.tfWalking) { const w = document.getElementById("tfWalk"); if (w) w.scrollIntoView({ block: "center", behavior: "smooth" }); } else { const c = document.getElementById("logWalkChip"); if (c) c.click(); } }
  else if (a === "steps") { const card = document.getElementById("tfWalkCard"); if (card) { card.classList.toggle("stepsopen"); const i = document.getElementById("dailyStepsIn"); if (card.classList.contains("stepsopen") && i) { i.focus(); card.scrollIntoView({ block: "center", behavior: "smooth" }); } } }
  else if (a === "back") { try { openBackSheet(); } catch (err) {} }
  else if (a === "weight") { const c = document.querySelector('nav.tabs .tab-btn[data-tab="coach"]'); if (c) c.click(); }
  else if (a === "food") { const f = document.querySelector('nav.tabs .tab-btn[data-tab="food"]'); if (f) f.click(); }
  else if (a === "plan") { const f = document.querySelector('nav.tabs .tab-btn[data-tab="programs"]'); if (f) f.click(); }
  else if (a === "weigh-save") {
    const v = document.getElementById("tfHeadWeight"), w = document.getElementById("weightInput"), l = document.getElementById("logWeightBtn");
    if (!v || !w || !l) return;
    w.value = v.value.trim(); l.click();
    setTimeout(() => { try { renderTodayTop(); } catch (err) {} }, 900);
  }
});

// Today: one tap opens the moves, warm-up, cool-down and the small actions (Regenerate, Arms, Rest instead, Minimum day).
document.addEventListener("click", (e) => {
  const b = e.target.closest("#tfPvBtn"); if (!b) return;
  const col = document.querySelector("#tab-today .tf-today-col"); if (!col) return;
  const on = col.classList.toggle("pv");
  b.setAttribute("aria-expanded", on ? "true" : "false");
  b.querySelector("b").innerHTML = on ? "&#9652;" : "&#9662;";
});

// Coach weigh-in: the keyboard's Done/Go key saves the weight (the Save button sits under the keyboard on a phone).
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !e.target || e.target.id !== "weightInput") return;
  e.preventDefault();
  const l = document.getElementById("logWeightBtn");
  if (l && e.target.value.trim() !== "") { l.click(); e.target.blur(); }
});

// Plan tab: the Posture 20 row opens the full list as a preview (look only).
document.addEventListener("click", (e) => {
  const s = e.target.closest("#tfPosturePrev > summary"); if (!s) return;
  e.preventDefault();
  try { openBackSheet(true); } catch (err) {}
});
