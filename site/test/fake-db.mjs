// Database finto in memoria: la parte di supabase-js usata dalle Edge Function, con le chiavi uniche che contano.
// down: insieme di tabelle che rispondono con un errore. log: operazioni fatte, con i filtri.
import { createHash } from 'node:crypto';
const UNIQUE = { mm_switch_votes: ['user_id', 'a', 'b'], mm_req_votes: ['request_id', 'client_hash'], mm_req_sessions: ['code'], mm_invite_codes: ['code_hash'], mm_device_codes: ['user_code'], mm_profiles: ['id'], mm_settings: ['key'], mm_near: ['user_id'], mm_friend_msgs: ['pair', 'by', 'cid'] };
const DEFAULTS = { mm_requests: { votes: 1, status: 'new' }, mm_friends: { state: 'ask', hid: false, read_a: 0, read_b: 0, last_id: 0, last: null, tie: {} } };
const md5 = (s) => (s ? createHash('md5').update(s).digest('hex') : null);
// quello che nel database vero fanno trigger, valori di partenza e colonne calcolate
function fill(t, r, seq) {
  if (t === 'mm_profiles') { r.friend_no ??= 1000 + ((seq() * 37) % 9000); r.inbox ??= 'inbox-' + r.friend_no; r.avatar_h = md5(r.avatar); }
  if (t === 'mm_friends') r.room ??= 'stanza-' + seq();
  if (t === 'mm_friend_msgs') r.id ??= seq();
}
export function fakeDb(start = {}) {
  const T = new Proxy({ ...start }, { get: (o, k) => (o[k] ??= []) }), down = new Set(), log = [];
  let seq = 0;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.why = []; }
    select(_c, o) { this.ret = true; this.head = o?.head; return this; }
    insert(r) { this.op = 'insert'; this.row = r; return this; }
    upsert(r) { this.op = 'upsert'; this.row = r; return this; }
    update(r) { this.op = 'update'; this.row = r; return this; }
    delete() { this.op = 'delete'; return this; }
    by(k, f) { this.why.push(k); this.f.push(f); return this; }
    eq(k, v) { return this.by(k, (r) => r[k] === v); }
    lt(k, v) { return this.by(k, (r) => r[k] < v); }
    gt(k, v) { return this.by(k, (r) => r[k] > v); }
    in(k, v) { return this.by(k, (r) => v.includes(r[k])); }
    is(k, v) { return this.by(k, (r) => (r[k] ?? null) === v); }
    not(k, _op, v) { return this.by(k, (r) => (r[k] ?? null) !== v); }
    or(s) { const c = s.split(',').map((x) => x.match(/^(\w+)\.(is|eq)\.(.+)$/)); return this.by('or', (r) => c.some(([, k, op, v]) => (op === 'is' ? (r[k] ?? null) === null : r[k] === v))); }
    order(k, o) { (this.ord ??= []).push([k, o?.ascending !== false]); return this; }
    range(a, b) { this.rng = [a, b + 1]; return this; }
    limit(n) { this.lim = n; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    single() { this.one = 'single'; return this; }
    run() {
      log.push({ t: this.t, op: this.op, by: this.why });
      if (down.has(this.t)) return { data: null, count: null, error: { code: '08006', message: 'database giù' } };
      const tab = T[this.t], uq = UNIQUE[this.t], out = (l) => ({ data: this.one ? (l[0] ? { ...l[0] } : null) : l.map((r) => ({ ...r })), error: null });
      if (Array.isArray(this.row)) { const l = this.row; for (const r of l) { this.row = r; const e = this.run(); if (e.error) return e; } this.row = l; return { data: null, error: null }; }
      if (this.op === 'insert' || this.op === 'upsert') {
        const old = uq ? tab.find((x) => uq.every((k) => x[k] === this.row[k])) : this.t === 'mm_friends' && tab.find((x) => [x.a, x.b].includes(this.row.a) && [x.a, x.b].includes(this.row.b));
        if (old && this.op === 'insert') return { data: null, error: { code: '23505', message: 'duplicate key' } };
        if (old) { Object.assign(old, this.row); fill(this.t, old, () => ++seq); return out([old]); }
        const r = { ...DEFAULTS[this.t], ...this.row }; fill(this.t, r, () => ++seq);
        if (!uq || !uq.includes('id')) r.id ??= crypto.randomUUID();
        if (this.t === 'mm_friends') r.updated_at ??= new Date().toISOString();
        r.created_at ??= new Date(Date.now() + ++seq).toISOString();
        tab.push(r); return out([r]);
      }
      let rows = tab.filter((r) => this.f.every((f) => f(r)));
      if (this.op === 'update') { rows.forEach((r) => { Object.assign(r, this.row); fill(this.t, r, () => ++seq); }); return out(rows); }
      if (this.op === 'delete') { T[this.t] = tab.filter((r) => !rows.includes(r)); return out(rows); }
      if (this.ord) rows = [...rows].sort((a, b) => { for (const [k, asc] of this.ord) if (a[k] !== b[k]) return (a[k] > b[k] ? 1 : -1) * (asc ? 1 : -1); return 0; });
      if (this.rng) rows = rows.slice(...this.rng);
      if (this.lim) rows = rows.slice(0, this.lim);
      if (this.head) return { count: rows.length, data: null, error: null };
      return this.one === 'single' && !rows[0] ? { data: null, error: { message: 'nessuna riga' } } : out(rows);
    }
    then(a, b) { return Promise.resolve().then(() => this.run()).then(a, b); }
  }
  const db = {
    from: (t) => new Q(t),
    rpc: async (_fn, { rid }) => { const r = T.mm_requests.find((x) => x.id === rid); r.votes = T.mm_req_votes.filter((v) => v.request_id === rid).length; return { error: null }; },
  };
  return { db, T, down, log };
}
