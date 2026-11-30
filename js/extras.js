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
    ${cmp}${grid}<div class="meta mt8">Stored on this device only. Clearing the browser's site data deletes them.</div>`;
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
  if (del) { if (confirm("Delete this photo from this device?")) { await phDel(del.dataset.phDel); document.getElementById("tfPhView").classList.add("hidden"); renderPhotos(); } return; }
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
      await phPut({ id: "p" + Date.now(), ts: Date.now(), angle: phAngle, blob });
      showToast("Photo saved on this device");
    } catch (err) { showToast("Couldn't save that photo"); }
    renderPhotos();
  }
});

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
