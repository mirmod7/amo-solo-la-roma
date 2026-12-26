# Amo solo la Roma

App non ufficiale per tifosi della Roma: calendario, orari e canali TV, risultati, classifiche, rosa, notizie e promemoria prima delle partite. Pubblicata da EMME SRL.

## Struttura
- `app/` — l'app (Capacitor) per iPhone e Android. Il codice è in `app/www/`.
- `data.json` — i dati aggiornati che l'app scarica da https://mirmod7.github.io/amo-solo-la-roma/data.json. Per aggiornare l'app basta modificare questo file.
- `privacy.html` — informativa privacy pubblica, linkata dagli store.
- `index.html` — versione web.
- `.github/workflows/ios.yml` — compila l'app per iPhone e la carica su App Store Connect (TestFlight).
- `.github/workflows/android.yml` — compila l'app Android e crea il file `.aab` firmato per Google Play.

## Pubblicare una nuova versione iPhone
GitHub › **Actions** › **iPhone - carica su App Store Connect** › **Run workflow**, indicando la versione (es. `1.0.0`).

Segreti richiesti (Settings › Secrets and variables › Actions):
- `ASC_KEY_ID` — Key ID della chiave API di App Store Connect
- `ASC_ISSUER_ID` — Issuer ID
- `ASC_KEY_P8` — contenuto del file `AuthKey_XXXX.p8`

## Pubblicare una nuova versione Android
GitHub › **Actions** › **Android - crea il file per Google Play** › **Run workflow**, indicando la versione (es. `1.0.0`). Alla fine il file `.aab` firmato si scarica dalla sezione **Artifacts** del riepilogo e si carica su Google Play Console.

Segreti richiesti:
- `ANDROID_KEYSTORE_B64` — la chiave di caricamento di EMME SRL (file `.keystore` in base64)
- `ANDROID_KEYSTORE_PASSWORD` — la sua password (alias `emme-upload`)

## Partita in diretta
`.github/workflows/live.yml` controlla ogni ora, dalle 9 alle 21 UTC, se la Roma sta per giocare. In quel caso `live/live.py` segue la partita e aggiorna `live.json`, mostrato da `app/www/live.js` (app e sito). Dati: API-Football. Prova senza rete: `python3 live/test_live.py`.

Segreto richiesto: `APIFOOTBALL_KEY` — la chiave di API-Football (il piano gratuito concede 100 letture al giorno).
