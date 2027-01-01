// ======================= Che DJ sei, per gli amici: la scheda di somme e medie =======================
// Inserito da build.js dentro app.js, prima di friends.js. Nasce dagli stessi conti della DJ Soul (djsoul.js), ma ne esce solo un riassunto: generi, serate,
// BPM, come ti muovi. Mai titoli, artisti o file. Parte solo se l'hai acceso tu (Amici, la tua foto al centro) e la vedono solo gli amici. Spento, il server la cancella.
const DjCard = {
  KEY: 'mm_dj', MIN: 8, EVERY: 10 * 60e3, busy: false, tried: 0,
  seen: (() => { try { return new Map(JSON.parse(localStorage.getItem('mm_djs') || '[]')); } catch (e) { return new Map(); } })(),   // numero dell'amico -> { at, dj }
  make() {
    const d = DjSoul.read(); if (d.plays < this.MIN) return null; const r = (x) => (x == null ? null : +x.toFixed(3)), B = []; for (const s of d.sets) for (const i of s.ids) if (d.tracks[i].bpm) B.push(d.tracks[i].bpm); B.sort((a, b) => a - b); const at = (q) => Math.round(B[Math.round(q * (B.length - 1))]);
    return { nights: d.sets.length, hours: +d.hours.toFixed(1), tracks: d.tracks.length, moves: d.pairs.reduce((s, p) => s + p.n, 0), g: d.genres.filter((g) => g.k !== '*').sort((a, b) => b.n - a.n).slice(0, 6).map((g) => [g.name.slice(0, 24), r(g.share)]), bpm: B.length >= this.MIN ? [at(0.1), at(0.5), at(0.9)] : null, jump: r(d.jump), harm: r(d.harm), air: d.air ? Math.round(d.air) : null, fresh: r(d.fresh), auto: r(d.auto), curve: d.curve && d.curve.map(r) };
  },
  sig() { const H = SetHistory.data, l = H[H.length - 1]; return H.length + '|' + (l ? l.items.length + '|' + l.id : ''); },
  // acceso su questo PC: qui si tiene aggiornata. Un altro PC con lo stesso account non la copre con il suo storico
  get own() { return !!localStorage.getItem(this.KEY); },
  async share(v) {
    const dj = v ? this.make() : null; if (v && !dj) return false; const r = await Friends.api('dj', { dj }); if (!r || r.status !== 200) { toast(r ? r.data.error : 'Non riesco a contattare il server'); return false; }
    if (v) localStorage.setItem(this.KEY, this.sig()); else localStorage.removeItem(this.KEY); await Friends.sync(); return true;
  },
  async fresh() {
    if (this.busy || !this.own || !Friends.me || !Friends.me.dj || Date.now() - this.tried < this.EVERY || localStorage.getItem(this.KEY) === this.sig()) return; this.tried = Date.now(); const dj = this.make(); if (!dj) return;
    this.busy = true; const s = this.sig(), r = await Friends.api('dj', { dj }); this.busy = false; if (r && r.status === 200 && this.own) localStorage.setItem(this.KEY, s);
  },
  // le schede degli amici si scaricano una volta, poi solo se cambiano. Chi smette di mostrarla sparisce anche da qui
  async load(list) {
    let hit = false; const on = new Map(list.filter((f) => f.dj).map((f) => [f.no, f.dj])); for (const k of [...this.seen.keys()]) if (!on.has(k)) { this.seen.delete(k); hit = true; }
    const want = [...on].filter(([no, at]) => (this.seen.get(no) || {}).at !== at).map(([no]) => no); if (want.length && !this.loading) { this.loading = true; const r = await Friends.api('djs', { nos: want }); this.loading = false; if (r && r.status === 200 && Array.isArray(r.data.djs)) for (const x of r.data.djs) if (on.has(x.no) && this.fine(x.dj)) { this.seen.set(x.no, { at: x.at, dj: x.dj }); hit = true; } }
    if (hit) try { localStorage.setItem('mm_djs', JSON.stringify([...this.seen])); } catch (e) { /* spazio pieno: si riscaricano */ } return hit;
  },
  // da fuori si accettano solo numeri al loro posto: finiscono nella pagina
  fine(d) { const n = Number.isFinite, all = (a, l) => a == null || (Array.isArray(a) && a.length === l && a.every(n)); return !!d && Array.isArray(d.g) && d.g.every((g) => Array.isArray(g) && typeof g[0] === 'string' && n(g[1])) && [d.nights, d.hours, d.tracks].every(n) && [d.jump, d.harm, d.air, d.fresh, d.auto].every((x) => x == null || n(x)) && all(d.bpm, 3) && all(d.curve, 10); },
  of(no) { return (this.seen.get(no) || {}).dj || null; },
  // lo stesso genere ha lo stesso colore per tutti i DJ; dentro una scheda due generi non lo dividono mai
  hues(dj) { const used = new Set(); return dj.g.map(([n]) => { let h = 0; for (const c of Smart.norm(n)) h = (h * 31 + c.charCodeAt(0)) >>> 0; h %= 7; while (used.has(h) && used.size < 7) h = (h + 1) % 7; used.add(h); return Galaxy.RGB[h]; }); },
  // in due parole. who: 'Il suo' o 'Il tuo'
  say(dj, who) { const g = dj.g, c = dj.curve, up = c ? (c[8] + c[9]) / 2 - (c[0] + c[1]) / 2 : 0, q = []; if (g.length) q.push(g[0][1] >= 0.65 || g.length < 2 ? `${who} centro è ${g[0][0]}` : `${who === 'Il tuo' ? 'Ti muovi' : 'Si muove'} tra ${g[0][0]} e ${g[1][0]}`); if (Math.abs(up) >= 0.03) q.push(up > 0 ? 'nella serata il tempo sale' : 'nella serata il tempo scende'); return q.length ? q.join(' e ') + '.' : ''; },
  html(dj, mine) {
    const D = DjSoul, e = escapeHtml, H = this.hues(dj), rgb = (c) => `rgb(${c})`, say = this.say(dj, mine ? 'Il tuo' : 'Il suo'), my = mine ? null : this.mineG(), both = my ? dj.g.filter(([n]) => my.has(Smart.norm(n))).map((g) => g[0]).slice(0, 3) : [], n = (v) => (v < 10 ? String(v).replace('.', ',') : Math.round(v));
    return `<div class="dj-b fr-dj"><ul class="dj-n">${[[dj.nights, 'serata', 'serate'], [dj.tracks, 'brano', 'brani'], [n(dj.hours), 'ore', 'ore']].map(([v, o, m]) => `<li><b>${v}</b>${v === 1 ? o : m}</li>`).join('')}</ul>${say ? `<p class="dj-say">${e(say)}</p>` : ''}` +
      D.sec('Generi', dj.g.length ? D.bars(dj.g.map(([k, v], i) => ({ k: e(k), v, t: D.pct(v), c: rgb(H[i]) }))) + (both.length ? `<p class="fr-both">In comune con te: ${e(both.join(', '))}</p>` : '') : '') +
      D.sec(mine ? 'Come ti muovi' : 'Come si muove', D.kv([dj.bpm && ['BPM', dj.bpm[0] === dj.bpm[2] ? dj.bpm[1] : `${dj.bpm[0]}–${dj.bpm[2]}`], dj.jump != null && ['Salto di BPM tipico', (dj.jump * 100).toFixed(1).replace('.', ',') + '%'], dj.harm != null && ['Passaggi in tonalità', D.pct(dj.harm)], dj.air && ['Un brano resta in onda', D.min(dj.air)], dj.fresh != null && ['Brani nuovi a serata', D.pct(dj.fresh)], dj.auto > 0 && ['Messi con l\'Automix', D.pct(dj.auto)]])) +
      D.sec('La serata tipo', dj.curve ? `<div class="dj-c">${D.svgc(dj.curve, Math.min(-0.03, ...dj.curve), Math.max(0.03, ...dj.curve))}</div><div class="dj-ax"><span>Inizio</span><span>Il tempo</span><span>Fine</span></div>` : '') + '</div>';
  },
  mineG() { const s = this.sig(); if (this._ms !== s) { this._ms = s; const d = this.make(); this._mg = new Set(d ? d.g.map((g) => Smart.norm(g[0])) : []); } return this._mg; },
};
