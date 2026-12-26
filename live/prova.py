"""Prova con dati veri: cosa concede il piano e se la pubblicazione funziona. Usa circa 9 letture."""
import datetime as dt, os
import live as L

api = L.Api(os.environ["APIFOOTBALL_KEY"].strip())
now = dt.datetime.now(L.TZ)

def go(name, path, show):
    try:
        print(f"OK  {name}:", show(api.get(path)), flush=True)
    except Exception as e:
        print(f"NO  {name}: {type(e).__name__} {e}", flush=True)

def row(f):
    return (f["fixture"]["id"], f["fixture"]["date"][:16], f["league"]["id"], f["league"]["name"], f["teams"]["home"]["name"],
            f["goals"]["home"], f["goals"]["away"], f["teams"]["away"]["name"], f["fixture"]["status"]["short"], "eventi:", len(f.get("events") or []))

go("piano", "status", lambda r: (r["subscription"]["plan"], r["subscription"]["active"], r["requests"]))
go("squadra 497", "teams?id=497", lambda r: (r[0]["team"]["name"], r[0]["team"]["country"]))
live = []
go("in corso adesso", "fixtures?live=all", lambda r: (live.extend(r), len(r), [row(f) for f in r[:3]])[1:])
go("in corso, solo SA-UCL-CI", "fixtures?live=135-2-137", lambda r: (len(r), [row(f) for f in r[:3]]))
today = []
go("partite di oggi", f"fixtures?date={now:%Y-%m-%d}&timezone=Europe/Rome", lambda r: (today.extend(r), len(r), [row(f) for f in r if f["league"]["id"] in L.LEAGUES.values()])[1:])
done = next((f for f in today if f["fixture"]["status"]["short"] == "FT" and f["league"]["id"] in (39, 40, 135, 140, 78, 61)), None) \
    or next((f for f in today if f["fixture"]["status"]["short"] == "FT"), None)
if done:
    i = done["fixture"]["id"]
    print("esempio:", row(done))
    go("eventi stagione attuale", f"fixtures/events?fixture={i}", lambda r: [(e["time"]["elapsed"], e["team"]["name"], e["type"], e["detail"]) for e in r if e["type"] == "Goal"])
    go("statistiche stagione attuale", f"fixtures/statistics?fixture={i}", lambda r: [(t["team"]["name"], {s["type"]: s["value"] for s in t["statistics"]}) for t in r])
go("prossima Roma", "fixtures?team=497&next=1", lambda r: [row(f) for f in r])
try:
    pub = L.Publisher()
    pub.put({"v": 1, "phase": "NESSUNA", "home": "prova", "away": "prova", "hs": 0, "as": 0})
    print("OK  pubblicazione su GitHub Pages")
except Exception as e:
    print("NO  pubblicazione:", e)
