# Render della home e dell'app

Tutte le immagini 3D nascono da questi script (Blender 5.3 come modulo Python, `pip install bpy pillow numpy`). Idea: due luci, blu come il deck A e arancio come il deck B; dove si incontrano nasce il viola del logo.

- `common.py` materiali, luci, camera e l'asterisco con le proporzioni del marchio
- `vinyl.py` vinile dell'apertura (`hero`, `herom` per il telefono, `loop` e `loopm` per i video, schermo largo e telefono) e asterischi sparsi (`sprite`)
- `waves.py` onde, `booth.py` console e portatile, `phone.py` telefono con la pagina delle richieste
- `demo.js`, `shotapp.js` schermate dell'app con brani e copertine inventati (servono WAV di prova: `app/test/gen_set.py`)
- `assets.py` ritaglia e converte in `site/public/img` e `app/src/look/vinile.webp`

Rifare tutto: `APP=app-2x.png PHONE=phone.png SHOT=app-lib-2x.png ./run.sh` (circa mezz'ora su 4 core). La cartella `out/` non va nel repo.
