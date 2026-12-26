-- Sezione Amici: numero accanto al nome (Vega#4821), amicizie, chat. Si può rieseguire senza danni.
-- Come le altre tabelle: RLS attiva senza policy, legge e scrive solo il server (funzione "friends").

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

-- Pulizia quotidiana: i messaggi restano 30 giorni, e ogni chat ne tiene al massimo 1000. Se ne va anche il riassunto nell'elenco.
create extension if not exists pg_cron;
create or replace function public.mm_friends_cleanup() returns void language sql security definer set search_path = '' as $$
  delete from public.mm_friend_msgs m using (
    select id, row_number() over (partition by pair order by id desc) as n from public.mm_friend_msgs
  ) x where x.id = m.id and (x.n > 1000 or m.created_at < now() - interval '30 days');
  update public.mm_friends set last = null where (last->>'at')::timestamptz < now() - interval '30 days';
$$;
revoke all on function public.mm_friends_cleanup() from public, anon, authenticated;
select cron.schedule('mm-pulizia-amici', '35 4 * * *', 'select public.mm_friends_cleanup()');  -- 04:35 UTC
