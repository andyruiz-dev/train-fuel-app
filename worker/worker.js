/**
 * Train & Fuel — Cloudflare Worker (auto-deployed from this repo via Cloudflare Git integration)
 *
 * Bindings required (set in wrangler.toml / dashboard):
 *   - DB              D1 database binding
 *   - ANTHROPIC_API_KEY   secret, never exposed to the client
 *
 * Routes:
 *   GET  /api/state              -> full durable JSON blob (settings, logs, measurements)
 *   PUT  /api/state              -> upsert full JSON blob
 *   GET  /api/exercises          -> list exercise library
 *   POST /api/exercises          -> add one exercise (locked=1 by default)
 *   DELETE /api/exercises/:id    -> remove one exercise (explicit delete only)
 *   GET  /api/programs           -> list programs
 *   POST /api/programs           -> add one program (locked=1 by default)
 *   DELETE /api/programs/:id     -> remove one program
 *   POST /api/generate           -> proxy to Claude: generate a program OR a single workout
 *   POST /api/import             -> proxy to Claude: parse uploaded PDF/JPEG program files
 *   POST /api/food-scan          -> proxy to Claude vision: estimate macros from a food photo
 *   GET/PUT/DELETE /api/photos/:id -> progress photos (need the APP_TOKEN secret; no list route, ids live in the app state)
 *
 * Secret (optional but recommended): APP_TOKEN. When set, every /api call needs "Authorization: Bearer <APP_TOKEN>".
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

async function callClaude(env, body) {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "pdfs-2024-09-25",
    },
    body: JSON.stringify(body),
  });
  return resp;
}


// Food-scan instructions. The goal is a log that is accurate and, when unsure, leans
// slightly high, because under-counting is the failure that hides weight-loss stalls.
const SCAN_SYSTEM = `You estimate nutrition from food photos for a person who is trying to lose weight and logs every item.

PACKAGED FOODS (a label, Nutrition Facts panel, or recognizable branded package is visible):
- Use the label's numbers. Report exactly ONE serving: the label's serving size and its per-serving values.
- Never report the whole bag, box or bottle unless the user's note says so.
- If the label shows servings per container, return it in "servings_per_container" as a number; otherwise null.
- Put the serving in the name, e.g. "Bare Chicken Breast Strips (1 serving, 3 oz)".
- If the user's note gives a quantity ("2 slices", "whole bag", "half"), scale the numbers to that quantity and say so in the name, e.g. "Cheddar cheese slices (2 slices)".

PLATED, HOMEMADE AND RESTAURANT FOOD (no label):
- Estimate the full portion actually shown, using the plate, utensils and hands for scale.
- Count the calories people forget: cooking oil, butter, dressings and sauces, cheese, breading, fried foods, sugary drinks. Restaurant and takeout food usually has more of these than home cooking.
- When your estimate falls in a range, choose the upper-middle of the range. Do not round down. Lean slightly high, never low.
- Break the meal into its components in your head, then return one combined total for the whole meal.

DRINKS: use the container size and ABV if visible. A 12 oz beer is about 150 calories at 5% ABV and about 200 at 6.5-7%, roughly 280 at 9-10%. Count mixers and sugar.

ALWAYS:
- The name must state the quantity counted (for example "2 eggs", "1 serving", "whole bag", "12 oz can") so the log is honest later.
- Calories should agree with the macros: about 4 per gram of protein, 4 per gram of carbs, 9 per gram of fat, within 10%.
- Whole numbers only. Set "confidence" to "low" if you could not see the item clearly or the portion is a guess.
- Reply with ONLY the JSON object requested.`;

// Optional access passphrase. When the APP_TOKEN secret is set, every /api request must send
// "Authorization: Bearer <APP_TOKEN>". When it is not set the API stays open, as before.
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// Who may call the API. The first device to open the app "claims" it (POST /api/claim with a random
// key it made itself); from then on every /api call needs a claimed key. Before the first claim the
// API stays open so nothing breaks. An APP_TOKEN secret, if you set one, also works as a key.
const ALLOWED_ORIGINS = ["https://andyruiz-dev.github.io"];
function originOk(request) {
  const o = request.headers.get("Origin");
  if (!o) return true;   // not a browser page (curl, server code): decided by the key check
  return ALLOWED_ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
}
async function sha256hex(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function keyState(request, env) {
  const h = request.headers.get("Authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (env.APP_TOKEN && tok && sameText(tok, String(env.APP_TOKEN))) return { claimed: true, ok: true };
  let n = 0;
  try { n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM auth_keys").first()).n || 0; } catch (e) { n = 0; }
  const claimed = n > 0 || !!env.APP_TOKEN;
  if (!claimed) return { claimed: false, ok: true };
  if (!tok) return { claimed: true, ok: false };
  const row = await env.DB.prepare("SELECT 1 AS x FROM auth_keys WHERE hash = ?").bind(await sha256hex(tok)).first();
  return { claimed: true, ok: !!row };
}
const PHOTO_ID = /^[0-9a-f-]{36}$/;
const MAX_PHOTO_B64 = 700000;   // about 500 KB of image
const MAX_PHOTOS = 300;

// ---- Push reminders (Web Push with VAPID, no payload: the service worker asks /api/push-next what to say) ----
const REMINDER_KINDS = {
  weigh: { title: "Morning weigh-in", body: "Step on the scale and log your weight." },
  walk: { title: "Walk", body: "Time for your walk." },
  food: { title: "Log dinner", body: "Log what you ate today." },
  review: { title: "Weekly review", body: "Your weekly review is ready on Coach." },
  desk: { title: "Posture break", body: "Chin tucks ×5 (small nod), shoulder blades ×5. About a minute." },
  test: { title: "Reminders are on", body: "This is a test notification." },
};
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
async function ensurePushTables(env) {
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS push_subs (hash TEXT PRIMARY KEY, endpoint TEXT NOT NULL, reminders TEXT NOT NULL, tz INTEGER NOT NULL DEFAULT 0, sent TEXT NOT NULL DEFAULT '{}', pending TEXT, created_at TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY CHECK (id = 1), pub TEXT NOT NULL, priv TEXT NOT NULL)"),
  ]);
}
async function vapidKeys(env) {
  await ensurePushTables(env);
  const row = await env.DB.prepare("SELECT pub, priv FROM push_keys WHERE id = 1").first();
  if (row) return { pub: row.pub, jwk: JSON.parse(row.priv) };
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  await env.DB.prepare("INSERT OR IGNORE INTO push_keys (id, pub, priv) VALUES (1, ?, ?)").bind(pub, JSON.stringify(jwk)).run();
  const again = await env.DB.prepare("SELECT pub, priv FROM push_keys WHERE id = 1").first();
  return { pub: again.pub, jwk: JSON.parse(again.priv) };
}
async function sendPush(env, endpoint) {
  const { pub, jwk } = await vapidKeys(env);
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ typ: "JWT", alg: "ES256" });
  const body = enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://andyruiz-dev.github.io/train-fuel-app/" });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head + "." + body));
  const r = await fetch(endpoint, { method: "POST", headers: { Authorization: `vapid t=${head}.${body}.${b64u(sig)}, k=${pub}`, TTL: "3600", Urgency: "normal", "Content-Length": "0" } });
  return r.status;
}
async function alreadyDone(env, kind, localDate) {
  try {
    const row = await env.DB.prepare("SELECT data FROM app_state WHERE id = 1").first();
    if (!row) return false;
    const st = JSON.parse(row.data);
    if (kind === "weigh") return (st.measurements || []).some(m => String(m.date).slice(0, 10) === localDate && m.weight);
    if (kind === "walk") return (st.cardioLogs || []).some(c => c.type === "walk" && String(c.date).slice(0, 10) === localDate);
    if (kind === "food") return (st.foodLogs || []).some(f => String(f.date).slice(0, 10) === localDate);
  } catch (e) {}
  return false;
}
// Runs every 5 minutes. A reminder is sent once per day inside its 5-minute window, and skipped if the thing is already done.
async function runReminders(env) {
  await ensurePushTables(env);
  const { results } = await env.DB.prepare("SELECT hash, endpoint, reminders, tz, sent FROM push_subs").all();
  for (const sub of results || []) {
    let rem = {}, sent = {};
    try { rem = JSON.parse(sub.reminders); sent = JSON.parse(sub.sent); } catch (e) { continue; }
    const local = new Date(Date.now() - (Number(sub.tz) || 0) * 60000);   // tz = minutes behind UTC, like getTimezoneOffset()
    const day = local.toISOString().slice(0, 10), nowMin = local.getUTCHours() * 60 + local.getUTCMinutes(), dow = local.getUTCDay();
    let sentNow = false;
    for (const kind of ['weigh', 'walk', 'food', 'review']) {
      const r = rem[kind]; if (!r || !r.on || !/^\d{2}:\d{2}$/.test(r.t || "")) continue;
      if (kind === "review" && dow !== 0) continue;
      const at = Number(r.t.slice(0, 2)) * 60 + Number(r.t.slice(3));
      if (nowMin < at || nowMin >= at + 10 || sent[kind] === day) continue;
      sent[kind] = day;
      if (kind !== "review" && await alreadyDone(env, kind, day)) { await env.DB.prepare("UPDATE push_subs SET sent = ? WHERE hash = ?").bind(JSON.stringify(sent), sub.hash).run(); continue; }
      await env.DB.prepare("UPDATE push_subs SET sent = ?, pending = ? WHERE hash = ?").bind(JSON.stringify(sent), kind, sub.hash).run();
      sentNow = true;
      const code = await sendPush(env, sub.endpoint).catch(() => 0);
      if (code === 404 || code === 410) { await env.DB.prepare("DELETE FROM push_subs WHERE hash = ?").bind(sub.hash).run(); break; }
    }
    // Posture break: once an hour, 9:00 to 17:00 local time, Monday to Friday. Skipped if another reminder was just sent for this phone.
    const dk = rem.desk, hr = local.getUTCHours();
    if (dk && dk.on && !sentNow && dow >= 1 && dow <= 5 && hr >= 9 && hr <= 17 && local.getUTCMinutes() < 10) {
      const slot = day + "T" + hr;
      if (sent.desk !== slot) {
        sent.desk = slot;
        await env.DB.prepare("UPDATE push_subs SET sent = ?, pending = 'desk' WHERE hash = ?").bind(JSON.stringify(sent), sub.hash).run();
        const code = await sendPush(env, sub.endpoint).catch(() => 0);
        if (code === 404 || code === 410) await env.DB.prepare("DELETE FROM push_subs WHERE hash = ?").bind(sub.hash).run();
      }
    }
  }
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(runReminders(env).catch(e => console.error(e))); },
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }
    let ks = { claimed: false, ok: true };
    if (path.startsWith("/api/")) {
      if (!originOk(request)) return json({ error: "forbidden origin" }, 403);
      ks = await keyState(request, env);
      if (path === "/api/claim" && request.method === "POST") {
        try {
          const b = await request.json();
          if (typeof b.token !== "string" || !/^[0-9a-f]{32,128}$/.test(b.token)) return json({ error: "bad key" }, 400);
          const hash = await sha256hex(b.token), now = new Date().toISOString();
          if (!ks.claimed) {
            const r = await env.DB.prepare("INSERT INTO auth_keys (hash, created_at) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM auth_keys)").bind(hash, now).run();
            return r.meta && r.meta.changes ? json({ ok: true, claimed: true }) : json({ error: "already claimed" }, 409);
          }
          if (ks.ok) { await env.DB.prepare("INSERT OR IGNORE INTO auth_keys (hash, created_at) VALUES (?, ?)").bind(hash, now).run(); return json({ ok: true }); }
          return json({ error: "already claimed" }, 409);
        } catch (e) { console.error(e); return json({ error: "server error" }, 500); }
      }
      if (path === "/api/push-next" && request.method === "GET") {
        // Public on purpose: the service worker has no passphrase. Returns only generic reminder text, keyed by a hash of the push endpoint.
        try {
          await ensurePushTables(env);
          const h = (url.searchParams.get("h") || "").slice(0, 64);
          const row = await env.DB.prepare("SELECT pending FROM push_subs WHERE hash = ?").bind(h).first();
          const k = REMINDER_KINDS[row && row.pending] || { title: "Train & Fuel", body: "Open the app to check in." };
          if (row && row.pending) await env.DB.prepare("UPDATE push_subs SET pending = NULL WHERE hash = ?").bind(h).run();
          return json(k);
        } catch (e) { return json({ title: "Train & Fuel", body: "Open the app to check in." }); }
      }
      if (!ks.ok) return json({ error: "unauthorized" }, 401);
    }

    try {
      // ---- progress photos (private: only stored when an access passphrase is set) ----
      if (path.startsWith("/api/photos/")) {
        if (!ks.claimed) return json({ error: "photos need the app to be locked to your device first" }, 403);
        const id = path.split("/").pop();
        if (!PHOTO_ID.test(id)) return json({ error: "bad id" }, 400);
        if (request.method === "GET") {
          const row = await env.DB.prepare("SELECT mime, data, ts, angle FROM photos WHERE id = ?").bind(id).first();
          return row ? json(row) : json({ error: "not found" }, 404);
        }
        if (request.method === "PUT") {
          const b = await request.json();
          const angle = ["Front", "Side", "Back"].includes(b.angle) ? b.angle : "Front";
          if (typeof b.data !== "string" || b.data.length < 100 || b.data.length > MAX_PHOTO_B64) return json({ error: "bad photo" }, 400);
          const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos").first();
          const have = await env.DB.prepare("SELECT 1 AS x FROM photos WHERE id = ?").bind(id).first();
          if (!have && n && n.n >= MAX_PHOTOS) return json({ error: "photo limit reached" }, 429);
          await env.DB.prepare(
            `INSERT INTO photos (id, ts, angle, mime, data, bytes, created_at) VALUES (?, ?, ?, 'image/jpeg', ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET angle = excluded.angle`
          ).bind(id, Number(b.ts) || Date.now(), angle, b.data, b.data.length, new Date().toISOString()).run();
          return json({ ok: true });
        }
        if (request.method === "DELETE") {
          await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(id).run();
          return json({ ok: true });
        }
      }

      // ---- durable state blob ----
      if (path === "/api/state" && request.method === "GET") {
        const row = await env.DB.prepare(
          "SELECT data FROM app_state WHERE id = 1"
        ).first();
        return json(row ? JSON.parse(row.data) : {});
      }

      if (path === "/api/state" && request.method === "PUT") {
        const body = await request.text();
        await env.DB.prepare(
          `INSERT INTO app_state (id, data, updated_at) VALUES (1, ?, ?)
           ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
        )
          .bind(body, new Date().toISOString())
          .run();
        return json({ ok: true });
      }

      // ---- automatic backups: one snapshot per day for the last 7 days, restorable ----
      if (path === "/api/backups" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT id, saved_at, snapped_at, length(data) AS size FROM app_state_history ORDER BY id DESC LIMIT 96"
        ).all();
        const seen = new Set(), out = [];
        for (const r of results || []) {
          const day = String(r.snapped_at).slice(0, 10);
          if (seen.has(day)) continue;
          seen.add(day); out.push({ id: r.id, snapped_at: r.snapped_at, size: r.size });
          if (out.length >= 7) break;
        }
        return json({ backups: out });
      }
      if (path === "/api/restore" && request.method === "POST") {
        const { id } = await request.json().catch(() => ({}));
        const row = await env.DB.prepare("SELECT data FROM app_state_history WHERE id = ?").bind(Number(id) || 0).first();
        if (!row) return json({ error: "backup not found" }, 404);
        // Keep a copy of what is there now, so a restore can itself be undone.
        await env.DB.prepare(
          "INSERT INTO app_state_history (data, saved_at) SELECT data, updated_at FROM app_state WHERE id = 1"
        ).run();
        return json({ ok: true, state: JSON.parse(row.data) });
      }

      // ---- push reminders ----
      if (path === "/api/push-key" && request.method === "GET") return json({ key: (await vapidKeys(env)).pub });
      if (path === "/api/push-sub" && request.method === "POST") {
        await ensurePushTables(env);
        const b = await request.json();
        if (!b.endpoint || !/^https:\/\//.test(b.endpoint) || b.endpoint.length > 1000) return json({ error: "bad subscription" }, 400);
        const rem = {};
        for (const k of ['weigh', 'walk', 'food', 'review', 'desk']) { const r = b.reminders && b.reminders[k]; if (r) rem[k] = { on: !!r.on, t: /^\d{2}:\d{2}$/.test(r.t || "") ? r.t : "08:00" }; }
        const hash = await sha256hex(b.endpoint);
        await env.DB.prepare(
          `INSERT INTO push_subs (hash, endpoint, reminders, tz, created_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(hash) DO UPDATE SET reminders = excluded.reminders, tz = excluded.tz`
        ).bind(hash, b.endpoint, JSON.stringify(rem), Math.max(-840, Math.min(840, Number(b.tz) || 0)), new Date().toISOString()).run();
        return json({ ok: true, hash });
      }
      if (path === "/api/push-sub" && request.method === "DELETE") {
        await ensurePushTables(env);
        const b = await request.json().catch(() => ({}));
        if (b.endpoint) await env.DB.prepare("DELETE FROM push_subs WHERE hash = ?").bind(await sha256hex(b.endpoint)).run();
        return json({ ok: true });
      }
      if (path === "/api/push-test" && request.method === "POST") {
        await ensurePushTables(env);
        const b = await request.json().catch(() => ({}));
        if (!b.endpoint) return json({ error: "no endpoint" }, 400);
        const hash = await sha256hex(b.endpoint);
        await env.DB.prepare("UPDATE push_subs SET pending = 'test' WHERE hash = ?").bind(hash).run();
        const code = await sendPush(env, b.endpoint);
        return json({ ok: code >= 200 && code < 300, status: code });
      }

      // ---- exercise library ----
      if (path === "/api/exercises" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT * FROM exercises ORDER BY name"
        ).all();
        return json(results);
      }

      if (path === "/api/exercises" && request.method === "POST") {
        const e = await request.json();
        await env.DB.prepare(
          `INSERT INTO exercises (id, name, muscle_group, equipment, cue, source, locked, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name, muscle_group=excluded.muscle_group,
             equipment=excluded.equipment, cue=excluded.cue`
        )
          .bind(
            e.id, e.name, e.muscle_group, e.equipment || "", e.cue || "",
            e.source || "ai", new Date().toISOString()
          )
          .run();
        return json({ ok: true });
      }

      if (path.startsWith("/api/exercises/") && request.method === "DELETE") {
        const id = path.split("/").pop();
        await env.DB.prepare("DELETE FROM exercises WHERE id = ?").bind(id).run();
        return json({ ok: true });
      }

      // ---- programs ----
      if (path === "/api/programs" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT * FROM programs ORDER BY created_at DESC"
        ).all();
        return json(results.map(r => ({ ...r, structure: JSON.parse(r.structure) })));
      }

      if (path === "/api/programs" && request.method === "POST") {
        const p = await request.json();
        await env.DB.prepare(
          `INSERT INTO programs (id, name, duration_weeks, source, structure, locked, created_at)
           VALUES (?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(id) DO UPDATE SET name=excluded.name, structure=excluded.structure`
        )
          .bind(
            p.id, p.name, p.duration_weeks, p.source || "ai",
            JSON.stringify(p.structure), new Date().toISOString()
          )
          .run();
        return json({ ok: true });
      }

      if (path.startsWith("/api/programs/") && request.method === "DELETE") {
        const id = path.split("/").pop();
        await env.DB.prepare("DELETE FROM programs WHERE id = ?").bind(id).run();
        return json({ ok: true });
      }

      // ---- AI generation (program skeleton or a single day's workout) ----
      if (path === "/api/generate" && request.method === "POST") {
        const { system, prompt, max_tokens } = await request.json();
        const resp = await callClaude(env, {
          model: "claude-sonnet-4-6",
          max_tokens: max_tokens || 4000,
          system,
          messages: [{ role: "user", content: prompt }],
        });
        const data = await resp.json();
        return json(data, resp.status);
      }

      // ---- program import from uploaded PDF/JPEG ----
      if (path === "/api/import" && request.method === "POST") {
        const { files, instructions } = await request.json();
        // files: [{ media_type, data (base64) }]
        const content = files.map(f => ({
          type: f.media_type === "application/pdf" ? "document" : "image",
          source: { type: "base64", media_type: f.media_type, data: f.data },
        }));
        content.push({ type: "text", text: instructions });
        const resp = await callClaude(env, {
          model: "claude-sonnet-4-6",
          max_tokens: 16000,
          messages: [{ role: "user", content }],
        });
        const data = await resp.json();
        return json(data, resp.status);
      }

      // ---- food photo scan ----
      if (path === "/api/food-scan" && request.method === "POST") {
        const { image, note, kind } = await request.json();
        const kindHint = {
          package: "The user says this is a PACKAGED product.",
          plated: "The user says this is a homemade or plated meal (not packaged).",
          restaurant: "The user says this is a RESTAURANT or takeout meal. Restaurant portions run large and use more oil, butter and sauce.",
          drink: "The user says this is a DRINK.",
        }[kind] || "";
        const userText = [
          "Estimate the nutrition of what is in this photo.",
          kindHint,
          note ? `The user's note (trust it over the photo; if it gives a quantity, count exactly that quantity): "${note}"` : "",
          `Reply with ONLY valid JSON, no prose:
{"name": "string", "calories": 0, "protein": 0, "carbs": 0, "fat": 0, "kind": "package|plated|restaurant|drink|other", "serving_note": "string", "servings_per_container": null, "confidence": "high|medium|low"}`,
        ].filter(Boolean).join("\n");
        const make = (withTemp) => callClaude(env, {
          model: "claude-sonnet-4-6",
          max_tokens: 600,
          ...(withTemp ? { temperature: 0 } : {}),
          system: SCAN_SYSTEM,
          messages: [{
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: image.media_type, data: image.data } },
              { type: "text", text: userText },
            ],
          }],
        });
        // temperature 0 makes the same food score the same every time. If the API ever
        // rejects the parameter, retry without it rather than breaking scans.
        let resp = await make(true);
        if (resp.status === 400) resp = await make(false);
        const data = await resp.json();
        return json(data, resp.status);
      }

      // ---- barcode lookup (Open Food Facts) ----
      // Done here, not in the browser, so there is no cross-origin problem and the request
      // carries a proper User-Agent as the Open Food Facts usage policy asks.
      if (path === "/api/barcode" && request.method === "GET") {
        const code = (url.searchParams.get("code") || "").replace(/\D/g, "");
        if (code.length < 6 || code.length > 14) return json({ found: false, error: "bad code" }, 400);
        const offUrl = `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,serving_size,serving_quantity,product_quantity,nutriments`;
        let r = null;
        for (let attempt = 0; attempt < 2 && !r; attempt++) {
          try {
            r = await fetch(offUrl, { headers: { "User-Agent": "TrainFuel/1.0 (personal fitness app)" }, signal: AbortSignal.timeout(6000) });
          } catch (e) { r = null; }
        }
        if (!r) return json({ found: false, error: "The food database is not responding" }, 504);
        if (!r.ok) return json({ found: false });
        const d = await r.json();
        const p = d && d.product;
        if (!p || d.status === 0) return json({ found: false });
        const n = p.nutriments || {};
        const num = (v) => { const x = parseFloat(v); return isFinite(x) ? x : null; };
        const sq = num(p.serving_quantity);            // grams (or ml) in one serving
        const per = (key) => {                          // per-serving value, from label or scaled from 100 g
          const s = num(n[key + "_serving"]);
          if (s !== null) return s;
          const h = num(n[key + "_100g"]);
          return h !== null && sq ? h * sq / 100 : null;
        };
        let kcal = per("energy-kcal");
        if (kcal === null) { const kj = per("energy"); if (kj !== null) kcal = kj / 4.184; }
        const prot = per("proteins"), carb = per("carbohydrates"), fat = per("fat");
        if (kcal === null || sq === null) {
          // No per-serving data: fall back to 100 g values and say so.
          const k100 = num(n["energy-kcal_100g"]);
          if (k100 === null) return json({ found: false });
          return json({ found: true, name: [p.brands && p.brands.split(",")[0], p.product_name].filter(Boolean).join(" "),
            basis: "100g", serving_note: "per 100 g (no serving size on file)", servings_per_container: null,
            calories: Math.round(k100), protein: Math.round(num(n["proteins_100g"]) || 0),
            carbs: Math.round(num(n["carbohydrates_100g"]) || 0), fat: Math.round(num(n["fat_100g"]) || 0) });
        }
        const pq = num(p.product_quantity);
        const spc = pq && sq ? Math.round((pq / sq) * 10) / 10 : null;
        return json({ found: true, name: [p.brands && p.brands.split(",")[0], p.product_name].filter(Boolean).join(" "),
          basis: "serving", serving_note: p.serving_size ? `1 serving = ${p.serving_size}` : `1 serving = ${sq} g`,
          servings_per_container: spc && spc > 1 ? spc : null,
          calories: Math.round(kcal), protein: Math.round(prot || 0), carbs: Math.round(carb || 0), fat: Math.round(fat || 0) });
      }

      return json({ error: "not found" }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: "server error" }, 500);
    }
  },
};
