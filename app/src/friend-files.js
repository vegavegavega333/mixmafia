// ======================= Amici: i brani, da PC a PC =======================
// Inserito da build.js dentro app.js, prima di friends.js. Sul server c'è solo la scheda del brano: la canzone parte dal PC di chi l'ha mandata
// quando l'altro la prende e sono online tutti e due. Chi la vuole apre una stanza usa e getta e la chiede dalla stanza dell'amicizia;
// chi l'ha mandata controlla sul server di averla davvero mandata, poi la spedisce sul canale diretto.
// Pezzo = 4 byte con il punto del file + dati. Se il collegamento cade si riprende da dove era arrivata.
const Files = (() => {
  const MAX = 400e6, PIECE = 16384, WIN = 196608, BLOCK = 1 << 20, STUCK = 30e3, K = 'mm_fr_wait';
  const jobs = new Map();   // id del messaggio -> { no, id, body, st: 'wait' (l'amico non c'è) | 'ask' | 'run' | 'bad', n }
  const out = new Map();    // stanza -> brano che sto mandando
  let cur = null;
  const have = (k) => { const v = Votes.id(k); return lib.tracks.find((t) => !t.peer && (t.key === k || Votes.id(t.key) === v)); };
  const save = () => { try { localStorage.setItem(K, JSON.stringify([...jobs.values()].filter((j) => j.st !== 'bad').map((j) => ({ no: j.no, id: j.id, body: { k: j.body.k, title: j.body.title, size: j.body.size } })))); } catch (e) { /* spazio pieno: si riprende a mano */ } };
  try { for (const j of JSON.parse(localStorage.getItem(K) || '[]')) if (j && j.no && j.id && j.body && typeof j.body.k === 'string') jobs.set(j.id, { no: j.no, id: j.id, body: j.body, st: 'wait', n: 0 }); } catch (e) { /* elenco rovinato: si riparte da vuoto */ }

  // ---------- ricevere ----------
  function want(no, m) { if (!m.id || m.me || have(m.body.k)) return; if (!(m.body.size > 0) || m.body.size > MAX) return toast('Questo file è troppo grande'); const o = jobs.get(m.id), h = o && o.st === 'bad' && o.u; jobs.set(m.id, { no, id: m.id, body: m.body, st: 'wait', n: h ? o.n : 0, u: h || null, had: h ? o.n : 0, back: !!h }); save(); kick(); Friends.paintChat(); }
  function stop(id) { const j = jobs.get(id); if (!j) return; jobs.delete(id); if (cur === j) end(j); save(); Friends.paintChat(); kick(); }
  // collegamento perso a metà: quello che è arrivato resta e si riprende da lì, prima da solo e poi, se proprio non va, con il tasto
  function again(j, why) {
    end(j); j.lost = j.n > (j.had || 0) ? 1 : (j.lost || 0) + 1; j.had = j.n; if (j.lost > 3) return fail(j, why, true);
    j.st = 'wait'; j.back = true; Friends.paintChat(); setTimeout(kick, 1500);
  }
  function end(j) { clearInterval(j.t); if (j.C) j.C.close(); j.C = j.fc = null; if (cur === j) cur = null; }
  function fail(j, why, hold) { end(j); j.st = 'bad'; j.why = why; if (!hold) { j.u = null; j.n = 0; } save(); Friends.paintChat(); kick(); }
  // uno alla volta: parte il primo il cui amico è online
  function kick() {
    if (cur || !Friends.linked) return; for (const [id, j] of jobs) if (j.st === 'wait' && Friends.F(j.no) && have(j.body.k)) { jobs.delete(id); save(); }
    const j = [...jobs.values()].find((x) => x.st === 'wait' && Friends.on(x.no)); if (j) pull(j);
  }
  function pull(j) {
    cur = j; j.st = 'ask'; j.at = Date.now(); const room = 'mmt-' + MMLink.rid(24);
    j.C = MMLink.join({ topic: room, role: 'host', calm: true, bulk: (d) => piece(j, d) }); Friends.tell(j.no, 'want', { id: j.id, room }, Friends.ids(j.no)[0]);
    j.t = setInterval(() => {
      const id = [...j.C.peers.keys()][0], fc = id && j.C.bulk(id); if (fc && fc !== j.fc) { j.fc = fc; j.at = Date.now(); fc.send(JSON.stringify({ x: 'go', from: j.n })); }   // canale nuovo, o rifatto dopo una caduta
      if (Date.now() - j.at < STUCK) return; if (!Friends.on(j.no)) { end(j); j.st = 'wait'; Friends.paintChat(); return kick(); }
      if (j.n || !id) return again(j, id ? 'Il collegamento continua a cadere: riprova, riparte da dov\'era' : 'Non risponde');   // si erano già collegati, o non si è fatto vivo: si riprova
      fail(j, id ? 'Le vostre reti non si collegano tra loro: riprovate da un\'altra rete' : 'Non risponde');
    }, 250); Friends.paintChat();
  }
  function piece(j, d) {
    if (cur !== j || typeof d === 'string') return; if (!j.u) { try { j.u = new Uint8Array(j.body.size); } catch (e) { return fail(j, 'Memoria piena'); } }
    const at = new DataView(d).getUint32(0), p = new Uint8Array(d, 4); if (at !== j.n || at + p.length > j.u.length) return;
    j.u.set(p, at); j.n += p.length; j.at = Date.now(); j.back = false; const first = j.st !== 'run'; j.st = 'run'; if (j.n - (j.ak || 0) >= PIECE * 2 || j.n === j.u.length) { j.ak = j.n; try { j.fc.send(JSON.stringify({ x: 'ak', n: j.n })); } catch (e) { /* canale chiuso: si riprende */ } }
    if (j.n === j.u.length) return done(j); if (first || Date.now() - (j.pt || 0) > 120) { j.pt = Date.now(); Friends.paintChat(); }
  }
  async function done(j) {
    const k = j.body.k.split('|'), lm = +k.pop() || Date.now(), size = +k.pop(), name = k.join('|'), u = j.u; setTimeout(() => end(j), 400);   // l'ultima conferma fa in tempo a partire
    clearInterval(j.t); if (size !== u.length || !AUDIO_EXT.test(name) || name.length > 255) return fail(j, 'Il file arrivato non è quello giusto');
    await addFiles([new File([u], name, { lastModified: lm })], { quiet: true, got: j.no }); j.u = null; jobs.delete(j.id); if (cur === j) cur = null; save(); toast(`«${j.body.title}» è nella tua libreria`); Friends.paintChat(); setTimeout(kick, 500);
  }

  // brani arrivati prima che si segnasse chi li ha mandati: si riconoscono dalla chat (stesso file, entrato in libreria dopo il messaggio)
  function mark(no, msgs) {
    for (const m of msgs) {
      if (m.me || m.kind !== 'track') continue; const t = lib.tracks.find((x) => x.key === m.body.k && !x.got && !x.peer && x.added >= m.at); if (!t) continue;
      t.got = no; renderRow(t); DB.get('files', t.key).then((r) => r && DB.put('files', t.key, Object.assign(r, { got: no })));
    }
  }

  // la freccia in giù: il brano ricevuto diventa un file sul PC, identico a quello mandato
  const keep = (t) => t && t.got && !t.peer && saveFile(t.name, t.file, 'Brano salvato');

  // ---------- mandare ----------
  function heard(no, ev, p, from) {
    if (ev === 'nofile') { const j = cur; if (j && j.no === no && j.id === p.id) fail(j, 'Non ha più questo file'); }
    else if (ev === 'want' && Number.isInteger(p.id) && /^mmt-[a-z0-9]{24}$/.test(p.room) && !out.has(p.room) && out.size < 3) give(no, p, from);
  }
  async function give(no, p, from) {
    for (const x of out.values()) if (x.no === no && x.id === p.id && x.stop) x.stop();   // la richiede dopo una caduta: quella di prima non serve più
    const o = { no, id: p.id, ak: 0, run: 0 }, sorry = () => { out.delete(p.room); Friends.tell(no, 'nofile', { id: p.id }, from); }; out.set(p.room, o);
    // la domanda arriva dalla rete: vale solo per un brano che ho mandato io, in questa chat
    const r = await Friends.api('chat', { no, before: p.id + 1 }), m = r && r.status === 200 && r.data.msgs[r.data.msgs.length - 1]; if (!m || m.id !== p.id || !m.me || m.kind !== 'track') return sorry();
    let t; for (let i = 0; i < 20 && !(t = lib.tracks.find((x) => !x.peer && x.key === m.body.k) || have(m.body.k)); i++) await new Promise((r) => setTimeout(r, 400));   // appena aperta, la libreria arriva un attimo dopo
    const f = t && t.file; if (!f || f.size !== m.body.size) return sorry(); try { await f.slice(0, 1).arrayBuffer(); } catch (e) { return sorry(); }   // chiavetta staccata
    const stopOut = () => { clearInterval(o.t); o.run++; if (o.wake) o.wake(); o.C.close(); out.delete(p.room); }; o.stop = stopOut; o.at = Date.now();
    o.C = MMLink.join({ topic: p.room, role: 'guest', calm: true, bulk: (d) => {
      let x; try { x = JSON.parse(d); } catch (e) { return; } if (!x) return; o.at = Date.now(); if (x.x === 'ak' && x.n >= 0) { o.ak = Math.max(o.ak, +x.n); if (o.wake) o.wake(); if (o.ak >= f.size) stopOut(); }
      else if (x.x === 'go' && x.from >= 0 && x.from < f.size) { o.ak = +x.from; ship(o, f, +x.from).catch(sorry); }
    } }); o.t = setInterval(() => { if (Date.now() - o.at > STUCK + 10e3) stopOut(); }, 2000);
  }
  // al massimo 192 KB in viaggio (512 su quattro strade, vedi Fan in link.js), con conferme: spinto a raffica il canale si ferma per secondi (vedi jam.js), e qui può esserci un set in corso
  async function ship(o, f, from) {
    const run = ++o.run, ch = o.C.bulk([...o.C.peers.keys()][0]); if (!ch) return;
    for (let b = from; b < f.size; b += BLOCK) {
      const u = new Uint8Array(await f.slice(b, b + BLOCK).arrayBuffer());
      for (let i = 0; i < u.length; i += PIECE) {
        while (o.run === run && ch.readyState === 'open' && b + i - o.ak > (ch.win || WIN)) await new Promise((r) => { const t = setTimeout(r, 500); o.wake = () => { clearTimeout(t); r(); }; });
        if (o.run !== run || ch.readyState !== 'open') return; const p = u.subarray(i, i + PIECE), x = new Uint8Array(p.length + 4); new DataView(x.buffer).setUint32(0, b + i); x.set(p, 4); ch.send(x);
      }
    }
  }

  // ---------- la scheda nella chat ----------
  const pc = (j) => Math.floor(j.n / j.body.size * 100);
  function view(m) { const t = have(m.body.k), j = !t && jobs.get(m.id), st = t ? 'have' : m.me ? 'gone' : j ? j.st : 'new'; return { t, j, st, sig: st + (t ? t.id + (t.got ? 'g' : '') : '') + (j && j.why ? j.why : '') }; }
  function card(m, S) {
    const b = m.body, e = escapeHtml, no = Friends.F(Friends.sel), I = Friends.I, key = /^(\d+)([AB])$/.exec(b.key || ''), info = [b.bpm ? Math.round(b.bpm) : '', b.dur ? fmtDur(b.dur) : ''].filter(Boolean).map((x) => `<i>${x}</i>`).join('');
    const say = S.st === 'wait' && S.j.back && Friends.on(S.j.no) || S.st === 'ask' && S.j.back ? (S.j.n ? 'Riprendo da dov\'era…' : 'Riprovo…') : S.st === 'wait' ? `Lo prendo appena ${e(no ? no.name : 'torna')} è online` : S.st === 'ask' ? 'Lo sto chiedendo…' : S.st === 'bad' ? e(S.j.why) : '';
    const act = S.st === 'have' ? (S.t.got ? `<button class="fr-ic" data-f="down" title="Scarica sul PC" aria-label="Scarica sul PC">${I.down}</button>` : '') + ['A', 'B'].map((d) => `<button class="fr-ld" data-f="${d}" style="--c:${deckVar(d)}" title="Carica sul deck ${d}" aria-label="Carica sul deck ${d}">${d}</button>`).join('') : S.st === 'new' || S.st === 'bad' ? `<button class="fr-get" data-f="get" title="Metti in libreria" aria-label="Metti in libreria">${I.get}</button>` : m.me ? '' : `<button class="fr-ic" data-f="stop" title="Lascia stare" aria-label="Lascia stare">${I.no}</button>`;
    return `<div class="fr-tk ${S.st}"${S.t ? ` draggable="true" data-id="${S.t.id}" title="Trascinalo su un deck"` : ''}><span class="fr-cv"><i class="cov none"></i><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" pathLength="100"/></svg><b></b></span><span class="fr-tt"><b>${e(b.title)}</b><small>${e(b.artist)}</small><span class="fr-in">${info}${key ? `<span class="keychip" style="--k:${camColor(+key[1])}">${b.key}</span>` : ''}</span></span><span class="fr-ac">${act}</span>${say ? `<span class="fr-sa">${say}</span>` : ''}</div>`;
  }
  function dress(el, m, S) { const c = el.querySelector('.cov'); if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.body.cov || '')) { c.classList.remove('none'); c.style.backgroundImage = `url("${m.body.cov}")`; } ring(el, S); }
  function ring(el, S) { if (S.st !== 'run') return; const p = pc(S.j); el.querySelector('.fr-cv circle').style.strokeDashoffset = 100 - p; el.querySelector('.fr-cv b').textContent = p + '%'; }
  return { want, stop, kick, heard, have, mark, keep, view, card, dress, ring, jobs, out };
})();
