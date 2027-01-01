// ======================= Driver audio delle console =======================
// Su Windows alcune console mandano i tasti da sole, ma per l'audio vogliono il driver del produttore. Qui c'è dove prenderlo, sempre dal sito ufficiale
// (elenchi di denondj.com e support.numark.com, letti l'1/1/2027). file = si scarica da dentro l'app; page = si apre la pagina ufficiale.
// Le altre (Hercules, DDJ-FLX4, Mixtrack...) funzionano senza: se non sono qui non si dice niente. cm = va messa in Computer Mode.
const INMUSIC = 'https://cdn.inmusicbrands.com/', DENON = INMUSIC + 'denondj/', DENON_DL = 'https://www.denondj.com/downloads.html';
const DRIVERS = [
  ['Prime 4 G2', /prime[\s_-]*4[\s_-]*g2/i, 'Denon', DENON + 'Prime4G2/Install%20DENON%20DJ%20PRIME%204%20G2%201.0.3.exe', 1],
  ['Prime 4', /prime[\s_-]*4(?![\d.])/i, 'Denon', DENON + 'Prime4/Install-DENON-DJ-PRIME-4-1_0_3.exe', 1],
  ['Prime Go+', /prime[\s_-]*go[\s_-]*(\+|plus)/i, 'Denon', DENON + 'pgplus/Install%20Denon%20DJ%20PRIME%20GO%20%2B%201.0.3.exe', 1],
  ['Prime Go', /prime[\s_-]*go/i, 'Denon', DENON + 'PrimeGo/Install%20Denon%20DJ%20PRIME%20GO%201.0.2.exe', 1],
  ['SC Live 2', /sc[\s_-]*live[\s_-]*2/i, 'Denon', DENON + 'SCLive/Install%20DENON%20DJ%20SC%20LIVE%202%201.0.6.exe', 1],
  ['SC Live 4', /sc[\s_-]*live[\s_-]*4/i, 'Denon', DENON + 'SCLive/Install%20Denon%20DJ%20SC%20LIVE%204%201.0.6.exe', 1],
  ['MC7000', /mc[\s_-]*7000/i, 'Denon', DENON + 'MC7000/InstallDenonDJMC70001.0.4.zip'],
  ['MC6000MK2', /mc[\s_-]*6000[\s_-]*mk[\s_-]*(2|ii)/i, 'Denon', DENON + 'MC6000Mk2/Install-Denon-DJ-MC6000MK2-1_0_5.exe'],
  ['MC4000', /mc[\s_-]*4000/i, 'Denon', DENON + 'MC4000/Install-Denon-DJ-MC4000-1_0_7.exe'],
  ['MCX8000', /mcx[\s_-]*8000/i, 'Denon', DENON + 'MCX8000/Install_Denon_DJ_MCX8000_1.0.5.exe'],
  ['MC6000', /mc[\s_-]*6000/i, 'Denon', '', 0, DENON_DL], ['MC3000', /mc[\s_-]*3000/i, 'Denon', '', 0, DENON_DL],
  ['Mixstream Pro', /mixstream[\s_-]*pro(?![\s_-]*(\+|plus|go))/i, 'Numark', INMUSIC + 'Numark/Install%20Numark%20Mixstream%20Pro%201.0.2.exe', 1],
  ['NV II', /\bnv[\s_-]*(ii|2)\b/i, 'Numark', 'https://www.numark.com/images/product_downloads/Numark_NV_mkII_1.0.5.zip'],
  ['Party Mix II', /party[\s_-]*mix[\s_-]*(mk[\s_-]*)?(ii|2)\b/i, 'Numark', INMUSIC + 'Numark/VPN3FsPG53qK/Install%20Numark%20Party%20Mix%20MKII%201.0.exe'],
  ['DDJ-FLX10', /ddj[\s_-]*flx10/i, 'AlphaTheta', '', 0, 'https://support.pioneerdj.com/hc/en-us/articles/16716430341913-DDJ-FLX10-Audio-Driver-for-Windows'],
  ['DDJ-SX3', /ddj[\s_-]*sx3/i, 'Pioneer DJ', '', 0, 'https://support.alphatheta.com/en-US/articles/23661455113497?product=5223520315289'],
  ['DDJ-SX2', /ddj[\s_-]*sx2/i, 'Pioneer DJ', '', 0, 'https://support.alphatheta.com/en-US/articles/22973522542233'],
  ['DDJ-SX', /ddj[\s_-]*sx(?![\d])/i, 'Pioneer DJ', '', 0, 'https://support.alphatheta.com/en-US/articles/22976875955609'],
  ['DJ-505', /\bdj[\s_-]*505\b/i, 'Roland', '', 0, 'https://www.roland.com/it/support/by_product/dj-505/updates_drivers/acbe7a08-f57e-4688-b02a-60b20d8a29d6/'],
  ['Rane', /\brane\b/i, 'Rane', '', 0, 'https://rane.com/downloads']
].map(([name, re, by, file, cm, page]) => ({ name, re, by, driver: file || '', page: page || '', cm: !!cm }));
// la scheda di una console che non ha una mappa con l'audio già scritto (vedi MIDI_PRIME2)
const driverFor = (port) => DRIVERS.find((d) => d.re.test(port || '')) || null;

// Scaricamento da dentro l'app Windows (electron/driver.js). Nel browser window.mmDriver non c'è: si apre il file ufficiale e fa il browser.
const DriverGet = {
  s: { state: 'none' }, url: '',
  boot() { if (window.mmDriver) mmDriver.onChange((s) => this.set(s)); },
  busy() { return ['down', 'check'].includes(this.s.state); },
  // con la musica che suona si scarica, ma non si installa: un driver audio può far saltare il suono
  live: () => Jam.decks().some((d) => d.playing) || Automix.on || Rec.on,
  start(c) {
    if (!c.driver) return window.open(c.page, '_blank', 'noopener');
    if (!window.mmDriver) return window.open(c.driver, '_blank', 'noopener');
    if (this.url !== c.driver) this.s = { state: 'none' }; this.url = c.driver;
    if (this.s.state === 'ready' || this.s.state === 'open') return this.install(); if (this.busy()) return;
    this.set({ state: 'down', done: 0, total: 0 }); mmDriver.get(c.driver);
  },
  install() { if (this.live()) return toast('Ferma prima la musica, poi installa il driver.', 4000); mmDriver.open(); },
  set(s) {
    const was = this.s.state; this.s = { ...this.s, ...s }; const st = this.s.state;
    if (st === 'ready' && was !== 'ready') { if (this.live()) toast('Driver pronto: installalo a musica ferma', 4500); else mmDriver.open(); }
    if (was === st && st === 'down') this.bar(); else AudioOut.redo();
  },
  pc() { const s = this.s; return s.total ? Math.min(100, Math.floor(s.done / s.total * 100)) : 0; },
  line() { const s = this.s, mb = (b) => Math.round(b / 1048576 * 10) / 10; return s.state === 'check' ? 'Controllo il file…' : s.total ? `${this.pc()}%, ${String(mb(s.done)).replace('.', ',')} di ${String(mb(s.total)).replace('.', ',')} MB` : 'Un attimo…'; },
  bar() { for (const e of $$('.ao-get')) { const p = this.pc(), b = e.querySelector('.up-bar'); b.setAttribute('aria-valuenow', p); b.firstElementChild.style.transform = `scaleX(${p / 100})`; e.querySelector('span').textContent = this.line(); } },
  html() { const p = this.s.state === 'check' ? 100 : this.pc(); return `<div class="ao-get"><div class="up-bar" role="progressbar" aria-label="Driver" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i style="transform:scaleX(${p / 100})"></i></div><span>${this.line()}</span></div>`; },
  state(c) { return c && c.driver && c.driver === this.url ? this.s.state : 'none'; }
};
