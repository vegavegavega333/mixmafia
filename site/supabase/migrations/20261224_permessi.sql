-- Secondo livello di protezione del database. Si può rieseguire senza danni e non cambia i dati di nessuno.
-- Oggi le tabelle sono chiuse dalla RLS: qui si tolgono anche i permessi, così una policy sbagliata un domani non apre niente.
-- Il server usa il service role e non se ne accorge. Per tornare indietro: grant all on all tables in schema public to anon, authenticated;
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
-- anche le tabelle che si creeranno in futuro nascono chiuse (alle funzioni nuove va sempre tolto l'execute a public, come qui sotto)
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- Pulizia quotidiana: codici di collegamento scaduti e tentativi vecchi (dopo 15 minuti non contano più).
create extension if not exists pg_cron;
create or replace function public.mm_codes_cleanup() returns void language sql security definer set search_path = '' as $$
  delete from public.mm_device_codes    where expires_at < now() - interval '1 day';
  delete from public.mm_redeem_attempts where created_at < now() - interval '1 day';
$$;
revoke all on function public.mm_codes_cleanup() from public, anon, authenticated;
select cron.schedule('mm-pulizia-codici', '25 4 * * *', 'select public.mm_codes_cleanup()');  -- 04:25 UTC
