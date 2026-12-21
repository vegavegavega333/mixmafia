# voice-net.js

Rete neurale che separa la voce, modello **Open-Unmix `umxhq`, voce** (Stöter, Uhlich, Liutkus, Mitsufuji, "Open-Unmix – A Reference
Implementation for Music Source Separation", JOSS 2019). Pesi `vocals-b62c91ce.pth` da https://zenodo.org/records/3370489, dichiarati
con licenza MIT, Copyright (c) 2019 Inria (Fabian-Robert Stöter, Antoine Liutkus).

Da chiarire prima della vendita: la rete è stata allenata su MUSDB18-HQ, raccolta di brani concessa per uso didattico. Non è certo
se quel limite valga anche per i pesi.

Come si rigenera: `python3 -I tools/pack-net.py vocals-b62c91ce.pth pesi.bin && tools/build-net.sh pesi.bin` (serve clang con wasm-ld).
Il calcolo è in `tools/voice-net.c`, l'uso in `src/stems-worker.js`.

# parts-net.js

Rete che riconosce le parti del brano, **LinkSeg, 7 classi** (Morgan Buisson, Brian McFee, Slim Essid, "Using Pairwise Link Prediction and
Graph Attention Networks for Music Structure Analysis", ISMIR 2024), da https://huggingface.co/elicwhite/linkseg-7c-onnx, licenza
**CC-BY 4.0** (https://creativecommons.org/licenses/by/4.0/). Modifiche: grafo semplificato, pesi a 16 bit. L'attribuzione va lasciata
visibile nell'app (Impostazioni).

Da chiarire prima della vendita: chi ha pubblicato i pesi non dice su quali brani è stata allenata.

Come si rigenera: `tools/build-parts.sh linkseg_7c.onnx`. Il calcolo è in `tools/parts-net.c` e `src/parts-worker.js`.
