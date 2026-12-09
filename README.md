# Amo solo la Roma

App non ufficiale per tifosi della Roma: calendario, orari e canali TV, risultati, classifiche, rosa, notizie e promemoria prima delle partite. Pubblicata da EMME SRL.

## Struttura
- `app/` — l'app (Capacitor) per iPhone e Android. Il codice è in `app/www/`.
- `data.json` — i dati aggiornati che l'app scarica da https://mirmod7.github.io/amo-solo-la-roma/data.json. Per aggiornare l'app basta modificare questo file.
- `privacy.html` — informativa privacy pubblica, linkata dagli store.
- `index.html` — versione web.
- `.github/workflows/ios.yml` — compila l'app per iPhone e la carica su App Store Connect (TestFlight).

## Pubblicare una nuova versione iPhone
GitHub › **Actions** › **iPhone - carica su App Store Connect** › **Run workflow**, indicando la versione (es. `1.0.0`).

Segreti richiesti (Settings › Secrets and variables › Actions):
- `ASC_KEY_ID` — Key ID della chiave API di App Store Connect
- `ASC_ISSUER_ID` — Issuer ID
- `ASC_KEY_P8` — contenuto del file `AuthKey_XXXX.p8`
