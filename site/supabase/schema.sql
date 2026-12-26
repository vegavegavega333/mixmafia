-- MixMafia: tabelle per abbonamenti e dispositivi collegati.
-- RLS attiva senza policy: le legge e scrive solo il server (service role).

create table if not exists public.mm_profiles (
  id                    uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id    text unique,
  sub_id                text,
  sub_status            text,          -- trialing | active | past_due | paused | canceled | ...
  period_end            timestamptz,   -- fine prova o fine periodo pagato
  cancel_at_period_end  boolean not null default false,
  has_payment_method    boolean not null default false,
  trial_used            boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table if not exists public.mm_devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  token_hash   text not null unique,
  name         text,
  kind         text not null default 'desktop',   -- desktop | web
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at   timestamptz
);
create index if not exists mm_devices_user on public.mm_devices(user_id);

create table if not exists public.mm_device_codes (
  user_code         text primary key,
  device_code_hash  text not null unique,
  user_id           uuid references auth.users(id) on delete cascade,
  name              text,
  expires_at        timestamptz not null,
  created_at        timestamptz not null default now()
);

alter table public.mm_profiles     enable row level security;
alter table public.mm_devices      enable row level security;
alter table public.mm_device_codes enable row level security;

-- Richieste del pubblico via QR (Edge Function "requests"). Anche qui solo il server legge e scrive.
create table if not exists public.mm_req_sessions (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,             -- es. K7QXM2 (nel QR: /r/K7QXM2)
  user_id      uuid not null references auth.users(id) on delete cascade,
  title        text,
  dj_key_hash  text not null unique,
  paused       boolean not null default false,
  expires_at   timestamptz not null,
  closed_at    timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists mm_req_sessions_user on public.mm_req_sessions(user_id);

create table if not exists public.mm_requests (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.mm_req_sessions(id) on delete cascade,
  title        text not null,
  artist       text,
  name         text,                              -- nome di chi chiede (facoltativo)
  norm_key     text not null,                     -- titolo|artista normalizzati, per unire i doppioni
  client_hash  text not null,
  votes        int  not null default 1,
  status       text not null default 'new',      -- new | queued | played | rejected
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists mm_requests_session on public.mm_requests(session_id, created_at);
create index if not exists mm_requests_key on public.mm_requests(session_id, norm_key);

create table if not exists public.mm_req_votes (
  request_id   uuid not null references public.mm_requests(id) on delete cascade,
  client_hash  text not null,
  primary key (request_id, client_hash)
);

create or replace function public.mm_req_vote(rid uuid) returns void language sql security definer set search_path = public as $$
  update public.mm_requests set votes = (select count(*) from public.mm_req_votes where request_id = rid), updated_at = now() where id = rid;
$$;
revoke all on function public.mm_req_vote(uuid) from public, anon, authenticated;
grant execute on function public.mm_req_vote(uuid) to service_role;

alter table public.mm_req_sessions enable row level security;
alter table public.mm_requests     enable row level security;
alter table public.mm_req_votes    enable row level security;

-- ---------- buoni, impostazioni, indici e limiti (uguale a migrations/20261223_hardening.sql) ----------
-- Impostazioni non segrete e chiave della licenza (funzione "api").
create table if not exists public.mm_settings (
  key    text primary key,
  value  text
);

-- Pro regalato con un buono e profilo DJ.
alter table public.mm_profiles add column if not exists comp_active boolean not null default false;
alter table public.mm_profiles add column if not exists comp_until  timestamptz;   -- vuoto = senza scadenza
alter table public.mm_profiles add column if not exists comp_days   int;
alter table public.mm_profiles add column if not exists comp_since  timestamptz;
alter table public.mm_profiles add column if not exists comp_note   text;
alter table public.mm_profiles add column if not exists dj_name     text;
alter table public.mm_profiles add column if not exists avatar      text;          -- JPEG piccolo come data URL

-- Buoni Pro: si salva solo l'impronta del codice.
create table if not exists public.mm_invite_codes (
  id           uuid primary key default gen_random_uuid(),
  code_hash    text not null unique,
  hint         text,                                -- ultime 4 lettere, per riconoscerlo
  note         text,
  days         int,                                 -- vuoto = per sempre
  created_at   timestamptz not null default now(),
  redeemed_by  uuid references auth.users(id) on delete set null,
  redeemed_at  timestamptz,
  revoked_at   timestamptz
);

-- Tentativi sbagliati di riscattare un buono (massimo 5 in 15 minuti).
create table if not exists public.mm_redeem_attempts (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists mm_redeem_attempts_user on public.mm_redeem_attempts(user_id, created_at);

-- Indici per le ricerche che le funzioni fanno davvero.
create index if not exists mm_req_votes_client   on public.mm_req_votes(client_hash);
create index if not exists mm_requests_client    on public.mm_requests(session_id, client_hash, created_at desc);
create index if not exists mm_requests_votes     on public.mm_requests(session_id, status, votes desc);
create index if not exists mm_device_codes_user  on public.mm_device_codes(user_id);
create index if not exists mm_device_codes_exp   on public.mm_device_codes(expires_at);
create index if not exists mm_devices_active     on public.mm_devices(user_id, kind, created_at) where revoked_at is null;

-- Il voto si conta senza dipendere dal search_path di chi chiama.
create or replace function public.mm_req_vote(rid uuid) returns void language sql security definer set search_path = '' as $$
  update public.mm_requests set votes = (select count(*) from public.mm_req_votes where request_id = rid), updated_at = now() where id = rid;
$$;
revoke all on function public.mm_req_vote(uuid) from public, anon, authenticated;
grant execute on function public.mm_req_vote(uuid) to service_role;

-- Valori ammessi. "not valid": vale per le righe nuove e non si blocca se ce n'è una vecchia fuori posto.
do $$
declare c record;
begin
  for c in select * from (values
    ('mm_devices',      'mm_devices_kind_ok',      $c$kind in ('desktop','web')$c$),
    ('mm_requests',     'mm_requests_status_ok',   $c$status in ('new','queued','played','rejected')$c$),
    ('mm_requests',     'mm_requests_votes_ok',    $c$votes >= 0$c$),
    ('mm_invite_codes', 'mm_invite_codes_days_ok', $c$days is null or days between 1 and 3650$c$),
    ('mm_profiles',     'mm_profiles_days_ok',     $c$comp_days is null or comp_days >= 1$c$)
  ) v(tab, name, rule) loop
    if not exists (select 1 from pg_constraint where conname = c.name and conrelid = ('public.' || c.tab)::regclass) then
      execute format('alter table public.%I add constraint %I check (%s) not valid', c.tab, c.name, c.rule);
    end if;
  end loop;
end $$;

-- Tutte le tabelle: RLS attiva senza policy, le usa solo il server (service role).
alter table public.mm_profiles        enable row level security;
alter table public.mm_devices         enable row level security;
alter table public.mm_device_codes    enable row level security;
alter table public.mm_req_sessions    enable row level security;
alter table public.mm_requests        enable row level security;
alter table public.mm_req_votes       enable row level security;
alter table public.mm_settings        enable row level security;
alter table public.mm_invite_codes    enable row level security;
alter table public.mm_redeem_attempts enable row level security;

-- ---------- permessi (uguale a migrations/20261224_permessi.sql, che aggiunge anche la pulizia quotidiana dei codici) ----------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
-- anche le tabelle che si creeranno in futuro nascono chiuse (alle funzioni nuove va sempre tolto l'execute a public, come qui sotto)
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- ---------- voti agli switch (uguale a migrations/20261225_voti_switch.sql) ----------
-- Copia dei voti agli switch dell'Automix (cuore e pollice giù), una per account: segue l'utente sugli altri computer e serve a migliorarlo.
-- Chi la spegne (mm_profiles.votes_off) perde la copia sul server; con l'account si cancella tutto.
-- Una riga per coppia di brani e verso (da a a b). a e b sono "nome del file|dimensione": nessun file audio.
-- Si può rieseguire senza danni. Come le altre tabelle: la legge e la scrive solo il server (service role).
create table if not exists public.mm_switch_votes (
  user_id     uuid not null references auth.users(id) on delete cascade,
  a           text not null,
  b           text not null,
  vote        jsonb not null,          -- { s: { tipo: 1 | -1 }, how: { tipo: piano dello switch }, a, b: titolo e artista }
  voted_at    timestamptz not null,
  updated_at  timestamptz not null default now(),
  primary key (user_id, a, b)
);
create index if not exists mm_switch_votes_new on public.mm_switch_votes(user_id, updated_at);
alter table public.mm_profiles add column if not exists votes_off boolean not null default false;   -- l'utente ha spento la copia
alter table public.mm_switch_votes enable row level security;
revoke all on public.mm_switch_votes from public, anon, authenticated;

-- ---------- amici (uguale a migrations/20261227_amici.sql, che aggiunge anche la pulizia quotidiana) ----------

-- Il numero è unico tra tutti e non cambia mai, nemmeno cambiando nome. inbox = stanza segreta su cui il server avvisa "c'è una novità" (senza dire cosa).
alter table public.mm_profiles add column if not exists friend_no int;
alter table public.mm_profiles add column if not exists inbox     text not null default replace(gen_random_uuid()::text, '-', '');
alter table public.mm_profiles add column if not exists avatar_h  text generated always as (md5(avatar)) stored;   -- impronta: la foto si riscarica solo se cambia
create unique index if not exists mm_profiles_friend_no on public.mm_profiles(friend_no);

-- Un numero a caso di 4 cifre; quando cominciano a scarseggiare, di 5 e così via. Il lucchetto evita due iscritti con lo stesso numero.
create or replace function public.mm_new_no() returns int language plpgsql security definer set search_path = '' as $$
declare n int; k int := 0; lo int := 1000; hi int := 9999;
begin
  perform pg_advisory_xact_lock(7310421);
  loop
    n := lo + floor(random() * (hi - lo + 1))::int;
    exit when not exists (select 1 from public.mm_profiles where friend_no = n);
    k := k + 1;
    if k % 20 = 0 and hi < 99999999 then lo := hi + 1; hi := hi * 10 + 9; end if;
  end loop;
  return n;
end $$;
create or replace function public.mm_profile_no() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.friend_no is null then new.friend_no := public.mm_new_no(); end if;
  return new;
end $$;
revoke all on function public.mm_new_no()     from public, anon, authenticated;
revoke all on function public.mm_profile_no() from public, anon, authenticated;
drop trigger if exists mm_profile_no on public.mm_profiles;
create trigger mm_profile_no before insert on public.mm_profiles for each row execute function public.mm_profile_no();

-- chi è già iscritto riceve il suo adesso
insert into public.mm_profiles(id) select u.id from auth.users u where not exists (select 1 from public.mm_profiles p where p.id = u.id) on conflict do nothing;
do $$
declare r record;
begin
  for r in select id from public.mm_profiles where friend_no is null loop
    update public.mm_profiles set friend_no = public.mm_new_no() where id = r.id;
  end loop;
end $$;

-- Una riga per coppia. a = chi ha chiesto l'amicizia, b = chi l'ha ricevuta.
-- state: ask = in attesa, ok = amici, no = rifiutata (chi ha chiesto continua a vedere "in attesa" e non può più disturbare). hid = chi ha chiesto l'ha tolta dal suo elenco.
create table if not exists public.mm_friends (
  id          uuid primary key default gen_random_uuid(),
  a           uuid not null references auth.users(id) on delete cascade,
  b           uuid not null references auth.users(id) on delete cascade,
  state       text not null default 'ask' check (state in ('ask', 'ok', 'no')),
  hid         boolean not null default false,
  room        text not null unique default replace(gen_random_uuid()::text, '-', ''),   -- stanza dei due: chi è online, inviti a suonare, file da PC a PC
  read_a      bigint not null default 0,      -- ultimo messaggio letto da a e da b
  read_b      bigint not null default 0,
  last_id     bigint not null default 0,
  last        jsonb,                          -- riassunto dell'ultimo messaggio, per l'elenco
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (a <> b)
);
create unique index if not exists mm_friends_pair on public.mm_friends(least(a, b), greatest(a, b));
create index if not exists mm_friends_a on public.mm_friends(a);
create index if not exists mm_friends_b on public.mm_friends(b);

-- Messaggi: testo, scheda di un brano (mai la canzone) o "Automix by…". Tolta l'amicizia spariscono.
create table if not exists public.mm_friend_msgs (
  id          bigint generated always as identity primary key,
  pair        uuid not null references public.mm_friends(id) on delete cascade,
  by          uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('text', 'track', 'style')),
  body        jsonb not null,
  cid         text not null,                  -- lo stesso messaggio rimandato dopo un errore di rete non arriva due volte
  created_at  timestamptz not null default now(),
  unique (pair, by, cid)
);
create index if not exists mm_friend_msgs_chat on public.mm_friend_msgs(pair, id desc);
create index if not exists mm_friend_msgs_by on public.mm_friend_msgs(by);

alter table public.mm_friends     enable row level security;
alter table public.mm_friend_msgs enable row level security;
revoke all on public.mm_friends, public.mm_friend_msgs from public, anon, authenticated;

