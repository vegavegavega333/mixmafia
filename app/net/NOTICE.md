# voice-net.js

Rete neurale che separa la voce, modello **Open-Unmix `umxhq`, voce** (Stöter, Uhlich, Liutkus, Mitsufuji, "Open-Unmix – A Reference
Implementation for Music Source Separation", JOSS 2019). Pesi `vocals-b62c91ce.pth` da https://zenodo.org/records/3370489, dichiarati
con licenza MIT, Copyright (c) 2019 Inria (Fabian-Robert Stöter, Antoine Liutkus).

Da chiarire prima della vendita: la rete è stata allenata su MUSDB18-HQ, raccolta di brani concessa per uso didattico. Non è certo
se quel limite valga anche per i pesi.

Come si rigenera: `python3 -I tools/pack-net.py vocals-b62c91ce.pth pesi.bin && tools/build-net.sh pesi.bin` (serve clang con wasm-ld).
Il calcolo è in `tools/voice-net.c`, l'uso in `src/stems-worker.js`.
