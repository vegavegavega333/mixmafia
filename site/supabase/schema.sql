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

alter table public.mm_req_sessions enable row level security;
alter table public.mm_requests     enable row level security;
alter table public.mm_req_votes    enable row level security;
