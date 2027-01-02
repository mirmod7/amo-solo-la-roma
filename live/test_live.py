"""Simula una partita intera, senza rete: python3 live/test_live.py"""
import datetime as dt, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import live as L

KO = dt.datetime(2027, 1, 2, 18, 0, tzinfo=L.TZ)
M = {"d": "2027-01-02", "h": "18:00", "c": "SA", "o": "Frosinone", "home": True, "ko": KO}
R, F = {"id": 497}, {"id": 512}

def ev(m, who, team, detail="Normal Goal", x=None, c=None, type="Goal"):
    return {"time": {"elapsed": m, "extra": x}, "team": team, "player": {"name": who}, "type": type, "detail": detail, "comments": c}

def fx(short, el, h, a, events, home=R, away=F, pen=None):
    return {"fixture": {"id": 9, "status": {"short": short, "elapsed": el}}, "league": {"id": 135},
            "teams": {"home": home, "away": away}, "goals": {"home": h, "away": a},
            "score": {"penalty": {"home": pen and pen[0], "away": pen and pen[1]}}, "events": events}

G1, G2, OG = ev(12, "D. Malen", R), ev(45, "Rossi", F, "Penalty", 2), ev(70, "Bianchi", F, "Own Goal")

class Clock:
    t = KO - dt.timedelta(minutes=40)
    def now(self): return self.t
    def sleep(self, s): self.t += dt.timedelta(seconds=s)

class FakeApi:
    def __init__(self, c, broken=()): self.c, self.calls, self.broken = c, 0, broken
    def get(self, p):
        self.calls += 1
        if any(b in p for b in self.broken): raise RuntimeError("piano")
        m = (self.c.t - KO).total_seconds() / 60
        if "statistics" in p:
            mk = lambda t, v: {"team": t, "statistics": [{"type": k, "value": x} for k, x in v.items()]}
            return [mk(R, {"Ball Possession": "61%", "Total Shots": 14, "Shots on Goal": 6, "Corner Kicks": 7, "Goalkeeper Saves": 3}),
                    mk(F, {"Ball Possession": "39%", "Total Shots": 5, "Shots on Goal": None, "Corner Kicks": 2, "Goalkeeper Saves": 4})]
        if "events" in p: return [G1, G2, OG]
        if "live=" in p:
            if 20 < m < 22: raise OSError("rete")
            if m < 3 or m > 112: return []
            if m < 12: return [fx("1H", int(m), 0, 0, [])]
            if m < 47: return [fx("1H", int(m), 1, 0, [G1])]
            if m < 62: return [fx("HT", 45, 1, 1, [G1, G2])]
            if m < 87: return [fx("2H", int(m - 17), 1, 1, [G1, G2])]
            return [fx("2H", int(m - 17), 2, 1, [G1, G2, OG] if m > 90 else [G1, G2])]
        f = fx("NS", None, None, None, None) if m < 3 else fx("FT", 90, 2, 1, None)
        del f["events"]
        return [f]

class Pub:
    def __init__(self): self.log = []; self.n = 0
    def put(self, l):
        self.n += 1
        if self.n == 3: raise OSError("GitHub")
        self.log.append(json.loads(json.dumps(l)))

# partita intera
c, p = Clock(), Pub(); a = FakeApi(c)
end = L.run(M, a, p, sleep=c.sleep, now=c.now)
assert end["phase"] == "FINE" and (end["hs"], end["as"]) == (2, 1), end
assert [g[2] for g in end["goals"]] == ["Roma", "Frosinone", "Roma"], end["goals"]
assert end["goals"][2][3] == "autogol" and end["ht"] and "61%" in end["ft"] and "None" not in end["ft"] + end["ht"]
assert any(x["goals"] is None and x["hs"] == 2 for x in p.log), "gol senza marcatore: deve restare in attesa"
assert a.calls <= 100, a.calls
print("intera:", a.calls, "letture,", len(p.log), "pubblicazioni"); print(" ", end["ht"]); print(" ", end["ft"])
# statistiche assenti: racconto solo con punteggio e marcatori
c, p = Clock(), Pub(); end = L.run(M, FakeApi(c, ("statistics",)), p, sleep=c.sleep, now=c.now)
assert end["ft"] and "possesso" not in end["ft"]; print(" ", end["ft"])
# trasferta, sconfitta ai rigori, autogol con l'altra convenzione
f = fx("PEN", 120, 1, 1, [ev(9, "X", R, "Own Goal"), ev(50, "Y", R), ev(120, "Z", R, "Penalty", c="Penalty Shootout"), ev(80, "K", R, "Red Card", type="Card")], home=F, away=R, pen=(5, 4))
l = L.build(dict(M, home=False), f, {})
assert [g[2] for g in l["goals"]] == ["Frosinone", "Roma"], l["goals"]
assert "Passa Frosinone" in L.story(l, None, True); print(" ", L.story(l, None, True))
# scelta della partita
d = {"M": [["2027-01-02", "18:00", "SA", 17, "Frosinone", 1], ["2027-01-31", "", "SA", 22, "Monza", 0]]}
assert L.current_match(d, KO - dt.timedelta(minutes=70)) and not L.current_match(d, KO - dt.timedelta(hours=3))
L.SQUAD[:] = ["Matías Soulé", "Daniele Ghilardi"]
assert L.spell("M. Soule", True) == "Matías Soulé" and L.spell("Soule", False) == "Soule" and L.spell("K", True) == "K"
print("TUTTO OK")
