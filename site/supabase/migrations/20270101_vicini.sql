-- DJ sulla stessa Wi-Fi (sezione Amici). Si può rieseguire senza danni.
-- Chi è in giro adesso: una riga a testa, rifatta ogni pochi minuti finché MixMafia è aperta. Di dove sei connesso resta solo un'impronta
-- (net = HMAC dell'indirizzo con la chiave del server): dice "stessa rete di", non quale. Come le altre tabelle: legge e scrive solo il server.
create table if not exists public.mm_near (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  net      text not null,
  seen     timestamptz not null default now()
);
create index if not exists mm_near_net on public.mm_near(net, seen desc);
alter table public.mm_near enable row level security;
revoke all on public.mm_near from public, anon, authenticated;

-- le poche parole che chi non è ancora amico può mandare insieme alla richiesta. Accettata, diventano il primo messaggio della chat
alter table public.mm_friends add column if not exists note text;

-- chi ha chiuso senza salutare sparisce
create extension if not exists pg_cron;
select cron.schedule('mm-pulizia-vicini', '*/15 * * * *', $$delete from public.mm_near where seen < now() - interval '15 minutes'$$);
