// DJ sulla stessa Wi-Fi: tre MixMafia vere, funzione "friends" vera, database e Realtime finti. Chi vede chi, inviti, messaggi, librerie, nascondersi.
// uso: come amici-e2e.mjs
import { ID, T, rt, S, srv, errs, ok, sleep, until, b, pc, shot, F, txt, amici, put, pic } from './amici-banco.mjs';
const cells = (p) => p.$$eval('.nr-dj', (l) => l.map((e) => +e.dataset.no)), sees = (p, ...n) => until(async () => (await cells(p)).sort().join() === n.sort().join()), on = (no) => `.nr-dj[data-no="${no}"]`, tap = (p, no, a) => p.click(`${on(no)} [data-n=${a}]`);
const api = (p, o) => p.evaluate(async (o) => { const r = await __dj.Friends.api(o.action, o); return [r.status, r.data]; }, o);
S.ip = { 1: '93.40.1.7', 2: '::ffff:93.40.1.7', 3: '93.40.1.8' };

// ---------- chi vede chi ----------
const v = await pc(1), m = await pc(2), l = await pc(3); await amici(v); await amici(m); await amici(l);
ok('stessa rete: si vedono da soli, senza numero', await sees(v, 1377) && await sees(m, 4821)); ok('altra rete: nessuno', await until(() => l.$('.fr-near.none')) && !(await cells(l)).length); await shot(l, '30-nessuno');
ok('la foto di chi non è amico non si vede', !await v.$(on(1377) + ' img') && (await api(v, { action: 'faces', nos: [1377] }))[1].faces.length === 0); await shot(v, '31-uno');
ok('sul server c\'è solo un\'impronta dell\'indirizzo', T.mm_near.length === 3 && T.mm_near.every((r) => /^[0-9a-f]{32}$/.test(r.net)) && !JSON.stringify(T.mm_near).includes('93.40'));
S.ip[3] = '93.40.1.7'; await l.evaluate(() => dispatchEvent(new Event('online'))); ok('chi entra nella Wi-Fi compare subito a tutti', await sees(v, 1377, 9042) && await sees(m, 4821, 9042) && await sees(l, 4821, 1377));
ok('IPv6: conta la rete, non l\'apparecchio', await (async () => { S.ip[3] = '2a01:e11:5:40::9'; await api(l, { action: 'near', on: true }); const a = T.mm_near.find((r) => r.user_id === ID(3)).net; S.ip[3] = '2a01:0e11:0005:0040:aa:bb:cc:dd'; await api(l, { action: 'near', on: true }); const c = T.mm_near.find((r) => r.user_id === ID(3)).net; S.ip[3] = '93.40.1.7'; await api(l, { action: 'near', on: true }); return a === c; })());
// m chiede chi c'è, e mentre la risposta (senza Lia) è in viaggio Lia torna: l'avviso non deve andare perso
S.ip[3] = '93.40.1.8'; await api(l, { action: 'near', on: true }); await sees(m, 4821); await sleep(1500); await m.evaluate(() => { window.__r = Math.random; Math.random = () => 0.9; });
let go, got; const held = new Promise((r) => { got = r; }), free = new Promise((r) => { go = r; }); await m.route('**/friends', async (r) => { if (!/"near"/.test(r.request().postData() || '') || !got) return r.continue(); const g = got; got = null; const a = await r.fetch(); g(); await free; await r.fulfill({ response: a }); });
await m.evaluate(() => dispatchEvent(new Event('online'))); await held; S.ip[3] = '93.40.1.7'; await api(l, { action: 'near', on: true }); await sleep(400); go(); ok('chi arriva mentre l\'elenco si aggiorna non va perso', await sees(m, 4821, 9042)); await m.unroute('**/friends'); await m.evaluate(() => { Math.random = __r; });
await sees(v, 1377, 9042); await v.hover(on(9042) + ' [data-n=play]'); ok('sopra un\'icona dice cosa fa', await txt(v, on(9042) + ' small') === 'Back to back'); await shot(v, '32-sopra'); await v.mouse.move(700, 600); ok('e poi torna com\'era', await txt(v, on(9042) + ' small') === '#9042');

// ---------- back to back con chi non si conosce ----------
await tap(v, 9042, 'play'); ok('l\'invito arriva, col nome scritto dal server', await until(async () => /Vega.*vuole suonare con te, è sulla tua Wi-Fi/s.test(await txt(l, '#frCall')))); await shot(l, '33-invito'); ok('niente parte prima del suo sì', await v.evaluate(() => !__dj.B2B.linked)); await shot(v, '34-aspetto');
await tap(v, 9042, 'play'); ok('si può annullare', await until(async () => !await l.$('#frCall')) && await v.evaluate(() => !__dj.B2B.active));
await tap(v, 9042, 'play'); await l.waitForSelector('#frCall'); await l.click('#frCall [data-c=ok]'); ok('accettato: suonano insieme', await until(() => v.evaluate(() => __dj.B2B.linked && !document.body.classList.contains('friends'))) && await until(() => l.evaluate(() => __dj.B2B.linked)));
await amici(m); await tap(m, 9042, 'play'); ok('chi sta già suonando risulta occupato', await until(async () => /sta già suonando/.test(await txt(m, '#toast'))) && !await l.$('#frCall')); await v.evaluate(() => __dj.B2B.stop()); await l.evaluate(() => __dj.B2B.stop()); await amici(v); await amici(l);
await tap(v, 9042, 'play'); await l.waitForSelector('#frCall'); await l.click('#frCall [data-c=no]'); await until(async () => /adesso non può/.test(await txt(v, '#toast'))); await until(() => v.evaluate(() => !__dj.Friends.invite));
await tap(v, 9042, 'play'); ok('dopo un no, per un po\' non disturba più', await until(() => v.evaluate(() => !__dj.Friends.invite)) && !await l.$('#frCall'));

// ---------- librerie unite ----------
await put(v, [['Vega - Uno.wav', 330]]); await put(m, [['Marco - Due.wav', 440], ['Marco - Tre.wav', 550]]); await amici(v); await tap(v, 1377, 'lib'); await until(async () => /unire la sua libreria/.test(await txt(m, '#frCall'))); await shot(m, '35-libreria'); await m.click('#frCall [data-c=ok]');
ok('librerie unite: tutti e due le vedono insieme', await until(() => v.evaluate(() => __dj.lib.view === 'shared' && __dj.Jam.tracks('shared').length === 3), 15000) && await until(() => m.evaluate(() => __dj.lib.view === 'shared' && __dj.Jam.tracks('shared').length === 3), 15000)); await shot(v, '36-librerie-unite'); await v.evaluate(() => __dj.B2B.stop()); await m.evaluate(() => __dj.B2B.stop());

// ---------- messaggio e amicizia ----------
await amici(v); await amici(m); await tap(v, 1377, 'say'); await v.keyboard.type('Ciao, <b>bel</b> set!'); await shot(v, '37-scrivi'); await v.keyboard.press('Enter');
ok('il messaggio arriva con la richiesta', await until(async () => /«Ciao, <b>bel<\/b> set!»/.test(await txt(m, '.fr-r.ask')))); await shot(m, '38-richiesta'); ok('uno solo: poi aspetta', await until(() => v.$(on(1377) + ' [data-n=sent]')) && await (async () => { await tap(v, 1377, 'say'); return !await v.$('.nr-w'); })());
ok('prima del sì la chat è chiusa', (await api(v, { action: 'send', no: 1377, kind: 'text', body: { text: 'x' }, cid: 'aaaaaaaa' }))[0] === 403);
await tap(m, 4821, 'add'); ok('accettata: il messaggio è il primo della chat', await until(async () => await txt(m, '.fr-m.you p') === 'Ciao, <b>bel</b> set!') && T.mm_friends[0].note === null); ok('e ora si vede la foto', await until(() => v.$(on(1377) + ' img')));
await tap(v, 1377, 'track'); ok('a un amico si manda un brano da lì', await until(() => v.$('.fr-found button'))); await shot(v, '39-amico');
await tap(v, 9042, 'add'); await until(() => l.$('.fr-r.ask')); await l.click('.fr-r.ask [data-f=no]'); await sleep(300); await l.evaluate(() => { window.__c = 0; new MutationObserver(() => { if (document.querySelector('#frCall')) __c++; }).observe(document.body, { childList: true }); });
ok('chi ha rifiutato l\'amicizia non riceve inviti, e chi li manda non lo sa', (await api(v, { action: 'ring', no: 9042, ev: 'play', code: 'AAAABBBBCCCC' }))[0] === 200 && await sleep(500).then(() => l.evaluate(() => !__c)) && (await api(v, { action: 'sync' }))[1].sent.length === 1);

// ---------- nascondersi, uscire ----------
await l.click('.nr-me [data-n=eye]'); ok('nascosto: sparisce agli altri e non vede nessuno', await sees(v, 1377) && !(await cells(l)).length && /Nessuno ti vede/.test(await txt(l, '.nr-me')) && !T.mm_near.some((r) => r.user_id === ID(3))); await shot(l, '40-nascosto');
ok('a chi è nascosto non si arriva', (await api(v, { action: 'ring', no: 9042, ev: 'play', code: 'AAAABBBBCCCC' }))[0] === 409 && (await api(v, { action: 'ask', handle: 'Lia#9042', note: 'ehi' }))[0] === 409);
await l.reload(); await l.waitForFunction(() => window.__dj && __dj.Friends.me); await amici(l); await sleep(400); ok('e resta nascosto riaprendo', !T.mm_near.some((r) => r.user_id === ID(3))); await l.click('.nr-me [data-n=eye]'); ok('poi torna', await sees(v, 1377, 9042));
await sees(m, 4821, 9042); await l.evaluate(() => { location.href = '/friends'; }); ok('chiudendo sparisce subito', await sees(v, 1377)); await sees(m, 4821);   // m ha già richiamato il server: da qui tace
T.mm_near.find((r) => r.user_id === ID(2)).seen = new Date(Date.now() - 8 * 60e3).toISOString(); await v.evaluate(() => dispatchEvent(new Event('online'))); ok('chi è andato via senza salutare scade', await sees(v));

// ---------- tanti, telefono, fermo ----------
['Giada', 'Tommi', 'Nox', 'Rebecca Sanna', 'Dario', 'Kappa'].forEach((n, i) => { const id = '00000000-0000-4000-9000-0000000000' + (10 + i); T.mm_profiles.push({ id, dj_name: n, friend_no: 5000 + i, inbox: 'x' + i, avatar: pic(4 + i), avatar_h: 'z' + i }); T.mm_near.push({ user_id: id, net: T.mm_near[0].net, seen: new Date().toISOString() }); });
await api(m, { action: 'near', on: true }); await v.evaluate(() => dispatchEvent(new Event('online'))); ok('tanti: scorrono di lato', await until(async () => (await cells(v)).length === 7) && await v.$eval('.nr-row', (e) => e.scrollWidth > e.clientWidth)); await sleep(500); await shot(v, '41-tanti');
await v.click('#viewSeg [data-view=mix]'); await sleep(200); ok('fuori da Amici il disegno è fermo', await v.evaluate(() => !__dj.Near.drawing));
await v.close(); const t = await pc(1, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }); await t.evaluate(() => { const s = document.querySelector('.ph-start'); if (s) s.remove(); __dj.Phone.go('friends'); }); ok('sul telefono ci sono', await until(async () => (await cells(t)).length === 7)); await sleep(500); await shot(t, '42-telefono');
ok('nessun errore JS', !errs.length, errs); await b.close(); srv.close(); rt.kill(); console.log(S.fails ? S.fails + ' FAIL' : 'tutto a posto'); process.exit(S.fails ? 1 : 0);
