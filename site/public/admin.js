import { $, session, api } from '/mm.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (t) => (t ? new Date(typeof t === 'number' ? t * 1000 : t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function planLabel(u) {
  if (u.status === 'invite') return `Pro · buono ${u.inviteUntil ? (u.inviteDays ? u.inviteDays + ' gg, ' : '') + 'fino al ' + day(u.inviteUntil) : 'senza scadenza'}${u.inviteSince ? ' (dal ' + day(u.inviteSince) + ')' : ''}${u.hasSubscription ? ' · abbonamento sospeso' : ''}`;
  if (u.plan === 'pro') return (u.trial ? 'Pro · prova fino al ' : 'Pro · paga, rinnovo ') + day(u.until) + (u.invite ? ' (+ invito)' : '');
  return u.status === 'paused' ? 'Free (prova finita)' : 'Free';
}

// il menu mostra sempre la scelta attuale (non torna a "Regala Pro…")
function inviteSelect(u) {
  const cur = !u.invite ? '' : !u.inviteUntil ? 'forever' : String(u.inviteDays || '');
  const opts = [['', 'Nessun buono'], ['forever', 'Senza scadenza'], ['30', '30 giorni'], ['90', '3 mesi'], ['365', '1 anno']];
  if (cur && !opts.some(([v]) => v === cur)) opts.push([cur, cur + ' giorni']);
  return `<select data-u="${esc(u.id)}" data-cur="${esc(cur)}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
}
const row = (ini, cls, main, end) => `<div class="row ${cls}">${ini}<div class="w">${main}</div>${end}</div>`;
function render(d) {
  const free = d.codes.filter((c) => !c.revoked_at && !c.redeemed_by).length;
  $('#nUsers').textContent = d.users.length; $('#nCodes').textContent = d.codes.length;
  $('#tCodes').title = free === 1 ? '1 buono ancora libero' : `${free} buoni ancora liberi`;
  $('#users').innerHTML = d.users.map((u) => row(`<span class="ini${u.plan === 'pro' ? ' pro' : ''}" aria-hidden="true">${esc((u.note || u.email || '?')[0].toUpperCase())}</span>`, '',
    `<b title="${esc(u.email)}">${esc(u.email)}</b><span class="pl">${esc(planLabel(u))}</span>
     <span>${[u.note && esc(u.note), 'iscritto ' + esc(day(u.created)), !u.confirmed && 'email non confermata', u.devices === 1 ? '1 postazione' : u.devices + ' postazioni', u.lastSeen && 'visto ' + esc(day(u.lastSeen))].filter(Boolean).join(', ')}</span>`,
    inviteSelect(u))).join('');
  $('#codes').innerHTML = d.codes.length ? d.codes.map((c) => {
    const dead = c.revoked_at || c.redeemed_by, st = c.revoked_at ? 'Annullato' : c.redeemed_by ? `Usato da ${esc(c.redeemedEmail || 'account eliminato')} il ${esc(day(c.redeemed_at))}` : 'Libero';
    return row(`<span class="ini${dead ? '' : ' pro'}" aria-hidden="true">${esc((c.note || '#')[0].toUpperCase())}</span>`, c.revoked_at ? 'off' : '',
      `<b>${esc(c.note || 'Senza nome')}</b><span class="pl">${st}</span><span><span class="cod">MM-····-····-${esc(c.hint)}</span>, ${c.days ? c.days + ' giorni' : 'per sempre'}, creato ${esc(day(c.created_at))}</span>`,
      dead ? '' : `<button class="btn ghost sm" type="button" data-rev="${esc(c.id)}">Annulla</button>`);
  }).join('') : '<p class="none">Ancora nessun buono.</p>';
}

// avviso in basso, sparisce da solo (gli errori restano di più)
let snackT;
function say(text, err) {
  const el = $('#m'); el.textContent = text; el.classList.toggle('err', !!err); el.classList.add('in');
  clearTimeout(snackT); snackT = setTimeout(() => el.classList.remove('in'), err ? 8000 : 4500);
}
// indicatore che scorre sotto la scelta attiva
function slide(box) {
  const on = box.querySelector('[aria-selected=true]') || box.querySelector(':checked')?.parentNode; if (!on || !on.offsetWidth) return;
  box.style.setProperty('--x', on.offsetLeft + 'px'); box.style.setProperty('--w', on.offsetWidth + 'px');
}
const slides = () => document.querySelectorAll('.pick').forEach(slide);
addEventListener('resize', slides); document.fonts?.ready.then(slides);

async function run(data, okText) {
  try { const d = await api('admin', data); if (d.users) render(d); if (okText) say(okText); return d; }
  catch (e) { say(e.message, true); }
}

$('#mk').onsubmit = async (e) => {
  e.preventDefault();
  const btn = $('#mk .launch'), dur = $('#mk [name=dur]:checked').value; btn.disabled = true;
  const r = await run({ action: 'create', count: +$('#count').value || 1, days: dur ? +dur : null, note: $('#note').value.trim() });
  btn.disabled = false;
  if (!r?.codes) return;
  const who = $('#note').value.trim(), long = $('#mk [name=dur]:checked + span').textContent.toLowerCase();
  $('#newCodes').innerHTML = r.codes.map((c, i) => `<div class="tick" style="--i:${i}"><div><b>${esc(c)}</b><span>${esc([who, 'Pro ' + long].filter(Boolean).join(', '))}</span></div><button type="button" data-copy="${esc(c)}">Copia</button></div>`).join('')
    + `<p>${r.codes.length > 1 ? 'Copiali ora: dopo non si vedono più per intero.' : 'Copialo ora: dopo non si vede più per intero.'} Vale una volta sola, per un account.</p>`;
  $('#note').value = '';
  run({ action: 'list' });
};
$('#mk').addEventListener('change', () => slide($('#mk .pick')));
document.addEventListener('click', async (e) => {
  const q = e.target.closest('[data-n]'); if (q) { const n = $('#count'); n.value = Math.min(20, Math.max(1, (+n.value || 1) + +q.dataset.n)); return; }
  const tb = e.target.closest('[role=tab]');
  if (tb) { for (const t of document.querySelectorAll('.tabs2 [role=tab]')) { t.setAttribute('aria-selected', t === tb); $('#' + t.getAttribute('aria-controls')).hidden = t !== tb; } slide(tb.parentNode); return; }
  const cp = e.target.closest('[data-copy]');
  if (cp) { const ok = await (async () => { try { await navigator.clipboard.writeText(cp.dataset.copy); return true; } catch { return false; } })();   // clipboard può mancare del tutto
    if (!ok) return say('Il browser non lascia copiare: seleziona il codice a mano.', true);
    cp.textContent = 'Copiato'; setTimeout(() => { cp.textContent = 'Copia'; }, 2500); return; }
  const rv = e.target.closest('[data-rev]');
  if (rv) {
    // la conferma è un secondo clic voluto: un doppio clic veloce non annulla niente
    if (rv.dataset.sure && Date.now() - rv.dataset.sure < 500) return;
    if (!rv.dataset.sure) { rv.dataset.sure = Date.now(); rv.textContent = 'Sicuro?'; rv.classList.add('sure2'); setTimeout(() => { delete rv.dataset.sure; rv.textContent = 'Annulla'; rv.classList.remove('sure2'); }, 4000); return; }
    rv.disabled = true; if (!(await run({ action: 'revoke-code', id: rv.dataset.rev }, 'Buono annullato.'))) rv.disabled = false;
  }
});
document.addEventListener('change', async (e) => {
  const s = e.target.closest('select[data-u]');
  if (!s || s.value === s.dataset.cur) return;
  const v = s.value || 'off'; s.disabled = true;
  const done = await run(v === 'off' ? { action: 'set-invite', userId: s.dataset.u, mode: 'off' }
    : v === 'forever' ? { action: 'set-invite', userId: s.dataset.u, mode: 'forever' }
    : { action: 'set-invite', userId: s.dataset.u, mode: 'days', days: +v }, v === 'off' ? 'Buono tolto. Le app collegate se ne accorgono alla prossima connessione.' : 'Buono aggiornato. Le app collegate se ne accorgono alla prossima connessione.');
  if (!done) { s.value = s.dataset.cur; s.disabled = false; }   // non salvato: il menu torna alla scelta vera
});

(async () => {
  const av = localStorage.getItem('mm_acc_avatar'); if (av) { $('#meBtn img').src = av; $('#meBtn').classList.remove('hidden'); }
  if (!(await session())) { location.href = '/account?next=' + encodeURIComponent('/admin'); return; }
  const d = await run({ action: 'list' });
  if (!d) { $('#gate').textContent = 'Questa pagina è solo per l\'amministratore.'; return; }
  $('#gate').remove(); $('#panel').classList.remove('hidden'); slides();
})();
