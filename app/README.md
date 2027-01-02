# MixMafia: prototipo v0.1

Nome provvisorio. Software DJ che gira nel browser (Chrome/Edge) e come app desktop (Electron).

## Cosa fa
- Libreria locale: MP3, WAV, FLAC, AIFF, M4A, OGG. Trascina file o un'intera cartella/chiavetta. Legge i tag ID3.
- Analisi automatica in background: BPM (anche metà/doppio), beatgrid, downbeat, frasi da 8 battute, tonalità con codice Camelot, energia 1-10, intro e outro. I risultati restano salvati nel browser.
- Due deck: play/cue, 4 hot cue, loop da ½ a 16 beat, beat jump, pitch ±8/16/50%, nudge, SYNC (tempo + fase), quantize, waveform a 3 bande con griglia e frasi.
- Mixer: gain, EQ a 3 bande con kill, filtro passa-basso/passa-alto, fader, crossfader, master con limiter, VU.
- Automix (Pro): sceglie il punto di uscita sulle frasi (outro) e l'ingresso in modo che il drop del nuovo brano arrivi quando esce il vecchio; sincronizza il BPM, fa lo scambio dei bassi a metà, poi riporta gradualmente il tempo all'originale. Se i BPM sono troppo lontani fa uno stacco con filtro. "Riempi scaletta" ordina la libreria per compatibilità armonica ed energia.
- Abbina (Pro): per ogni brano elenca i compatibili per BPM e ruota Camelot, calcolando la tonalità effettiva dopo il cambio di tempo. "Prova" li carica sincronizzati sulla stessa frase.
- Registrazione del mix (Pro) in .webm.
- Richieste del pubblico via QR (Pro), scheda "Richieste": il DJ apre la serata e mostra il QR (anche a schermo intero); il pubblico chiede i brani dal telefono e vota quelli degli altri. L'app abbina le richieste alla libreria (tollera refusi) e le divide in "Adatte adesso" (BPM e tonalità compatibili col brano in onda), "In libreria, più avanti" e "Non in libreria". +Q le mette in coda Automix; il telefono vede "In scaletta" e "Suonata!" (segnata da sola dopo 20 s in onda). Codice in `src/requests.js` + `src/requests.css` (libreria QR MIT in `src/vendor/qrcode.js`), inserito da build.js senza toccare app.js. Serve il server online (`node build.js --api=...`).

## Come avviarlo
- Browser: apri `index.html` con Chrome o Edge.
- App desktop: nella cartella `electron/` metti una copia di `index.html`, poi `npm install` e `npm start`. `npm run dist:win` crea l'eseguibile portatile per Windows.

## Limiti noti
- Tonalità bloccata (`src/keylock.js`, clic sulla Key del deck): vale tra 0,6× e 1,6×; scratch, stop vinile e switch dell'Automix seguono la velocità.
- Niente controller MIDI per ora.
- La beatgrid assume un tempo costante (ok per musica elettronica, meno per batterie suonate dal vivo).

## Sorgenti
`src/analysis.js` (analisi audio), `src/app.js` (motore audio e interfaccia), `src/style.css`, `src/index.template.html`. `node build.js` genera `dist/index.html`. Test: `test/gen.py` crea brani sintetici, `node test/run.js` verifica BPM, griglia e tonalità.

## Prove automatiche
`node build.js && node test/all.js` lancia le prove stabili (circa 2 minuti; serve numpy, `puppeteer-core` e `playwright`). Su GitHub partono a ogni pull request, divise in fette su più macchine (`gruppo` in `test.yml`), e prima di ogni versione Windows, tranne quando lo stesso identico codice le ha già passate tutte nella sua pull request: se una fallisce, la versione non esce e resta quella di prima.
