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
