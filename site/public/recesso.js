// Recesso: prepara l'email con i dati scritti nel modulo. Niente passa dal sito, la invia chi recede dalla sua casella.
(() => {
  const TO = 'managementdiegor@gmail.com', $ = (id) => document.getElementById(id);
  const it = (iso) => iso.split('-').reverse().join('/');
  const oggi = () => new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  $('rec').addEventListener('submit', (e) => {
    e.preventDefault();
    const testo = `A Diego Raimondi, MixMafia

Con la presente comunico il recesso dal contratto per il servizio MixMafia Pro.

Data del primo pagamento: ${it($('rData').value)}
Nome e cognome: ${$('rNome').value.trim()}
Email dell'account MixMafia: ${$('rMail').value.trim()}
Data di oggi: ${oggi()}`;
    const link = 'mailto:' + TO + '?subject=' + encodeURIComponent('Recesso da MixMafia Pro') + '&body=' + encodeURIComponent(testo.replace(/\n/g, '\r\n'));
    $('rTxt').textContent = testo; $('rGo').href = link; $('rCopy').textContent = 'Copia il testo';
    $('rOut').hidden = false; $('rOut').focus();
    location.href = link;
  });
  $('rCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('rTxt').textContent); $('rCopy').textContent = 'Copiato'; }
    catch { getSelection().selectAllChildren($('rTxt')); $('rCopy').textContent = 'Selezionato, ora copialo'; }
  });
})();
