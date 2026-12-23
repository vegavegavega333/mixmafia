-- Rinforzo del database: tabelle e colonne già usate dalla funzione "api" ma assenti da schema.sql, indici, limiti e RLS.
-- Si può rieseguire senza danni e non cambia i dati. Va eseguita prima di pubblicare le funzioni.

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
