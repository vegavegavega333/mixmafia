# MixMafia: sito, abbonamento e licenza

Sito pubblico + API per iscrizione, prova Pro di 30 giorni, abbonamento Stripe da 12 €/mese, download dell'app per Windows e web player.

## Come funziona per l'utente
1. Sul sito clicca "Prova Pro gratis per 30 giorni" e si iscrive (email + password o Google).
2. Appena l'email è confermata parte la prova Pro: **nessuna carta richiesta**. Nella pagina account trova "Scarica per Windows" e "Apri il web player".
3. Al primo avvio l'app mostra "Accedi": apre il sito con un codice (es. `K7QX-M2PA`), l'utente lo conferma e l'app si sblocca da sola.
4. Durante la prova può aggiungere la carta ("Aggiungi una carta per continuare dopo la prova"). Stripe manda anche l'email di promemoria prima della fine.
5. Fine prova **con** carta: paga 12 €/mese e resta Pro. Fine prova **senza** carta: l'abbonamento va in pausa e l'app torna Free (niente automix, abbinamenti e registrazione). Dal sito può rinnovare quando vuole ("Rinnova Pro").

## Architettura
| Pezzo | Dove | Cosa fa |
|---|---|---|
| `public/` | Vercel (statico) | Landing, `/account`, `/collega`, `/player` (web player) |
| `api/` | Vercel Functions | `start-trial`, `billing` (Checkout / portale), `webhook`, `license`, `device`, `config` |
| `supabase/schema.sql` | Supabase | Login (email, Google) e tabelle `mm_profiles`, `mm_devices`, `mm_device_codes` |
| Stripe | Stripe | Abbonamento con prova senza carta (`trial_settings.end_behavior.missing_payment_method = pause`), Checkout, portale clienti |

**Controllo della licenza nell'app** (`dj-app/src/license.js`): l'app non tiene password. Dopo il collegamento ha un token dispositivo (`mmd_...`, sul server solo il suo hash) e chiede a `/api/license` una licenza firmata ECDSA P-256 valida 7 giorni. La verifica con la chiave pubblica incorporata, quindi funziona anche offline fino a 7 giorni; modificarla a mano la invalida. Ricontrolla all'avvio, ogni 6 ore e quando la finestra torna in primo piano (così dopo il pagamento sul sito si sblocca subito). Massimo 3 computer collegati per account: il quarto scollega il più vecchio.

Nell'anteprima (build normale, `node build.js`) la licenza è spenta e tutto resta sbloccato.

## Messa online, passo per passo
1. **Chiavi della licenza**: `npm install && npm run keys` crea `keys/license-private.pem` (va solo nella variabile `LICENSE_PRIVATE_KEY` di Vercel) e `keys/license-public.json` (copialo in `dj-app/license-public.json`). Non perdere la privata: senza, le app già distribuite non riconoscono nuove licenze.
2. **Supabase**: esegui `supabase/schema.sql`. In Authentication: abilita Google, imposta Site URL = dominio del sito e aggiungi `https://DOMINIO/account` ai Redirect URL. Lascia attiva la conferma email.
3. **Stripe** (prima in modalità test):
   - Prodotto "MixMafia Pro", prezzo ricorrente 12 EUR/mese → `STRIPE_PRICE_ID`.
   - Portale clienti (Settings → Billing → Customer portal): consenti aggiornare il metodo di pagamento, disdire e riattivare.
   - Webhook verso `https://DOMINIO/api/webhook` con gli eventi `customer.subscription.*`, `checkout.session.completed`, `customer.updated` → `STRIPE_WEBHOOK_SECRET`.
   - Settings → Billing → Automatic: attiva l'email "la prova sta per finire".
4. **Vercel**: importa questa cartella come progetto e inserisci le variabili di `.env.example`.
5. **App**: `node build.js --api=https://DOMINIO`, poi copia `dist/index.html` in `public/player/index.html` (web player) e in `dj-app/electron/index.html`. In `electron/`: `npm install && npm run dist:win`, carica l'.exe (es. GitHub Releases) e metti il link in `DOWNLOAD_WIN_URL`.
6. **Prova completa** con le carte di test Stripe e i test clock per simulare la fine dei 30 giorni.

## Richieste del pubblico via QR
Edge Function Supabase `requests` (`supabase/functions/requests/`: `index.ts` collega database e piano, `handler.ts` è la logica) + pagina `public/r.html` (servita come `/r/CODICE`, rewrite in `vercel.json`) + tabelle `mm_req_*` in `supabase/schema.sql`. Va pubblicata con `verify_jwt = false` (il controllo lo fa il codice). L'app la chiama all'indirizzo della funzione `api` con `/requests` al posto di `/api` (lo fa `app/build.js`).
Il DJ apre una serata dall'app (serve il token dispositivo di un account Pro), riceve un codice di 6 caratteri e una chiave segreta che resta nell'app. Il pubblico non ha account: un id casuale nel telefono + IP fanno da limite (max 3 richieste in attesa, una ogni 20 s). Stessa canzone chiesta due volte = +1. Serata valida al massimo 12 ore.
Test: `node app/build.js && node site/test/requests-e2e.mjs app/dist/index.html` (logica vera della funzione con database finto in memoria, telefono e app in Chrome headless).

## Database e webhook
- Database già esistente: esegui `supabase/migrations/20261223_hardening.sql` **prima** di pubblicare le funzioni. Si può rieseguire e non cambia i dati.
- Webhook Stripe: se `STRIPE_WEBHOOK_SECRET` (o `stripe_webhook_secret` in `mm_settings`) è impostato, la firma è obbligatoria. Un segreto sbagliato fa rifiutare tutti gli eventi. Senza segreto la funzione rilegge l'evento da Stripe.

## Test
I test nel browser usano `playwright` o `playwright-core`; con `CHROME` si indica un browser già installato.

- `node site/test/security.mjs`: regole e sicurezza delle Edge Function (`api`, `requests`) con database e Stripe finti. Non serve il browser.
- `bash site/vercel-build.sh && node site/test/sicurezza-ui.mjs`: dati ostili, errori di rete, finestra di pagamento, pannello admin.
- `account-ui.mjs`, `reset-ui.mjs`, `pages.mjs`, `speed.mjs`: pagine del sito. `speed.mjs` misura i tempi, va lanciato da solo.

`node site/test/fake-and-e2e.mjs [app/dist/index.html]` (app compilata con `--api`, chiavi di prova create sul momento) avvia un server finto con firme vere e controlla nell'app: Free all'avvio, codice di collegamento, Pro in prova, Free a fine prova, Pro da abbonato, licenza manomessa rifiutata, offline con licenza valida, dispositivo scollegato. Le chiamate vere a Stripe e Supabase vanno provate con le chiavi di test.

## Da sapere prima del lancio
- Senza certificato di firma del codice Windows mostra l'avviso SmartScreen al primo avvio dell'.exe.
- IVA: decidere se i 12 € sono IVA inclusa (prezzo Stripe "inclusive") e attivare Stripe Tax.
- Prima di incassare davvero: far leggere le pagine legali a un avvocato e completare la funzione di recesso (art. 54-bis Codice del consumo). Oggi `/recesso` prepara un'email; serve una conferma automatica con data e ora.
- Richieste QR: `supabase/pulizia-richieste.sql` cancella ogni giorno le serate finite da almeno 29 giorni (la pagina Privacy promette 30). Va eseguito una volta sul database, dopo `schema.sql`. Test: `bash site/test/pulizia-richieste.sh`.

## Pagine legali e di supporto
`/termini`, `/licenza`, `/recesso`, `/privacy`, `/cookie`, `/licenze`, `/guida`, `/assistenza`. Il piè di pagina è copiato uguale in ogni pagina: se lo cambi, cambialo in tutte. Se aggiungi una libreria o un servizio esterno aggiorna `/licenze` e `/privacy`. Test: `bash site/vercel-build.sh && node site/test/pages.mjs`.

## App Windows: aggiornamenti e SmartScreen
- Ogni modifica in `app/` su `main` compila un nuovo `MixMafia-Setup.exe` (versione 0.1.<numero build>) e lo pubblica nei Release. L'app installata controlla all'avvio e ogni 30 minuti e mostra il tasto Aggiorna: scarica con una barra di avanzamento, poi si riavvia da sola (electron-updater, `app/src/update.js`). Prova vera, da una versione alla successiva: `app/electron/test/aggiorna.js`. Il link "Scarica per Windows" punta sempre all'ultima versione.
- SmartScreen avvisa finché l'.exe non è firmato. Quando c'è il certificato (consigliato: Azure Trusted Signing, circa 10 $/mese, richiede verifica dell'identità), si aggiungono a `build.win` in `app/electron/package.json` le `azureSignOptions` e nei secrets del repo le credenziali Azure (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`).

## Sicurezza

- Ogni pagina ha la sua Content-Security-Policy, messa durante la build da `app/csp.js` (app) e `site/tools/csp.mjs` (sito). Se una pagina deve parlare con un indirizzo nuovo o caricare uno script da fuori, va aggiunto lì, altrimenti il browser lo blocca.
- `supabase/migrations/20261224_permessi.sql` va eseguita sul database prima o dopo le funzioni, è indifferente. Le funzioni create in futuro vanno sempre chiuse con `revoke all on function ... from public, anon, authenticated`.
- App Windows: le versioni delle librerie sono in `app/electron/package-lock.json`. Electron va aggiornato almeno ogni due o tre mesi: le versioni vecchie non ricevono più correzioni.

## Amici
Edge Function `friends` (`supabase/functions/friends/`: `index.ts` collega database, accesso e avvisi in tempo reale, `handler.ts` è la logica) + tabelle `mm_friends`, `mm_friend_msgs` e colonna `mm_profiles.friend_no` (`supabase/migrations/20261227_amici.sql`). Va pubblicata con `verify_jwt = false`: accetta solo il token di un computer collegato. L'app la chiama con `/friends` al posto di `/api`. Le canzoni non ci passano mai: vanno da PC a PC (`app/src/friend-files.js`). Prove: `test/security.mjs`, `test/pulizia-richieste.sh`, `test/amici-e2e.mjs`.
