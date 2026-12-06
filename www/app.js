/* Hedef Takvimi — local-first goal & habit calendar. Data stays in localStorage on the device. */
(function () {
"use strict";
const KEY = "hedefTakvimi:v1";
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const PL = (window.Capacitor && window.Capacitor.Plugins) || {};
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const key = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const mkey = d => d.getFullYear() + "-" + pad(d.getMonth() + 1);
const parse = k => new Date(k + (k.length === 7 ? "-01" : "") + "T00:00:00");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const XP = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 9 L31 31 M31 9 L9 31"/></svg>';
let today = new Date(); today.setHours(0, 0, 0, 0);

// ---------- store ----------
let S;
function load() {
  try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
  if (!S || typeof S !== "object") S = null;
  return S;
}
function fresh(lang, name) {
  const L = I18N[lang] || I18N.en;
  return { v: 1, settings: { lang, name: name || "", start: key(today), habits: L.defHabits.map(n => ({ id: uid(), name: n })) }, days: {}, months: {}, years: {} };
}
let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("!"); } if (window.__htSync) window.__htSync(); }, 150); }
function saveNow() { clearTimeout(saveT); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
addEventListener("pagehide", saveNow);
document.addEventListener("visibilitychange", () => { if (document.hidden) saveNow(); else { const n = new Date(); n.setHours(0,0,0,0); if (+n !== +today) { today = n; renderAll(); } } });

// ---------- i18n ----------
let L = I18N.tr;
function t(k, v) { let s = (L[k] !== undefined ? L[k] : (I18N.en[k] !== undefined ? I18N.en[k] : k)); if (v) for (const x in v) s = s.split("{" + x + "}").join(v[x]); return s; }
function applyLang(lang) {
  L = I18N[lang] || I18N.en;
  document.documentElement.lang = lang;
  document.title = L.appName;
  document.querySelectorAll("[data-t]").forEach(e => { e.textContent = t(e.dataset.t); });
  document.querySelectorAll("[data-th]").forEach(e => { e.innerHTML = t(e.dataset.th); });
  document.querySelectorAll("[data-tp]").forEach(e => { e.placeholder = t(e.dataset.tp); });
  document.querySelectorAll("[data-ta]").forEach(e => { e.setAttribute("aria-label", t(e.dataset.ta)); });
  $("privLink").href = lang === "tr" ? "privacy.html#tr" : "privacy.html#en";
}
const locale = () => (S && S.settings.lang) || "tr";
const monthName = (d, long = true) => d.toLocaleDateString(locale(), { month: long ? "long" : "short" });
const cap = s => s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);

// ---------- day logic ----------
// habits keep a history: "since" = first day they count, "until" = first day they no longer count.
// Adding/removing a habit therefore never breaks past days or streaks.
const activeOn = k => S.settings.habits.filter(h => (!h.since || h.since <= k) && (!h.until || k < h.until));
// weekly schedule with history: sched = [{ f: "YYYY-MM-DD" (from), d: [weekdays 0=Sun..6] }]; no entry yet → every day
function hDays(h, k) { let c = null; (h.sched || []).forEach(e => { if (e.f <= k) c = e; }); return c ? c.d : [0, 1, 2, 3, 4, 5, 6]; }
const onDay = (h, k) => hDays(h, k).includes(parse(k).getDay());
const habitsOn = k => activeOn(k).filter(h => onDay(h, k));
const habits = () => activeOn(key(today));
function setHabitDays(h, days) { const k = key(today); h.sched = (h.sched || []).filter(e => e.f < k); h.sched.push({ f: k, d: [...new Set(days)].sort() }); }
const smokeIds = () => new Set(S.settings.habits.filter(h => h.kind === "smoke").map(h => h.id));
const start = () => parse(S.settings.start);
function day(k) { return S.days[k] || null; }
function ensureDay(k) { if (!S.days[k]) S.days[k] = { h: {}, tasks: [] }; const d = S.days[k]; d.h = d.h || {}; d.tasks = d.tasks || []; return d; }
function cleanDay(k) { const d = S.days[k]; if (!d) return; if (!Object.keys(d.h || {}).length && !(d.tasks || []).length && !d.wake && !d.sleep && !d.note && !d.seeded) delete S.days[k]; }
// add the daily routine (once) and that weekday's program items (each once) to a day — today or later only
const byTime = (a, b) => (a.time || "99:99").localeCompare(b.time || "99:99");
const weekItems = k => ((S.settings.week || {})[parse(k).getDay()] || []);
function seed(k) {
  if (parse(k) < today) return;
  const r = S.settings.routine || [], w = weekItems(k); let ch = false;
  const d = S.days[k];
  if (r.length && !(d && d.seeded)) {
    const x = ensureDay(k); x.seeded = true;
    const have = new Set(x.tasks.map(y => y.t));
    r.slice().sort(byTime).forEach(it => { if (!have.has(it.t)) x.tasks.push({ id: uid(), t: it.t, time: it.time || "", done: false }); });
    ch = true;
  }
  if (w.length) {
    const x = ensureDay(k); const got = new Set(x.wk || []); let add = false;
    w.forEach(it => { if (got.has(it.id)) return; x.tasks.push({ id: uid(), t: it.t, time: it.time || "", done: false, wid: it.id }); got.add(it.id); add = true; });
    if (add) { x.wk = [...got]; x.tasks.sort(byTime); ch = true; }
  }
  if (ch) save();
}
// streak length ending on each complete day → used to make long-streak ✗ bigger
function runMap() { const m = {}; let run = 0, prev = null; Object.keys(S.days).filter(k => state(k) === 2).sort().forEach(k => { const d = parse(k); run = (prev && Math.round((d - prev) / 864e5) === 1) ? run + 1 : 1; m[k] = run; prev = d; }); return m; }
const tier = n => n >= 21 ? "s3" : n >= 7 ? "s2" : n >= 3 ? "s1" : "";
const MILES = [3, 7, 21, 30, 66, 100, 180, 365];
// 0 = nothing, 0..1 partial, 2 = complete
function state(k) {
  const d = day(k); if (!d) return 0;
  const hs = habitsOn(k); const tasks = d.tasks || [];
  const total = hs.length + tasks.length; if (!total) return 0;
  const done = hs.filter(h => d.h && d.h[h.id]).length + tasks.filter(x => x.done).length;
  if (!done) return 0; return done >= total ? 2 : done / total;
}
function lastYear() { return today.getFullYear() + (today.getMonth() >= 9 ? 1 : 0); } // from October, next year is ready to plan
function inRange(d) { return d >= start() && d.getFullYear() <= lastYear(); }
function monthList() { const a = []; const s = start(); const d = new Date(s.getFullYear(), s.getMonth(), 1); while (d.getFullYear() <= lastYear()) { a.push(mkey(d)); d.setMonth(d.getMonth() + 1); } return a; }
function daysIn(m, untilToday) { const s = parse(m); let n = 0; const d = new Date(s); while (d.getMonth() === s.getMonth()) { if (inRange(d) && (!untilToday || d <= today)) n++; d.setDate(d.getDate() + 1); } return n; }
function fullIn(m) { let n = 0; for (const k in S.days) if (k.startsWith(m) && state(k) === 2) n++; return n; }
function streaks() {
  const full = Object.keys(S.days).filter(k => state(k) === 2).sort(); const set = new Set(full);
  let best = 0, run = 0, prev = null;
  full.forEach(k => { const d = parse(k); run = (prev && Math.round((d - prev) / 864e5) === 1) ? run + 1 : 1; best = Math.max(best, run); prev = d; });
  let cur = 0; const c = new Date(today); if (!set.has(key(c))) c.setDate(c.getDate() - 1); while (set.has(key(c))) { cur++; c.setDate(c.getDate() - 1); }
  return { cur, best };
}

// ---------- UI helpers ----------
let toastT;
function toast(m) { const e = $("toast"); e.textContent = m; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 2200); }
function haptic() { try { navigator.vibrate && navigator.vibrate(12); } catch (e) {} }
function checkRow(label, on, onToggle, onRemove, st) {
  const row = document.createElement("div"); row.className = onRemove ? "ckrow" : "";
  const b = document.createElement("button"); b.className = "ck"; b.type = "button"; b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", on ? "true" : "false");
  const bx = document.createElement("span"); bx.className = "bx"; const tx = document.createElement("span"); tx.textContent = label; b.append(bx); const sk = stk(st); if (sk) b.append(sk); b.append(tx); paint(b, st); if (st && st.i) b.classList.add("hasstk");
  b.onclick = () => { haptic(); onToggle(); };
  if (!onRemove) return b;
  const x = document.createElement("button"); x.className = "x"; x.type = "button"; x.textContent = "✕"; x.setAttribute("aria-label", t("remove") + ": " + label); x.onclick = onRemove;
  row.append(b, x); return row;
}

// ---------- colors, stickers, patterns (templates by keyword + per-item overrides) ----------
const COLS = { red: "#FF6B6B", orange: "#FF9F43", yellow: "#F5C55A", green: "#3DDC84", teal: "#2ED3B7", blue: "#5B9BFF", purple: "#A78BFA", pink: "#FF7EB6" };
const PATS = ["none", "dots", "stripes", "grid", "waves"];
const STK = ["🏋️", "🏃", "⚽", "📚", "🎬", "🗣️", "🧘", "💧", "🕌", "🚭", "💰", "😴", "✍️", "🎯", "💻", "🎵", "🎨", "🍎", "🧹", "🌿", "👨‍👩‍👧", "☕", "📞", "🛒", "⭐", "🔥", "❤️", "🚀"];
const DEF_RULES = [
  { w: "spor, egzersiz, antrenman, koşu, koş, yürüyüş, gym, fitness, pilates, workout, exercise, sport, run", c: "red", i: "🏋️", p: "dots" },
  { w: "kitap, kitab, oku, book, read", c: "green", i: "📚", p: "stripes" },
  { w: "film, dizi, sinema, movie, series", c: "blue", i: "🎬", p: "grid" },
  { w: "ingilizce, almanca, dil, kelime, english, language, vocabulary", c: "yellow", i: "🗣️", p: "dots" },
  { w: "meditasyon, nefes, rahatla, yoga, meditat, breath, relax", c: "purple", i: "🧘", p: "waves" },
  { w: "su iç, su ic, water", c: "teal", i: "💧", p: "waves" },
  { w: "namaz, dua, pray", c: "teal", i: "🕌", p: "none" },
  { w: "sigara, smok", c: "orange", i: "🚭", p: "none" },
  { w: "yatırım, harcama, birikim, bütçe, invest, spend, saving, budget", c: "yellow", i: "💰", p: "grid" },
  { w: "çalış, ders, sınav, odak, proje, study, focus, exam, work", c: "orange", i: "🎯", p: "stripes" },
  { w: "içerik, yazı, yaz, video, content, write, post", c: "pink", i: "✍️", p: "dots" },
  { w: "uyku, uyu, yat, sleep, bed", c: "purple", i: "😴", p: "none" },
  { w: "aile, anne, baba, sevdik, arkadaş, family, friend", c: "pink", i: "❤️", p: "waves" },
  { w: "bakım, cilt, duş, care, skin", c: "green", i: "🌿", p: "none" }
];
const nz = s => (s || "").toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
const rules = () => (S && S.settings.rules) || DEF_RULES;
function myRules() { if (!S.settings.rules) S.settings.rules = DEF_RULES.map(r => Object.assign({ id: uid() }, r)); return S.settings.rules; }
function autoSty(text) { const n = " " + nz(text); for (const r of rules()) { if (r.w.split(",").map(nz).some(w => w && n.includes(" " + w))) return { c: r.c, i: r.i, p: r.p }; } return null; }
function styleOf(text) { const tg = (S.settings.tags || {})[nz(text)]; return tg || autoSty(text); }
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function paint(e, st) {
  if (!st) return e; const c = COLS[st.c];
  if (c) { e.classList.add("sty"); e.style.setProperty("--tc", c); e.style.setProperty("--tca", rgba(c, .15)); e.style.setProperty("--tcb", rgba(c, .32)); e.style.setProperty("--tcl", rgba(c, .6)); e.dataset.p = st.p || "none"; }
  return e;
}
function stk(st, cls) { const s = el("span", "stk" + (cls ? " " + cls : ""), (st && st.i) || ""); s.setAttribute("aria-hidden", "true"); return st && st.i ? s : null; }

// ---------- daily quote ----------
const QCAT = { m: "qM", d: "qD", g: "qG" };
const dayNo = k => Math.round(parse(k).getTime() / 864e5);
function quoteFor(k, off = 0) { const Q = window.QUOTES || []; if (!Q.length) return null; const q = Q[(((dayNo(k) + off) * 7) % Q.length + Q.length) % Q.length]; return { c: q.c, t: locale() === "tr" ? q.tr : q.en }; }
const showQuotes = () => !S.settings.noQuote;

// ---------- challenge share card ----------
const APP_URL = "kemalcetinky1-ctrl.github.io/hedef-takvimi";
async function makeCard() {
  try { await Promise.all(["700 64px Caveat", "700 60px 'Space Grotesk'", "600 40px Inter", "500 34px Inter"].map(f => document.fonts.load(f))); } catch (e) {}
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  const g = x.createRadialGradient(W / 2, 0, 50, W / 2, 0, 1300); g.addColorStop(0, "#1B2757"); g.addColorStop(1, "#080C18"); x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) { x.globalAlpha = Math.random() * .5 + .1; x.fillStyle = "#C9D6FF"; x.beginPath(); x.arc(Math.random() * W, Math.random() * H, Math.random() * 2 + .4, 0, 6.3); x.fill(); } x.globalAlpha = 1;
  const gold = (x0, y0, w) => { const gg = x.createLinearGradient(x0, y0, x0 + w, y0 + w); gg.addColorStop(0, "#F5C55A"); gg.addColorStop(1, "#E39B2D"); return gg; };
  const rr = (x0, y0, w, h, r) => { x.beginPath(); x.roundRect ? x.roundRect(x0, y0, w, h, r) : x.rect(x0, y0, w, h); };
  const cross = (cx, cy, s, lw) => { x.strokeStyle = "#2B1A00"; x.lineWidth = lw; x.lineCap = "round"; x.beginPath(); x.moveTo(cx - s, cy - s); x.lineTo(cx + s, cy + s); x.moveTo(cx + s, cy - s); x.lineTo(cx - s, cy + s); x.stroke(); };
  x.textAlign = "center"; x.fillStyle = "#93A0C4"; x.font = "600 40px Inter, sans-serif"; x.fillText(t("appName").toUpperCase(), W / 2, 170);
  const st = streaks(); const n = st.cur;
  x.shadowColor = "rgba(245,197,90,.5)"; x.shadowBlur = 80; rr(W / 2 - 170, 240, 340, 340, 90); x.fillStyle = gold(W / 2 - 170, 240, 340); x.fill(); x.shadowBlur = 0; cross(W / 2, 410, 70, 26);
  x.fillStyle = "#F5C55A"; x.font = "700 220px 'Space Grotesk', sans-serif"; x.fillText(String(n), W / 2, 860);
  x.fillStyle = "#E8ECF8"; x.font = "700 60px 'Space Grotesk', sans-serif"; x.fillText(t("cardDays"), W / 2, 950);
  // this month grid
  const m = mkey(today), s0 = parse(m); x.fillStyle = "#93A0C4"; x.font = "600 38px Inter, sans-serif"; x.fillText(cap(monthName(s0)) + " " + s0.getFullYear() + " · " + t("ofFull", { a: fullIn(m), b: daysIn(m, false) }), W / 2, 1060);
  const cs = 92, gap = 12, gx = (W - (7 * cs + 6 * gap)) / 2; let gy = 1100; const off = (s0.getDay() + 6) % 7; const d = new Date(s0); let i = off;
  while (d.getMonth() === s0.getMonth()) { const k = key(d), col = i % 7, row = Math.floor(i / 7), px = gx + col * (cs + gap), py = gy + row * (cs + gap), sv = state(k);
    rr(px, py, cs, cs, 22); if (sv === 2) { x.fillStyle = gold(px, py, cs); x.fill(); cross(px + cs / 2, py + cs / 2, 19, 9); } else { x.fillStyle = inRange(d) ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.025)"; x.fill(); x.fillStyle = sv > 0 ? "#7AA2FF" : "rgba(232,236,248,.55)"; x.font = "700 34px 'Space Grotesk', sans-serif"; x.fillText(String(d.getDate()), px + cs / 2, py + cs / 2 + 12); }
    d.setDate(d.getDate() + 1); i++; }
  x.fillStyle = "#F5C55A"; x.font = "700 64px Caveat, cursive"; x.fillText(t("cardDare"), W / 2, 1790);
  x.fillStyle = "#93A0C4"; x.font = "500 34px Inter, sans-serif"; x.fillText(APP_URL, W / 2, 1862);
  return await new Promise(r => c.toBlob(r, "image/png"));
}
async function shareCard() {
  const blob = await makeCard(); const name = "hedef-takvimi-seri.png"; const text = t("cardText", { n: streaks().cur, u: "https://" + APP_URL });
  if (NATIVE && PL.Filesystem && PL.Share) { try { const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); }); const w = await PL.Filesystem.writeFile({ path: name, data: b64, directory: "CACHE" }); await PL.Share.share({ text, url: w.uri, dialogTitle: t("dare") }); } catch (e) {} return; }
  const file = new File([blob], name, { type: "image/png" });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  try { await navigator.clipboard.writeText(text); toast(t("cardCopied")); } catch (e) {}
}

// ---------- smoke-free savings ----------
function money(n, cur) { const c = cur || (S.settings.smoke && S.settings.smoke.cur) || "₺"; const v = Math.round(n).toLocaleString(locale()); return /^[₺€]|TL/.test(c) || c.length > 1 ? v + " " + c : c + v; }
// exchange rates: fetched once a day (no personal data is sent), manual override in Settings
const CODE = { "₺": "TRY", "$": "USD", "€": "EUR", "£": "GBP" };
function rateKey(f, to) { return (CODE[f] || f) + "_" + (CODE[to] || to); }
function getRate(f, to) { if (f === to) return 1; S.rates = S.rates || {}; const r = S.rates[rateKey(f, to)]; if (!r || r.d !== key(today)) fetchRate(f, to); return r ? r.r : 0; }
const pending = {};
function fetchRate(f, to) {
  const k = rateKey(f, to), [b, s] = k.split("_"); if (pending[k] || !CODE[f] || !CODE[to]) return; const old = S.rates[k]; if (old && old.manual) return; pending[k] = 1;
  fetch("https://api.frankfurter.dev/v1/latest?base=" + b + "&symbols=" + s).then(r => r.json()).then(j => { const v = j && j.rates && j.rates[s]; if (v > 0) { S.rates[k] = { r: v, d: key(today) }; save(); renderInvest(); if (view === "set") renderSettings(); } }).catch(() => {}).finally(() => { delete pending[k]; });
}
function money2(n, c) { const v = n.toLocaleString(locale(), { maximumFractionDigits: n < 100 ? 2 : 0 }); return /^[₺€]|TL/.test(c) || c.length > 1 ? v + " " + c : c + v; }
function renderInvest() {
  const iv = S.settings.invest, box = $("invCard"); if (!iv || !(iv.amount > 0)) { box.hidden = true; return; } box.hidden = false;
  S.invest = S.invest || {}; const m = mkey(parse(sel)); const done = S.invest[m] || 0; let total = 0; for (const k in S.invest) total += S.invest[k];
  $("ivT").textContent = t("invTitle", { m: cap(monthName(parse(m))) });
  $("ivM").textContent = t("invOf", { a: money2(done, iv.cur), b: money2(iv.amount, iv.cur) });
  $("ivBar").style.width = Math.min(100, done / iv.amount * 100) + "%";
  $("ivH").textContent = (done >= iv.amount ? t("invDone") + " " : "") + t("invTotal", { t: money2(total, iv.cur) }) + " " + t("invYear", { y: money(iv.amount * 12, iv.cur) });
  // smoke-free money of this month that hasn't been moved into investing yet
  const sm = S.settings.smoke, sh = habits().find(x => x.kind === "smoke"); const btn = $("ivSmoke");
  let avail = 0, conv = 0;
  if (sm && sh) { const ids = smokeIds(); let n = 0; for (const k in S.days) { const dh = S.days[k].h || {}; if (k.startsWith(m) && [...ids].some(i => dh[i])) n++; } S.smokeMoved = S.smokeMoved || {}; avail = n * sm.packs * sm.price - (S.smokeMoved[m] || 0); conv = avail * getRate(sm.cur, iv.cur); }
  btn.hidden = !(avail > 0 && conv > 0);
  if (!btn.hidden) { const same = sm.cur === iv.cur; btn.textContent = t("invFromSmoke", { m: same ? money(conv, iv.cur) : money2(conv, iv.cur) + " (" + money(avail, sm.cur) + ")" }); btn.dataset.a = conv; btn.dataset.s = avail; }
}
function renderSmoke() {
  const sm = S.settings.smoke, h = habits().find(x => x.kind === "smoke"), ids = smokeIds(); const box = $("smokeCard");
  if (!sm || !h) { box.hidden = true; return; } box.hidden = false;
  const perDay = sm.packs * sm.price; let n = 0; for (const k in S.days) { const dh = S.days[k].h || {}; if ([...ids].some(i => dh[i])) n++; }
  $("smT").textContent = t("smokeTitle", { n }); $("smM").textContent = n ? t("smokeSaved", { m: money(n * perDay) }) : t("smokeZero", { m: money(perDay) });
  $("smH").textContent = t("smokeHint", { mo: money(perDay * 30), y: money(perDay * 365) }) + (S.settings.invest ? " " + t("smokeToInv") : "");
}

// ---------- TODAY ----------
let sel = key(today);
function renderToday() {
  const d = parse(sel); const isToday = sel === key(today);
  $("hello").textContent = S.settings.name ? t("hello", { n: S.settings.name }) : t("helloAnon");
  $("tToday").textContent = d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
  $("dToday").hidden = isToday;
  $("dPrev").disabled = parse(sel) <= start();
  seed(sel);
  const v = day(sel) || {};
  // habits
  const hc = $("hChecks"); hc.textContent = "";
  habitsOn(sel).forEach(h => hc.appendChild(checkRow(h.name, v.h && v.h[h.id], () => { const x = ensureDay(sel); if (x.h[h.id]) delete x.h[h.id]; else x.h[h.id] = true; cleanDay(sel); changed(); }, null, styleOf(h.name))));
  // tasks
  const tc = $("tChecks"); tc.textContent = "";
  (v.tasks || []).forEach(task => tc.appendChild(checkRow((task.time ? task.time + " · " : "") + task.t, task.done, () => { task.done = !task.done; changed(); }, () => { const x = ensureDay(sel); x.tasks = x.tasks.filter(y => y.id !== task.id); cleanDay(sel); changed(); }, styleOf(task.t))));
  $("planEmpty").hidden = !!(v.tasks && v.tasks.length);
  renderQuote(); renderYesterday(isToday);
  for (const f of ["wake", "sleep", "note"]) { const e = $(f); if (document.activeElement !== e) e.value = v[f] || ""; }
  // hero
  const s = state(sel); const hsel = habitsOn(sel); const total = hsel.length + (v.tasks || []).length;
  const done = hsel.filter(h => v.h && v.h[h.id]).length + (v.tasks || []).filter(x => x.done).length;
  const p = s === 2 ? 1 : (total ? done / total : 0);
  const C = 2 * Math.PI * 44; $("arc").style.strokeDasharray = (C * p).toFixed(1) + " " + C.toFixed(1);
  $("bigPct").textContent = Math.round(p * 100) + "%";
  const wasOn = $("bigCell").classList.contains("on");
  $("bigCell").classList.toggle("on", s === 2);
  $("hStat").textContent = s === 2 ? t("dayDone") : t("dayLeft", { n: total - done });
  renderSmoke(); renderInvest();
  const st = streaks(); $("sStreak").textContent = st.cur; $("sBest").textContent = st.best;
  const rm = runMap(); const tr = tier(rm[sel] || 0);
  $("bigCell").classList.remove("s1", "s2", "s3"); if (tr) $("bigCell").classList.add(tr);
  const mile = MILES.filter(n => st.cur >= n).pop();
  $("badge").hidden = !mile; if (mile) $("badge").textContent = t("badge", { n: st.cur });
  if (s === 2 && !wasOn && isToday && renderToday.armed) { burst(); if (MILES.includes(st.cur)) toast(t("milestone", { n: st.cur })); }
  renderToday.armed = true;
  const m = mkey(today), dn = daysIn(m, true); $("sMonth").textContent = dn ? Math.round(fullIn(m) / dn * 100) + "%" : "–";
}
let qOff = 0, qKey = "", qAnim = "";
function renderQuote() {
  const card = $("qCard"); card.hidden = !showQuotes(); if (card.hidden) return;
  if (qKey !== sel) { if (qKey) qAnim = "qin"; qKey = sel; qOff = 0; }
  const q = quoteFor(sel, qOff); if (!q) { card.hidden = true; return; }
  $("qCat").textContent = t(QCAT[q.c]); $("qTx").textContent = q.t; card.dataset.c = q.c;
  card.classList.remove("qin", "qflip"); if (qAnim) { void card.offsetWidth; card.classList.add(qAnim); qAnim = ""; }
}
$("qNext").onclick = () => { haptic(); qOff++; qAnim = "qflip"; renderQuote(); };
// forgot to tick yesterday? offer to go back (past days are fully editable)
function renderYesterday(isToday) {
  const bar = $("yBar"), note = $("pastNote"); const y = new Date(today); y.setDate(y.getDate() - 1); const yk = key(y);
  const past = parse(sel) < today; note.hidden = !past;
  if (past) note.textContent = t("pastNote", { d: parse(sel).toLocaleDateString(locale(), { day: "numeric", month: "long" }) });
  let show = false, left = 0;
  if (isToday && y >= start() && S.settings.yHide !== yk) {
    const v = day(yk) || {}, hs = habitsOn(yk);
    left = hs.filter(h => !(v.h && v.h[h.id])).length + (v.tasks || []).filter(x => !x.done).length;
    show = left > 0 && state(yk) !== 2 && (hs.length + (v.tasks || []).length) > 0;
  }
  bar.hidden = !show;
  if (show) $("yTitle").textContent = t("yBarT", { d: y.toLocaleDateString(locale(), { day: "numeric", month: "long" }), n: left });
}
$("yGo").onclick = () => { const y = new Date(today); y.setDate(y.getDate() - 1); sel = key(y); renderToday(); scrollTo({ top: 0, behavior: "smooth" }); };
$("yX").onclick = () => { const y = new Date(today); y.setDate(y.getDate() - 1); S.settings.yHide = key(y); save(); renderToday(); };
function shiftDay(n) { const d = parse(sel); d.setDate(d.getDate() + n); if (d < start()) return; sel = key(d); renderToday(); }
$("dareBtn").onclick = () => { haptic(); shareCard(); };
$("dPrev").onclick = () => shiftDay(-1); $("dNext").onclick = () => shiftDay(1); $("dToday").onclick = () => { sel = key(today); renderToday(); };
$("invForm").onsubmit = e => { e.preventDefault(); const v = +$("ivIn").value; if (!v) return; S.invest = S.invest || {}; const m = mkey(parse(sel)); S.invest[m] = Math.max(0, (S.invest[m] || 0) + v); if (!S.invest[m]) delete S.invest[m]; $("ivIn").value = ""; save(); renderInvest(); haptic(); };
$("ivSmoke").onclick = () => { const v = +$("ivSmoke").dataset.a || 0, s = +$("ivSmoke").dataset.s || 0; if (!v) return; const m = mkey(parse(sel)); S.invest = S.invest || {}; S.smokeMoved = S.smokeMoved || {}; S.invest[m] = Math.round(((S.invest[m] || 0) + v) * 100) / 100; S.smokeMoved[m] = (S.smokeMoved[m] || 0) + s; save(); renderInvest(); haptic(); toast(t("invMoved", { m: money2(v, S.settings.invest.cur) })); };
$("taskForm").onsubmit = e => { e.preventDefault(); const v = $("taskIn").value.trim(); if (!v) return; ensureDay(sel).tasks.push({ id: uid(), t: v, done: false }); $("taskIn").value = ""; changed(); $("taskIn").focus(); };
let fT; ["wake", "sleep", "note"].forEach(f => $(f).addEventListener("input", () => { const k = sel; clearTimeout(fT); fT = setTimeout(() => { const x = ensureDay(k); x[f] = $(f).value; ["wake", "sleep", "note"].forEach(g => { if (!x[g]) delete x[g]; }); cleanDay(k); save(); }, 500); }));
function changed() { save(); renderToday(); if (!$("v-cal").hidden) renderCal(); }

// confetti of tiny gold ✗ when the day completes
function burst() {
  if (reduce) return; const host = $("bigCell").getBoundingClientRect();
  for (let i = 0; i < 18; i++) { const s = document.createElement("span"); s.textContent = "✗"; Object.assign(s.style, { position: "fixed", left: host.left + host.width / 2 + "px", top: host.top + host.height / 2 + "px", color: i % 2 ? "#F5C55A" : "#E39B2D", fontWeight: "800", fontSize: (12 + Math.random() * 14) + "px", pointerEvents: "none", zIndex: 800, transition: "transform 1s cubic-bezier(.2,.8,.2,1), opacity 1s" }); document.body.appendChild(s);
    const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 90; requestAnimationFrame(() => { s.style.transform = `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px) rotate(${Math.random() * 360}deg)`; s.style.opacity = "0"; }); setTimeout(() => s.remove(), 1100); }
}

// ---------- CALENDAR ----------
let MLIST = [], idx = 0, cur = mkey(today);
function ringSVG(p) { const r = 22, c = 2 * Math.PI * r; return '<svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="' + r + '" stroke="rgba(255,255,255,.1)" stroke-width="5" fill="none"/><circle cx="28" cy="28" r="' + r + '" stroke="#F5C55A" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '" transform="rotate(-90 28 28)"/></svg>'; }
function partSVG(p) { const r = 17, c = 2 * Math.PI * r; return '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="' + r + '" stroke="#7AA2FF" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '" transform="rotate(-90 20 20)"/></svg>'; }
function buildRing() {
  MLIST = monthList(); idx = Math.max(0, MLIST.indexOf(cur)); if (MLIST.indexOf(cur) < 0) { idx = MLIST.indexOf(mkey(today)); if (idx < 0) idx = 0; cur = MLIST[idx]; }
  const ring = $("ring"); ring.textContent = "";
  MLIST.forEach((m, i) => { const d = parse(m); const b = document.createElement("button"); b.className = "tile"; b.type = "button"; b.dataset.i = i; b.setAttribute("aria-label", monthName(d) + " " + d.getFullYear()); b.innerHTML = '<span class="rs"></span><span class="mn"></span><span class="y"></span><span class="pct"></span>'; b.querySelector(".mn").textContent = cap(monthName(d)); b.querySelector(".y").textContent = d.getFullYear(); b.onclick = () => go(i); ring.appendChild(b); });
}
function paintRing() {
  const sp = innerWidth < 560 ? 92 : 128;
  document.querySelectorAll(".tile").forEach(tl => { const i = +tl.dataset.i, o = i - idx, a = Math.abs(o);
    tl.style.transform = "translateX(" + (o * sp - Math.sign(o) * Math.max(0, a - 1) * sp * .35) + "px) translateZ(" + (-a * 90) + "px) rotateY(" + (-Math.sign(o) * Math.min(a, 1) * 42) + "deg)";
    tl.style.zIndex = String(100 - a); tl.style.opacity = a > 3 ? "0" : String(1 - a * .18); tl.style.pointerEvents = a > 3 ? "none" : "auto"; tl.tabIndex = a <= 1 ? 0 : -1;
    const m = MLIST[i], tot = daysIn(m, false), dn = fullIn(m); tl.querySelector(".rs").innerHTML = ringSVG(tot ? dn / tot : 0); tl.querySelector(".pct").textContent = dn + "/" + tot; tl.classList.toggle("sel", i === idx); });
  $("mPrev").disabled = idx === 0; $("mNext").disabled = idx === MLIST.length - 1;
}
function go(i) { idx = Math.max(0, Math.min(MLIST.length - 1, i)); cur = MLIST[idx]; renderCal(); }
function renderYears() {
  const y0 = start().getFullYear(), y1 = lastYear(), cy = +cur.slice(0, 4); const n = $("years"); n.textContent = "";
  for (let y = y0; y <= y1; y++) { const b = document.createElement("button"); b.className = "chip"; b.type = "button"; b.textContent = y; b.setAttribute("aria-pressed", y === cy ? "true" : "false"); b.onclick = () => { const i = MLIST.findIndex(m => m.startsWith(y + "-")); go(i < 0 ? 0 : i); }; n.appendChild(b); }
}
function renderDow() { const n = $("dow"); n.textContent = ""; const base = new Date(2024, 0, 1); for (let i = 0; i < 7; i++) { const d = new Date(base); d.setDate(1 + i); const s = document.createElement("span"); s.textContent = d.toLocaleDateString(locale(), { weekday: "short" }).replace(".", ""); n.appendChild(s); } }
function renderMonth() {
  const s = parse(cur); const box = $("days"); box.textContent = ""; const rm = runMap();
  for (let i = 0; i < (s.getDay() + 6) % 7; i++) { const p = document.createElement("span"); p.className = "cell pad"; box.appendChild(p); }
  const d = new Date(s);
  while (d.getMonth() === s.getMonth()) { const k = key(d), ok = inRange(d); const b = document.createElement("button"); b.type = "button"; b.className = "cell"; b.dataset.k = k;
    if (!ok) { b.classList.add("off"); b.disabled = true; } if (+d === +today) b.classList.add("today");
    const st = state(k); if (st === 2) { b.classList.add("on"); const tr = tier(rm[k] || 0); if (tr) b.classList.add(tr); }
    b.setAttribute("aria-label", d.toLocaleDateString(locale(), { day: "numeric", month: "long" }) + (st === 2 ? " ✗" : ""));
    b.innerHTML = '<span class="f">' + (st > 0 && st < 2 ? partSVG(st) : "") + d.getDate() + '</span><span class="b">' + XP + "<small>" + d.getDate() + "</small></span>";
    box.appendChild(b); d.setDate(d.getDate() + 1); }
  const tot = daysIn(cur, false), dn = fullIn(cur);
  $("mTitle").textContent = cap(monthName(s)) + " " + s.getFullYear(); $("mInfo").textContent = t("ofFull", { a: dn, b: tot }); $("mBar").style.width = (tot ? dn / tot * 100 : 0) + "%";
}
$("days").addEventListener("click", e => { const b = e.target.closest(".cell[data-k]"); if (b && !b.disabled) { sel = b.dataset.k; show("today"); } });
function schedIn(h, m) { const s0 = parse(m); let n = 0; const d = new Date(s0); while (d.getMonth() === s0.getMonth()) { const k = key(d); if (inRange(d) && (!h.since || h.since <= k) && (!h.until || k < h.until) && onDay(h, k)) n++; d.setDate(d.getDate() + 1); } return n; }
function renderBars() {
  const box = $("hbars"); box.textContent = ""; const el = daysIn(cur, false);
  const mEnd = key(new Date(parse(cur).getFullYear(), parse(cur).getMonth() + 1, 0));
  S.settings.habits.filter(h => (!h.since || h.since <= mEnd) && (!h.until || h.until > cur + "-01")).forEach(h => { let n = 0; for (const k in S.days) if (k.startsWith(cur) && S.days[k].h && S.days[k].h[h.id]) n++;
    const el = schedIn(h, cur);
    const r = document.createElement("div"); r.className = "hrow"; const a = document.createElement("span"); a.textContent = h.name; const bar = document.createElement("span"); bar.className = "bar"; const i = document.createElement("i"); i.style.width = (el ? Math.min(100, n / el * 100) : 0) + "%"; bar.appendChild(i); const b = document.createElement("b"); b.textContent = t("habitsCount", { a: n, b: el }); r.append(a, bar, b); box.appendChild(r); });
}
function renderHeat() {
  const y = +cur.slice(0, 4); const h = $("heat"); h.textContent = "";
  const s = new Date(Math.max(+new Date(y, 0, 1), +start())); s.setDate(s.getDate() - (s.getDay() + 6) % 7); const e = new Date(y, 11, 31); e.setDate(e.getDate() + (6 - (e.getDay() + 6) % 7));
  for (const d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) { const q = document.createElement("button"); q.type = "button"; q.className = "hq"; const k = key(d);
    if (d.getFullYear() !== y || !inRange(d)) { q.classList.add("off"); q.disabled = true; q.tabIndex = -1; }
    else { const st = state(k); if (st === 2) q.classList.add("on"); else if (st > 0) q.classList.add("p"); q.title = d.toLocaleDateString(locale(), { day: "numeric", month: "long" }); q.setAttribute("aria-label", q.title); q.onclick = () => { const i = MLIST.indexOf(k.slice(0, 7)); if (i >= 0) go(i); }; }
    if (+d === +today) q.classList.add("t"); h.appendChild(q); }
}
function renderCal() { if (!MLIST.length || MLIST.indexOf(cur) < 0) buildRing(); renderYears(); paintRing(); renderMonth(); renderBars(); renderHeat(); }
$("mPrev").onclick = () => go(idx - 1); $("mNext").onclick = () => go(idx + 1);
let sx = null; $("stage").addEventListener("pointerdown", e => { sx = e.clientX; }); $("stage").addEventListener("pointerup", e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1)); });
addEventListener("resize", () => { if (!$("v-cal").hidden) paintRing(); });

// ---------- GOALS ----------
let gm = mkey(today);
const MF = ["goals", "good", "bad", "learned"], YF = { ygood: "good", ybad: "bad", ylearned: "learned", ynext: "next" };
function renderGoals() {
  $("aiBox").hidden = true;
  const d = parse(gm), y = d.getFullYear(); const list = monthList();
  $("gTitle").textContent = cap(monthName(d)) + " " + y; $("gLabel").textContent = t("monthGoals", { m: cap(monthName(d)) });
  $("gPrev").disabled = list.indexOf(gm) <= 0; $("gNext").disabled = list.indexOf(gm) >= list.length - 1;
  const v = S.months[gm] || {}; MF.forEach(f => { const e = $(f); if (document.activeElement !== e) e.value = v[f] || ""; });
  const yv = S.years[y] || {}; for (const f in YF) { const e = $(f); if (document.activeElement !== e) e.value = yv[YF[f]] || ""; }
  $("yTitle").textContent = t("yearReview", { y }); $("gSaved").textContent = "";
}
function shiftMonth(n) { const l = monthList(); const i = l.indexOf(gm) + n; if (i < 0 || i >= l.length) return; gm = l[i]; renderGoals(); }
$("gPrev").onclick = () => shiftMonth(-1); $("gNext").onclick = () => shiftMonth(1);
let gT;
MF.forEach(f => $(f).addEventListener("input", () => { const m = gm; clearTimeout(gT); gT = setTimeout(() => { const v = {}; MF.forEach(x => { const val = $(x).value; if (val) v[x] = val; }); if (Object.keys(v).length) S.months[m] = v; else delete S.months[m]; save(); $("gSaved").textContent = t("saved"); }, 500); }));
for (const f in YF) $(f).addEventListener("input", () => { const y = parse(gm).getFullYear(); clearTimeout(gT); gT = setTimeout(() => { const v = {}; for (const x in YF) { const val = $(x).value; if (val) v[YF[x]] = val; } if (Object.keys(v).length) S.years[y] = v; else delete S.years[y]; save(); }, 500); });

// ---------- WEEKLY PLANNER (plan each day of a week freely; 🔁 items repeat every week) ----------
const WD = [1, 2, 3, 4, 5, 6, 0];
let wOff = 0; // weeks from the current week
let popId = null, wAnim = "enter"; // one-shot animation hooks
function monday(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }
function weekList(dow) { const W = S.settings.week = S.settings.week || {}; return W[dow] = W[dow] || []; }
const dayName = (d, fmt) => d.toLocaleDateString(locale(), { weekday: fmt || "long" });
function findTpl(wid) { const W = S.settings.week || {}; for (const k in W) { const it = (W[k] || []).find(x => x.id === wid); if (it) return [k, it]; } return [null, null]; }
// keep unfinished, today-or-later copies of a repeating item in step with it (or drop them)
function syncItem(it, gone, keep) {
  Object.keys(S.days).forEach(k => { if (parse(k) < today || k === keep) return; const d = S.days[k];
    d.tasks = (d.tasks || []).filter(tk => { if (tk.wid !== it.id || tk.done) return true; if (gone) return false; tk.t = it.t; tk.time = it.time || ""; return true; });
    d.tasks.sort(byTime); cleanDay(k); });
}
function wkDays() { const ws = monday(today); ws.setDate(ws.getDate() + wOff * 7); return WD.map((_, i) => { const d = new Date(ws); d.setDate(ws.getDate() + i); return d; }); }
function renderWeek() {
  const days = wkDays(), ws = days[0], we = days[6];
  const sameM = ws.getMonth() === we.getMonth();
  $("wTitle").textContent = ws.toLocaleDateString(locale(), sameM ? { day: "numeric" } : { day: "numeric", month: "short" }) + " – " + we.toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  $("wPrev").disabled = ws <= monday(start()); $("wNow").hidden = wOff === 0;
  const grid = $("wGrid"); grid.textContent = ""; let all = 0, done = 0;
  days.forEach((d, i) => {
    const k = key(d), dow = d.getDay(); if (d >= today) seed(k);
    const list = ((S.days[k] || {}).tasks || []).slice().sort(byTime);
    const past = d < today, isT = k === key(today), fut = d > today;
    all += list.length; done += list.filter(x => x.done).length;
    const col = el("div", "wday" + (isT ? " now" : "") + (past ? " past" : "")); col.style.setProperty("--i", i);
    const hd = el("div", "whd"); hd.append(el("b", "", dayName(d)), el("span", "", d.toLocaleDateString(locale(), { day: "numeric", month: "short" }))); col.appendChild(hd);
    if (showQuotes()) { const q = quoteFor(k); if (q) { const qp = el("p", "wq"); qp.dataset.c = q.c; qp.title = t(QCAT[q.c]); qp.textContent = q.t; col.appendChild(qp); } }
    const hs = habitsOn(k), hv = (S.days[k] || {}).h || {};
    all += hs.length; done += hs.filter(h => hv[h.id]).length;
    if (hs.length) { const hb = el("div", "whabs");
      hs.forEach(h => { const on = !!hv[h.id]; const c = el("button", "whc" + (on ? " on" : "") + (popId === "h" + k + h.id ? " pop" : "")); const hst = styleOf(h.name); const hsk = stk(hst); if (hsk) c.appendChild(hsk); c.appendChild(document.createTextNode(h.name)); paint(c, hst); c.type = "button"; c.setAttribute("role", "checkbox"); c.setAttribute("aria-checked", on ? "true" : "false"); c.disabled = fut;
        c.onclick = () => { haptic(); const x = ensureDay(k); if (x.h[h.id]) delete x.h[h.id]; else { x.h[h.id] = true; popId = "h" + k + h.id; } cleanDay(k); save(); renderWeek(); }; hb.appendChild(c); });
      col.appendChild(hb); }
    const box = el("div", "witems");
    if (!list.length && !hs.length) box.appendChild(el("p", "hint wfree", t("weekFree")));
    list.forEach(tk => {
      const row = el("div", "witem" + (tk.done ? " on" : "") + (popId === tk.id ? " pop" : "")); const tst = styleOf(tk.t); paint(row, tst);
      const ck = el("button", "wck"); ck.type = "button"; ck.setAttribute("role", "checkbox"); ck.setAttribute("aria-checked", tk.done ? "true" : "false"); ck.setAttribute("aria-label", tk.t); ck.disabled = fut;
      ck.onclick = () => { haptic(); tk.done = !tk.done; if (tk.done) popId = tk.id; save(); renderWeek(); };
      const body = el("div", "wbody");
      const tm = el("input", "wtm" + (tk.time ? "" : " empty")); tm.type = "time"; tm.value = tk.time || ""; tm.setAttribute("aria-label", tk.t);
      tm.addEventListener("change", () => { tk.time = tm.value; const [, it] = tk.wid ? findTpl(tk.wid) : []; if (it) { it.time = tm.value; syncItem(it, false, k); } ensureDay(k).tasks.sort(byTime); save(); renderWeek(); });
      const tx = el("textarea", "wtx"); tx.rows = 1; tx.value = tk.t; tx.maxLength = 100; tx.setAttribute("aria-label", tk.t);
      const fit = () => { tx.style.height = "auto"; tx.style.height = tx.scrollHeight + "px"; }; tx.addEventListener("input", fit); requestAnimationFrame(fit);
      tx.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); tx.blur(); } });
      tx.addEventListener("change", () => { const v = tx.value.trim(); if (!v) { tx.value = tk.t; return; } tk.t = v; const [, it] = tk.wid ? findTpl(tk.wid) : []; if (it) { it.t = v; syncItem(it, false, k); } save(); });
      const top = el("div", "wtop"); top.appendChild(tm); const tsk = stk(tst, "wstk"); if (tsk) top.appendChild(tsk); body.append(top, tx);
      const tools = el("div", "wtools2");
      const rp = el("button", "wrp" + (tk.wid && findTpl(tk.wid)[1] ? " on" : ""), "🔁"); rp.type = "button"; rp.setAttribute("aria-pressed", rp.classList.contains("on") ? "true" : "false"); rp.title = t(rp.classList.contains("on") ? "repeatOff" : "repeatOn"); rp.setAttribute("aria-label", rp.title + ": " + tk.t);
      rp.onclick = () => {
        const [dk, it] = tk.wid ? findTpl(tk.wid) : [];
        if (it) { S.settings.week[dk] = S.settings.week[dk].filter(y => y.id !== it.id); syncItem(it, true, k); delete tk.wid; toast(t("repeatOffT")); }
        else { const n = { id: uid(), t: tk.t, time: tk.time || "" }; weekList(dow).push(n); tk.wid = n.id; const x = ensureDay(k); x.wk = [...new Set([...(x.wk || []), n.id])]; toast(t("repeatOnT", { d: dayName(d) })); }
        save(); renderWeek(); };
      const x = el("button", "x wx", "✕"); x.type = "button"; x.setAttribute("aria-label", t("remove") + ": " + tk.t);
      x.onclick = () => { const dd = ensureDay(k); dd.tasks = dd.tasks.filter(y => y.id !== tk.id); cleanDay(k); save(); renderWeek(); };
      const pb = el("button", "wrp wpal", "🎨"); pb.type = "button"; pb.title = t("styPick"); pb.setAttribute("aria-label", t("styPick") + ": " + tk.t);
      pb.onclick = () => openPick({ kind: "tag", key: nz(tk.t), label: tk.t });
      tools.append(rp, pb, x); top.appendChild(tools); row.append(ck, body); box.appendChild(row);
    });
    col.appendChild(box);
    const f = el("form", "wadd"); const ti = el("input"); ti.type = "time"; ti.setAttribute("aria-label", "time");
    const ni = el("input"); ni.type = "text"; ni.maxLength = 100; ni.placeholder = t("weekAdd"); ni.setAttribute("aria-label", t("weekAdd") + " " + dayName(d));
    const ab = el("button", "btn", "+"); ab.setAttribute("aria-label", t("add"));
    f.append(ti, ni, ab);
    f.onsubmit = e => { e.preventDefault(); const v = ni.value.trim(); if (!v) return; const x = ensureDay(k); x.tasks.push({ id: uid(), t: v, time: ti.value, done: false }); x.tasks.sort(byTime); save();
      renderWeek(); const nf = $("wGrid").children[i].querySelector(".wadd input[type=text]"); if (nf) nf.focus(); };
    col.appendChild(f); grid.appendChild(col);
  });
  $("wSub").textContent = all ? t("weekDone", { a: done, b: all }) : "";
  renderMx(); popId = null;
  if (wAnim) { grid.className = "wgrid " + wAnim; wAnim = ""; } else grid.className = "wgrid";
}
// habit × weekday matrix: which days each habit is planned (applies from today)
function renderMx() {
  const box = $("wMx"); box.textContent = ""; const k = key(today); const base = monday(today);
  const head = el("div", "mxr mxh"); head.appendChild(el("span"));
  WD.forEach((dow, i) => { const d = new Date(base); d.setDate(base.getDate() + i); head.appendChild(el("span", "", dayName(d, "short").replace(".", ""))); });
  box.appendChild(head);
  habits().forEach(h => { const ds = hDays(h, k); const r = el("div", "mxr");
    const hst = styleOf(h.name); paint(r, hst);
    const nm = el("button", "mxn"); nm.type = "button"; nm.title = t("styPick") + ": " + h.name; const nb = el("b"); const nsk = stk(hst); if (nsk) nb.appendChild(nsk); nb.appendChild(document.createTextNode(h.name));
    nm.append(nb, el("small", "", ds.length === 7 ? t("everyDay") : ds.length ? t("perWeek", { n: ds.length }) : t("noDay"))); nm.onclick = () => openPick({ kind: "tag", key: nz(h.name), label: h.name }); r.appendChild(nm);
    WD.forEach((dow, i) => { const on = ds.includes(dow); const d = new Date(base); d.setDate(base.getDate() + i);
      const c = el("button", "mxc" + (on ? " on" : "") + (popId === "m" + h.id + dow ? " pop" : "")); c.type = "button"; c.setAttribute("role", "checkbox"); c.setAttribute("aria-checked", on ? "true" : "false"); c.setAttribute("aria-label", h.name + " · " + dayName(d));
      c.innerHTML = "<i></i>";
      c.onclick = () => { haptic(); const cur = hDays(h, k); const nx = on ? cur.filter(x => x !== dow) : [...cur, dow]; setHabitDays(h, nx); if (!on) popId = "m" + h.id + dow; save(); renderWeek(); };
      r.appendChild(c); });
    box.appendChild(r); });
}
$("wHabForm").onsubmit = e => { e.preventDefault(); const v = $("wHabIn").value.trim(); if (!v) return; S.settings.habits.push({ id: uid(), name: v, since: key(today) }); $("wHabIn").value = ""; save(); renderWeek(); };
// copy this week's own (non-repeating) tasks to the same days next week, unfinished
function copyNextWeek() {
  let n = 0; wkDays().forEach(d => { const src = (S.days[key(d)] || {}).tasks || []; const nd = new Date(d); nd.setDate(d.getDate() + 7); const nk = key(nd);
    const own = src.filter(tk => !tk.wid); if (!own.length) return; if (nd >= today) seed(nk); const x = ensureDay(nk); const have = new Set(x.tasks.map(y => (y.time || "") + "|" + y.t));
    own.forEach(tk => { const sig = (tk.time || "") + "|" + tk.t; if (have.has(sig)) return; x.tasks.push({ id: uid(), t: tk.t, time: tk.time || "", done: false }); have.add(sig); n++; }); x.tasks.sort(byTime); });
  save(); wOff++; wAnim = "from-r"; renderWeek(); toast(t("copiedWeek", { n }));
}
$("wPrev").onclick = () => { wOff--; wAnim = "from-l"; renderWeek(); };
$("wNext").onclick = () => { wOff++; wAnim = "from-r"; renderWeek(); };
$("wNow").onclick = () => { wAnim = wOff > 0 ? "from-l" : "from-r"; wOff = 0; renderWeek(); };
$("wCopy").onclick = copyNextWeek;
$("wPrint").onclick = () => { document.body.classList.add("printing"); document.title = t("weekPrintTitle"); setTimeout(() => { window.print(); document.body.classList.remove("printing"); document.title = t("appName"); }, 50); };
// this week's plan, day by day, for the AI prompt
function weekLines() {
  const base = monday(today); const out = [];
  WD.forEach((_, i) => { const d = new Date(base); d.setDate(base.getDate() + i); const k = key(d); if (d >= today) seed(k);
    const l = ((S.days[k] || {}).tasks || []).slice().sort(byTime); if (!l.length) return;
    out.push("- " + dayName(d) + ": " + l.map(it => (it.time ? it.time + " " : "") + it.t + (it.wid ? " (🔁)" : "")).join(", ")); });
  return out.length ? [t("aiWeek"), ...out, ""] : [];
}

// ---------- AI prompt (user pastes it into their own AI app: no cost, no server) ----------
function aiPrompt() {
  const s = S.settings, A = s.answers || {}, QS = t("QS"), parts = t("parts"), m = mkey(today);
  const yes = Object.keys(A.yes || {}).filter(k => QS[k]).map(k => { const q = QS[k], i = A.yes[k]; return "- " + q.q + " → " + t("yes").replace(/\s*\S+$/, "") + (q.amts && q.amts[i] ? " (" + q.amts[i] + ")" : ""); });
  const L = [t("aiP0", { n: s.name || "-" }), "",
    t("aiP1"), (A.goal || "").trim() || "-", "",
    t("aiP2", { w: A.wake || "-", s: A.sleep || "-", p: (parts[A.part || 0] || "").replace(/^\S+\s/, "") }), "",
    t("aiP3"), ...(yes.length ? yes : ["-"]), "",
    t("aiP4"), ...habits().map(h => { const ds = hDays(h, key(today)); return "- " + h.name + (ds.length < 7 ? " " + t("aiDays", { d: WD.filter(x => ds.includes(x)).map(x => { const d = new Date(2024, 0, x === 0 ? 7 : x); return dayName(d, "short"); }).join(", ") }) : ""); }), "",
    t("aiP5"), ...(s.routine || []).slice().sort((a, b) => (a.time || "").localeCompare(b.time || "")).map(r => "- " + (r.time ? r.time + " " : "") + r.t), "",
    ...weekLines(), 
    t("aiP6"), ((S.months[m] || {}).goals || "-").trim(), "",
    t("aiP7")];
  if (s.invest) L.splice(L.length - 1, 0, t("aiInv", { a: money2(s.invest.amount, s.invest.cur) }), "");
  return L.join("\n");
}
$("aiBtn").onclick = () => { const p = aiPrompt(); $("aiText").value = p; $("aiBox").hidden = false; const q = encodeURIComponent(p);
  $("aiClaude").href = "https://claude.ai/new?q=" + q; $("aiGpt").href = "https://chatgpt.com/?q=" + q; copyAi(); };
async function copyAi() { try { await navigator.clipboard.writeText($("aiText").value); toast(t("aiCopied")); } catch (e) { $("aiText").select(); } }
$("aiCopy").onclick = copyAi;
["aiClaude", "aiGpt", "aiGem"].forEach(id => $(id).addEventListener("click", e => { copyAi(); if (NATIVE && PL.App) { e.preventDefault(); location.href = $(id).href; } }));

// ---------- SETTINGS ----------
function langChips(host, onPick) { host.textContent = ""; LANGS.forEach(([c, n]) => { const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.setAttribute("role", "radio"); b.textContent = n; b.setAttribute("aria-pressed", c === (S ? S.settings.lang : host.dataset.cur) ? "true" : "false"); b.setAttribute("aria-checked", b.getAttribute("aria-pressed")); b.onclick = () => onPick(c); host.appendChild(b); }); }
function renderSettings() {
  langChips($("sLangs"), c => { S.settings.lang = c; save(); applyLang(c); renderAll(); });
  const n = $("sName"); if (document.activeElement !== n) n.value = S.settings.name || "";
  const box = $("hed"); box.textContent = "";
  habits().forEach(h => { const r = document.createElement("div"); r.className = "row"; const inp = document.createElement("input"); inp.type = "text"; inp.value = h.name; inp.maxLength = 60; inp.setAttribute("aria-label", h.name);
    inp.addEventListener("change", () => { h.name = inp.value.trim() || h.name; save(); renderSettings(); });
    const x = document.createElement("button"); x.className = "x"; x.type = "button"; x.textContent = "✕"; x.setAttribute("aria-label", t("remove") + ": " + h.name); x.disabled = habits().length <= 1;
    x.onclick = () => { retire(h); save(); renderSettings(); }; r.append(inp, x); box.appendChild(r); });
  $("remCard").hidden = !(NATIVE && PL.LocalNotifications); const rm = S.settings.remind || {}; $("remOn").setAttribute("aria-checked", rm.on ? "true" : "false"); $("remTime").value = rm.time || "21:00"; $("remTime").disabled = !rm.on;
  $("bMsg").textContent = ""; resetArm = false; $("resetBtn").textContent = t("reset");
  const iv = S.settings.invest; $("ivSet").hidden = !iv; if (iv) { $("ivAmt").value = iv.amount; $("ivCur").value = iv.cur; }
  const smx = S.settings.smoke, showRate = iv && smx && smx.cur !== iv.cur; $("rateRow").hidden = !showRate;
  if (showRate) { const r = getRate(smx.cur, iv.cur); $("rateLbl").textContent = t("rateLbl", { a: smx.cur, b: iv.cur }); if (document.activeElement !== $("rateIn")) $("rateIn").value = r ? +r.toPrecision(4) : ""; const rr = S.rates[rateKey(smx.cur, iv.cur)]; $("rateNote").textContent = rr ? (rr.manual ? t("rateManual") : t("rateAuto", { d: rr.d })) : t("rateNone"); }
  const sm = S.settings.smoke; $("smSet").hidden = !sm;
  if (sm) { $("smPacks").value = sm.packs; $("smPrice").value = sm.price; $("smCur").value = sm.cur; }
  const rb = $("rEd"); rb.textContent = ""; const R = S.settings.routine || (S.settings.routine = []);
  R.slice().sort((a, b) => (a.time || "").localeCompare(b.time || "")).forEach(it => { const r = document.createElement("div"); r.className = "row3";
    const tm = document.createElement("input"); tm.type = "time"; tm.value = it.time || ""; tm.setAttribute("aria-label", it.t); tm.addEventListener("change", () => { it.time = tm.value; save(); });
    const tx = document.createElement("input"); tx.type = "text"; tx.value = it.t; tx.maxLength = 100; tx.setAttribute("aria-label", it.t); tx.addEventListener("change", () => { it.t = tx.value.trim() || it.t; save(); });
    const x = document.createElement("button"); x.className = "x"; x.type = "button"; x.textContent = "✕"; x.setAttribute("aria-label", t("remove") + ": " + it.t); x.onclick = () => { S.settings.routine = R.filter(y => y.id !== it.id); save(); renderSettings(); };
    r.append(tm, tx, x); rb.appendChild(r); });
  renderRules(); renderThemes(); renderAcct();
}
$("routineForm").onsubmit = e => { e.preventDefault(); const v = $("rIn").value.trim(); if (!v) return; (S.settings.routine = S.settings.routine || []).push({ id: uid(), time: $("rTime").value, t: v }); $("rIn").value = ""; $("rTime").value = ""; save(); renderSettings(); };
$("redoBtn").onclick = () => wizard(true);
async function schedule() {
  const LN = PL.LocalNotifications; if (!LN) return; const rm = S.settings.remind || {};
  try { await LN.cancel({ notifications: [{ id: 1 }] }); } catch (e) {}
  if (!rm.on) return;
  const p = await LN.requestPermissions(); if (p.display !== "granted") { rm.on = false; save(); renderSettings(); toast(t("remDenied")); return; }
  const [hh, mm] = (rm.time || "21:00").split(":").map(Number);
  await LN.schedule({ notifications: [{ id: 1, title: t("notifTitle"), body: t("notifBody"), schedule: { on: { hour: hh, minute: mm }, allowWhileIdle: true } }] });
}
$("remOn").onclick = () => { const rm = S.settings.remind = S.settings.remind || { time: "21:00" }; rm.on = !rm.on; save(); renderSettings(); schedule(); };
$("remTime").addEventListener("change", () => { const rm = S.settings.remind = S.settings.remind || {}; rm.time = $("remTime").value || "21:00"; save(); schedule(); });
$("rateIn").addEventListener("change", () => { const iv = S.settings.invest, sm = S.settings.smoke; if (!iv || !sm) return; const v = +$("rateIn").value; S.rates = S.rates || {}; const k = rateKey(sm.cur, iv.cur); if (v > 0) S.rates[k] = { r: v, d: key(today), manual: true }; else delete S.rates[k]; save(); renderSettings(); });
["ivAmt", "ivCur"].forEach(id => $(id).addEventListener("change", () => { const iv = S.settings.invest; if (!iv) return; iv.amount = Math.max(0, +$("ivAmt").value || 0); iv.cur = $("ivCur").value.trim() || iv.cur; save(); }));
["smPacks", "smPrice", "smCur"].forEach(id => $(id).addEventListener("change", () => { const sm = S.settings.smoke; if (!sm) return; sm.packs = Math.max(0, +$("smPacks").value || 0); sm.price = Math.max(0, +$("smPrice").value || 0); sm.cur = $("smCur").value.trim() || sm.cur; save(); }));
$("sName").addEventListener("input", () => { S.settings.name = $("sName").value.trim(); save(); });
function retire(h) { const k = key(today); if (h.since === k) S.settings.habits = S.settings.habits.filter(y => y.id !== h.id); else h.until = k; }
$("habitForm").onsubmit = e => { e.preventDefault(); const v = $("habitIn").value.trim(); if (!v) return; S.settings.habits.push({ id: uid(), name: v, since: key(today) }); $("habitIn").value = ""; save(); renderSettings(); };
$("exportBtn").onclick = async () => {
  saveNow(); const json = JSON.stringify(S, null, 1); const name = "hedef-takvimi-" + key(today) + ".json";
  if (NATIVE && PL.Filesystem && PL.Share) { try { const w = await PL.Filesystem.writeFile({ path: name, data: json, directory: "CACHE", encoding: "utf8" }); await PL.Share.share({ title: name, url: w.uri, dialogTitle: t("exportBtn") }); } catch (e) {} return; }
  const file = new File([json], name, { type: "application/json" });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
};
// backup / transfer: a backup file is either the bare state (old) or {app, v, data, bg} (transfer file)
function readImport(txt) {
  let d = JSON.parse(txt), bg = "";
  if (d && d.app === "hedef-takvimi" && d.data) { bg = typeof d.bg === "string" && d.bg.startsWith("data:image/") ? d.bg : ""; d = d.data; }
  if (!d || !d.settings || !Array.isArray(d.settings.habits) || typeof d.days !== "object") throw 0;
  d.months = d.months || {}; d.years = d.years || {}; return { d, bg };
}
function applyImport(r) {
  S = r.d; if (r.bg) { try { localStorage.setItem(BGKEY, r.bg); } catch (e) {} }
  saveNow(); applyTheme(); applyLang(S.settings.lang); renderAll(); if (window.__htSync) window.__htSync();
}
async function pickImport(f) { if (!f) return false; try { applyImport(readImport(await f.text())); return true; } catch (err) { return false; } }
$("importIn").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; $("bMsg").textContent = (await pickImport(f)) ? t("importOk") : t("importBad"); };
// "send to another device": one file with everything (incl. own background photo), shared straight to WhatsApp / mail / Drive
$("xferSend").onclick = async () => {
  saveNow(); const name = "hedef-takvimi-aktarim-" + key(today) + ".json";
  const json = JSON.stringify({ app: "hedef-takvimi", v: 1, made: new Date().toISOString(), data: S, bg: bgData() || undefined });
  if (NATIVE && PL.Filesystem && PL.Share) { try { const w = await PL.Filesystem.writeFile({ path: name, data: json, directory: "CACHE", encoding: "utf8" }); await PL.Share.share({ title: name, text: t("xferShareText"), url: w.uri, dialogTitle: t("xferSend") }); } catch (e) {} return; }
  const file = new File([json], name, { type: "application/json" });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name, text: t("xferShareText") }); $("xMsg").textContent = t("xferSent"); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  $("xMsg").textContent = t("xferSaved");
};
$("xferIn").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const ok = await pickImport(f); if (ok) toast(t("xferDone")); else $("xMsg").textContent = t("importBad"); };
let resetArm = false;
$("resetBtn").onclick = () => { if (!resetArm) { resetArm = true; $("resetBtn").textContent = t("resetConfirm"); return; } try { localStorage.removeItem(KEY); } catch (e) {} S = null; resetArm = false; showWelcome(); };

// ---------- style picker (color + sticker + pattern) ----------
let pk = null;
function pkSty() { return pk.kind === "rule" ? pk.rule : ((S.settings.tags || {})[pk.key] || autoSty(pk.label) || {}); }
function rerender() { if (view === "week") renderWeek(); else if (view === "today") renderToday(); else if (view === "set") renderSettings(); }
function setSty(ch) {
  if (pk.kind === "rule") Object.assign(pk.rule, ch);
  else { S.settings.tags = S.settings.tags || {}; const b = pkSty(); S.settings.tags[pk.key] = Object.assign({ c: b.c || "", i: b.i || "", p: b.p || "none" }, ch); }
  save(); drawPick(); rerender();
}
function openPick(target) { pk = target; drawPick(true); $("styOv").hidden = false; $("styClose").focus(); }
function drawPick(first) {
  const st = pkSty();
  $("styH").textContent = pk.kind === "rule" ? t("styRuleT") : pk.label;
  const pv = $("styPrev"); pv.className = "pkprev" + (first ? " spin" : " bump"); pv.removeAttribute("style"); delete pv.dataset.p; pv.textContent = "";
  const sk = stk(st); if (sk) pv.appendChild(sk); pv.appendChild(el("span", "", pk.kind === "rule" ? (pk.rule.w.split(",")[0] || "…").trim() : pk.label)); paint(pv, st);
  void pv.offsetWidth;
  const cs = $("styCols"); cs.textContent = "";
  ["", ...Object.keys(COLS)].forEach(c => { const b = el("button", "sw" + (c ? "" : " none")); b.type = "button"; if (c) b.style.background = COLS[c]; else b.textContent = "⊘";
    b.setAttribute("aria-pressed", (st.c || "") === c ? "true" : "false"); b.setAttribute("aria-label", c ? t("col_" + c) : t("styNone")); b.onclick = () => { haptic(); setSty({ c }); }; cs.appendChild(b); });
  const ss = $("styStk"); ss.textContent = "";
  ["", ...STK].forEach(i => { const b = el("button", "sk", i || "⊘"); b.type = "button"; b.setAttribute("aria-pressed", (st.i || "") === i ? "true" : "false"); b.setAttribute("aria-label", i || t("styNone")); b.onclick = () => { haptic(); setSty({ i }); }; ss.appendChild(b); });
  const ps = $("styPat"); ps.textContent = "";
  PATS.forEach(p => { const b = el("button", "pt"); b.type = "button"; paint(b, { c: st.c || "blue", p }); b.dataset.p = p; b.appendChild(el("span", "", t("pat_" + p)));
    b.setAttribute("aria-pressed", (st.p || "none") === p ? "true" : "false"); b.onclick = () => { haptic(); setSty({ p }); }; ps.appendChild(b); });
  $("styNote").textContent = pk.kind === "rule" ? t("styRuleNote") : t("styNote", { x: pk.label });
  $("styAuto").hidden = pk.kind === "rule" || !(S.settings.tags || {})[pk.key];
}
const closePick = () => { $("styOv").hidden = true; pk = null; if (view === "set") renderSettings(); };
$("styClose").onclick = closePick; $("styDone").onclick = closePick;
$("styOv").addEventListener("click", e => { if (e.target === $("styOv")) closePick(); });
addEventListener("keydown", e => { if (e.key === "Escape" && !$("styOv").hidden) closePick(); });
$("styAuto").onclick = () => { delete S.settings.tags[pk.key]; save(); drawPick(); rerender(); };

// settings: keyword templates
function renderRules() {
  const box = $("ruleEd"); box.textContent = "";
  rules().forEach((r, ix) => { const row = el("div", "rrow");
    const sw = el("button", "rsw"); sw.type = "button"; sw.setAttribute("aria-label", t("styPick")); const sk = stk(r); sw.appendChild(sk || el("span", "", "🎨")); paint(sw, r);
    sw.onclick = () => { const R = myRules(); openPick({ kind: "rule", rule: R[ix] }); };
    const inp = el("input"); inp.type = "text"; inp.value = r.w; inp.maxLength = 160; inp.setAttribute("aria-label", t("styWords"));
    inp.addEventListener("change", () => { const R = myRules(); R[ix].w = inp.value.trim() || R[ix].w; save(); });
    const x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", t("remove") + ": " + r.w);
    x.onclick = () => { const R = myRules(); R.splice(ix, 1); save(); renderRules(); };
    row.append(sw, inp, x); box.appendChild(row); });
  $("quoteOn").setAttribute("aria-checked", showQuotes() ? "true" : "false");
}
$("ruleForm").onsubmit = e => { e.preventDefault(); const v = $("ruleIn").value.trim(); if (!v) return; const R = myRules(); const ks = Object.keys(COLS);
  R.unshift({ id: uid(), w: v, c: ks[R.length % ks.length], i: "⭐", p: "dots" }); $("ruleIn").value = ""; save(); renderRules(); openPick({ kind: "rule", rule: R[0] }); };
$("ruleReset").onclick = () => { delete S.settings.rules; save(); renderRules(); toast(t("styResetT")); };
$("quoteOn").onclick = () => { S.settings.noQuote = !S.settings.noQuote; if (!S.settings.noQuote) delete S.settings.noQuote; save(); renderRules(); };

// ---------- themes (+ own photo background) ----------
const BGKEY = "hedefTakvimi:bg";
const THEMES = [
  { id: "night", bg: "linear-gradient(160deg,#1B2757,#080C18 70%)", pc: "rgba(255,255,255,.13)", c: "#080C18" },
  { id: "light", bg: "linear-gradient(160deg,#FFE7B8,#F6F1E7 55%,#DDE7FF)", pc: "rgba(255,255,255,.9)", c: "#F6F1E7" },
  { id: "paper", bg: "linear-gradient(rgba(70,110,200,.2) 1px,transparent 1px) 0 0/9px 9px,linear-gradient(90deg,rgba(70,110,200,.2) 1px,transparent 1px) 0 0/9px 9px,#FBFAF5", pc: "rgba(255,255,255,.92)", c: "#FBFAF5" },
  { id: "pink", bg: "linear-gradient(160deg,#FFD3E5,#FCEFF4 55%,#E5DAFF)", pc: "rgba(255,255,255,.9)", c: "#FCEFF4" },
  { id: "forest", bg: "linear-gradient(160deg,#14492F,#07130E 70%)", pc: "rgba(255,255,255,.13)", c: "#07130E" },
  { id: "ocean", bg: "linear-gradient(160deg,#0F4A63,#061219 70%)", pc: "rgba(255,255,255,.13)", c: "#061219" },
  { id: "sunset", bg: "linear-gradient(160deg,#6A2148,#7A3A16 45%,#140A16 85%)", pc: "rgba(255,255,255,.13)", c: "#140A16" },
  { id: "coffee", bg: "linear-gradient(160deg,#4A2E1A,#130D09 70%)", pc: "rgba(255,255,255,.13)", c: "#130D09" },
  { id: "black", bg: "#000", pc: "rgba(255,255,255,.12)", c: "#000000" }
];
function bgData() { try { return localStorage.getItem(BGKEY) || ""; } catch (e) { return ""; } }
function applyTheme(anim) {
  let th = (S && S.settings.theme) || "night"; const img = bgData();
  if (th === "photo" && !img) th = "night";
  const R = document.documentElement; const ct = S && S.settings.custom;
  if (th === "custom" && !ct) th = "night";
  CT_PROPS.forEach(k => R.style.removeProperty(k)); delete R.dataset.pat;
  if (th === "custom") { th = ct.mode === "light" ? "light" : "night"; customVars(ct).forEach(([k, v]) => R.style.setProperty(k, v)); if (ct.pat && ct.pat !== "none") R.dataset.pat = ct.pat; }
  R.dataset.theme = th;
  $("bgImg").style.backgroundImage = th === "photo" ? `url(${img})` : "";
  R.style.setProperty("--dim", (S && S.settings.bgDim) != null ? S.settings.bgDim : .55);
  const m = document.querySelector('meta[name="theme-color"]'); const T = THEMES.find(x => x.id === th); if (m) m.content = (S && S.settings.theme === "custom" && ct) ? ct.c2 : (T ? T.c : "#080C18");
  if (anim && !reduce) { document.body.classList.remove("themeflip"); void document.body.offsetWidth; document.body.classList.add("themeflip"); setTimeout(() => document.body.classList.remove("themeflip"), 700); }
}
function renderThemes() {
  const g = $("thGrid"); g.textContent = ""; const cur = S.settings.theme || "night"; const img = bgData();
  THEMES.forEach(T => { const b = el("button", "th"); b.type = "button"; b.setAttribute("aria-pressed", cur === T.id ? "true" : "false");
    const pv = el("span", "pv"); pv.style.background = T.bg; pv.style.setProperty("--pc", T.pc); pv.append(el("i"), el("i"), el("b", "", "✗"));
    b.append(pv, el("span", "", t("th_" + T.id))); b.onclick = () => { haptic(); S.settings.theme = T.id; save(); applyTheme(true); renderThemes(); }; g.appendChild(b); });
  { const ct = S.settings.custom; const cb = el("button", "th"); cb.type = "button"; cb.setAttribute("aria-pressed", cur === "custom" ? "true" : "false");
    const pv = el("span", "pv" + (ct ? "" : " ph"), ct ? "" : "🎨");
    if (ct) { pv.style.background = `radial-gradient(120% 80% at 50% 0%,${ct.c1},transparent 70%),${ct.c2}`; pv.style.setProperty("--pc", ct.mode === "light" ? "rgba(255,255,255,.85)" : "rgba(255,255,255,.13)"); pv.style.setProperty("--pg", ct.acc); pv.append(el("i"), el("i"), el("b", "", "✗")); }
    cb.append(pv, el("span", "", t("th_custom"))); cb.onclick = () => { haptic(); openCustom(); }; g.appendChild(cb); }
  const b = el("button", "th"); b.type = "button"; b.setAttribute("aria-pressed", cur === "photo" && img ? "true" : "false");
  const pv = el("span", "pv" + (img ? "" : " ph"), img ? "" : "📷"); if (img) { pv.style.background = `linear-gradient(rgba(6,9,20,.35),rgba(6,9,20,.35)),url(${img}) center/cover`; pv.style.setProperty("--pc", "rgba(12,16,30,.6)"); pv.append(el("i"), el("i"), el("b", "", "✗")); }
  b.append(pv, el("span", "", t("th_photo")));
  b.onclick = () => { haptic(); if (!img) { $("bgIn").click(); return; } S.settings.theme = "photo"; save(); applyTheme(true); renderThemes(); };
  g.appendChild(b);
  $("thPhoto").hidden = !(cur === "photo" && img);
  $("bgDim").value = S.settings.bgDim != null ? S.settings.bgDim : .55;
}
$("bgIn").addEventListener("change", () => {
  const f = $("bgIn").files[0]; $("bgIn").value = ""; if (!f) return;
  const url = URL.createObjectURL(f); const im = new Image();
  im.onload = () => { try {
      const M = 1600, k = Math.min(1, M / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); let q = .82, d = c.toDataURL("image/jpeg", q); while (d.length > 900000 && q > .4) { q -= .12; d = c.toDataURL("image/jpeg", q); }
      localStorage.setItem(BGKEY, d); S.settings.theme = "photo"; save(); applyTheme(true); renderThemes(); toast(t("bgOk"));
    } catch (e) { toast(t("bgErr")); } URL.revokeObjectURL(url); };
  im.onerror = () => { URL.revokeObjectURL(url); toast(t("bgErr")); };
  im.src = url;
});
$("bgDim").addEventListener("input", () => { S.settings.bgDim = +$("bgDim").value; document.documentElement.style.setProperty("--dim", S.settings.bgDim); save(); });
$("bgDel").onclick = () => { try { localStorage.removeItem(BGKEY); } catch (e) {} S.settings.theme = "night"; save(); applyTheme(true); renderThemes(); };

// custom theme builder
const CT_PROPS = ["--bg", "--bgfx", "--gold", "--gold2", "--ink", "--sheet", "--toast", "--bar"];
const CT_DEF = { mode: "dark", c1: "#3B2A78", c2: "#0B0E1C", acc: "#F5C55A", pat: "none" };
const hexOk = h => /^#[0-9a-f]{6}$/i.test(h || "");
function mix(a, b, k) { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join(""); }
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); return .2126 * r + .7152 * g + .0722 * b; };
function customVars(c) {
  const light = c.mode === "light"; const P = { dots: `radial-gradient(rgba(var(--hi),.09) 1.3px,transparent 1.8px),`, grid: `linear-gradient(rgba(var(--hi),.06) 1px,transparent 1px),linear-gradient(90deg,rgba(var(--hi),.06) 1px,transparent 1px),`, stripes: `repeating-linear-gradient(135deg,rgba(var(--hi),.045) 0 10px,transparent 10px 22px),`, waves: `radial-gradient(circle at 50% 100%,transparent 9px,rgba(var(--hi),.07) 10px,rgba(var(--hi),.07) 11px,transparent 12px),` }[c.pat] || "";
  const toRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(",");
  return [["--bg", c.c2], ["--bgfx", `${P}radial-gradient(1000px 560px at 50% -10%,${c.c1} 0%,transparent 62%),radial-gradient(700px 480px at 100% 50%,${mix(c.c1, c.c2, .45)} 0%,transparent 60%)`],
    ["--gold", c.acc], ["--gold2", mix(c.acc, light ? "#000000" : "#7a2a00", .25)], ["--ink", lum(c.acc) > .55 ? "#2B1A00" : "#FFFFFF"],
    ["--sheet", mix(c.c2, light ? "#FFFFFF" : "#1A2240", .5)], ["--toast", mix(c.c2, light ? "#FFFFFF" : "#2A3360", .5)], ["--bar", toRgb(mix(c.c2, light ? "#FFFFFF" : "#000000", .2))]];
}
function openCustom() {
  if (!S.settings.custom) S.settings.custom = Object.assign({}, CT_DEF);
  S.settings.theme = "custom"; save(); applyTheme(true); drawCustom(); $("ctPasteF").hidden = true; $("ctOv").hidden = false; $("ctClose").focus();
}
function drawCustom() {
  const c = S.settings.custom;
  $("ctDark").setAttribute("aria-pressed", c.mode !== "light" ? "true" : "false"); $("ctLight").setAttribute("aria-pressed", c.mode === "light" ? "true" : "false");
  $("ctC1").value = c.c1; $("ctC2").value = c.c2; $("ctAcc").value = c.acc;
  const ps = $("ctPat"); ps.textContent = "";
  PATS.forEach(p => { const b = el("button", "pt"); b.type = "button"; paint(b, { c: "blue", p }); b.style.setProperty("--tca", c.c2); b.style.setProperty("--tcb", "rgba(255,255,255,.25)"); b.dataset.p = p; b.appendChild(el("span", "", t("pat_" + p)));
    b.setAttribute("aria-pressed", (c.pat || "none") === p ? "true" : "false"); b.onclick = () => { haptic(); c.pat = p; ctChanged(); }; ps.appendChild(b); });
}
function ctChanged() { save(); applyTheme(); drawCustom(); }
$("ctDark").onclick = () => { const c = S.settings.custom; if (c.mode === "light") { c.mode = "dark"; c.c2 = "#0B0E1C"; c.c1 = mix(c.c1, "#000000", .3); } ctChanged(); };
$("ctLight").onclick = () => { const c = S.settings.custom; if (c.mode !== "light") { c.mode = "light"; c.c2 = "#F7F3EA"; c.c1 = mix(c.c1, "#FFFFFF", .65); } ctChanged(); };
[["ctC1", "c1"], ["ctC2", "c2"], ["ctAcc", "acc"]].forEach(([id, k]) => $(id).addEventListener("input", () => { S.settings.custom[k] = $(id).value; save(); applyTheme(); }));
const ctCode = c => "HT1:" + btoa(JSON.stringify({ m: c.mode === "light" ? "l" : "d", a: c.c1, b: c.c2, x: c.acc, p: c.pat || "none" }));
function ctParse(s) { try { const j = JSON.parse(atob(s.trim().replace(/^HT1:/i, ""))); const c = { mode: j.m === "l" ? "light" : "dark", c1: j.a, c2: j.b, acc: j.x, pat: PATS.includes(j.p) ? j.p : "none" }; return hexOk(c.c1) && hexOk(c.c2) && hexOk(c.acc) ? c : null; } catch (e) { return null; } }
$("ctCopy").onclick = () => { const code = ctCode(S.settings.custom); (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(() => toast(t("ctCopied")), () => prompt("", code)); };
$("ctPasteBtn").onclick = () => { $("ctPasteF").hidden = false; $("ctCode").focus(); };
$("ctPasteF").onsubmit = e => { e.preventDefault(); const c = ctParse($("ctCode").value); if (!c) { toast(t("ctBad")); return; } S.settings.custom = c; $("ctCode").value = ""; $("ctPasteF").hidden = true; ctChanged(); toast(t("ctLoaded")); };
const closeCustom = () => { $("ctOv").hidden = true; if (view === "set") renderThemes(); };
$("ctDone").onclick = closeCustom; $("ctClose").onclick = closeCustom;
$("ctOv").addEventListener("click", e => { if (e.target === $("ctOv")) closeCustom(); });
addEventListener("keydown", e => { if (e.key === "Escape" && !$("ctOv").hidden) closeCustom(); });
// a theme code in the link (?theme=HT1:...) offers that theme
function ctFromLink() { try { const q = new URLSearchParams(location.search).get("theme"); if (q && S) { const c = ctParse(q); if (c) { S.settings.custom = c; S.settings.theme = "custom"; save(); applyTheme(); history.replaceState(null, "", location.pathname + location.hash); toast(t("ctLoaded")); } } } catch (e) {} }

// ---------- cloud: optional account + device sync (Firebase loads only when used) ----------
const FBCFG = { apiKey: "AIzaSyCt3Bb720wCu-V5FLmyYpTzmBctGEXto08", authDomain: "hedef-takvimi.firebaseapp.com", projectId: "hedef-takvimi", storageBucket: "hedef-takvimi.firebasestorage.app", messagingSenderId: "174980438666", appId: "1:174980438666:web:9b2582958eedea2b02ab73" };
const SYNCKEY = "hedefTakvimi:sync", MAILKEY = "hedefTakvimi:mail";
let FB = null, fbP = null, auth = null, db = null, user = null, unsub = null, pushT = null, CS = {}, syncState = "", firstSnap = true, pendingRefresh = false;
function csLoad() { try { CS = JSON.parse(localStorage.getItem(SYNCKEY)) || {}; } catch (e) { CS = {}; } CS.h = CS.h || {}; CS.u = CS.u || {}; CS.e = CS.e || {}; if (!CS.dev) CS.dev = uid(); }
function csSave() { try { localStorage.setItem(SYNCKEY, JSON.stringify(CS)); } catch (e) {} }
csLoad();
const CLOUD_OK = !NATIVE; // account + sync: web, phone (home-screen app) and Microsoft Store versions
const syncOn = () => !!(user && CS.on && S);
function fb() {
  if (fbP) return fbP;
  fbP = import("./vendor/firebase-13.4.0b.mjs").then(m => {
    FB = m; const app = FB.initializeApp(FBCFG); auth = FB.getAuth(app); db = FB.getFirestore(app);
    auth.languageCode = (S && S.settings.lang) || "tr";
    FB.onAuthStateChanged(auth, u => {
      user = u;
      if (u) { if (CS.uid && CS.uid !== u.uid) { CS.h = {}; CS.u = {}; CS.e = {}; } CS.uid = u.uid; CS.mail = u.email || ""; csSave(); if (CS.on) startSync(); }
      else stopSync();
      renderAcct(); onAuthBoards();
    });
    return FB;
  }).catch(e => { fbP = null; throw e; });
  return fbP;
}
// a "unit" is one syncable piece: settings, the rest (months/years/invest…), or one day
function units() {
  const o = {}; if (!S) return o;
  o.set = JSON.stringify(S.settings);
  const rest = {}; for (const k in S) if (k !== "settings" && k !== "days") rest[k] = S[k]; o.meta = JSON.stringify(rest);
  for (const k in S.days) o["d" + k] = JSON.stringify(S.days[k]);
  return o;
}
const loc = id => id === "set" || id === "meta" ? ["core", id] : ["m-" + id.slice(1, 8), id.slice(1)];
function markDirty() {
  if (!syncOn()) return; const cur = units(), now = Date.now();
  for (const id of new Set([...Object.keys(cur), ...Object.keys(CS.h)])) { const v = id in cur ? cur[id] : null; if (CS.h[id] !== v && !(v === null && CS.h[id] === undefined) && !CS.e[id]) CS.e[id] = now; }
  csSave(); clearTimeout(pushT); pushT = setTimeout(push, 1200); setSync("busy");
}
window.__htSync = markDirty;
async function push() {
  if (!syncOn()) return;
  const cur = units(), docs = {}, sent = {};
  for (const id of new Set([...Object.keys(cur), ...Object.keys(CS.h)])) {
    const v = id in cur ? cur[id] : null; if (CS.h[id] === v || (v === null && CS.h[id] === undefined)) { delete CS.e[id]; continue; }
    const t = CS.e[id] || Date.now(); const [dn, f] = loc(id); (docs[dn] = docs[dn] || {})[f] = { v, t, by: CS.dev }; sent[id] = [v, t];
  }
  if (!Object.keys(docs).length) { setSync("ok"); return; }
  if (!navigator.onLine) { setSync("off"); return; }
  try {
    const b = FB.writeBatch(db); for (const dn in docs) b.set(FB.doc(db, "users", user.uid, "data", dn), { u: docs[dn] }, { merge: true });
    await b.commit();
    for (const id in sent) { CS.h[id] = sent[id][0]; CS.u[id] = sent[id][1]; if (CS.e[id] && CS.e[id] <= sent[id][1]) delete CS.e[id]; }
    CS.last = Date.now(); csSave(); setSync("ok");
  } catch (e) { setSync("err"); }
}
function applyUnit(id, v) {
  if (id === "set") { if (v) S.settings = JSON.parse(v); }
  else if (id === "meta") { if (v) { const r = JSON.parse(v); for (const k in S) if (k !== "settings" && k !== "days") delete S[k]; Object.assign(S, r); } }
  else { const k = id.slice(1); if (v === null) delete S.days[k]; else S.days[k] = JSON.parse(v); }
}
function refreshView() {
  const a = document.activeElement; if (a && /INPUT|TEXTAREA/.test(a.tagName) && $("app").contains(a)) { pendingRefresh = true; return; }
  pendingRefresh = false; applyTheme(); applyLang(S.settings.lang); MLIST = [];
  if (view === "week") renderWeek(); else show(view);
}
document.addEventListener("focusout", () => setTimeout(() => { if (pendingRefresh && !($("app").contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) refreshView(); }, 50));
function startSync() {
  if (unsub || !user || !S) return;
  const freshDev = !Object.keys(CS.h).length;
  firstSnap = true; setSync("busy");
  unsub = FB.onSnapshot(FB.collection(db, "users", user.uid, "data"), snap => {
    if (firstSnap && freshDev) {
      // first sync on this device: whichever side has more days (this device or the account) wins on conflicts; nothing is deleted, items only on one side are kept
      let remoteDays = 0; snap.docs.forEach(d => { if (d.id !== "core") remoteDays += Object.keys(d.data().u || {}).length; });
      const localWins = Object.keys(S.days || {}).length > remoteDays, w = localWins ? Date.now() : 1;
      CS.e = {}; for (const id in units()) CS.e[id] = w;
      // settings separately: keep this device's plan if it answered the questions and the account's copy didn't (or has fewer habits)
      try { const core = snap.docs.find(d => d.id === "core"), rs = core && core.data().u && core.data().u.set && core.data().u.set.v ? JSON.parse(core.data().u.set.v) : null;
        const score = x => (x && x.answers && x.answers.yes ? 100 : 0) + ((x && x.habits) || []).length + (x && x.name ? 5 : 0);
        if (!rs || score(S.settings) > score(rs)) { CS.e.set = Date.now(); CS.e.meta = Math.max(CS.e.meta || 0, Date.now()); } else { CS.e.set = 1; }
      } catch (e) {}
      csSave();
    }
    let changed = false; const cur = units();
    snap.docChanges().forEach(c => {
      if (c.type === "removed") return; const dn = c.doc.id, u = c.doc.data().u || {};
      for (const f in u) {
        const r = u[f]; if (!r || typeof r.t !== "number") continue; const id = dn === "core" ? f : "d" + f;
        if ((CS.u[id] || 0) >= r.t) continue;
        const lv = id in cur ? cur[id] : null;
        if (lv === r.v) { CS.h[id] = r.v; CS.u[id] = r.t; delete CS.e[id]; continue; }
        if (CS.e[id] && CS.e[id] > r.t) continue; // our unsent edit is newer: keep it, push will send it
        try { applyUnit(id, r.v); CS.h[id] = r.v; CS.u[id] = r.t; delete CS.e[id]; changed = true; } catch (e) {}
      }
    });
    csSave();
    if (changed) { saveNow(); refreshView(); }
    if (firstSnap) { firstSnap = false; push(); } else if (!snap.metadata.hasPendingWrites) setSync(Object.keys(CS.e).length ? "busy" : "ok");
  }, () => setSync("err"));
}
function stopSync() { if (unsub) { unsub(); unsub = null; } }
addEventListener("online", () => { if (syncOn()) push(); });
function setSync(st) { syncState = st; const e = $("acSync"); if (!e) return;
  e.textContent = st === "busy" ? t("acBusy") : st === "off" ? t("acOffline") : st === "err" ? t("acErr") : CS.last ? t("acLast", { t: new Date(CS.last).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) }) : t("acOk");
  e.dataset.s = st; }
// --- UI ---
const INAPP_UA = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Snapchat|Twitter/i.test(navigator.userAgent || "");
function renderAcct() {
  const c = $("acctCard"); if (!c) return; c.hidden = !CLOUD_OK;
  const inn = !!user; $("acOut").hidden = inn; $("acIn").hidden = !inn;
  $("acGoogle").hidden = INAPP_UA; $("acInapp").hidden = !INAPP_UA;
  if (inn) { $("acWho").textContent = t("acWho", { e: user.email || user.displayName || "" }); $("acOn").setAttribute("aria-checked", CS.on ? "true" : "false"); $("acSync").hidden = !CS.on; setSync(syncState || "ok"); }
  else if (CS.uid && !FB) { $("acMsg").textContent = t("acLoading"); }
}
async function afterSignIn() { CS.on = true; csSave(); if (user) startSync(); renderAcct(); toast(t("acHello")); }
$("acGoogle").onclick = async () => {
  $("acMsg").textContent = "";
  try { await fb(); const p = new FB.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" }); await FB.signInWithPopup(auth, p); await afterSignIn(); }
  catch (e) { const c = (e && e.code) || ""; if (/popup-closed|cancelled-popup/.test(c)) return; $("acMsg").textContent = /popup-blocked|operation-not-supported|web-storage|internal-error/.test(c) ? t("acPopupErr") : t("acErrGeneric") + (c ? " (" + c + ")" : ""); }
};
$("acMailForm").onsubmit = async e => {
  e.preventDefault(); const m = $("acMail").value.trim(); if (!/^\S+@\S+\.\S+$/.test(m)) { $("acMail").focus(); return; }
  $("acMsg").textContent = t("acSending");
  try { await fb(); await FB.sendSignInLinkToEmail(auth, m, { url: location.origin + location.pathname, handleCodeInApp: true }); localStorage.setItem(MAILKEY, m); $("acMsg").textContent = t("acSent", { e: m }); $("acPaste").hidden = false; }
  catch (err) { $("acMsg").textContent = t("acErrGeneric") + (err && err.code ? " (" + err.code + ")" : ""); }
};
async function linkSignIn(url) {
  await fb(); if (!FB.isSignInWithEmailLink(auth, url)) return false;
  let m = ""; try { m = localStorage.getItem(MAILKEY) || ""; } catch (e) {}
  if (!m) m = (prompt(t("acAskMail")) || "").trim(); if (!m) return false;
  await FB.signInWithEmailLink(auth, m, url); try { localStorage.removeItem(MAILKEY); } catch (e) {}
  await afterSignIn(); return true;
}
$("acPaste").onsubmit = async e => { e.preventDefault(); const u = $("acPasteIn").value.trim(); if (!u) return;
  try { if (await linkSignIn(u)) { $("acPasteIn").value = ""; $("acPaste").hidden = true; $("acMsg").textContent = ""; } else $("acMsg").textContent = t("acBadLink"); } catch (err) { $("acMsg").textContent = t("acBadLink"); } };
$("acOn").onclick = () => { CS.on = !CS.on; csSave(); if (CS.on) startSync(); else { stopSync(); setSync(""); } renderAcct(); };
$("acNow").onclick = () => { if (syncOn()) { markDirty(); push(); } };
$("acOutBtn").onclick = async () => { try { stopSync(); CS.on = false; CS.h = {}; CS.u = {}; CS.e = {}; delete CS.uid; csSave(); await FB.signOut(auth); } catch (e) {} renderAcct(); toast(t("acBye")); };
let delArm = false;
$("acDel").onclick = async () => {
  if (!delArm) { delArm = true; $("acDel").textContent = t("acDelConfirm"); return; } delArm = false; $("acDel").textContent = t("acDel");
  try {
    stopSync(); const qs = await FB.getDocs(FB.collection(db, "users", user.uid, "data")); for (const d of qs.docs) await FB.deleteDoc(d.ref);
    await FB.deleteUser(user); CS.on = false; CS.h = {}; CS.u = {}; CS.e = {}; delete CS.uid; csSave(); renderAcct(); toast(t("acDeleted"));
  } catch (e) { $("acMsg").textContent = (e && e.code === "auth/requires-recent-login") ? t("acRelogin") : t("acErrGeneric"); if (CS.on) startSync(); }
};
// resume a signed-in device, or finish an email-link sign-in that opened this page
(function () {
  if (!CLOUD_OK) return;
  const url = location.href;
  if (/[?&]oobCode=/.test(url) && /[?&]mode=signIn/.test(url)) {
    fb().then(() => linkSignIn(url)).catch(() => toast(t("acBadLink"))).finally(() => { try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {} });
  } else if (CS.uid || (function () { try { return !!localStorage.getItem("hedefTakvimi:join"); } catch (e) { return false; } })()) fb().catch(() => {});
})();

// ---------- boards: personal (on this device, synced with the account if sync is on) and shared (Firestore, by invite) ----------
let wMode = "mine", cBoards = [], bListUnsub = null, bCur = null, curData = null, bCards = [], acts = [], bSubs = [], bwOff = 0, newType = "kanban", newWho = "local", editId = null, delArmB = false;
const JOINKEY = "hedefTakvimi:join";
const MCOL = ["#F5C55A", "#5B9BFF", "#3DDC84", "#FF6B6B", "#A78BFA", "#2ED3B7", "#FF9F43", "#FF7EB6"];
const myName = () => (user && (user.displayName || (S && S.settings.name) || (user.email || "").split("@")[0])) || (S && S.settings.name) || "?";
const initials = n => (n || "?").trim().split(/\s+/).map(x => x[0] || "").slice(0, 2).join("").toUpperCase() || "?";
const mName = id => { const mi = (curData && curData.memberInfo) || {}; return (mi[id] && mi[id].n) || "?"; };
const mColor = id => { const ms = (curData && curData.members) || []; const i = ms.indexOf(id); return MCOL[(i < 0 ? 0 : i) % MCOL.length]; };
const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join(""); };
const defCols = () => [{ id: "todo", n: t("colTodo") }, { id: "doing", n: t("colDoing") }, { id: "done", n: t("colDone") }];
const lBoards = () => (S.boards = S.boards || []);
const isCloud = () => bCur && bCur.src === "cloud";
function relTime(ms) { const m = Math.round((Date.now() - ms) / 60000); if (m < 1) return t("tNow"); if (m < 60) return t("tMin", { n: m }); const h = Math.round(m / 60); if (h < 24) return t("tHour", { n: h }); return new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "short" }); }

function setMode(m) {
  wMode = m; $("segMine").classList.toggle("on", m === "mine"); $("segShared").classList.toggle("on", m === "shared");
  $("segMine").setAttribute("aria-selected", m === "mine"); $("segShared").setAttribute("aria-selected", m === "shared");
  $("myWeek").hidden = m !== "mine"; $("shared").hidden = m !== "shared";
  if (m === "shared") renderShared(); else { wAnim = "enter"; renderWeek(); }
}
$("segMine").onclick = () => setMode("mine"); $("segShared").onclick = () => setMode("shared");
function renderProgram() { $("pSeg").hidden = false; if (wMode === "shared") { $("myWeek").hidden = true; $("shared").hidden = false; renderShared(); } else { $("myWeek").hidden = false; $("shared").hidden = true; wAnim = "enter"; renderWeek(); } }

// --- list ---
function listenBoards() {
  if (bListUnsub || !user || !FB) return;
  bListUnsub = FB.onSnapshot(FB.query(FB.collection(db, "boards"), FB.where("members", "array-contains", user.uid)), snap => {
    cBoards = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); if (view === "week" && wMode === "shared" && !bCur) renderBList();
  }, () => {});
}
function onAuthBoards() {
  if (user) { listenBoards(); tryJoin(); } else { if (bListUnsub) { bListUnsub(); bListUnsub = null; } cBoards = []; if (isCloud()) closeBoard(); }
  if (view === "week" && wMode === "shared") renderShared();
}
function renderShared() { if (bCur) { $("bList").hidden = true; $("bView").hidden = false; renderBoard(); } else { $("bList").hidden = false; $("bView").hidden = true; renderBList(); } }
function boardTile(b, src) {
  const n = src === "cloud" ? (b.members || []).length : 0; const th = b.th || {};
  const tile = el("button", "btile"); tile.type = "button"; paint(tile, { c: th.c || "blue", p: th.p || "none" });
  const ic = el("span", "bti", th.i || (b.type === "week" ? "🗓️" : "🗂️")); ic.setAttribute("aria-hidden", "true");
  const tx = el("span", "btx"); tx.append(el("b", "", b.name), el("small", "", (b.type === "week" ? t("bWeekT") : t("bKanban")) + " · " + (src === "cloud" ? t("bMembersN", { n }) : t("bLocal"))));
  tile.append(ic, tx, el("span", "bgo", "›")); tile.onclick = () => openBoard(src, b.id); return tile;
}
function renderBList() {
  const box = $("bItems"); box.textContent = "";
  const loc = lBoards();
  const sec = (title, arr, src) => { if (!arr.length) return; box.appendChild(el("h3", "bsec", title)); arr.forEach((b, i) => { const tl = boardTile(b, src); tl.style.setProperty("--i", i); box.appendChild(tl); }); };
  sec(t("bSecLocal"), loc, "local");
  sec(t("bSecCloud"), cBoards.slice().sort((a, b) => (a.name || "").localeCompare(b.name || "")), "cloud");
  if (!loc.length && !cBoards.length) box.appendChild(el("p", "hint c bempty", t("bEmpty")));
  const needLogin = CLOUD_OK && !user; $("bLogin").hidden = !(needLogin && (newWho === "cloud" || localStorage.getItem(JOINKEY)));
  $("bLoginTx").textContent = localStorage.getItem(JOINKEY) ? t("bJoinLogin") : t("bLoginH");
  document.querySelectorAll("[data-bw=cloud]").forEach(b => b.hidden = !CLOUD_OK);
}
document.querySelectorAll("[data-bt]").forEach(b => b.onclick = () => { newType = b.dataset.bt; document.querySelectorAll("[data-bt]").forEach(x => x.setAttribute("aria-pressed", x === b)); });
document.querySelectorAll("[data-bw]").forEach(b => b.onclick = () => { newWho = b.dataset.bw; document.querySelectorAll("[data-bw]").forEach(x => x.setAttribute("aria-pressed", x === b)); renderBList(); });
$("bLoginBtn").onclick = () => { show("set"); setTimeout(() => { const c = $("acctCard"); if (c) c.scrollIntoView({ block: "start", behavior: "smooth" }); }, 60); };
$("bNew").onsubmit = async e => {
  e.preventDefault(); const name = $("bNewName").value.trim(); if (!name) return;
  const th = { c: Object.keys(COLS)[(lBoards().length + cBoards.length) % 8], i: newType === "week" ? "🗓️" : "🗂️", p: "none" };
  if (newWho === "local") {
    const b = { id: uid(), name, type: newType, cols: newType === "kanban" ? defCols() : [], th, bCards: [], created: Date.now() };
    lBoards().push(b); save(); $("bNewName").value = ""; openBoard("local", b.id); return;
  }
  if (!user) { renderBList(); $("bLogin").scrollIntoView({ block: "center", behavior: "smooth" }); return; }
  try {
    const ref = await FB.addDoc(FB.collection(db, "boards"), { name, type: newType, th, owner: user.uid, members: [user.uid], memberInfo: { [user.uid]: { n: myName() } },
      cols: newType === "kanban" ? defCols() : [], inviteCode: rnd(10), inviteExp: FB.Timestamp.fromDate(new Date(Date.now() + 7 * 864e5)), created: FB.serverTimestamp() });
    $("bNewName").value = ""; logAct(ref.id, "created", name); openBoard("cloud", ref.id);
  } catch (err) { toast(t("bErr")); }
};

// --- open / close ---
function stopBoard() { bSubs.forEach(u => u()); bSubs = []; }
function closeBoard() { stopBoard(); bCur = null; curData = null; bCards = []; acts = []; if (view === "week" && wMode === "shared") renderShared(); }
$("bBack").onclick = closeBoard;
function openBoard(src, id) {
  stopBoard(); bCur = { src, id }; bwOff = 0; bCards = []; acts = []; curData = null;
  if (src === "local") { curData = lBoards().find(b => b.id === id); if (!curData) { bCur = null; return renderShared(); } renderShared(); return; }
  curData = cBoards.find(b => b.id === id) || null; renderShared();
  bSubs.push(FB.onSnapshot(FB.doc(db, "boards", id), d => { if (!d.exists()) { toast(t("bGone")); closeBoard(); return; } curData = Object.assign({ id }, d.data()); renderBoard(); }, () => { toast(t("bGone")); closeBoard(); }));
  bSubs.push(FB.onSnapshot(FB.collection(db, "boards", id, "cards"), q => { bCards = q.docs.map(d => Object.assign({ id: d.id }, d.data())); renderBoard(); }, () => {}));
  bSubs.push(FB.onSnapshot(FB.query(FB.collection(db, "boards", id, "activity"), FB.orderBy("at", "desc"), FB.limit(25)), q => { acts = q.docs.map(d => d.data()); renderActs(); }, () => {}));
}
function boardCards() { return isCloud() ? bCards : (curData.bCards || []); }

// --- writes (same calls for personal and shared boards) ---
function logAct(bid, k, x) { if (!user || !FB) return; FB.addDoc(FB.collection(db, "boards", bid, "activity"), { by: user.uid, n: myName(), k, x: x || "", at: FB.serverTimestamp() }).catch(() => {}); }
async function bUpdate(patch) { if (isCloud()) { try { await FB.updateDoc(FB.doc(db, "boards", bCur.id), patch); } catch (e) { toast(t("bErr")); } } else { Object.assign(curData, patch); save(); renderBoard(); } }
async function cAdd(c) {
  c = Object.assign({ t: "", note: "", done: false, as: "", ord: Date.now() }, c);
  if (isCloud()) { try { await FB.addDoc(FB.collection(db, "boards", bCur.id, "cards"), Object.assign(c, { by: user.uid, at: FB.serverTimestamp() })); logAct(bCur.id, "added", c.t); } catch (e) { toast(t("bErr")); } }
  else { c.id = uid(); curData.bCards.push(c); save(); renderBoard(); }
}
async function cUpd(id, patch, k) {
  if (isCloud()) { try { await FB.updateDoc(FB.doc(db, "boards", bCur.id, "cards", id), Object.assign(patch, { upBy: user.uid })); const c = bCards.find(x => x.id === id); if (k && c) logAct(bCur.id, k, c.t); } catch (e) { toast(t("bErr")); } }
  else { const c = curData.bCards.find(x => x.id === id); if (c) Object.assign(c, patch); save(); renderBoard(); }
}
async function cDel(id) {
  if (isCloud()) { const c = bCards.find(x => x.id === id); try { await FB.deleteDoc(FB.doc(db, "boards", bCur.id, "cards", id)); if (c) logAct(bCur.id, "deleted", c.t); } catch (e) { toast(t("bErr")); } }
  else { curData.bCards = curData.bCards.filter(x => x.id !== id); save(); renderBoard(); }
}

// --- board view ---
function renderBoard() {
  if (!bCur || !curData) return; const b = curData, th = b.th || {};
  $("bName").textContent = (th.i ? th.i + " " : "") + b.name;
  const head = $("bView"); head.removeAttribute("style"); head.className = ""; paint(head, { c: th.c || "blue", p: th.p || "none" }); head.classList.add("bview");
  const mem = $("bMembers"); mem.textContent = "";
  if (isCloud()) (b.members || []).forEach(m => { const a = el("span", "av", initials(mName(m))); a.style.background = mColor(m); a.title = mName(m); mem.appendChild(a); });
  else mem.appendChild(el("span", "hint", t("bLocalNote")));
  $("bInvite").textContent = isCloud() ? t("bInvite") : t("bShare");
  $("bInvite").hidden = !CLOUD_OK;
  $("bWeekNav").hidden = b.type !== "week";
  document.querySelector(".bact").hidden = !isCloud();
  const box = $("bBoard"); box.textContent = ""; box.className = "bboard " + (b.type === "week" ? "bweek" : "bkan");
  const list = boardCards();
  if (b.type === "week") {
    const m = monday(today); m.setDate(m.getDate() + bwOff * 7); const end = new Date(m); end.setDate(end.getDate() + 6);
    $("bwTitle").textContent = m.toLocaleDateString(locale(), { day: "numeric", month: "short" }) + " – " + end.toLocaleDateString(locale(), { day: "numeric", month: "short" });
    for (let i = 0; i < 7; i++) { const d = new Date(m); d.setDate(d.getDate() + i); const k = key(d);
      const col = column(d.toLocaleDateString(locale(), { weekday: "long", day: "numeric" }), list.filter(c => c.day === k), { day: k }, null, i); if (k === key(today)) col.classList.add("now"); box.appendChild(col); }
  } else {
    const cols = b.cols || [];
    cols.forEach((cl, i) => box.appendChild(column(cl.n, list.filter(c => (c.col || cols[0].id) === cl.id || (!cols.some(x => x.id === c.col) && i === 0)), { col: cl.id }, cl, i)));
  }
}
function column(title, items, where, cl, i) {
  const b = curData, col = el("div", "bcol"); col.style.setProperty("--i", i);
  const h = el("div", "bch");
  if (cl) { const inp = el("input", "bcn"); inp.type = "text"; inp.value = title; inp.maxLength = 30; inp.setAttribute("aria-label", t("bColName"));
    inp.onchange = () => { const v = inp.value.trim(); if (!v) { inp.value = title; return; } bUpdate({ cols: b.cols.map(x => x.id === cl.id ? { id: x.id, n: v } : x) }); }; h.appendChild(inp);
    if (!items.length && b.cols.length > 1) { const x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", t("remove") + ": " + title); x.onclick = () => bUpdate({ cols: b.cols.filter(y => y.id !== cl.id) }); h.appendChild(x); }
  } else h.appendChild(el("b", "", title));
  h.appendChild(el("span", "bcc", String(items.length))); col.appendChild(h);
  const ul = el("div", "bcards");
  items.sort((a, c) => (a.done - c.done) || ((a.ord || 0) - (c.ord || 0))).forEach(c => ul.appendChild(cardEl(c)));
  col.appendChild(ul);
  const f = el("form", "badd"); const inp = el("input"); inp.type = "text"; inp.maxLength = 120; inp.placeholder = t("bAddPh"); inp.setAttribute("aria-label", t("bAddPh") + " · " + title);
  const ab = el("button", "", "+"); ab.setAttribute("aria-label", t("add")); f.append(inp, ab);
  f.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; cAdd(Object.assign({ t: v, done: !!(cl && b.cols.length > 1 && cl.id === b.cols[b.cols.length - 1].id) }, where)); inp.value = ""; };
  col.appendChild(f); return col;
}
function cardEl(c) {
  const b = curData, st = styleOf(c.t); const row = el("div", "bcard" + (c.done ? " on" : "")); paint(row, st);
  const ck = el("button", "wck"); ck.type = "button"; ck.setAttribute("role", "checkbox"); ck.setAttribute("aria-checked", c.done ? "true" : "false"); ck.setAttribute("aria-label", c.t);
  ck.onclick = () => { haptic(); const done = !c.done; const patch = { done }; if (b.type === "kanban" && b.cols.length > 1) patch.col = done ? b.cols[b.cols.length - 1].id : b.cols[0].id; cUpd(c.id, patch, done ? "done" : "undone"); };
  const body = el("button", "bct"); body.type = "button"; const sk = stk(st); if (sk) body.appendChild(sk); body.appendChild(el("span", "", c.t));
  if (c.note) body.appendChild(el("small", "bnote", c.note.length > 60 ? c.note.slice(0, 60) + "…" : c.note));
  body.onclick = () => openCard(c.id);
  row.append(ck, body);
  if (isCloud() && c.as) { const a = el("span", "av sm", initials(mName(c.as))); a.style.background = mColor(c.as); a.title = mName(c.as); row.appendChild(a); }
  if (b.type === "kanban" && b.cols.length > 1) {
    const ix = b.cols.findIndex(x => x.id === c.col); const mv = el("span", "bmv");
    if (ix > 0) { const l = el("button", "", "‹"); l.type = "button"; l.setAttribute("aria-label", t("bMoveL")); l.onclick = () => { const to = b.cols[ix - 1].id; cUpd(c.id, { col: to, done: false }, "moved"); }; mv.appendChild(l); }
    if (ix < b.cols.length - 1) { const r = el("button", "", "›"); r.type = "button"; r.setAttribute("aria-label", t("bMoveR")); r.onclick = () => { const to = b.cols[ix + 1].id; cUpd(c.id, { col: to, done: ix + 1 === b.cols.length - 1 }, ix + 1 === b.cols.length - 1 ? "done" : "moved"); }; mv.appendChild(r); }
    row.appendChild(mv);
  }
  return row;
}
$("bwPrev").onclick = () => { bwOff--; renderBoard(); }; $("bwNext").onclick = () => { bwOff++; renderBoard(); };
function renderActs() {
  const ul = $("bAct"); ul.textContent = "";
  if (!acts.length) { ul.appendChild(el("li", "hint", t("bNoAct"))); return; }
  acts.forEach(a => { const ms = a.at && a.at.toMillis ? a.at.toMillis() : Date.now(); const li = el("li");
    li.append(el("b", "", a.n || "?"), document.createTextNode(" " + t("act_" + a.k, { x: a.x || "" }) + " "), el("small", "", relTime(ms))); ul.appendChild(li); });
}

// --- card sheet ---
function openCard(id) {
  const c = boardCards().find(x => x.id === id); if (!c) return; editId = id; const b = curData;
  $("cT").value = c.t; $("cNote").value = c.note || "";
  const who = $("cWho"); who.textContent = ""; who.appendChild(new Option(t("cNobody"), ""));
  if (isCloud()) (b.members || []).forEach(m => who.appendChild(new Option(mName(m), m))); who.value = c.as || ""; $("cWho").parentElement.hidden = !isCloud();
  $("cColF").hidden = b.type !== "kanban"; $("cDayF").hidden = b.type !== "week";
  if (b.type === "kanban") { const s = $("cCol"); s.textContent = ""; b.cols.forEach(x => s.appendChild(new Option(x.n, x.id))); s.value = c.col || b.cols[0].id; }
  else $("cDay").value = c.day || key(today);
  $("cMeta").textContent = isCloud() ? t("cBy", { n: mName(c.by) }) : "";
  $("cDel").textContent = t("cDel"); delArmB = false; $("cOv").hidden = false; $("cT").focus();
}
const closeCard = () => { $("cOv").hidden = true; editId = null; };
$("cClose").onclick = closeCard; $("cOv").addEventListener("click", e => { if (e.target === $("cOv")) closeCard(); });
$("cSave").onclick = () => {
  const c = boardCards().find(x => x.id === editId); if (!c) return closeCard(); const b = curData;
  const patch = { t: $("cT").value.trim() || c.t, note: $("cNote").value.trim() };
  if (isCloud()) patch.as = $("cWho").value;
  if (b.type === "kanban") { patch.col = $("cCol").value; if (b.cols.length > 1) patch.done = patch.col === b.cols[b.cols.length - 1].id; }
  else if ($("cDay").value) patch.day = $("cDay").value;
  const k = patch.as && patch.as !== c.as ? "assigned" : "edited"; cUpd(c.id, patch, k); closeCard();
};
$("cDel").onclick = () => { if (!delArmB) { delArmB = true; $("cDel").textContent = t("cDelSure"); return; } cDel(editId); closeCard(); };

// --- invite / share ---
const inviteLink = b => location.origin + location.pathname + "?join=" + b.id + "." + b.inviteCode;
$("bInvite").onclick = async () => {
  if (!isCloud()) { // personal board -> turn it into a shared board (needs an account)
    if (!user) { toast(t("bNeedLogin")); $("bLoginBtn").click(); return; }
    const b = curData; try {
      const ref = await FB.addDoc(FB.collection(db, "boards"), { name: b.name, type: b.type, th: b.th || {}, owner: user.uid, members: [user.uid], memberInfo: { [user.uid]: { n: myName() } }, cols: b.cols || [], inviteCode: rnd(10), inviteExp: FB.Timestamp.fromDate(new Date(Date.now() + 7 * 864e5)), created: FB.serverTimestamp() });
      const bt = FB.writeBatch(db); (b.bCards || []).forEach(c => { const x = Object.assign({}, c); delete x.id; bt.set(FB.doc(FB.collection(db, "boards", ref.id, "cards")), Object.assign(x, { by: user.uid, at: FB.serverTimestamp() })); }); await bt.commit();
      S.boards = lBoards().filter(x => x.id !== b.id); save(); logAct(ref.id, "created", b.name); toast(t("bShared")); openBoard("cloud", ref.id); setTimeout(openInvite, 600);
    } catch (e) { toast(t("bErr")); }
    return;
  }
  openInvite();
};
async function openInvite() {
  const b = curData; if (!b) return;
  if (!b.inviteCode || !b.inviteExp || b.inviteExp.toMillis() < Date.now()) await newInvite();
  const d = curData; $("iLink").value = inviteLink(d);
  $("iExp").textContent = t("iExp", { d: d.inviteExp.toDate().toLocaleDateString(locale(), { day: "numeric", month: "long" }) }); $("iOv").hidden = false;
}
async function newInvite() { const code = rnd(10), exp = FB.Timestamp.fromDate(new Date(Date.now() + 7 * 864e5)); await bUpdate({ inviteCode: code, inviteExp: exp }); curData.inviteCode = code; curData.inviteExp = exp; }
$("iNew").onclick = async () => { await newInvite(); $("iLink").value = inviteLink(curData); toast(t("iNewDone")); };
$("iCopy").onclick = () => { const u = $("iLink").value; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast(t("instCopied")), () => { $("iLink").select(); }); };
$("iShare").onclick = async () => { const u = $("iLink").value, txt = t("iShareText", { b: curData.name });
  try { if (navigator.share) { await navigator.share({ title: curData.name, text: txt, url: u }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  window.open("https://wa.me/?text=" + encodeURIComponent(txt + " " + u), "_blank", "noopener"); };
const closeInv = () => { $("iOv").hidden = true; }; $("iClose").onclick = closeInv; $("iOv").addEventListener("click", e => { if (e.target === $("iOv")) closeInv(); });

// --- join from an invite link: ?join=<boardId>.<code> ---
(function () { try { const j = new URLSearchParams(location.search).get("join"); if (j && /^[\w-]+\.[a-z0-9]+$/i.test(j)) { localStorage.setItem(JOINKEY, j); const u = new URL(location.href); u.searchParams.delete("join"); u.hash = "week"; history.replaceState(null, "", u.pathname + u.search + u.hash); wMode = "shared"; } } catch (e) {} })();
async function tryJoin() {
  let j = ""; try { j = localStorage.getItem(JOINKEY) || ""; } catch (e) {} if (!j || !user || !FB) return;
  const [bid, code] = j.split("."); try { localStorage.removeItem(JOINKEY); } catch (e) {}
  try { await FB.updateDoc(FB.doc(db, "boards", bid), { members: FB.arrayUnion(user.uid), ["memberInfo." + user.uid]: { n: myName() }, joinCode: code });
    logAct(bid, "joined"); toast(t("bJoined")); show("week"); setMode("shared"); setTimeout(() => openBoard("cloud", bid), 300);
  } catch (e) { toast(t("bJoinBad")); }
}

// --- board menu: rename, theme, columns, members, leave/delete ---
function openMenu() {
  const b = curData, th = b.th || {}; $("mNameIn").value = b.name;
  const cs = $("mCols"); cs.textContent = "";
  Object.keys(COLS).forEach(c => { const x = el("button", "sw"); x.type = "button"; x.style.background = COLS[c]; x.setAttribute("aria-label", t("col_" + c)); x.setAttribute("aria-pressed", (th.c || "blue") === c); x.onclick = () => { setTh({ c }); }; cs.appendChild(x); });
  const ss = $("mStk"); ss.textContent = "";
  ["🗂️", "🗓️", ...STK].forEach(i => { const x = el("button", "sk", i); x.type = "button"; x.setAttribute("aria-pressed", th.i === i); x.onclick = () => setTh({ i }); ss.appendChild(x); });
  const ps = $("mPat"); ps.textContent = "";
  PATS.forEach(p => { const x = el("button", "pt"); x.type = "button"; paint(x, { c: th.c || "blue", p }); x.dataset.p = p; x.appendChild(el("span", "", t("pat_" + p))); x.setAttribute("aria-pressed", (th.p || "none") === p); x.onclick = () => setTh({ p }); ps.appendChild(x); });
  $("mColForm").hidden = b.type !== "kanban";
  const cloud = isCloud(), owner = cloud && user && b.owner === user.uid;
  $("mMemBox").hidden = !cloud; const ul = $("mList"); ul.textContent = "";
  if (cloud) (b.members || []).forEach(m => { const li = el("li"); const a = el("span", "av", initials(mName(m))); a.style.background = mColor(m);
    li.append(a, el("span", "", mName(m) + (m === b.owner ? " · " + t("mOwner") : "") + (m === user.uid ? " (" + t("mYou") + ")" : "")));
    if (owner && m !== user.uid) { const x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", t("remove") + ": " + mName(m)); x.onclick = () => bUpdate({ members: FB.arrayRemove(m), ["memberInfo." + m]: FB.deleteField() }); li.appendChild(x); }
    ul.appendChild(li); });
  $("mLeave").hidden = !cloud || owner; $("mDelete").hidden = cloud && !owner; $("mDelete").textContent = t("mDelete"); delArmB = false;
  $("mOv").hidden = false;
}
function setTh(ch) { const th = Object.assign({}, curData.th || {}, ch); if (!isCloud()) { curData.th = th; save(); renderBoard(); } else bUpdate({ th }); curData.th = th; openMenu(); }
$("bMenu").onclick = openMenu;
const closeMenu = () => { $("mOv").hidden = true; }; $("mClose").onclick = closeMenu; $("mOv").addEventListener("click", e => { if (e.target === $("mOv")) closeMenu(); });
$("mNameIn").addEventListener("change", () => { const v = $("mNameIn").value.trim(); if (v && v !== curData.name) { bUpdate({ name: v }); if (isCloud()) logAct(bCur.id, "renamed", v); } });
$("mColForm").onsubmit = e => { e.preventDefault(); const v = $("mColIn").value.trim(); if (!v) return; const cols = (curData.cols || []).concat([{ id: uid(), n: v }]); bUpdate({ cols }); if (!isCloud()) curData.cols = cols; $("mColIn").value = ""; };
$("mLeave").onclick = async () => { try { await FB.updateDoc(FB.doc(db, "boards", bCur.id), { members: FB.arrayRemove(user.uid), ["memberInfo." + user.uid]: FB.deleteField() }); closeMenu(); closeBoard(); toast(t("mLeft")); } catch (e) { toast(t("bErr")); } };
$("mDelete").onclick = async () => {
  if (!delArmB) { delArmB = true; $("mDelete").textContent = t("mDeleteSure"); return; }
  if (!isCloud()) { S.boards = lBoards().filter(x => x.id !== bCur.id); save(); closeMenu(); closeBoard(); return; }
  try { const id = bCur.id; stopBoard();
    for (const sub of ["cards", "activity"]) { const q = await FB.getDocs(FB.collection(db, "boards", id, sub)); for (const d of q.docs) await FB.deleteDoc(d.ref); }
    await FB.deleteDoc(FB.doc(db, "boards", id)); closeMenu(); closeBoard(); toast(t("mDeleted")); } catch (e) { toast(t("bErr")); }
};
addEventListener("keydown", e => { if (e.key !== "Escape") return; if (!$("cOv").hidden) closeCard(); else if (!$("iOv").hidden) closeInv(); else if (!$("mOv").hidden) closeMenu(); });

// ---------- navigation ----------
const VIEWS = { today: "v-today", week: "v-week", cal: "v-cal", goals: "v-goals", set: "v-set" };
let view = "today";
function show(v) {
  view = v; for (const k in VIEWS) $(VIEWS[k]).hidden = k !== v;
  document.querySelectorAll(".tabs button").forEach(b => b.dataset.v === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  if (v === "today") renderToday(); if (v === "week") renderProgram(); if (v === "cal") renderCal(); if (v === "goals") renderGoals(); if (v === "set") renderSettings();
  instUi(); scrollTo(0, 0); try { history.replaceState(null, "", "#" + v); } catch (e) {}
}
document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => show(b.dataset.v));
function renderAll() { MLIST = []; renderDow(); show(view); }

// ---------- welcome + planning questions ----------
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function showWelcome() { wizard(false); }
function wizard(redo) {
  let lang = redo ? S.settings.lang : (navigator.language || "tr").slice(0, 2); if (!I18N[lang]) lang = "en";
  const prev = redo && S.settings.answers && S.settings.answers.yes ? S.settings.answers : null;
  const A = Object.assign({ name: redo ? S.settings.name : "", goal: "", wake: "07:00", sleep: "23:30", part: 0, yes: {}, no: {} }, prev || {});
  A.no = A.no || {}; if (A.price === undefined) A.price = ""; A.invWhere = A.invWhere || []; if (A.invAmt === undefined) A.invAmt = ""; if (!A.invCur) A.invCur = lang === "tr" ? "₺" : "$"; if (!A.cur) A.cur = lang === "tr" ? "₺" : "$";
  const STEPS = ["hi", "goal", "day"].concat(PLAN.ORDER, ["sum"]);
  let si = redo ? 1 : 0, P = null;
  $("welcome").hidden = false; $("app").hidden = true; $("tabs").hidden = true;
  const card = $("wcard");
  const close = () => { $("welcome").hidden = true; $("app").hidden = false; $("tabs").hidden = false; };
  const go = n => { si = n; draw(); };
  function opt(label, on, onClick, sub) { const b = el("button", "opt"); b.type = "button"; b.setAttribute("aria-pressed", on ? "true" : "false"); b.append(el("span", "", label)); if (sub) b.append(el("small", "", sub)); b.onclick = onClick; return b; }
  function nav(nextLabel, onNext, canNext) {
    const n = el("div", "wnav");
    const back = el("button", "btn", t("wzBack")); back.type = "button"; back.hidden = si === 0;
    back.onclick = () => { if (si === 1 && redo) { close(); show("set"); return; } go(si - 1); };
    if (si === 0) n.style.gridTemplateColumns = "1fr"; n.append(back);
    if (nextLabel) { const nx = el("button", "btn gold", nextLabel); nx.type = "button"; nx.onclick = onNext; if (canNext === false) { nx.disabled = true; nx.style.opacity = ".45"; } n.append(nx); }
    return n;
  }
  function draw() {
    applyLang(lang); card.textContent = ""; const step = STEPS[si];
    if (si > 0) { card.append(el("div", "wstep", t("wzStep", { a: si, b: STEPS.length - 1 }))); const bar = el("div", "wbar"); const i = el("i"); i.style.width = (si / (STEPS.length - 1) * 100) + "%"; bar.append(i); card.append(bar); }
    if (step === "hi") {
      const lg = el("div", "logo"); lg.innerHTML = XP; lg.setAttribute("aria-hidden", "true"); card.append(lg, el("h1", "", t("welcomeTitle")), el("p", "", t("welcomeText")));
      const ls = el("div", "langs"); ls.dataset.cur = lang; langChips(ls, c => { lang = c; draw(); }); card.append(ls);
      const f = el("label", "fld"); f.append(el("span", "", t("name"))); const inp = el("input"); inp.type = "text"; inp.value = A.name; inp.autocomplete = "given-name"; inp.oninput = () => A.name = inp.value.trim(); f.append(inp); card.append(f);
      card.append(nav(t("start"), () => go(1)));
      if (!redo) {
        const fi = el("input"); fi.type = "file"; fi.accept = "application/json,.json"; fi.hidden = true;
        const xb = el("button", "wxfer", t("xferWelcome")); xb.type = "button"; xb.onclick = () => fi.click();
        const xm = el("p", "hint c"); xm.setAttribute("role", "status");
        fi.onchange = async () => { const f = fi.files[0]; fi.value = ""; if (!f) return; if (await pickImport(f)) { close(); toast(t("xferDone")); } else xm.textContent = t("importBad"); };
        card.append(xb, fi, el("p", "hint c wxh", t("xferWelcomeH")), xm);
        if (CLOUD_OK) { const ab = el("button", "wxfer", t("acWelcome")); ab.type = "button";
          ab.onclick = () => { S = fresh(lang, A.name); saveNow(); close(); applyLang(lang); renderAll(); show("set"); setTimeout(() => { const c = $("acctCard"); if (c) c.scrollIntoView({ block: "start", behavior: "smooth" }); }, 80); };
          card.append(ab); }
      }
    } else if (step === "goal") {
      card.append(el("h2", "wq", t("qGoal")), el("p", "hint c", t("qGoalH")));
      const ta = el("textarea"); ta.rows = 5; ta.id = "wGoal"; ta.className = "grow"; ta.placeholder = t("qGoalPh"); ta.value = A.goal; ta.maxLength = 5000; card.append(ta); const fit = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight + 2, innerHeight * 0.5) + "px"; }; setTimeout(fit, 0);
      card.append(nav(A.goal.trim() ? t("wzNext") : t("wzSkip"), () => go(si + 1)));
      ta.oninput = () => { A.goal = ta.value; fit(); card.querySelector(".wnav .gold").textContent = ta.value.trim() ? t("wzNext") : t("wzSkip"); };
    } else if (step === "day") {
      card.append(el("h2", "wq", t("qDay")), el("p", "hint c", t("qDayWake")));
      const tm = el("div", "times");
      [["wake", "wake"], ["sleep", "sleep"]].forEach(([k, lb]) => { const f = el("label", "fld"); f.append(el("span", "", t(lb))); const i = el("input"); i.type = "time"; i.value = A[k]; i.onchange = () => A[k] = i.value || A[k]; f.append(i); tm.append(f); });
      card.append(tm, el("p", "hint c", t("qDayPart")));
      const o = el("div", "opts"); t("parts").forEach((x, i) => o.append(opt(x, A.part === i, () => { A.part = i; draw(); }))); card.append(o);
      card.append(nav(t("wzNext"), () => go(si + 1)));
    } else if (step !== "sum") {
      const q = t("QS")[step]; const isYes = step in A.yes;
      card.append(el("h2", "wq", q.q), el("p", "hint c", q.sub));
      const yn = el("div", "opts two");
      yn.append(opt(q.yesLabel || t("yes"), isYes, () => { if (!isYes) A.yes[step] = q.amts ? -1 : 0; delete A.no[step]; if (!q.amts && step !== "invest") go(si + 1); else draw(); }));
      yn.append(opt(q.noLabel || t("no"), !!A.no[step], () => { delete A.yes[step]; A.no[step] = true; go(si + 1); }));
      card.append(yn);
      if (isYes && q.amts) {
        card.append(el("p", "hint c", q.amtQ || t("howMuch")));
        const am = el("div", "opts two"); q.amts.forEach((x, i) => am.append(opt(x, A.yes[step] === i, () => { A.yes[step] = i; if (step === "smoke") draw(); else go(si + 1); }))); card.append(am);
      }
      if (step === "invest" && isYes) {
        card.append(el("p", "hint c", t("invWhere")));
        const ws = el("div", "opts two"); t("invWhereL").forEach((x, i) => ws.append(opt(x, A.invWhere.includes(i), () => { A.invWhere = A.invWhere.includes(i) ? A.invWhere.filter(y => y !== i) : A.invWhere.concat(i); draw(); }))); card.append(ws);
        card.append(el("p", "hint c", t("invAmtQ")));
        const cs = el("div", "langs"); ["₺", "$", "€", "£"].forEach(c => { const b = el("button", "chip", c); b.type = "button"; b.setAttribute("aria-pressed", A.invCur === c ? "true" : "false"); b.onclick = () => { A.invCur = c; draw(); }; cs.append(b); }); card.append(cs);
        const ia = el("input"); ia.type = "number"; ia.inputMode = "decimal"; ia.min = "0"; ia.step = "any"; ia.className = "bigin"; ia.placeholder = t("invHint"); ia.value = A.invAmt; ia.oninput = () => A.invAmt = ia.value; ia.setAttribute("aria-label", t("invAmtQ"));
        card.append(ia, nav(t("wzNext"), () => { if (!(+A.invAmt > 0)) { ia.focus(); return; } go(si + 1); }));
      } else if (step === "smoke" && isYes && A.yes.smoke >= 0) {
        card.append(el("p", "hint c", t("priceQ")));
        const cs = el("div", "langs"); ["₺", "$", "€", "£"].forEach(c => { const b = el("button", "chip", c); b.type = "button"; b.setAttribute("aria-pressed", A.cur === c ? "true" : "false"); b.onclick = () => { A.cur = c; if (!A.priceTyped) A.price = ""; draw(); }; cs.append(b); }); card.append(cs);
        const pr = el("input"); pr.type = "number"; pr.inputMode = "decimal"; pr.min = "0"; pr.step = "any"; pr.className = "bigin"; pr.placeholder = A.cur === "₺" ? "125" : "10"; pr.value = A.price; pr.setAttribute("aria-label", t("packPrice"));
        const per = el("p", "hint c"); const upd = () => { const v = +A.price || 0; per.textContent = v ? t("perDay", { d: (Math.round(v * [0.5, 1, 1.5, 2][A.yes.smoke] * 100) / 100).toLocaleString(lang) + " " + A.cur }) : t("priceHint"); };
        pr.oninput = () => { A.price = pr.value; A.priceTyped = true; upd(); }; upd();
        card.append(pr, per, nav(t("wzNext"), () => { if (!(+A.price > 0)) { pr.focus(); per.textContent = t("priceHint"); return; } go(si + 1); }));
      } else card.append(nav(null));
    } else {
      if (!P) P = PLAN.build(lang, A, uid);
      card.append(el("h2", "wq", t("q6")), el("p", "hint c", t("q6h")));
      const sec = (title, items, render) => { const s = el("div", "sum"); s.append(el("h2", "", title)); const box = el("div", "checks"); items.forEach((it, i) => { const r = el("div", "row"); const x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", t("remove")); x.onclick = () => { items.splice(i, 1); draw(); }; r.append(render(it), x); box.append(r); });
        const add = el("button", "btn", "+ " + t("add")); add.type = "button"; add.onclick = () => { items.push(title === t("habits") ? { id: uid(), name: "" } : { id: uid(), time: "", t: "" }); draw(); const ins = box.parentNode.querySelectorAll("input[type=text]"); }; s.append(box, add); card.append(s); };
      sec(t("habits"), P.habits, it => { const i = el("input"); i.type = "text"; i.value = it.name; i.oninput = () => it.name = i.value; return i; });
      sec(t("routine"), P.routine, it => { const w = el("div", "row3"); w.style.gridTemplateColumns = "124px minmax(0,1fr)"; const tm = el("input"); tm.type = "time"; tm.value = it.time; tm.onchange = () => it.time = tm.value; const i = el("input"); i.type = "text"; i.value = it.t; i.oninput = () => it.t = i.value; w.append(tm, i); return w; });
      const g = el("div", "sum"); g.append(el("h2", "", t("monthGoals", { m: cap(today.toLocaleDateString(lang, { month: "long" })) }))); const ta = el("textarea"); ta.rows = 7; ta.value = P.goals; ta.oninput = () => P.goals = ta.value; g.append(ta); card.append(g);
      card.append(nav(t("startPlan"), () => {
        const habitsF = P.habits.filter(h => h.name.trim()); const routineF = P.routine.filter(r => r.t.trim());
        if (!redo) S = fresh(lang, A.name);
        S.settings.lang = lang; S.settings.name = A.name; S.settings.answers = A;
        if (habitsF.length) {
          if (!redo) S.settings.habits = habitsF;
          else { const k = key(today), act = habits(), used = new Set();
            habitsF.forEach(n => { const m = act.find(o => !used.has(o.id) && o.name.trim() === n.name.trim()); if (m) { used.add(m.id); if (n.kind) m.kind = n.kind; } else { n.since = k; S.settings.habits.push(n); } });
            act.forEach(o => { if (!used.has(o.id)) retire(o); }); }
        }
        S.settings.routine = routineF; S.settings.smoke = P.smoke; S.settings.invest = P.invest;
        const m = mkey(today); if (P.goals.trim()) S.months[m] = Object.assign({}, S.months[m] || {}, { goals: P.goals });
        const td = S.days[key(today)]; if (td) td.seeded = false;
        saveNow(); close(); sel = key(today); cur = mkey(today); gm = cur; view = "today"; renderAll();
      }));
    }
    if (step !== "sum") P = null;
    card.scrollTop = 0;
  }
  draw();
}

// ---------- install (add to home screen) ----------
const UA = navigator.userAgent || "";
const IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ANDROID = /Android/i.test(UA);
const INAPP = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Snapchat|Twitter/i.test(UA);
const WIN = /Windows/i.test(UA);
const MOB = IOS || ANDROID;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const SHARE_SVG = '<svg class="shr" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 10H5v11h14V10h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
let bip = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); bip = e; instUi(); });
addEventListener("appinstalled", () => { bip = null; if (S) { S.settings.instHide = true; save(); } $("instOv").hidden = true; instUi(); toast(t("instDone")); });
function instUi() {
  const can = !NATIVE && !standalone();
  $("instBar").hidden = !(can && MOB && S && !S.settings.instHide);
  $("instCard").hidden = !(can && (MOB || bip || WIN));
  $("instGo2").hidden = !(MOB || bip);
  $("msLink").hidden = !WIN;
}
async function openInst() {
  if (bip && !INAPP) { const p = bip; bip = null; try { await p.prompt(); await p.userChoice; } catch (e) {} instUi(); return; }
  let h = t("instHow"), steps, note = "";
  if (INAPP) { h = t("inAppT"); steps = ["inApp1", IOS ? "inApp2i" : "inApp2a", "inApp3"]; note = t("inAppNote"); }
  else if (IOS) { steps = ["ios1", "ios2", "ios3"]; note = t("iosNote"); }
  else if (ANDROID) steps = ["and1", "and2", "and3"];
  else { steps = ["pc1", "pc2"]; if (WIN) note = t("pcNote"); }
  $("instH").textContent = h;
  const ol = $("instSteps"); ol.textContent = "";
  steps.forEach((k, i) => { const li = document.createElement("li"); li.innerHTML = "<span>" + t(k, { share: SHARE_SVG }) + "</span>"; li.style.setProperty("--i", i); ol.appendChild(li); });
  $("instNote").textContent = note; $("instNote").hidden = !note;
  $("instCopy").hidden = !INAPP;
  $("instOv").hidden = false; $("instClose").focus();
}
const closeInst = () => { $("instOv").hidden = true; };
$("instGo").onclick = openInst; $("instGo2").onclick = openInst;
$("instX").onclick = () => { S.settings.instHide = true; save(); instUi(); };
$("instClose").onclick = closeInst;
$("instOv").addEventListener("click", e => { if (e.target === $("instOv")) closeInst(); });
addEventListener("keydown", e => { if (e.key === "Escape" && !$("instOv").hidden) closeInst(); });
$("instCopy").onclick = () => { const u = location.origin + location.pathname; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast(t("instCopied")), () => prompt("", u)); };

// ---------- sky ----------
(function () { const c = $("sky"); if (reduce || !c.getContext) return; const x = c.getContext("2d"); let W, H, st = [];
  function sz() { W = c.width = innerWidth; H = c.height = innerHeight; st = Array.from({ length: 80 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.2 + .2, p: Math.random() * 6 })); }
  sz(); addEventListener("resize", sz);
  (function f(tm) { x.clearRect(0, 0, W, H); st.forEach(s => { x.globalAlpha = .25 + .35 * Math.sin(tm / 900 + s.p) ** 2; x.fillStyle = "#C9D6FF"; x.beginPath(); x.arc(s.x, s.y, s.r, 0, 6.3); x.fill(); }); requestAnimationFrame(f); })(0); })();

// ---------- boot ----------
if (load()) { ctFromLink(); applyTheme(); applyLang(S.settings.lang); const h = (location.hash || "").slice(1); if (VIEWS[h]) view = h; renderAll(); }
else showWelcome();
if (!NATIVE && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
if (NATIVE && PL.App) PL.App.addListener("backButton", () => { if (!$("welcome").hidden || view === "today") PL.App.exitApp(); else show("today"); });
})();
