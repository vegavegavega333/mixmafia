// Valutazione del set simulato (vedi sim_set.js): tutto misurato sull'audio registrato dei due canali,
// confrontato con la griglia VERA dei brani generati (non con quella dell'analisi).
module.exports = function (file, TR) {
  const fs = require('fs');
  const D = JSON.parse(fs.readFileSync(file)); const H = D.H;
  const sec = (t, b) => t.bass ? t.bass.some(([a, c]) => b >= a && b < c) : (() => { const i = t.drop; return (b >= i && b < i + 64) || (b >= i + 80 && b < i + 144); })(); // bassi e voce: strofa e ritornello
  // latenza dello ScriptProcessor: il blocco registrato contiene audio di qualche blocco prima di playbackTime.
  // Si stima confrontando l'inviluppo dei bassi registrato con quello originale del brano.
  const lagOf = (id) => { const E = D.rec[id].filter(e => e[1] >= 0 && e[2] > 0); let best = 0, bv = -1e18;
    for (let lag = -8; lag <= 8; lag++) { let sxy = 0, sx = 0, sy = 0, sxx = 0, syy = 0, n = 0;
      for (const e of E) { const r = D.raw[e[3]]; const k = Math.floor((e[1] - lag * H / r.sr * e[2]) * r.sr / H); if (k < 0 || k >= r.lo.length) continue; const x = e[4], y = r.lo[k]; sxy += x * y; sx += x; sy += y; sxx += x * x; syy += y * y; n++; }
      const c = (sxy - sx * sy / n) / Math.sqrt((sxx - sx * sx / n) * (syy - sy * sy / n) + 1e-12); C[lag + 8] = c; if (c > bv) { bv = c; best = lag; } }
    // picco frazionario (parabola sui tre punti): la latenza vera cade spesso tra due blocchi
    const y0 = C[best + 7], y1 = C[best + 8], y2 = C[best + 9]; const d = y0 != null && y2 != null ? 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 || 1e-12) : 0;
    return best + Math.max(-0.5, Math.min(0.5, d)); };
  const C = [];
  // i due canali passano per la stessa catena: stessa latenza (media), altrimenti un arrotondamento diverso finge 21 ms di sync
  const la = lagOf('A'), lb = lagOf('B'), lc = (la + lb) / 2; const LAG = { A: lc, B: lc };
  console.log('latenza misuratori (blocchi da', H, 'campioni): A', la.toFixed(2), 'B', lb.toFixed(2), '→', lc.toFixed(2));
  for (const id of ['A', 'B']) for (const e of D.rec[id]) if (e[1] >= 0) { const sr = (D.raw[e[3]] || { sr: 48000 }).sr; e[1] -= LAG[id] * H / sr * e[2]; }
  const rows = [], S = { sync: [], gap: [], ov: [], swap: [], vov: [], drop: [] };
  const fmt = (x, d = 0) => x == null || isNaN(x) ? '—' : x.toFixed(d);
  D.log.forEach((l, n) => {
    const tO = TR[l.oName], tI = TR[l.iName]; if (!tO || !tI) return;
    const w0 = l.tPrep - 1, w1 = (l.tEnd || l.tPrep + 20) + (l.tail || 0) + 1;
    const pick = (id, name) => D.rec[id].filter(e => e[0] >= w0 && e[0] <= w1 && e[3] === name && e[1] >= 0);
    const eO = pick(l.O, l.oName), eI = pick(l.I, l.iName);
    const info = (e, tr) => { const r = D.raw[e[3]], k = Math.floor(e[1] * r.sr / H); if (k < 0 || k >= r.lo.length) return null;
      let bl = 60 / tr.bpm, tb = (e[1] - tr.first) / bl;
      if (tr.bt) { const bt = tr.bt; let lo = 0, hi = bt.length - 1; if (e[1] <= bt[0]) tb = (e[1] - bt[0]) / bl; else if (e[1] >= bt[hi]) tb = hi + (e[1] - bt[hi]) / bl; else { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (bt[m] <= e[1]) lo = m; else hi = m; } bl = bt[lo + 1] - bt[lo]; tb = lo + (e[1] - bt[lo]) / bl; } }
      const P = bl / (e[2] || 1);
      return { t: e[0], tb, P, gLo: r.lo[k] > 0.01 ? e[4] / r.lo[k] : null, gVo: r.vo[k] > 0.004 ? e[5] / r.vo[k] : null, gAl: r.al[k] > 0.003 ? e[6] / r.al[k] : 0, bass: sec(tr, Math.floor(tb)) }; };
    const mO = new Map(); for (const e of eO) { const x = info(e, tO); if (x) mO.set(e[0].toFixed(4), x); }
    const sync = [], vO = []; let ov = 0, vov = 0, lastO = null, firstI = null, swapMs = null, dropD = null; const dt = H / (D.raw[l.iName] || D.raw[l.oName]).sr;
    for (const e of eI) {
      const i = info(e, tI); if (!i) continue; const o = mO.get(e[0].toFixed(4));
      if (i.bass && i.gLo != null && i.gLo > 0.5 && firstI == null) { firstI = i.t; const db = i.tb - Math.round(i.tb / 4) * 4; swapMs = db * i.P * 1000; dropD = Math.round(i.tb) - tI.drop; }
      if (!o) continue;
      if (i.gAl > 0.1 && o.gAl > 0.1 && i.tb >= 0 && o.tb >= 0) {
        const r = i.P / o.P, okR = [0.5, 1, 2].some(x => Math.abs(r / x - 1) < 0.015);
        if (okR) { const P = Math.min(i.P, o.P), dI = (Math.ceil(i.tb) - i.tb) * i.P, dO = (Math.ceil(o.tb) - o.tb) * o.P; let off = ((dI - dO) % P + P) % P; if (off > P / 2) off -= P; sync.push(Math.abs(off) * 1000); }
      }
      if (i.bass && o.bass && i.gLo > 0.5 && o.gLo > 0.5) ov += dt;
      if (i.bass && o.bass && i.gVo != null && o.gVo != null && i.gVo > 0.5 && o.gVo > 0.5) vov += dt;
    }
    // buco nei bassi: da quando il vecchio, pur avendo ancora bassi nel brano, viene davvero tagliato (o filtrato)
    // a quando entrano i bassi del nuovo. Negativo = bassi dei due brani insieme.
    let gap = null;
    const oBassNear = firstI != null && [...mO.values()].some(o => o.bass && Math.abs(o.t - firstI) < 0.5);
    if (firstI != null && oBassNear) {
      const os = [...mO.values()].filter(o => o.bass && o.gLo != null).sort((a, b) => a.t - b.t);
      let cut = null; for (const o of os) { if (o.t > firstI + 0.1) break; if (o.gLo < 0.5) { if (cut == null) cut = o.t; } else cut = null; }
      const lastOn = os.filter(o => o.gLo >= 0.5 && o.t <= firstI + 0.5).pop();
      if (cut != null && os.some(o => o.t >= cut - 1.5 && o.t < cut && o.gLo >= 0.5)) gap = (firstI - cut) * 1000;
      else if (lastOn && lastOn.t > firstI) gap = (firstI - lastOn.t) * 1000;
    }
    const rI = eI.length ? (eI.find(e => e[0] >= (firstI || 0)) || eI[eI.length - 1])[2] : null;
    sync.sort((a, b) => a - b); const med = sync.length ? sync[Math.floor(sync.length / 2)] : null, p95 = sync.length ? sync[Math.floor(sync.length * 0.95)] : null;
    rows.push([n + 1, `${l.oName.replace('.wav', '')}→${l.iName.replace('.wav', '')}`, l.style, l.L, l.pace, fmt(med, 1), fmt(p95, 1), fmt(gap), fmt(swapMs), fmt(ov, 2), fmt(vov, 2), dropD == null ? '—' : dropD, rI == null ? '—' : rI.toFixed(3)]);
    if (med != null && (l.L > 0 || l.style === 'looproll')) S.sync.push(p95); /* sync solo nei blend: in backspin, scratch, roll il vecchio gira apposta fuori tempo */ if (gap != null) S.gap.push(gap); if (swapMs != null) S.swap.push(Math.abs(swapMs)); S.ov.push(ov); S.vov.push(vov); if (dropD != null) S.drop.push(dropD);
  });
  console.log(['#', 'transizione', 'stile', 'L', 'ritmo', 'sync med ms', 'sync p95 ms', 'buco bassi ms', 'swap vs downbeat ms', 'bassi insieme s', 'voci insieme s', 'drop Δbeat', 'velocità nuovo al drop'].join(' | '));
  for (const r of rows) console.log(r.join(' | '));
  const mx = a => a.length ? Math.max(...a) : null;
  console.log('RIASSUNTO sync p95 max', fmt(mx(S.sync), 1), 'ms · buco bassi max', fmt(mx(S.gap)), 'ms · swap max', fmt(mx(S.swap)), 'ms · bassi insieme max', fmt(mx(S.ov), 2), 's · voci insieme max', fmt(mx(S.vov), 2), 's · drop Δ', JSON.stringify(S.drop));
  // ===== Struttura musicale (confronto con i set veri: guide scritte di DJ trap/reggaeton/house) =====
  // - quanto resta in onda ogni brano (in tempo del brano, al BPM originale): obiettivo set veloce 1'20"-2'30", club 2'30"-5'
  // - durata del cambio in battute: reggaeton/trap 1-8, house fino a 16-32
  // - il vecchio esce sull'1 di una frase (multipli di 8 beat dal drop), non a metà frase di voce
  // - buco di volume (somma dei due canali sotto -9 dB rispetto a prima) solo dove è voluto (pausa)
  const ST = [], tOf = {};
  const lvl = (id, name, t0, t1) => D.rec[id].filter(e => e[0] >= t0 && e[0] <= t1 && e[3] === name && e[1] >= 0);
  D.log.forEach((l, n) => {
    const tO = TR[l.oName], tI = TR[l.iName]; if (!tO || !tI) return;
    const w0 = l.tPrep - 4, w1 = (l.tEnd || l.tPrep + 20) + (l.tail || 0) + 2;
    const eO = lvl(l.O, l.oName, w0, w1), eI = lvl(l.I, l.iName, w0, w1);
    const beatOf = (tr, pos) => { if (tr.bt) { const bt = tr.bt; let i = 0; while (i < bt.length - 2 && bt[i + 1] <= pos) i++; return i + (pos - bt[i]) / (bt[i + 1] - bt[i]); } return (pos - tr.first) * tr.bpm / 60; };
    const rawI = D.raw[l.iName], rawO0 = D.raw[l.oName], natv = (r, pos) => { const k = Math.floor(pos * r.sr / H); return k >= 0 && k < r.al.length ? r.al[k] : 0; };
    // guadagno reale di ciascun canale (misurato / livello naturale del brano), medio su ~0,5 s
    const gain = (E, r) => { const out = []; for (let i = 0; i + 12 <= E.length; i++) { let s = 0, x = 0; for (let k = i; k < i + 12; k++) { s += E[k][6] ** 2; x += natv(r, E[k][1]) ** 2; } out.push({ t: E[i + 6][0], e: E[i + 6], g: x > 1e-6 ? Math.sqrt(s / x) : null }); } return out; };
    const GO = gain(eO, rawO0), GI = gain(eI, rawI);
    const rg = GO.filter(x => x.t < l.tPrep && x.g != null).map(x => x.g).sort((a, b) => a - b); const ref = rg.length ? rg[rg.length >> 1] : null;
    // uscita: ultimo istante col vecchio ancora a metà del suo guadagno; ingresso pieno e primo ascolto del nuovo
    let tx = null; if (ref) for (const x of GO) if (x.t >= l.tPrep - 0.2 && x.g != null && x.g >= ref * 0.5) tx = x.e;
    const gx = GI.find(x => x.g != null && ref && x.g >= ref * 0.5 && beatOf(tI, x.e[1]) >= tI.drop - 1); const ti = gx ? gx.e : null;
    const exB = tx ? beatOf(tO, tx[1]) : null, inB = ti ? beatOf(tI, ti[1]) : null;
    const fx = GI.find(x => x.g != null && ref && x.g >= ref * 0.15); const firstI = fx ? fx.e : null;
    const lenBars = firstI && tx ? Math.max(0, (tx[0] - firstI[0]) / (60 / tO.bpm * 4)) : null;
    // buco di volume: somma (in potenza) dei due canali rispetto al vecchio da solo
    let hole = 0, run = 0, prevT = null;
    // riferimento: il livello naturale dei due brani in quel punto (un break del brano non è un buco del mix)
    const rawO = D.raw[l.oName], nat = (r, pos) => { const k = Math.floor(pos * r.sr / H); return k >= 0 && k < r.al.length ? r.al[k] : 0; };
    // media su ~0,5 s (i colpi di cassa fanno saltare il rapporto blocco per blocco)
    { let j0 = 0; const near = (t) => { while (j0 < eI.length - 1 && Math.abs(eI[j0 + 1][0] - t) <= Math.abs(eI[j0][0] - t)) j0++; return eI[j0] && Math.abs(eI[j0][0] - t) < 0.015 ? eI[j0] : null; }; const seq = [];
      for (const e of eO) { if (e[0] < l.tPrep || (ti && e[0] > ti[0])) continue; const ei = near(e[0]);
        seq.push({ t: e[0], s: e[6] * e[6] + (ei ? ei[6] : 0) ** 2, x: Math.max(e[2] ? nat(rawO, e[1]) : 0, ei && ei[1] >= 0 ? nat(rawI, ei[1]) : 0) ** 2 }); }
      const W = 12; for (let i = 0; i + W <= seq.length; i++) { let ss = 0, xx = 0; for (let j = i; j < i + W; j++) { ss += seq[j].s; xx += seq[j].x; }
        const dt = i ? seq[i].t - seq[i - 1].t : 0; if (xx / W > 1e-5 && Math.sqrt(ss / xx) < 0.35) { run += dt; hole = Math.max(hole, run); } else run = 0; } }
    const ph = exB == null ? null : (((exB - tO.drop) % 8) + 8) % 8; const phOff = ph == null ? null : Math.min(ph, 8 - ph);
    const inVoc = exB != null && sec(tO, Math.floor(exB));
    tOf[n] = { inB, exB };
    ST.push({ n: n + 1, tr: `${l.oName.replace('.wav', '')}→${l.iName.replace('.wav', '')}`, style: l.style, pace: l.pace, lenBars, phOff, inVoc, hole, oBpm: tO.bpm, genre: tO.genre });
  });
  // tempo in onda: dall'ingresso pieno (transizione n) all'uscita (transizione n+1) dello stesso brano
  D.log.forEach((l, n) => { const nx = D.log[n + 1]; if (!nx || nx.oName !== l.iName || !tOf[n] || !tOf[n + 1]) return; const tr = TR[l.iName]; const a = tOf[n].inB, b = tOf[n + 1].exB; if (a == null || b == null) return; ST[n + 1].onair = (b - a) * 60 / tr.bpm; });
  console.log('\nSTRUTTURA # | transizione | stile | ritmo | in onda s | cambio battute | uscita fuori frase beat | voce attiva | buco volume s');
  for (const s of ST) console.log([s.n, s.tr, s.style, s.pace, s.onair == null ? '—' : s.onair.toFixed(0), s.lenBars == null ? '—' : s.lenBars.toFixed(1), s.phOff == null ? '—' : s.phOff.toFixed(2), s.inVoc ? 'sì' : 'no', s.hole.toFixed(2)].join(' | '));
  const oa = ST.map(s => s.onair).filter(x => x != null);
  console.log('STRUTTURA riassunto · in onda min/med/max', oa.length ? [Math.min(...oa), oa.sort((a, b) => a - b)[oa.length >> 1], Math.max(...oa)].map(x => x.toFixed(0)).join('/') + ' s' : '—',
    '· cambi fast > 8 battute', ST.filter(s => s.pace === 'fast' && s.lenBars > 8.5).length, '· uscite fuori frase (>0,5 beat)', ST.filter(s => s.phOff > 0.5).length, '· buchi > 1 s (non pausa)', ST.filter(s => s.hole > 1 && s.style !== 'silence').map(s => s.n + ':' + s.style + ':' + s.hole.toFixed(1)).join(' ') || 'nessuno');
  // ===== Passaggi insieme (richiesta di Vega: più tempo coi due brani, vecchio fuori quando il nuovo droppa) =====
  // secondi in cui entrambi i canali suonano sopra il 25% del loro livello naturale, e quanto resta il vecchio dopo il drop
  console.log('\nINSIEME # | stile | L | insieme s | nuovo udibile prima del drop s | vecchio dopo il drop (guadagno)');
  D.log.forEach((l, n) => {
    const ga = (id, name) => { const r = D.raw[name], E = D.rec[id].filter(e => e[3] === name && e[0] >= l.tPrep && e[0] <= l.tEnd + 2.5 && e[1] >= 0), o = []; for (let i = 0; i + 12 <= E.length; i += 4) { let s = 0, x = 0; for (let k = i; k < i + 12; k++) { s += E[k][6] ** 2; x += (r.al[Math.floor(E[k][1] * r.sr / H)] || 0) ** 2; } o.push([E[i + 6][0], x > 1e-7 ? Math.sqrt(s / x) : 0]); } return o; };
    const o = ga(l.O, l.oName), i = ga(l.I, l.iName), dt = 4 * H / 48000, on = (a, t) => { const q = a.find(z => Math.abs(z[0] - t) < dt); return q && q[1] > 0.25; };
    const both = i.filter(z => z[0] < l.tEnd && z[1] > 0.25 && on(o, z[0])).length * dt, solo = i.filter(z => z[0] < l.tEnd && z[1] > 0.25).length * dt, post = o.filter(z => z[0] > l.tEnd + 0.3).map(z => z[1]);
    console.log([n + 1, l.style + (l.far ? ' (' + l.far + ')' : ''), l.L, both.toFixed(1), solo.toFixed(1), post.length ? Math.max(...post).toFixed(2) : '0'].join(' | '));
  });
  S.struct = ST;
  return { rows, S };
};
if (require.main === module) { const fs = require('fs'); const T = JSON.parse(fs.readFileSync((process.argv[3] || '/tmp/sim') + '/truth.json')); module.exports(process.argv[2] || '/tmp/sim_data.json', Object.fromEntries(T.map(t => [t.name + '.wav', t]))); }
