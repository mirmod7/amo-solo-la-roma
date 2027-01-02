#!/usr/bin/env python3
"""Partita in diretta per "Amo solo la Roma".

Durante le partite della Roma legge punteggio e marcatori da API-Football e
scrive live.json, che app e sito scaricano da GitHub Pages.
A fine primo tempo e a fine partita aggiunge un breve racconto, scritto solo
con le statistiche ufficiali della partita: se un dato manca, non viene citato.

Variabili: APIFOOTBALL_KEY (segreto), GITHUB_TOKEN e GITHUB_REPOSITORY (automatiche).
"""
import base64
import datetime as dt
import json
import os
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

ROMA = 497                                   # AS Roma su API-Football
LEAGUES = {"SA": 135, "UCL": 2, "CI": 137}
TZ = ZoneInfo("Europe/Rome")
API = "https://v3.football.api-sports.io/"
MAX_CALLS = 92                               # il piano gratuito ne concede 100 al giorno
EVERY = 90                                   # secondi tra una lettura e l'altra
HEARTBEAT = 9 * 60                           # aggiorna comunque il file, per mostrare che la diretta e' attiva
LOOKAHEAD = 80 * 60
PLAYING = {"1H": "1T", "HT": "INT", "2H": "2T", "ET": "SUPPL", "BT": "SUPPL", "P": "RIGORI",
           "SUSP": "SOSPESA", "INT": "SOSPESA", "LIVE": "INCORSO"}
ENDED = {"FT", "AET", "PEN"}
OFF = {"PST": "RINVIATA", "CANC": "ANNULLATA", "ABD": "SOSPESA", "AWD": "TAVOLINO", "WO": "TAVOLINO"}


def log(*a):
    print(dt.datetime.now(TZ).strftime("%H:%M:%S"), *a, flush=True)


# ---------- quale partita ----------
def current_match(data, now):
    """La partita in corso, o che inizia entro LOOKAHEAD secondi."""
    for m in data["M"]:
        if not m[1]:
            continue
        ko = dt.datetime.fromisoformat(f"{m[0]}T{m[1]}").replace(tzinfo=TZ)
        if -3 * 3600 < (ko - now).total_seconds() <= LOOKAHEAD:
            return {"d": m[0], "h": m[1], "c": m[2], "o": m[4], "home": bool(m[5]), "ko": ko}
    return None


# ---------- lettura dati ----------
class Api:
    def __init__(self, key):
        self.key, self.calls = key, 0

    def get(self, path):
        if self.calls >= MAX_CALLS:
            raise RuntimeError("limite giornaliero di letture raggiunto")
        self.calls += 1
        req = urllib.request.Request(API + path, headers={"x-apisports-key": self.key})
        with urllib.request.urlopen(req, timeout=20) as r:
            j = json.load(r)
        if j.get("errors"):
            raise RuntimeError(f"API-Football: {j['errors']}")
        return j["response"]


def is_roma(f):
    return ROMA in (f["teams"]["home"]["id"], f["teams"]["away"]["id"])


def pick(fixtures, league):
    return next((f for f in fixtures if is_roma(f) and f["league"]["id"] == league), None)


# ---------- marcatori ----------
SQUAD = []                                   # nomi della rosa, con gli accenti giusti (da data.json)


def plain(t):
    return "".join(c for c in unicodedata.normalize("NFD", t) if not unicodedata.combining(c)).lower()


def spell(name, roma):
    """Il nome come scritto nella rosa, se il cognome indica un solo giocatore della Roma."""
    if not roma:
        return name
    last = plain(name).split()[-1]
    hit = [q for q in SQUAD if plain(q).split()[-1] == last]
    return hit[0] if len(hit) == 1 else name


def scorers(f, opp):
    """Marcatori [minuto, nome, squadra, nota], oppure None se non tornano col punteggio."""
    hid = f["teams"]["home"]["id"]
    gh, ga = f["goals"]["home"] or 0, f["goals"]["away"] or 0
    if f.get("events") is None:
        return None
    ev = [e for e in f["events"]
          if e["type"] == "Goal" and e.get("detail") != "Missed Penalty"
          and "shootout" not in (e.get("comments") or "").lower()]

    def side(e, flip):
        h = e["team"]["id"] == hid
        return (not h) if flip and e["detail"] == "Own Goal" else h

    for flip in (False, True):
        sides = [side(e, flip) for e in ev]
        if (sides.count(True), sides.count(False)) == (gh, ga):
            break
    else:
        return None
    out = []
    for e, h in zip(ev, sides):
        name = (e.get("player") or {}).get("name")
        if not name:
            return None
        x = e["time"].get("extra")
        mm = f"{e['time']['elapsed']}+{x}" if x else str(e["time"]["elapsed"])
        note = {"Own Goal": "autogol", "Penalty": "rig."}.get(e["detail"], "")
        roma = h == (hid == ROMA)
        # in un autogol a favore della Roma il nome e' di un avversario, e viceversa
        out.append([mm, spell(name, roma != (note == "autogol")), "Roma" if roma else opp, note])
    return out


def reds(f, opp):
    return [[str(e["time"]["elapsed"]), spell(e["player"]["name"], e["team"]["id"] == ROMA), "Roma" if e["team"]["id"] == ROMA else opp]
            for e in f.get("events") or []
            if e["type"] == "Card" and e.get("detail") in ("Red Card", "Second Yellow card")
            and (e.get("player") or {}).get("name")]


# ---------- racconto ----------
def num(v):
    if v is None:
        return None
    return int(float(str(v).replace("%", "").strip()))


def stats_of(resp):
    out = {}
    for t in resp:
        out["roma" if t["team"]["id"] == ROMA else "opp"] = {s["type"]: num_safe(s["value"]) for s in t["statistics"]}
    return out if set(out) == {"roma", "opp"} else None


def num_safe(v):
    try:
        return num(v)
    except ValueError:
        return None


def story(live, st, final):
    """Frasi costruite solo su punteggio, marcatori e statistiche ricevute."""
    r, o = (live["hs"], live["as"]) if live["home"] == "Roma" else (live["as"], live["hs"])
    opp = live["away"] if live["home"] == "Roma" else live["home"]
    score = f"{live['hs']}-{live['as']}"
    when = "Finisce" if final else "All'intervallo è"
    pen = live.get("pen")
    if final and pen:
        rp, op = pen if live["home"] == "Roma" else pen[::-1]
        s = [f"Decidono i rigori: {score} dopo il gioco, poi {pen[0]}-{pen[1]} dal dischetto. "
             + ("Passa la Roma." if rp > op else f"Passa {opp}.")]
    elif r > o:
        s = [f"{when} {score}: " + ("vince la Roma." if final else "Roma avanti.")]
    elif r < o:
        s = [f"{when} {score}: " + (f"la Roma perde contro {opp}." if final else "Roma sotto.")]
    else:
        s = [f"{when} {score}: " + ("un pareggio." if final else "tutto in parità.")]

    g = live.get("goals")
    if g:
        mine = [f"{x[1]} ({x[0]}'{', ' + x[3] if x[3] else ''})" for x in g if x[2] == "Roma"]
        if mine:
            s.append("Per la Roma: " + ", ".join(mine) + ".")
    if st:
        a, b = st["roma"], st["opp"]
        get = lambda k: (a.get(k), b.get(k))
        p, q = get("Ball Possession")
        if p is not None and q is not None:
            if p >= 55:
                s.append(f"La Roma tiene di più il pallone: possesso al {p}%.")
            elif p <= 45:
                s.append(f"Più palla agli avversari: possesso della Roma al {p}%.")
            else:
                s.append(f"Possesso equilibrato: Roma al {p}%.")
        p, q = get("Total Shots")
        x, y = get("Shots on Goal")
        if p is not None and q is not None:
            t = f"Tiri: Roma {p}, {opp} {q}"
            if x is not None and y is not None:
                t += f" (in porta {x} a {y})"
            s.append(t + ".")
        k = a.get("Goalkeeper Saves")
        if k and k >= 3:
            s.append(f"Il portiere giallorosso ha fatto {k} parate.")
        p, q = get("Corner Kicks")
        if p is not None and q is not None and p + q:
            s.append(f"Calci d'angolo: {p} a {q}." if final else f"Angoli: {p} a {q}.")
    for x in live.get("reds") or []:
        s.append(f"Espulso {x[1]} ({x[2]}, {x[0]}').")
    return " ".join(s)


# ---------- stato pubblicato ----------
def build(match, f, old):
    short = f["fixture"]["status"]["short"]
    phase = "FINE" if short in ENDED else PLAYING.get(short) or OFF.get(short) or "PRE"
    opp = match["o"]
    # casa/trasferta come nei dati ricevuti, cosi' punteggio e nomi non si possono invertire
    rh = f["teams"]["home"]["id"] == ROMA
    live = {"v": 1, "d": match["d"], "h": match["h"], "c": match["c"],
            "home": "Roma" if rh else opp, "away": opp if rh else "Roma",
            "hs": f["goals"]["home"] or 0, "as": f["goals"]["away"] or 0,
            "phase": phase, "min": f["fixture"]["status"].get("elapsed"),
            "goals": scorers(f, opp), "reds": reds(f, opp),
            "ht": old.get("ht"), "ft": old.get("ft")}
    pen = (f.get("score") or {}).get("penalty") or {}
    if pen.get("home") is not None and pen.get("away") is not None:
        live["pen"] = [pen["home"], pen["away"]]
    return live


def signature(live):
    return json.dumps({k: v for k, v in live.items() if k not in ("min", "ts")}, sort_keys=True)


class Publisher:
    """Scrive live.json nel repository e chiede a GitHub Pages di ripubblicare."""

    def __init__(self):
        self.base = f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}"
        self.token = os.environ["GITHUB_TOKEN"]

    def call(self, method, path, body=None):
        req = urllib.request.Request(self.base + path, method=method,
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": f"Bearer {self.token}",
                                              "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)

    def put(self, live):
        live["ts"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        body = {"message": f"Diretta: {live['home']}-{live['away']} {live['hs']}-{live['as']} ({live['phase']})",
                "content": base64.b64encode(json.dumps(live, ensure_ascii=False, indent=1).encode()).decode()}
        try:
            body["sha"] = self.call("GET", "/contents/live.json")["sha"]
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
        self.call("PUT", "/contents/live.json", body)
        # i commit fatti da un workflow non fanno partire Pages da soli: va richiesto
        self.call("POST", "/pages/builds", {})


# ---------- diretta ----------
def run(match, api, pub, old=None, sleep=time.sleep, now=lambda: dt.datetime.now(TZ)):
    wait = (match["ko"] - now()).total_seconds()
    if wait > 0:
        log(f"Calcio d'inizio tra {int(wait // 60)} minuti: attendo")
        sleep(wait + 30)
    league, live, sig, last, fid, fails = LEAGUES[match["c"]], dict(old or {}), None, 0.0, None, 0
    stop = match["ko"] + dt.timedelta(hours=3, minutes=30)
    while now() < stop and api.calls < MAX_CALLS:
        f = None
        try:
            f = pick(api.get("fixtures?live=" + "-".join(map(str, LEAGUES.values()))), league)
            if f is None:
                # non (piu') tra le partite in corso: rinviata, in ritardo o finita
                f = pick(api.get(f"fixtures?date={match['d']}&timezone=Europe/Rome"), league)
                if f and "events" not in f and f["fixture"]["status"]["short"] not in ("NS", "TBD"):
                    try:
                        f["events"] = api.get(f"fixtures/events?fixture={f['fixture']['id']}")
                    except Exception as e:
                        log("marcatori non disponibili:", e)
            fails = 0
        except Exception as e:
            fails += 1
            log("lettura non riuscita:", e)
            if fails >= 8:
                raise SystemExit("Troppi errori di lettura: diretta interrotta")
        if f:
            fid = f["fixture"]["id"]
            new = build(match, f, live)
            if new["goals"] is None and live.get("goals") is not None \
                    and (new["hs"], new["as"]) == (live["hs"], live["as"]):
                new["goals"] = live["goals"]
            for phase, key in (("INT", "ht"), ("FINE", "ft")):
                if new["phase"] == phase and not new[key]:
                    st = None
                    try:
                        st = stats_of(api.get(f"fixtures/statistics?fixture={fid}"))
                    except Exception as e:
                        log("statistiche non disponibili:", e)
                    new[key] = story(new, st, key == "ft")
            live = new
            t = now().timestamp()
            if signature(live) != sig or t - last >= HEARTBEAT:
                try:
                    pub.put(dict(live))
                    sig, last = signature(live), t
                    log("pubblicato:", live["hs"], live["as"], live["phase"], live["min"])
                except Exception as e:
                    log("pubblicazione non riuscita, riprovo:", e)
            if live["phase"] == "FINE" or f["fixture"]["status"]["short"] in OFF:
                if sig == signature(live):
                    log("Fine. Letture usate:", api.calls)
                    return live
        # se le letture stanno per finire, rallenta invece di fermarsi
        sleep(EVERY if api.calls < 75 else EVERY * 3)
    log("Diretta chiusa senza fischio finale. Letture usate:", api.calls)
    return live


def main():
    with open(os.path.join(os.path.dirname(__file__), "..", "data.json"), encoding="utf-8") as fh:
        data = json.load(fh)
    SQUAD.extend(p[1] for p in data.get("SQ", []))
    match = current_match(data, dt.datetime.now(TZ))
    if not match:
        return log("Nessuna partita della Roma adesso")
    key = os.environ.get("APIFOOTBALL_KEY", "").strip()
    if not key:
        sys.exit("Manca il segreto APIFOOTBALL_KEY (Settings > Secrets and variables > Actions)")
    log("Partita:", match["o"], match["d"], match["h"])
    # se la diretta di questa partita e' gia' finita non c'e' altro da fare
    pub, old = Publisher(), {}
    try:
        old = json.loads(base64.b64decode(pub.call("GET", "/contents/live.json")["content"]))
        if old.get("d") == match["d"] and old.get("phase") == "FINE":
            return log("Partita gia' conclusa")
        if old.get("d") != match["d"]:
            old = {}
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
    run(match, Api(key), pub, old)


if __name__ == "__main__":
    main()
