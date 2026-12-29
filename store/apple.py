"""Prepara o invia una versione su App Store Connect. Uso: apple.py stato|prepara|invia
I registri di questo repository sono pubblici: non stampare chiavi ne' dati di contatto."""
import json, os, re, sys, time, urllib.error, urllib.request
import jwt

APP = "6845122805"
VERSION, BUILD, NEWS = os.environ["VERSION"], os.environ["BUILD"], os.environ["NEWS"].strip()
body = re.sub(r"-----[A-Z ]+-----|[\s\\\"]", "", os.environ["ASC_KEY_P8"])
PEM = "-----BEGIN PRIVATE KEY-----\n" + "\n".join(body[i:i + 64] for i in range(0, len(body), 64)) + "\n-----END PRIVATE KEY-----\n"

def call(method, path, data=None):
    now = int(time.time())
    tok = jwt.encode({"iss": os.environ["ASC_ISSUER_ID"].strip(), "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"},
                     PEM, algorithm="ES256", headers={"kid": os.environ["ASC_KEY_ID"].strip()})
    req = urllib.request.Request("https://api.appstoreconnect.apple.com/v1/" + path, method=method,
                                 data=json.dumps({"data": data}).encode() if data is not None else None,
                                 headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        errs = json.loads(e.read() or b"{}").get("errors", [])
        def show(x):
            print("  ERRORE", x.get("status"), x.get("code"), x.get("title"), "-", x.get("detail"))
            for k, v in ((x.get("meta") or {}).get("associatedErrors") or {}).items():
                for y in v: show(y)
        print(method, path.split("?")[0]); [show(x) for x in errs]
        sys.exit(1)

versions = call("GET", f"apps/{APP}/appStoreVersions?filter[platform]=IOS&limit=10")["data"]
for v in versions:
    print("versione", v["attributes"]["versionString"], v["attributes"].get("appVersionState") or v["attributes"].get("appStoreState"))
if sys.argv[1] == "stato":
    sys.exit(0)
ver = next((v for v in versions if v["attributes"]["versionString"] == VERSION), None)
builds = call("GET", f"builds?filter[app]={APP}&filter[version]={BUILD}&filter[preReleaseVersion.version]={VERSION}&limit=2")["data"]
if len(builds) != 1 or builds[0]["attributes"]["processingState"] != "VALID":
    sys.exit("Build non trovata o non ancora pronta")
build = builds[0]["id"]
print("build", BUILD, "pronta; crittografia non esente:", builds[0]["attributes"].get("usesNonExemptEncryption"))

if sys.argv[1] == "prepara":
    if not ver:
        ver = call("POST", "appStoreVersions", {"type": "appStoreVersions",
            "attributes": {"platform": "IOS", "versionString": VERSION, "releaseType": "AFTER_APPROVAL"},
            "relationships": {"app": {"data": {"type": "apps", "id": APP}}}})["data"]
        print("creata la versione", VERSION)
    else:
        call("PATCH", f"appStoreVersions/{ver['id']}", {"type": "appStoreVersions", "id": ver["id"], "attributes": {"releaseType": "AFTER_APPROVAL"}})
    call("PATCH", f"appStoreVersions/{ver['id']}/relationships/build", {"type": "builds", "id": build})
    for l in call("GET", f"appStoreVersions/{ver['id']}/appStoreVersionLocalizations")["data"]:
        call("PATCH", f"appStoreVersionLocalizations/{l['id']}", {"type": "appStoreVersionLocalizations", "id": l["id"], "attributes": {"whatsNew": NEWS}})
if not ver:
    sys.exit("Versione non ancora preparata")

# riepilogo di quello che verra' inviato
vid = ver["id"]
a = call("GET", f"appStoreVersions/{vid}")["data"]["attributes"]
print("RIEPILOGO", a["versionString"], a.get("appVersionState") or a.get("appStoreState"), a["releaseType"])
linked = call("GET", f"appStoreVersions/{vid}/build")["data"]
print("build collegata:", linked and linked["attributes"]["version"])
for l in call("GET", f"appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]:
    x = l["attributes"]
    sets = call("GET", f"appStoreVersionLocalizations/{l['id']}/appScreenshotSets")["data"]
    print("lingua", x["locale"], "| novita':", x["whatsNew"], "| descrizione:", len(x["description"] or ""), "caratteri | immagini:", [s["attributes"]["screenshotDisplayType"] for s in sets])
d = call("GET", f"appStoreVersions/{vid}/appStoreReviewDetail").get("data")
print("contatto per la revisione presente:", bool(d and d["attributes"].get("contactEmail")), "| note presenti:", bool(d and d["attributes"].get("notes")))

if sys.argv[1] == "invia":
    if not linked or linked["id"] != build:
        sys.exit("La build collegata non e' quella attesa: non invio")
    sub = call("POST", "reviewSubmissions", {"type": "reviewSubmissions", "attributes": {"platform": "IOS"},
        "relationships": {"app": {"data": {"type": "apps", "id": APP}}}})["data"]["id"]
    call("POST", "reviewSubmissionItems", {"type": "reviewSubmissionItems", "relationships": {
        "reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sub}},
        "appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}})
    r = call("PATCH", f"reviewSubmissions/{sub}", {"type": "reviewSubmissions", "id": sub, "attributes": {"submitted": True}})
    print("INVIATA:", r["data"]["attributes"]["state"])
