/* Partita in diretta: legge live.json e mostra punteggio, marcatori e racconto.
   Usato sia dall'app sia dalla versione web. */
window.Diretta = (() => {
"use strict";
const PH = { "1T": "Primo tempo", INT: "Intervallo", "2T": "Secondo tempo", SUPPL: "Supplementari", RIGORI: "Rigori",
  INCORSO: "In corso", SOSPESA: "Partita sospesa", FINE: "Finale", RINVIATA: "Partita rinviata", ANNULLATA: "Partita annullata", TAVOLINO: "Decisa a tavolino" };
const CLOSED = ["FINE", "RINVIATA", "ANNULLATA", "TAVOLINO"];
const CN = { SA: "Serie A", UCL: "Champions League", CI: "Coppa Italia" };
const CSS = `.lvb{background:linear-gradient(160deg,var(--red),var(--deep));color:#fff;border-radius:20px;border:2px solid var(--or);padding:18px 20px;margin-bottom:14px;box-shadow:0 14px 34px rgba(0,0,0,.3)}
.lvb .lh{display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:space-between;font-weight:600;font-size:14px;color:#ffd9bf}
.lvb .lh b{color:#fff}
.lvb .ls{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:12px;align-items:center;margin:12px 0;font:700 clamp(18px,5.4vw,28px)/1.1 Oswald,Impact,sans-serif;text-transform:uppercase;text-align:center;overflow-wrap:anywhere}
.lvb .ls strong{font-size:clamp(38px,12vw,58px);line-height:1;white-space:nowrap}
.lvb ul{list-style:none;margin:0;padding:0;font-size:15px}
.lvb li{padding:3px 0}
.lvb .st{margin:12px 0 0;padding:10px 12px;border-radius:12px;background:rgba(0,0,0,.22);font-size:15px;line-height:1.45}
.lvb .st b{display:block;color:#ffc79a;font-size:13px}
.lvb .lu{margin:12px 0 0;font-size:13px;color:#ffd9bf}`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hhmm = t => new Date(t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const start = (d, h) => new Date(`${d}T${h || "12:00"}:00`).getTime();

function visible(L, now) {
  if (!L || !PH[L.phase] || !L.ts) return false;
  const age = now - Date.parse(L.ts);
  return age < (CLOSED.includes(L.phase) ? 18 : 3) * 36e5;
}

function html(L, now) {
  const closed = CLOSED.includes(L.phase), late = !closed && now - Date.parse(L.ts) > 15 * 6e4;
  const min = (L.phase === "1T" || L.phase === "2T" || L.phase === "SUPPL") && L.min && !late ? ` · ${+L.min}'` : "";
  const g = (L.goals || []).map(x => `<li>⚽ ${esc(x[0])}' <b>${esc(x[1])}</b>${x[3] ? ` (${esc(x[3])})` : ""} · ${esc(x[2])}</li>`).join("");
  const r = (L.reds || []).map(x => `<li>🟥 ${esc(x[0])}' <b>${esc(x[1])}</b> · ${esc(x[2])}</li>`).join("");
  const wait = !L.goals && L.hs + L.as > 0 ? "<li>Marcatori in arrivo</li>" : "";
  const none = ["RINVIATA", "ANNULLATA"].includes(L.phase);
  return `<div class="lvb"><div class="lh"><b>${closed ? "" : "🔴 "}${PH[L.phase]}${min}</b><span>${CN[L.c] || ""}</span></div>
  <div class="ls"><span>${esc(L.home)}</span><strong>${none ? "–" : `${+L.hs}-${+L.as}`}</strong><span>${esc(L.away)}</span></div>
  ${L.pen ? `<div class="lh"><span>Rigori: ${+L.pen[0]}-${+L.pen[1]}</span></div>` : ""}<ul>${g}${wait}${r}</ul>
  ${L.ft ? `<p class="st"><b>La partita</b>${esc(L.ft)}</p>` : ""}${L.ht ? `<p class="st"><b>Il primo tempo</b>${esc(L.ht)}</p>` : ""}
  <p class="lu">${late ? "⚠️ Aggiornamento in ritardo. Ultimo dato alle " : "Aggiornato alle "}${hhmm(L.ts)}${closed ? "" : " · può arrivare qualche minuto dopo la TV"}</p></div>`;
}

return { start(o) {
  const css = document.createElement("style"); css.textContent = CSS; document.head.appendChild(css);
  let L = null, last = 0, shown = "";
  const near = now => o.matches().some(m => { const k = m.h ? start(m.d, m.h) : NaN; return now > k - 5 * 6e4 && now < k + 3.5 * 36e5; });
  function draw() {
    const now = Date.now(), v = visible(L, now), h = v ? html(L, now) : "";
    if (h !== shown) { o.box.innerHTML = h; shown = h; }
    o.box.hidden = !v;
    // durante la partita il riquadro in diretta prende il posto di "Prossima partita"
    o.next.hidden = v && now < start(L.d, L.h) + 2.2 * 36e5;
  }
  async function tick(force) {
    const now = Date.now();
    if (!force && (document.hidden || now - last < (near(now) ? 55e3 : 15 * 6e4))) return draw();
    last = now;
    try { const r = await fetch(o.url + "?t=" + now, { cache: "no-store" }); if (r.ok) L = await r.json(); } catch (e) {}
    draw();
  }
  tick(true);
  setInterval(() => tick(false), 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(true); });
} };
})();
