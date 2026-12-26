/* Amo solo la Roma — app non ufficiale per tifosi (EMME SRL)
   I dati (calendario, risultati, classifiche, notizie) arrivano da un file JSON:
   1) copia salvata sul telefono  2) copia inclusa nell'app  3) versione aggiornata dal server. */
(() => {
"use strict";

const REMOTE = "https://mirmod7.github.io/amo-solo-la-roma/data.json";
const REMOTE_LIVE = "https://mirmod7.github.io/amo-solo-la-roma/live.json";
const CACHE_KEY = "asr-data";
const APP_VERSION = "1.1.0";

const Cap = window.Capacitor;
const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const plugin = name => (isNative && Cap.registerPlugin) ? Cap.registerPlugin(name) : null;
const Notif = plugin("LocalNotifications");
const Browser = plugin("Browser");

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
};
const escH = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- link esterni: nel browser di sistema ---------- */
document.addEventListener("click", e => {
  const a = e.target.closest("a[href]");
  if (!a) return;
  const href = a.getAttribute("href");
  if (/^https?:\/\//.test(href) && Browser) { e.preventDefault(); Browser.open({ url: href }); }
});

/* ---------- costanti grafiche ---------- */
const IC = {
  SA: '<svg class="ic" viewBox="0 0 30 20" aria-label="Serie A"><rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ce2b37"/><rect width="30" height="20" fill="none" stroke="#0003"/></svg>',
  UCL: '<svg class="ic" viewBox="0 0 24 24" aria-label="Champions League"><path d="M7 3h10v5a5 5 0 0 1-10 0z" fill="#f2c14e" stroke="#7a5a10" stroke-width="1.2"/><path d="M7 5H4a3 3 0 0 0 3 4M17 5h3a3 3 0 0 1-3 4" fill="none" stroke="#7a5a10" stroke-width="1.2"/><rect x="10.5" y="13" width="3" height="4" fill="#f2c14e"/><rect x="7" y="17" width="10" height="3" rx="1" fill="#7a5a10"/></svg>',
  CI: '<svg class="ic" viewBox="0 0 24 24" aria-label="Coppa Italia"><circle cx="12" cy="12" r="11" fill="#009246"/><circle cx="12" cy="12" r="7.5" fill="#fff"/><circle cx="12" cy="12" r="4" fill="#ce2b37"/></svg>'
};
const CN = { SA: "Serie A", UCL: "Champions League", CI: "Coppa Italia" };
const SN = { ASR: "Sito del club", ROM: "Il Romanista", FR: "Forza Roma", CDS: "Corriere dello Sport" };
const RL = { GK: "Portiere", DF: "Difensore", MF: "Centrocampista", FW: "Attaccante" };
const AL = { "Sporting Lisbona": "Sporting CP" };

/* ---------- stato ---------- */
let D = null, M = [], RES = [], up = [];
let F = store.get("asr-f", "all"), SC = "SA", SK = "cl", RF = "all", PF = "all", S = "all";

const p2 = n => String(n).padStart(2, "0");
const dt = m => { const [y, mo, da] = m.d.split("-").map(Number); const [hh, mm] = (m.h || "12:00").split(":").map(Number); return new Date(y, mo - 1, da, hh, mm); };
const fD = (x, o) => x.toLocaleDateString("it-IT", o);
const teams = m => m.home ? `<span class="ro">Roma</span> – ${escH(m.o)}` : `${escH(m.o)} – <span class="ro">Roma</span>`;
const comp = m => IC[m.c] + CN[m.c] + (m.g ? ` · ${m.g}ª giornata` : "");
const tvs = m => m.tv.map(t => `<span class="chip tvc">${escH(t)}</span>`).join("");
const outc = r => { const ro = r.h === "Roma" ? r.hs : r.as, op = r.h === "Roma" ? r.as : r.hs; return ro > op ? "V" : ro < op ? "P" : "N"; };

/* Google Calendar (si apre nel browser) */
const utc = m => { const [y, mo, d] = m.d.split("-").map(Number); const [hh, mm] = m.h.split(":").map(Number); const off = (m.d >= "2027-03-28" && m.d < "2027-10-31") ? 2 : 1; return new Date(Date.UTC(y, mo - 1, d, hh - off, mm)); };
const fz = x => `${x.getUTCFullYear()}${p2(x.getUTCMonth() + 1)}${p2(x.getUTCDate())}T${p2(x.getUTCHours())}${p2(x.getUTCMinutes())}00Z`;
const nextDay = s => { const [y, mo, d] = s.split("-").map(Number); const x = new Date(Date.UTC(y, mo - 1, d + 1)); return `${x.getUTCFullYear()}${p2(x.getUTCMonth() + 1)}${p2(x.getUTCDate())}`; };
const ttl = m => (m.home ? `Roma - ${m.o}` : `${m.o} - Roma`) + (m.h ? "" : " (orario da definire)");
const desc = m => `${CN[m.c]}${m.g ? " · " + m.g + "ª giornata" : ""}${m.tv.length ? " · TV: " + m.tv.join(", ") : ""}`;
const span = m => m.h ? [fz(utc(m)), fz(new Date(utc(m).getTime() + 2 * 36e5))] : [m.d.replace(/-/g, ""), nextDay(m.d)];
const gcal = m => { const [a, b] = span(m); return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(ttl(m)) + "&dates=" + a + "/" + b + "&details=" + encodeURIComponent(desc(m)) + "&location=" + encodeURIComponent(m.st); };

/* ---------- caricamento dati ---------- */
function valid(d) { return d && Array.isArray(d.M) && Array.isArray(d.RES) && Array.isArray(d.SA); }

async function loadLocal() {
  try { const c = JSON.parse(store.get(CACHE_KEY, "null")); if (valid(c)) return c; } catch (e) {}
  try { const r = await fetch("data.json", { cache: "no-store" }); const d = await r.json(); if (valid(d)) return d; } catch (e) {}
  return null;
}
async function loadRemote() {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(REMOTE + "?t=" + Date.now(), { cache: "no-store", signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const d = typeof r.json === "function" ? await r.json() : null;
    return valid(d) ? d : null;
  } catch (e) { return null; }
}

function apply(d) {
  D = d;
  M = d.M.map(a => ({ d: a[0], h: a[1], c: a[2], g: a[3], o: a[4], home: !!a[5], st: a[6], tv: a[7] || [], derby: !!a[8] }));
  RES = d.RES.map(a => ({ d: a[0], c: a[1], h: a[2], a: a[3], hs: a[4], as: a[5] }));
  const now = Date.now();
  up = M.filter(m => dt(m).getTime() + 2.2 * 36e5 > now);
  renderAll();
}

/* ---------- render ---------- */
function sheet(m) {
  const T = m.c === "UCL" ? D.UC : m.c === "SA" ? D.SA : null; let s = "";
  if (T) { const i = T.findIndex(r => r[0] === (AL[m.o] || m.o)); if (i >= 0) s += `<li><b>${escH(m.o)}</b> in classifica: ${i + 1}° posto, ${T[i][4]} punti (${T[i][1]}V ${T[i][2]}N ${T[i][3]}P)</li>`; }
  const ri = D.SA.findIndex(r => r[0] === "Roma"), ui = D.UC.findIndex(r => r[0] === "Roma");
  if (m.c === "UCL" && ui >= 0) s += `<li><b>Roma</b> in Champions: ${ui + 1}° posto, ${D.UC[ui][4]} punti</li>`;
  else if (ri >= 0) s += `<li><b>Roma</b> in Serie A: ${ri + 1}° posto, ${D.SA[ri][4]} punti</li>`;
  const an = RES.find(r => r.c === m.c && (r.h === m.o || r.a === m.o));
  if (an) s += `<li>Andata: ${escH(an.h)} ${an.hs}-${an.as} ${escH(an.a)}</li>`;
  const f = RES.slice(-5).map(outc);
  s += `<li>Forma Roma (ultime 5): ${f.map(x => `<span class="fm ${x}">${x}</span>`).join("")}</li>`;
  if (m.derby) s += `<li>🐺 Derby della Capitale</li>`;
  return `<details class="sheet"><summary>Scheda partita</summary><ul>${s}</ul></details>`;
}

const card = m => { const t = dt(m); return `<article class="m${m.derby ? " derby" : ""}"><div class="t"><div class="dd">${t.getDate()}</div><div class="wd">${fD(t, { weekday: "short" })}</div>${m.h ? `<div class="hh">${m.h}</div>` : `<div class="tbd">orario da definire</div>`}</div>
  <div><div class="vs">${teams(m)}</div><div class="meta">${comp(m)} · ${m.home ? "🏟 casa" : "trasferta"} · ${escH(m.st)}</div><div class="tags">${m.derby ? '<span class="chip">Derby</span>' : ""}${tvs(m)}<a class="cal" href="${gcal(m)}" target="_blank" rel="noopener">Google Calendar</a>${m.home ? '<a class="tix" href="https://www.asroma.com/it/biglietti" target="_blank" rel="noopener">🎟 Biglietti</a>' : ""}</div>${sheet(m)}</div></article>`; };

function hero() {
  const tk = $("tk"); const n = up[0];
  if (!n) { tk.innerHTML = '<div class="main"><h2>Stagione finita. Forza Roma!</h2></div>'; return; }
  const t = dt(n), diff = t - new Date();
  const days = Math.floor(diff / 864e5), hrs = Math.floor(diff % 864e5 / 36e5), min = Math.floor(diff % 36e5 / 6e4);
  const today = t.toDateString() === new Date().toDateString();
  let big, sm;
  if (diff <= 0) { big = "LIVE"; sm = "si gioca adesso"; }
  else if (today && n.h) { big = n.h; sm = `${+n.h.slice(0, 2) >= 17 ? "stasera" : "oggi"} · tra ${hrs}h ${min}m`; }
  else { big = Math.max(days, 0); sm = (days === 1 ? "giorno" : "giorni") + ` · ${hrs}h ${min}m`; }
  const dw = n.derby && diff < 7 * 864e5; document.body.classList.toggle("derbyw", dw);
  tk.innerHTML = `<div class="main">${dw ? '<div class="dban">🐺 Settimana del derby della Capitale</div>' : ""}<div class="lab">${n.derby ? "Derby! · " : ""}Prossima partita · ${comp(n)}</div>
  <h2>${teams(n)}</h2>
  <div class="when">${fD(t, { weekday: "long", day: "numeric", month: "long" })}${n.h ? ` · ore ${n.h}` : " · orario da definire"}</div>
  <div style="color:var(--mute);font-size:14px">${escH(n.st)}</div>
  <div class="tv">${tvs(n)}</div>
  <div class="live${diff <= 0 ? " on" : ""}"><b>${diff <= 0 ? "🔴 In diretta ora" : "Il giorno della partita"}:</b> formazioni, gol e cronaca minuto per minuto
  <div class="lv"><a class="cal" href="https://sport.sky.it/calcio/squadre/roma/calendario-risultati" target="_blank" rel="noopener">Sky Sport live</a><a class="cal" href="https://www.ilromanista.eu/" target="_blank" rel="noopener">Il Romanista</a><a class="cal" href="https://www.forzaroma.info/" target="_blank" rel="noopener">Forza Roma</a></div></div></div>
  <div class="stub"><div class="big">${big}</div><small>${sm}</small></div>`;
}

function list() {
  const xs = up.filter(m => F === "all" || (F === "H" ? m.home : m.c === F));
  let last = "", out = "";
  for (const m of xs) {
    const mk = fD(dt(m), { month: "long", year: "numeric" });
    if (mk !== last) { out += `<div class="month">${mk}</div>`; last = mk; }
    out += card(m);
  }
  $("list").innerHTML = out || '<p class="note">Nessuna partita per questo filtro.</p>';
  document.querySelectorAll("#flt button").forEach(b => b.setAttribute("aria-pressed", b.dataset.f === F));
}

function stats() {
  let t = "", l = "";
  if (SK === "cl") {
    const T = SC === "SA" ? D.SA : D.UC;
    t = `<table class="tb"><thead><tr><th>#</th><th>Squadra</th><th>V</th><th>N</th><th>P</th><th>Pt</th></tr></thead><tbody>` + T.map((r, i) => { const p = i + 1; let z = ""; if (SC === "UCL") z = p <= 8 ? "z1" : p <= 24 ? "z2" : "z3"; else z = p <= 4 ? "z1" : p >= 18 ? "z3" : ""; return `<tr class="${z}${r[0] === "Roma" ? " me" : ""}"><td>${p}</td><td>${escH(r[0])}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td class="pt">${r[4]}</td></tr>`; }).join("") + `</tbody></table>`;
    l = SC === "UCL" ? `<div class="leg"><span><i style="background:#2e9e5b"></i>1-8 agli ottavi</span><span><i style="background:var(--or)"></i>9-24 spareggi</span><span><i style="background:#c0392b"></i>25-36 eliminate</span></div>` : `<div class="leg"><span><i style="background:#2e9e5b"></i>Zona Champions</span><span><i style="background:#c0392b"></i>Zona retrocessione</span></div>`;
  } else {
    const B = (D.ST && D.ST[SC]) || { gol: [], ass: [] }; const T = B[SK] || [], lab = SK === "gol" ? "Gol" : "Assist";
    t = `<table class="tb"><thead><tr><th>#</th><th>Giocatore</th><th>Squadra</th><th>${lab}</th></tr></thead><tbody>` + T.map((r, i) => `<tr class="${r[1] === "Roma" ? "me" : ""}"><td>${i && T[i - 1][2] === r[2] ? "" : i + 1}</td><td>${escH(r[0])}</td><td style="text-align:left;white-space:normal">${escH(r[1])}</td><td class="pt">${r[2]}</td></tr>`).join("") + `</tbody></table>`;
    l = `<p class="src">${escH((SK === "gol" ? B.gs : B.as) || "")}</p>`;
  }
  $("st").innerHTML = t; $("sl").innerHTML = l;
  document.querySelectorAll("#sc button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === SC));
  document.querySelectorAll("#sk button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === SK));
}

function results() {
  $("rl").innerHTML = RES.filter(r => RF === "all" || r.c === RF).slice().reverse().map(r => { const x = outc(r), t = new Date(r.d + "T12:00"); return `<div class="rr"><span class="fm ${x}">${x}</span><div><div>${r.h === "Roma" ? '<span class="ro">Roma</span>' : escH(r.h)} – ${r.a === "Roma" ? '<span class="ro">Roma</span>' : escH(r.a)}</div><div class="dt">${IC[r.c]}${fD(t, { day: "numeric", month: "short" })}</div></div><span class="sc">${r.hs}-${r.as}</span></div>`; }).join("");
  document.querySelectorAll("#rf button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === RF));
}

function squad() {
  $("sq").innerHTML = (D.SQ || []).filter(p => PF === "all" || p[2] === PF).map(p => `<div class="pl"><span class="nu">${p[0]}</span><span class="nm">${escH(p[1])}</span><span class="gs">${RL[p[2]]}${p[2] !== "GK" ? ` · ${p[3]} gol · ${p[4]} assist` : ""}</span></div>`).join("");
  document.querySelectorAll("#pf button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === PF));
}

function news() {
  $("nl").innerHTML = (D.N || []).filter(n => S === "all" || n[0] === S).map(n => `<a class="n" href="${escH(n[3])}" target="_blank" rel="noopener"><small>${SN[n[0]] || ""} · ${escH(n[1])}</small><span>${escH(n[2])}</span></a>`).join("");
  document.querySelectorAll("#ntabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.s === S));
}

function renderAll() {
  $("res").innerHTML = RES.slice(-3).reverse().map(r => `<div class="r">${escH(r.h)}–${escH(r.a)}<b>${r.hs}-${r.as}</b></div>`).join("");
  hero(); list(); stats(); results(); squad(); news();
  const n = up[1], el = $("after");
  if (n) { el.hidden = false; $("after-c").innerHTML = card(n); } else el.hidden = true;
  $("calnote").textContent = D.calNote || "";
  $("alert").textContent = D.alert || ""; $("alert").hidden = !D.alert;
  $("statsnote").textContent = D.statsNote || "";
  $("upd").textContent = D.updated ? `Dati aggiornati: ${D.updated}` : "";
  $("ver").textContent = `Versione ${APP_VERSION}${D.updated ? " · dati del " + D.updated : ""}`;
  try {
    const ri = D.SA.findIndex(r => r[0] === "Roma"); if (ri >= 0) $("t-cl").textContent = `Roma ${ri + 1}ª in Serie A · ${D.SA[ri][4]} punti`;
    $("t-cal").textContent = `${up.length} partite in programma`;
    $("t-res").textContent = `Ultime 5: ${RES.slice(-5).map(outc).join(" ")}`;
  } catch (e) {}
  scheduleReminders();
}

/* ---------- filtri ---------- */
$("flt").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; F = b.dataset.f; store.set("asr-f", F); list(); });
$("sc").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { SC = b.dataset.v; stats(); } });
$("sk").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { SK = b.dataset.v; stats(); } });
$("rf").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { RF = b.dataset.v; results(); } });
$("pf").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { PF = b.dataset.v; squad(); } });
$("ntabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { S = b.dataset.s; news(); } });

/* ---------- promemoria (notifiche locali) ---------- */
const rem = {
  on: () => store.get("asr-rem", "0") === "1",
  lead: () => +store.get("asr-lead", "60"),
  home: () => store.get("asr-remhome", "0") === "1"
};
const nid = m => Number(m.d.replace(/-/g, "").slice(2)) * 10 + ({ SA: 1, UCL: 2, CI: 3 }[m.c] || 0);
const leadTxt = l => l >= 1440 ? "domani" : l >= 60 ? `tra ${l / 60} ${l === 60 ? "ora" : "ore"}` : `tra ${l} minuti`;

function remUI(msg) {
  $("remon").checked = rem.on(); $("remlead").value = String(rem.lead()); $("remhome").checked = rem.home();
  $("remstate").textContent = rem.on() ? "Attivo" : "Disattivato";
  $("t-rem").textContent = rem.on() ? "Attivo · " + $("remlead").selectedOptions[0].text : "Notifica prima di ogni partita";
  if (msg !== undefined) $("remmsg").textContent = msg;
}

async function scheduleReminders() {
  if (!Notif) return;
  try {
    const pend = await Notif.getPending();
    if (pend && pend.notifications && pend.notifications.length) await Notif.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
    if (!rem.on()) return;
    const perm = await Notif.checkPermissions();
    if (perm.display !== "granted") return;
    const lead = rem.lead(), now = Date.now();
    const list = up.filter(m => m.h && (!rem.home() || m.home)).map(m => {
      const at = new Date(dt(m).getTime() - lead * 6e4);
      const tv = m.tv.length ? ` · ${m.tv.join(", ")}` : "";
      return { id: nid(m), title: `${m.derby ? "🐺 Derby! " : "⚽ "}${ttl(m)}`, body: `Si gioca ${leadTxt(lead)}, alle ${m.h}${tv}`, schedule: { at, allowWhileIdle: true } };
    }).filter(n => n.schedule.at.getTime() > now).slice(0, 60);
    if (list.length) await Notif.schedule({ notifications: list });
    return list.length;
  } catch (e) { console.warn("Promemoria:", e); }
}

$("remon").addEventListener("change", async e => {
  if (!Notif) { e.target.checked = false; remUI("I promemoria funzionano nell'app installata sul telefono."); return; }
  if (e.target.checked) {
    let p = await Notif.checkPermissions();
    if (p.display !== "granted") p = await Notif.requestPermissions();
    if (p.display !== "granted") { e.target.checked = false; store.set("asr-rem", "0"); remUI("Le notifiche sono disattivate per l'app: attivale nelle Impostazioni del telefono."); return; }
    store.set("asr-rem", "1");
    const n = await scheduleReminders();
    remUI(n ? `Fatto: ${n} promemoria programmati.` : "Attivato: riceverai i promemoria appena gli orari sono fissati.");
  } else { store.set("asr-rem", "0"); await scheduleReminders(); remUI("Promemoria disattivati."); }
});
$("remlead").addEventListener("change", async e => { store.set("asr-lead", e.target.value); const n = await scheduleReminders(); remUI(rem.on() ? `Aggiornato: ${n || 0} promemoria programmati.` : ""); });
$("remhome").addEventListener("change", async e => { store.set("asr-remhome", e.target.checked ? "1" : "0"); const n = await scheduleReminders(); remUI(rem.on() ? `Aggiornato: ${n || 0} promemoria programmati.` : ""); });

/* ---------- navigazione ---------- */
const home = $("home"), bar = $("pbar"), pt = $("ptitle");
const pages = [...document.querySelectorAll(".page")];
let depth = 0;
function show(id, dir) {
  const pg = pages.find(x => x.id === id);
  pages.forEach(x => x.hidden = x !== pg);
  home.hidden = !!pg; bar.hidden = !pg;
  if (pg) { pt.textContent = pg.dataset.t; if (id === "promemoria") remUI(); }
  else { home.classList.remove("back"); if (dir === "back") { void home.offsetWidth; home.classList.add("back"); } }
  window.scrollTo(0, 0);
}
function go(id) { depth++; try { history.pushState({ p: id, d: depth }, "", "#" + id); } catch (e) {} show(id); }
function goHome() { if (depth > 0) { const n = depth; depth = 0; try { history.go(-n); return; } catch (e) {} } show("", "back"); }
function back() { if (depth > 0) { depth--; try { history.back(); return; } catch (e) {} } show("", "back"); }
window.addEventListener("popstate", e => { const id = (e.state && e.state.p) || ""; depth = (e.state && e.state.d) || 0; show(id, "back"); });
document.addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); });
$("bk").addEventListener("click", back);
$("cx").addEventListener("click", goHome);

/* tasto indietro Android */
const App = plugin("App");
if (App) App.addListener("backButton", () => { if (!bar.hidden) back(); else App.exitApp(); });

/* ---------- avvio ---------- */
async function refresh() {
  const d = await loadRemote();
  if (d && (!D || d.updated !== D.updated || JSON.stringify(d.M) !== JSON.stringify(D.M))) {
    store.set(CACHE_KEY, JSON.stringify(d));
    apply(d);
  }
}
(async () => {
  const d = await loadLocal();
  if (d) apply(d);
  remUI();
  refresh();
  if (window.Diretta) Diretta.start({ url: REMOTE_LIVE, box: $("livebox"), next: $("tk"), matches: () => M.map(m => ({ d: m.d, h: m.h })) });
  setInterval(() => { if (D) hero(); }, 30000);
  setInterval(refresh, 30 * 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
})();
})();
