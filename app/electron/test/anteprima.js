// Prima di impacchettare l'.exe di prova: un programma a parte, "MixMafia Anteprima", con i suoi dati e senza aggiornamenti.
// Così si installa accanto a MixMafia vera e non ne tocca libreria, impostazioni e versione.
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'package.json');
const p = JSON.parse(fs.readFileSync(file, 'utf8'));
p.name = 'mixmafia-anteprima';                       // dà il nome alla cartella dei dati e a quella del programma
p.build.appId = 'app.mixmafia.anteprima';
p.build.productName = p.build.nsis.shortcutName = 'MixMafia Anteprima';
p.build.nsis.artifactName = 'MixMafia-Anteprima-Setup.${ext}';
p.build.publish = null;                              // niente indirizzo degli aggiornamenti: resta la versione di prova
fs.writeFileSync(file, JSON.stringify(p, null, 2) + '\n');
