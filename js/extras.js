// ---- Personal bests, progress photos (on this device), and the daily reminder ----

// Best single set (reps, or seconds for holds) ever logged for a move.
function exBestEver(name) {
  let b = 0;
  (state.logs || []).forEach(l => {
    if (l.exercise !== name || !Array.isArray(l.actuals)) return;
    l.actuals.forEach(v => { const n = parseInt(v, 10) || 0; if (n > b) b = n; });
  });
  return b;
}
function bestUnit(name) { try { return isHoldExercise(name) ? " s" : ""; } catch (e) { return ""; } }
// Call BEFORE the new logs are pushed. Adds a celebration for every move whose best set just went up.
function checkPersonalBests(results) {
  let n = 0;
  (results || []).forEach(r => {
    if (!r || !r.exercise || !Array.isArray(r.actuals) || !r.actuals.length) return;
    const name = r.exercise.name, prior = exBestEver(name);
    const now = Math.max(...r.actuals.map(v => parseInt(v, 10) || 0));
    if (prior > 0 && now > prior) {
      pushCelebration(`New best: ${name} ${now}${bestUnit(name)} (was ${prior}${bestUnit(name)})`);
      n++;
    }
  });
  return n;
}
function moveBestHtml(name) {
  const b = exBestEver(name);
  return b > 0 ? `<div class="lab">Your best</div><p style="margin:2px 0 0;"><b>${b}${bestUnit(name)}</b> in a single set</p>` : "";
}

// ---- Progress photos: stored in this browser (IndexedDB), never uploaded ----
const TF_PH = { db: null, urls: [] };
function phDb() {
  if (TF_PH.db) return Promise.resolve(TF_PH.db);
  return new Promise((res, rej) => {
    try {
      const rq = indexedDB.open("tf_photos", 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore("p", { keyPath: "id" }); };
      rq.onsuccess = () => { TF_PH.db = rq.result; res(rq.result); };
      rq.onerror = () => rej(rq.error);
    } catch (e) { rej(e); }
  });
}
async function phAll() {
  const db = await phDb();
  return new Promise((res, rej) => { const rq = db.transaction("p").objectStore("p").getAll(); rq.onsuccess = () => res((rq.result || []).sort((a, b) => b.ts - a.ts)); rq.onerror = () => rej(rq.error); });
}
async function phPut(rec) { const db = await phDb(); return new Promise((res, rej) => { const tx = db.transaction("p", "readwrite"); tx.objectStore("p").put(rec); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function phDel(id) { const db = await phDb(); return new Promise((res, rej) => { const tx = db.transaction("p", "readwrite"); tx.objectStore("p").delete(id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
function phShrink(file, max = 900) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      c.toBlob(b => b ? res(b) : rej(new Error("encode")), "image/jpeg", 0.78);
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("load")); };
    img.src = u;
  });
}
let phAngle = "Front";
let phStatusText = "";
async function renderPhotos() {
  const box = document.getElementById("photosBody"); if (!box) return;
  TF_PH.urls.forEach(u => URL.revokeObjectURL(u)); TF_PH.urls = [];
  let list = [];
  try { list = await phAll(); } catch (e) { box.innerHTML = '<div class="meta">Photos aren\'t available in this browser.</div>'; return; }
  const url = r => { const u = URL.createObjectURL(r.blob); TF_PH.urls.push(u); return u; };
  const chips = ["Front", "Side", "Back"].map(a => `<div class="chip${a === phAngle ? " active" : ""}" data-ph-angle="${a}">${a}</div>`).join("");
  const grid = list.length ? `<div class="tf-phgrid">${list.map(r => `<button type="button" class="tf-phitem" data-ph-open="${r.id}"><img src="${url(r)}" alt="${r.angle} photo"><span>${new Date(r.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${r.angle}</span></button>`).join("")}</div>` : '<div class="meta mt8">No photos yet. Take one every 2 to 4 weeks, same light and spot.</div>';
  const same = list.filter(r => r.angle === phAngle);
  const cmp = same.length >= 2 ? `<button type="button" class="secondary w100 mt8" data-ph-compare>Compare first and latest (${phAngle.toLowerCase()})</button>` : "";
  box.innerHTML = `<div class="row" id="phAngleRow" style="gap:8px; flex-wrap:wrap;">${chips}</div>
    <label class="primary w100 mt8 tf-phadd" style="display:flex; align-items:center; justify-content:center;">Add ${phAngle.toLowerCase()} photo<input type="file" accept="image/*" id="phFile" hidden></label>
    ${cmp}${grid}<div class="meta mt8" id="phStatus">${phStatusText || "Checking backup..."}</div>`;
}
function phOverlay(html) {
  let o = document.getElementById("tfPhView");
  if (!o) { o = document.createElement("div"); o.id = "tfPhView"; document.body.appendChild(o); o.addEventListener("click", ev => { if (ev.target === o || ev.target.closest("[data-ph-close]")) o.classList.add("hidden"); }); }
  o.innerHTML = html; o.classList.remove("hidden"); return o;
}
document.addEventListener("click", async (e) => {
  const ang = e.target.closest("[data-ph-angle]");
  if (ang) { phAngle = ang.dataset.phAngle; renderPhotos(); return; }
  const op = e.target.closest("[data-ph-open]");
  if (op) {
    const list = await phAll(), r = list.find(x => x.id === op.dataset.phOpen); if (!r) return;
    const u = URL.createObjectURL(r.blob);
    const o = phOverlay(`<div class="tf-phbox"><img src="${u}" alt=""><div class="meta">${new Date(r.ts).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} · ${r.angle}</div><button type="button" class="secondary w100 mt8" data-ph-close>Close</button><button type="button" class="danger-link" data-ph-del="${r.id}">Delete this photo</button></div>`);
    return;
  }
  const del = e.target.closest("[data-ph-del]");
  if (del) { if (confirm("Delete this photo everywhere? This can't be undone.")) {
      const id = del.dataset.phDel;
      await phDel(id);
      state.photos = (state.photos || []).filter(x => x.id !== id);
      try { await persistNow(); } catch (er) {}
      try { await apiFetch("/api/photos/" + id, { method: "DELETE" }); } catch (er) {}
      const ov = document.getElementById("tfPhView"); if (ov) ov.classList.add("hidden"); renderPhotos();
    } return; }
  if (e.target.closest("[data-ph-compare]")) {
    const same = (await phAll()).filter(r => r.angle === phAngle); if (same.length < 2) return;
    const a = same[same.length - 1], b = same[0];
    const f = r => `<figure><img src="${URL.createObjectURL(r.blob)}" alt=""><figcaption>${new Date(r.ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</figcaption></figure>`;
    phOverlay(`<div class="tf-phbox wide"><div class="tf-phcmp">${f(a)}${f(b)}</div><button type="button" class="secondary w100 mt8" data-ph-close>Close</button></div>`);
  }
});
document.addEventListener("change", async (e) => {
  if (e.target && e.target.id === "phFile") {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try {
      const blob = await phShrink(f);
      const id = (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));
      const rec = { id, ts: Date.now(), angle: phAngle, blob, cloud: false };
      await phPut(rec);
      state.photos = (state.photos || []).concat([{ id, ts: rec.ts, angle: rec.angle }]);
      try { await persistNow(); } catch (er) {}
      showToast("Photo saved");
      syncPhotos();
    } catch (err) { showToast("Couldn't save that photo"); }
    renderPhotos();
  }
});

// ---- Photo backup: each photo is copied to your cloud database; the index (ids only) lives in the app state ----
function phToB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); }); }
function phB64ToBlob(b64, mime) { const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: mime || "image/jpeg" }); }
let phSyncing = false;
async function syncPhotos() {
  if (phSyncing || typeof WORKER_URL === "undefined" || !WORKER_URL) return;
  phSyncing = true;
  let status = "";
  try {
    let local = await phAll();
    const index = state.photos || [], idx = new Set(index.map(x => x.id)), have = new Set(local.map(x => x.id));
    // 1) photos taken here that are not in the index yet
    let added = false;
    for (const r of local) if (!idx.has(r.id) && !r.cloud) { state.photos = (state.photos || []).concat([{ id: r.id, ts: r.ts, angle: r.angle }]); added = true; }
    if (added) { try { await persistNow(); } catch (e) {} }
    // 2) upload what the cloud doesn't have yet
    let waiting = 0, off = false;
    for (const r of local.filter(x => !x.cloud)) {
      try {
        await apiFetch("/api/photos/" + r.id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ts: r.ts, angle: r.angle, data: await phToB64(r.blob) }) });
        r.cloud = true; await phPut(r);
      } catch (e) { waiting++; if (/request failed: 403/.test(String(e.message))) off = true; }
    }
    // 3) restore photos listed in the index but missing here (new device or cleared history)
    let restored = 0;
    for (const x of (state.photos || [])) {
      if (have.has(x.id)) continue;
      try {
        const d = await apiFetch("/api/photos/" + x.id, { method: "GET" });
        await phPut({ id: x.id, ts: d.ts || x.ts, angle: d.angle || x.angle, blob: phB64ToBlob(d.data, d.mime), cloud: true }); restored++;
      } catch (e) {}
    }
    // 4) photos deleted on another device
    const idx2 = new Set((state.photos || []).map(x => x.id));
    for (const r of local) if (r.cloud && !idx2.has(r.id)) { await phDel(r.id); }
    status = off ? "Backup is waiting: the app is not locked to this device yet. Photos are on this device only for now."
      : waiting ? waiting + " photo" + (waiting > 1 ? "s" : "") + " waiting to back up. They'll upload when you're online."
      : "Backed up to your cloud database. Clearing browser history won't delete them.";
    if (restored) status += " Restored " + restored + ".";
  } catch (e) { status = "Backup couldn't run right now. Photos are safe on this device."; }
  phSyncing = false;
  phStatusText = status;
  const el = document.getElementById("phStatus"); if (el) el.textContent = status;
  if (/Restored/.test(status)) renderPhotos();
}
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
window.addEventListener("online", () => syncPhotos());
setTimeout(() => syncPhotos(), 4000);

// ---- Daily reminder: a nudge when today's workout is still waiting ----
function reminderCfg() { const r = (state.settings && state.settings.reminder) || {}; return { on: !!r.on, time: r.time || "18:00" }; }
function renderReminderSettings() {
  const c = reminderCfg(), on = document.getElementById("reminderToggle"), t = document.getElementById("reminderTime");
  if (on) on.checked = c.on; if (t) t.value = c.time;
  const hint = document.getElementById("reminderHint");
  if (hint) hint.textContent = c.on
    ? ("Notification" in window && Notification.permission === "granted" ? "On. You'll get a nudge when the app is open or in the background." : "On. Allow notifications to get a buzz; otherwise you'll see a reminder card when you open the app.")
    : "Off.";
}
function reminderDue() {
  const c = reminderCfg(); if (!c.on) return false;
  const now = new Date(), [h, m] = c.time.split(":").map(x => parseInt(x, 10) || 0);
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return false;
  if (typeof hasLoggedWorkoutToday === "function" && hasLoggedWorkoutToday()) return false;
  const pw = state.pendingWorkout; if (!pw || pw.completed) return false;
  try { if (localStorage.getItem("tf_nudge_day") === localDateStr()) return false; } catch (e) {}
  return true;
}
function checkReminder() {
  try {
    const el = document.getElementById("tfNudge"); if (!el) return;
    if (!reminderDue()) { return; }
    el.innerHTML = `<b>Today's workout is still waiting.</b> <button type="button" class="tf-linkbtn" data-nudge-go>Start</button> <button type="button" class="tf-linkbtn" data-nudge-x>Not today</button>`;
    el.classList.remove("hidden");
    try { localStorage.setItem("tf_nudge_day", localDateStr()); } catch (e) {}
    if ("Notification" in window && Notification.permission === "granted" && navigator.serviceWorker) {
      navigator.serviceWorker.ready.then(reg => reg.showNotification("Train & Fuel", { body: "Today's workout is still waiting.", icon: "icons/icon-192.png", tag: "tf-daily" })).catch(() => {});
    }
  } catch (e) {}
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-nudge-x]")) document.getElementById("tfNudge").classList.add("hidden");
  if (e.target.closest("[data-nudge-go]")) { document.getElementById("tfNudge").classList.add("hidden"); const b = document.getElementById("startSessionBtn"); if (b && !b.disabled) b.click(); }
});
document.addEventListener("change", async (e) => {
  if (!e.target) return;
  if (e.target.id === "reminderToggle" || e.target.id === "reminderTime") {
    state.settings.reminder = { on: document.getElementById("reminderToggle").checked, time: document.getElementById("reminderTime").value || "18:00" };
    if (state.settings.reminder.on && "Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch (er) {} }
    try { localStorage.removeItem("tf_nudge_day"); } catch (er) {}
    await persistNow(); renderReminderSettings(); checkReminder();
  }
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkReminder(); });
setInterval(checkReminder, 60000);

// ---- Alcohol-free day counter (Today) ----
// state.sober = { start: "YYYY-MM-DD" (first alcohol-free day), best: longest run in days, slips: ["YYYY-MM-DD", ...] }
const SOBER_DEFAULT_START = "2026-12-14";
const SOBER_MILESTONES = [3, 7, 14, 21, 30, 45, 60, 90, 120, 150, 180];
const SOBER_LINES = [
  "Today is one more clear-headed day. That is the whole job.",
  "Every alcohol-free day makes tomorrow's workout better.",
  "You are not giving something up. You are buying back your mornings.",
  "Sleep, recovery and strength all move in your favor today.",
  "Keep it simple: train, eat well, drink water, go to bed on time.",
  "A craving is a wave. It rises, peaks and passes. Ride it out.",
  "You decided this on a clear day. Trust that person.",
  "Strong people protect their goals. That is what you are doing.",
  "Your program is waiting and your body is on your side.",
  "Boring days build big results. Stack another one.",
  "If tonight feels hard, text a friend or go for a walk first.",
  "Nobody ever regretted waking up sharp.",
  "Progress is quiet. Today's quiet day counts.",
  "You are proving something to yourself, one day at a time.",
  "Plan the evening so it feels good without a drink in it.",
  "Rings, walks, good food. That is a full, strong day.",
  "Every rep is easier to earn when you slept well.",
  "You have already done harder things than today.",
  "Social night? Have your answer ready: \"I'm good, thanks.\"",
  "The goal is not perfect. The goal is back on track fast.",
  "Future you is already grateful for today.",
  "Clear head, steady energy, strong lifts. Keep going.",
  "Treat yourself with something that helps, not something that costs you.",
  "Discipline now is freedom later.",
  "You are building a life you do not need a break from."
];
const SOBER_MILE_LINES = {
  3: "Three days in. The hardest part of any start is the first few. You are past it.",
  7: "One full week. Your sleep and your training will start to show it.",
  14: "Two weeks alcohol-free. This is a habit now, not an experiment.",
  21: "Three weeks. You are well on your way.",
  30: "30 days. A full month of clear mornings. That is a real achievement.",
  45: "45 days. Look at how much you have built.",
  60: "Two months. Your routine is carrying you now.",
  90: "90 days. You can be proud of this. You earned every one of them.",
  120: "120 days. Four months of showing up for yourself.",
  150: "150 days. You are almost at the finish of your goal.",
  180: "180 days. Six months. You did exactly what you said you would."
};
function soberState() {
  if (!state.sober || !/^\d{4}-\d{2}-\d{2}$/.test(state.sober.start || "")) return { start: SOBER_DEFAULT_START, best: state.sober && state.sober.best || 0, slips: state.sober && state.sober.slips || [] };
  return state.sober;
}
function soberDays(s) {
  const a = new Date(s.start + "T12:00:00"), b = new Date(localDateStr() + "T12:00:00");
  return Math.max(1, Math.round((b - a) / 864e5) + 1);
}
function soberCardHtml() {
  try {
    const s = soberState();
    const toStart = Math.round((new Date(s.start + "T12:00:00") - new Date(localDateStr() + "T12:00:00")) / 864e5);
    const best = s.best || 0;
    if (toStart > 0) {
      const when = new Date(s.start + "T12:00:00").toLocaleDateString("en-US", { weekday: "long" });
      return `<div class="tf-sober c" data-sober="toggle"><div class="r"><span class="k">ALCOHOL-FREE</span><b>Starts ${toStart === 1 ? "tomorrow" : "in " + toStart + " days"}</b><button type="button" class="tf-sober-go" data-sober="today">Start today</button></div>
      <div class="msg">${escapeHtml(when + ". Plan it now: clear the house, tell one person.")}</div>
      <div class="act"><button type="button" data-sober="edit">Edit start</button></div></div>`;
    }
    const n = soberDays(s);
    const next = SOBER_MILESTONES.find(m => m > n);
    const prev = [0].concat(SOBER_MILESTONES.filter(m => m <= n)).pop();
    const frac = next ? (n - prev) / (next - prev) : 1;
    const dayKey = Number(localDateStr().replace(/-/g, ""));
    const line = SOBER_MILE_LINES[n] || SOBER_LINES[(dayKey + n) % SOBER_LINES.length];
    const bestN = Math.max(best, n);
    return `<div class="tf-sober c" data-sober="toggle"><div class="r"><span class="k">ALCOHOL-FREE</span><b>Day ${n}</b><span class="n">${next ? (next - n) + (next - n === 1 ? " day to " : " days to ") + next : "Goal reached"}</span></div>
      <div class="bar"><i style="width:${Math.max(4, Math.round(frac * 100))}%"></i></div>
      <div class="msg">${escapeHtml(line)}</div>
      <button type="button" class="tf-urge-go" data-sober="urge">I want a drink</button>
      <div class="act"><span class="bst">Best ${bestN} ${bestN === 1 ? "day" : "days"}</span><button type="button" data-sober="edit">Edit start</button><button type="button" data-sober="slip">I slipped</button></div></div>`;
  } catch (e) { return ""; }
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-sober]"); if (!b) return;
  if (b.dataset.sober === "urge") { e.stopPropagation(); openUrgeToolkit(); return; }
  if (b.dataset.sober === "toggle") { b.classList.toggle("open"); return; }
  const s = JSON.parse(JSON.stringify(soberState())); const n = soberDays(s);
  if (b.dataset.sober === "today") {
    s.start = localDateStr();
  } else if (b.dataset.sober === "slip") {
    if (!confirm(`Reset the count? You keep your best of ${Math.max(s.best || 0, n)} days. One night does not erase the work. Day 1 starts today.`)) return;
    s.best = Math.max(s.best || 0, n); s.slips = (s.slips || []).concat(localDateStr()); s.start = localDateStr();
  } else {
    const v = prompt("First alcohol-free day (YYYY-MM-DD):", s.start); if (!v) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.trim()) || isNaN(new Date(v.trim() + "T12:00:00"))) { alert("Use the format 2026-12-11."); return; }
    s.start = v.trim();
  }
  state.sober = s;
  try { await persistNow(); } catch (err) {}
  try { renderTodayTop(); } catch (err) {}
});


// ---- Urge toolkit: 10-minute timer, 3 prompts, urge log, optional money saved, weekly check-in (all private, stored in state.sober) ----
const URGE_SECONDS = 600;
const URGE_PROMPTS = ["Drink a full glass of water", "Walk outside for 5 minutes", "Text one person"];
let tfUrgeTimer = null, tfUrgeEnd = 0;
function urgeWeek() {
  const s = soberState(), cut = Date.now() - 7 * 864e5;
  const u = (s.urges || []).filter(x => new Date(x.t).getTime() >= cut);
  const rode = u.filter(x => x.o === "rode").length;
  const n = soberDays(s), wk = Number(s.weekly) || 0;
  const saved = wk ? Math.round(wk * Math.min(n, 7) / 7) : 0;
  return `${u.length} ${u.length === 1 ? "urge" : "urges"} · ${rode} rode out` + (wk ? ` · $${saved} saved` : "");
}
function urgeSave(mut) {
  const s = JSON.parse(JSON.stringify(soberState())); mut(s); state.sober = s;
  Promise.resolve().then(() => persistNow()).catch(() => {});
}
function closeUrgeToolkit() {
  clearInterval(tfUrgeTimer); tfUrgeTimer = null;
  const o = document.getElementById("tfUrge"); if (o) o.remove();
  try { renderTodayTop(); } catch (e) {}
}
function openUrgeToolkit() {
  if (document.getElementById("tfUrge")) return;
  if (!tfUrgeEnd || tfUrgeEnd < Date.now()) tfUrgeEnd = Date.now() + URGE_SECONDS * 1000;
  const o = document.createElement("div"); o.id = "tfUrge"; o.setAttribute("role", "dialog"); o.setAttribute("aria-label", "Urge toolkit");
  o.innerHTML = `<div class="u-head"><h2>Alcohol-free</h2><button type="button" class="u-x" data-urge="close" aria-label="Close">&times;</button></div>
    <div class="u-card"><div class="u-k">RIDING IT OUT</div><div class="u-t" id="tfUrgeT">10:00</div><div class="u-s">Urges peak and pass. Stay with this for 10 minutes.</div><div class="u-bar"><i id="tfUrgeBar"></i></div></div>
    <div class="u-card u-list">${URGE_PROMPTS.map((t, i) => `<label><span>${i + 1}. ${escapeHtml(t)}</span><input type="checkbox" aria-label="${escapeHtml(t)}"></label>`).join("")}</div>
    <button type="button" class="u-go" data-urge="rode">I rode it out</button>
    <button type="button" class="u-alt" data-urge="slip">I slipped</button>
    <div class="u-card u-wk"><div class="u-k">THIS WEEK</div><div id="tfUrgeWk">${escapeHtml(urgeWeek())}</div>
      <div class="u-links"><button type="button" data-urge="spend">${Number(soberState().weekly) ? "Change weekly amount" : "Track money saved"}</button><button type="button" data-urge="checkin">Weekly check-in</button></div></div>`;
  document.body.appendChild(o);
  const tick = () => {
    const left = Math.max(0, Math.ceil((tfUrgeEnd - Date.now()) / 1000));
    const t = document.getElementById("tfUrgeT"); if (!t) return;
    t.textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
    document.getElementById("tfUrgeBar").style.width = Math.round((1 - left / URGE_SECONDS) * 100) + "%";
    if (!left) { t.textContent = "Done"; clearInterval(tfUrgeTimer); tfUrgeTimer = null; }
  };
  tick(); tfUrgeTimer = setInterval(tick, 1000);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-urge]"); if (!b) return;
  const k = b.dataset.urge, ref = () => { const w = document.getElementById("tfUrgeWk"); if (w) w.textContent = urgeWeek(); };
  if (k === "close") { closeUrgeToolkit(); return; }
  if (k === "rode") { urgeSave(s => { s.urges = (s.urges || []).concat({ t: new Date().toISOString(), o: "rode" }); }); tfUrgeEnd = 0; try { showToast("Urge ridden out. Well done."); } catch (x) {} closeUrgeToolkit(); return; }
  if (k === "slip") {
    const s0 = soberState(), n = soberDays(s0);
    if (!confirm(`Reset the count? You keep your best of ${Math.max(s0.best || 0, n)} days. One night does not erase the work. Day 1 starts today.`)) return;
    urgeSave(s => { s.urges = (s.urges || []).concat({ t: new Date().toISOString(), o: "slip" }); s.best = Math.max(s.best || 0, n); s.slips = (s.slips || []).concat(localDateStr()); s.start = localDateStr(); });
    tfUrgeEnd = 0; closeUrgeToolkit(); return;
  }
  if (k === "spend") {
    const v = prompt("About how much did you spend on alcohol in a normal week? (leave blank to turn off)", soberState().weekly || ""); if (v === null) return;
    const num = Math.max(0, Math.min(5000, Number(String(v).replace(/[^0-9.]/g, "")) || 0));
    urgeSave(s => { s.weekly = num; }); ref(); return;
  }
  if (k === "checkin") {
    const v = prompt("How was this week? 1 (rough) to 5 (great)"); if (v === null) return;
    const sc = Math.round(Number(v)); if (!(sc >= 1 && sc <= 5)) { alert("Enter a number from 1 to 5."); return; }
    urgeSave(s => { s.checkins = (s.checkins || []).concat({ d: localDateStr(), s: sc }).slice(-52); });
    try { showToast("Check-in saved."); } catch (x) {}
  }
});


// ---- Reminders (Settings): optional push notifications sent by the Worker at the times you choose ----
const REM_DEFAULTS = { weigh: { t: "07:00", label: "Morning weigh-in" }, walk: { t: "17:30", label: "Walk" }, food: { t: "19:30", label: "Log dinner" }, review: { t: "18:00", label: "Weekly review (Sundays)" }, desk: { t: "09:00", label: "Posture break · hourly, 9 to 5, weekdays", noTime: true } };
function remState() {
  state.settings = state.settings || {};
  const r = state.settings.reminders || {};
  const out = {};
  Object.keys(REM_DEFAULTS).forEach(k => { out[k] = { on: !!(r[k] && r[k].on), t: (r[k] && r[k].t) || REM_DEFAULTS[k].t }; });
  return out;
}
function renderReminders() {
  const el = document.getElementById("tfRemList"); if (!el) return;
  const r = remState();
  el.innerHTML = Object.keys(REM_DEFAULTS).map(k => `<div class="tf-rem"><label><input type="checkbox" data-rem-on="${k}" ${r[k].on ? "checked" : ""} aria-label="${escapeHtml(REM_DEFAULTS[k].label)}"><span>${escapeHtml(REM_DEFAULTS[k].label)}</span></label>${REM_DEFAULTS[k].noTime ? "" : `<input type="time" data-rem-t="${k}" value="${r[k].t}" aria-label="${escapeHtml(REM_DEFAULTS[k].label)} time">`}</div>`).join("");
}
const remMsg = t => { const m = document.getElementById("tfRemMsg"); if (m) m.textContent = t; };
async function remSubscribe() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { remMsg("This browser can't receive push notifications. On iPhone, add the app to the Home Screen first."); return null; }
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") { remMsg("Notifications are blocked. Allow them for this site in your browser settings."); return null; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const k = (await apiFetch("/api/push-key")).key;
    const pad = "=".repeat((4 - k.length % 4) % 4), raw = atob((k + pad).replace(/-/g, "+").replace(/_/g, "/"));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
  }
  return sub;
}
async function remSync() {
  const r = remState(), any = Object.values(r).some(x => x.on);
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.ready : null;
    if (!any) {
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) { await apiFetch("/api/push-sub", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      remMsg("Reminders are off."); return;
    }
    const sub = await remSubscribe(); if (!sub) return false;
    await apiFetch("/api/push-sub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint, reminders: r, tz: new Date().getTimezoneOffset() }) });
    remMsg("Saved. Reminders will arrive at the times you chose."); return true;
  } catch (err) { remMsg("Could not set up reminders right now. Try again in a moment."); return false; }
}
document.addEventListener("change", async (e) => {
  const on = e.target.closest("[data-rem-on]"), tt = e.target.closest("[data-rem-t]"); if (!on && !tt) return;
  const k = (on || tt).dataset.remOn || (on || tt).dataset.remT, r = remState();
  if (on) r[k].on = on.checked; else r[k].t = tt.value || r[k].t;
  state.settings.reminders = r;
  const ok = await remSync();
  if (ok === false && on && on.checked) { r[k].on = false; on.checked = false; state.settings.reminders = r; }
  try { await persistNow(); } catch (err) {}
});
document.addEventListener("click", async (e) => {
  if (!e.target.closest("#tfRemTest")) return;
  try {
    const sub = await remSubscribe(); if (!sub) return;
    await apiFetch("/api/push-sub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint, reminders: remState(), tz: new Date().getTimezoneOffset() }) });
    const r = await apiFetch("/api/push-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    remMsg(r && r.ok ? "Sent. It should arrive in a few seconds." : "The push service did not accept it. Try again.");
  } catch (err) { remMsg("Could not send a test right now."); }
});
document.addEventListener("DOMContentLoaded", renderReminders);
renderReminders();
// Keep the server's time zone right after travel or daylight saving.
setTimeout(() => { try { if (Object.values(remState()).some(x => x.on) && Notification.permission === "granted") remSync(); } catch (e) {} }, 8000);
