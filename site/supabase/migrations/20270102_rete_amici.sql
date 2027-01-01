-- La rete degli amici (sezione Amici). Si può rieseguire senza danni.
-- tie = quanto vi siete sentiti, solo conteggi: msg, track, soul (messaggi, brani, Soul e switch mandati), play e min (back to back e minuti).
-- I messaggi si cancellano dopo 30 giorni, questi numeri restano finché siete amici.
alter table public.mm_friends add column if not exists tie jsonb not null default '{}';
update public.mm_friends f set tie = x.t from (
  select pair, jsonb_build_object('msg', count(*) filter (where kind = 'text'), 'track', count(*) filter (where kind = 'track'), 'soul', count(*) filter (where kind = 'style')) as t
  from public.mm_friend_msgs group by pair
) x where x.pair = f.id and f.tie = '{}'::jsonb;

-- dj = che DJ sei, in somme e medie (generi, serate, BPM…), mai titoli. C'è solo se hai scelto di mostrarlo agli amici; spento, si cancella.
alter table public.mm_profiles add column if not exists dj    jsonb;
alter table public.mm_profiles add column if not exists dj_at timestamptz;
