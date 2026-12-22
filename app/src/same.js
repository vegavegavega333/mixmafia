// ---------- Stessa canzone, file diversi ----------
// La stessa canzone può stare in libreria due volte: scaricata da due parti, con gli artisti scritti in un altro modo ("A, B" e "A/B"), senza
// artista, o con il titolo nel nome del file. L'Automix non deve mai suonarla due volte, quindi non basta confrontare i file.
//   Same.song(a, b)  stessa canzone, anche in un'altra versione (remix, live): il percorso automatico non la ripropone
//   Same.copy(a, b)  proprio lo stesso pezzo: non passa mai, nemmeno da una playlist o dalla coda. Un remix scelto dal DJ invece sì
// Il confronto è su titolo e artisti; se le scritte non aiutano, decide il suono (stessa durata, tempo, tonalità e stesso disegno dei bassi).
const Same = {
  flat: (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\$/g, 's').replace(/_/g, ' ').replace(/[’`´]/g, '\''),
  bare: (s) => s.replace(/[^\p{L}\p{N}]+/gu, ''),
  // scritte che non cambiano la canzone: "(Official Video)", "(feat. X)", "(Extended Mix)", "(1)", "[HD]"
  PLAIN: /^(\d{1,2}|copia|copy|hd|hq|4k|\d{2,3} ?k(bps)?|(the )?(official|original|extended|radio|club|album|single|full|clean|dirty|explicit|main|lyrics?|music|audio|video|clip|visuali[sz]er|version|versione|mix|edit|remaster(ed)?|testo|hd|hq|4k|free|download|(19|20)\d\d|[\s\-/|.])+)$/,
  VERSION: /\b(remix|rmx|bootleg|mash ?up|edit|mix|rework|flip|vip|live|acoustic|acustic[ao]|instrumental|strumentale|sped up|slowed|version|versione|cover|remaster(ed)?|official|audio|video|lyrics?)\b/,
  GENERIC: /^(intro|outro|skit|interlud(e|io)|untitled|senzatitolo|unknown|sconosciuto|track\d*|traccia\d*|audiotrack\d*|\d{0,2})$/,
  names(s) { return this.flat(s).split(/\s*[,/;&+|]\s*|\s+(?:feat|ft|featuring|vs|with|con|x|e|and)\.?\s+/).map((x) => this.bare(x.replace(/^the /, ''))).filter((x) => x && !/^(unknown(artist)?|artistasconosciuto|variousartists|aavv)$/.test(x)); },
  // titolo ripulito, artisti nominati nel titolo e, a parte, le scritte che indicano un'altra versione
  title(s, own) {
    const ver = [], who = []; let x = this.flat(s).replace(/\.(mp3|wav|flac|aiff?|m4a|ogg)$/, '');
    const note = (n) => { n = n.trim(); const f = n.match(/^(?:feat|ft|featuring|with|con)\b\.?\s*(.+)/); if (f) who.push(...this.names(f[1])); else if (n && !/^prod\b/.test(n) && !this.PLAIN.test(n)) ver.push(this.bare(n)); return ' '; };
    x = x.replace(/\(([^()]*)\)|\[([^[\]]*)\]/g, (_, a, b) => note(a || b || ''));
    x = x.replace(/[\s\-–]+prod\b.*$/, '').replace(/\s(?:feat|ft|featuring)\b\.?\s*(.+)$/, (_, n) => { who.push(...this.names(n.split(/\s[-–]\s/)[0])); const r = n.split(/\s[-–]\s/).slice(1).join(' - '); return r ? ' - ' + r : ''; });
    for (;;) { const m = x.match(/^(.*\S)\s+[-–]\s+([^–]+?)\s*$/); if (!m || !(this.PLAIN.test(m[2]) || this.VERSION.test(m[2])) || /^\d+$/.test(m[2]) || own.includes(this.bare(m[1])) || (!own.length && !this.PLAIN.test(m[2]) && !/\s[-–]\s/.test(m[1]))) break; // "Artista - Party Mix" è un titolo, non una versione
      note(m[2]); x = m[1]; }
    x = x.replace(/\s(official|lyrics?|music)?\s*(video|audio)( hd| hq| 4k)?\s*$/, '').replace(/\s(extended|original|radio|club) (mix|edit|version)\s*$/, '');
    x = x.replace(/^\s*(0\d|\d{1,2}\s*[.\-–])\s+(?=\S)/, '').trim();
    return { x: this.bare(x) ? x : this.flat(s), ver: ver.sort().join('|'), who };
  },
  // cosa si sa di un brano. "as" = i modi in cui si può leggere: "A - B" senza artista può essere artista e titolo, o il contrario
  of(t) {
    const k = (t.title || '') + '\n' + (t.artist || ''), c = t._same; if (c && c.k === k && c.a === t.a) return c;
    const own = this.names(t.artist), T = this.title(t.title || t.name, own), who = [...own, ...T.who], as = [], add = (s, n) => { const x = this.bare(s); if (x) as.push({ x, n }); };
    const m = T.x.match(/^(.+?)\s+[-–]\s+(.+)$/);
    if (m) {
      const L = this.names(m[1]), R = this.names(m[2]), hit = (l) => l.some((n) => own.includes(n));
      if (!own.length) { add(m[2], [...L, ...T.who]); add(m[1], [...R, ...T.who]); } else if (hit(L)) add(m[2], [...who, ...L]); else if (hit(R)) add(m[1], [...who, ...R]); else add(T.x, who);
    } else add(T.x, who);
    const a = t.a, bpm = a ? a.bpm : 0;
    return (t._same = { k, a, as, ver: T.ver, main: own[0] || (m && !own.length ? as[0].n[0] : '') || '', bpm, sec: a ? a.duration || a.nBeats * 60 / bpm : 0, key: a && a.key ? a.key.camelotNum + a.key.camelotLetter : '', low: a && a.lowBeats });
  },
  // titolo uguale e almeno un artista in comune; se da una parte l'artista manca basta il titolo, purché dica qualcosa e la durata torni
  named(p, q) {
    for (const u of p.as) for (const v of q.as) {
      if (u.x !== v.x) continue;
      if (u.n.length && v.n.length) { if (u.n.some((n) => v.n.includes(n))) return true; } else if (!this.GENERIC.test(u.x) || (p.sec && Math.abs(p.sec - q.sec) < 2)) return true;
    }
    return false;
  },
  // stessa registrazione con scritte diverse: i bassi battuta per battuta sono come un'impronta
  sound(p, q) {
    if (!p.low || !q.low || p.key !== q.key || Math.abs(p.sec - q.sec) > 1.5 || Math.abs(p.bpm - q.bpm) > 0.15) return false;
    const x = p.low, y = q.low, n = Math.min(x.length, y.length) - 4; if (n < 60) return false;
    for (let s = -2; s <= 2; s++) {
      let a = 0, b = 0, aa = 0, bb = 0, ab = 0; for (let i = 2; i < n; i++) { const u = x[i], v = y[i + s]; a += u; b += v; aa += u * u; bb += v * v; ab += u * v; }
      const m = n - 2, va = aa - a * a / m, vb = bb - b * b / m; if (va / m > 100 && vb / m > 100 && (ab - a * b / m) / Math.sqrt(va * vb) > 0.985) return true;
    }
    return false;
  },
  song(a, b) { if (!a || !b) return false; if (a === b) return true; const p = this.of(a), q = this.of(b); return this.named(p, q) || this.sound(p, q); },
  copy(a, b) { if (!a || !b) return false; if (a === b) return true; const p = this.of(a), q = this.of(b); return (p.ver === q.ver && this.named(p, q)) || this.sound(p, q); },
  // un gruppo di brani da confrontare in fretta con migliaia di altri: has(t) = c'è già questa canzone?
  group(list = [], how = 'song') {
    const T = new Map(), S = new Map(), put = (m, k, t) => { const l = m.get(k); if (l) l.push(t); else m.set(k, [t]); };
    const g = {
      add(t) { const f = Same.of(t); for (const u of f.as) put(T, u.x, t); if (f.low) put(S, f.key + Math.round(f.sec / 2), t); return g; },
      find(t) {
        const f = Same.of(t), ok = (l) => l && l.find((x) => Same[how](x, t)); let r; for (const u of f.as) if ((r = ok(T.get(u.x)))) return r;
        if (f.low) { const k = Math.round(f.sec / 2); for (let i = -1; i <= 1; i++) if ((r = ok(S.get(f.key + (k + i))))) return r; }
        return null;
      },
      has(t) { return !!g.find(t); }
    };
    for (const t of list) if (t) g.add(t); return g;
  },
  // lista senza doppioni: resta il primo. "not" = brani da considerare già presenti
  unique(list, not = []) { const g = this.group(not, 'copy'); return list.filter((t) => !g.has(t) && g.add(t)); },
  ids(set) { return lib.tracks.filter((t) => set.has(t.id)); }
};
