#!/usr/bin/env bash
# Prova la cancellazione delle richieste QR su un PostgreSQL temporaneo, con schema.sql vero e pg_cron finto. Non tocca Supabase.
# uso: bash site/test/pulizia-richieste.sh   (serve PostgreSQL installato)
set -euo pipefail
cd "$(dirname "$0")/../supabase"
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true); [ -n "$BIN" ] || BIN=$(dirname "$(command -v initdb)")
D=$(mktemp -d); RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$D"; RUN=(runuser -u postgres --); }
trap '"${RUN[@]}" "$BIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
"${RUN[@]}" "$BIN/initdb" -D "$D/db" -U postgres -A trust >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$D/db" -o "-c listen_addresses='' -k $D" -l "$D/log" -w start >/dev/null
q() { psql -h "$D" -U postgres -qAt -v ON_ERROR_STOP=1 "$@"; }
q <<'SQL'
create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key);
create schema cron; create table cron.job(jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns int language sql as $$ insert into cron.job values(n,s,c) on conflict(jobname) do update set schedule=s,command=c; select 1 $$;
SQL
q -f schema.sql >/dev/null
for _ in 1 2; do sed '/create extension/d' pulizia-richieste.sql | q >/dev/null; done   # due volte: si può rieseguire
q <<'SQL'
insert into auth.users values('00000000-0000-0000-0000-000000000001');
insert into mm_req_sessions(code,user_id,dj_key_hash,expires_at,closed_at)
select c,'00000000-0000-0000-0000-000000000001',c,now()-e::interval,now()-k::interval from (values
 ('SCADUTA','40 days',null),('CHIUSA','28 days 20 hours','29 days 1 hour'),('LIMITE','28 days 23 hours',null),('IERI','1 day','1 day 3 hours'),('APERTA','-6 hours',null)) v(c,e,k);
insert into mm_requests(session_id,title,name,norm_key,client_hash) select id,'Brano','Anna','brano|','tel-'||code from mm_req_sessions;
insert into mm_req_votes select id,client_hash from mm_requests;
SQL
bad=0; ok() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "FAIL $1: '$2' invece di '$3'"; bad=1; fi; }
ok "un solo lavoro programmato" "$(q -c 'select count(*) from cron.job')" 1
ok "il pubblico non può lanciarla" "$(q -c "select has_function_privilege('anon','mm_req_cleanup()','execute') or has_function_privilege('authenticated','mm_req_cleanup()','execute')")" f
ok "cancella le due serate vecchie" "$(q -c "$(q -c 'select command from cron.job')")" 2
ok "restano le altre" "$(q -c "select string_agg(code,',' order by code) from mm_req_sessions")" "APERTA,IERI,LIMITE"
ok "richieste e codici dei telefoni spariti con la serata" "$(q -c "select string_agg(client_hash,',' order by client_hash) from mm_requests")" "tel-APERTA,tel-IERI,tel-LIMITE"
ok "voti spariti con la serata" "$(q -c 'select count(*) from mm_req_votes')" 3
ok "account intatto" "$(q -c 'select count(*) from auth.users')" 1
ok "la seconda volta non cancella niente" "$(q -c 'select mm_req_cleanup()')" 0
exit $bad
