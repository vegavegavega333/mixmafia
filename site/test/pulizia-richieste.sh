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
q -c 'alter default privileges in schema public grant all on tables to anon, authenticated' -c 'grant usage on schema public to anon, authenticated, service_role'   # come fa Supabase
q -f schema.sql >/dev/null
q -c 'grant all on all tables in schema public to service_role, anon, authenticated'
for _ in 1 2; do sed '/create extension/d' migrations/20261224_permessi.sql | q >/dev/null; done
for _ in 1 2; do sed '/create extension/d' pulizia-richieste.sql | q >/dev/null; done   # due volte: si può rieseguire
q -c "insert into auth.users select gen_random_uuid() from generate_series(1,30)" -c "insert into mm_profiles(id,dj_name) select id,'Vecchio' from auth.users limit 10"
q -c 'update mm_profiles set friend_no=null'   # come chi era iscritto prima dei numeri
for _ in 1 2; do sed '/create extension/d' migrations/20261227_amici.sql | q >/dev/null; done
NUM="$(q -c 'select md5(string_agg(friend_no::text,chr(44) order by id)) from mm_profiles')"
sed '/create extension/d' migrations/20261227_amici.sql | q >/dev/null; NUM2="$(q -c 'select md5(string_agg(friend_no::text,chr(44) order by id)) from mm_profiles')"
q <<'SQL'
insert into auth.users values('00000000-0000-0000-0000-000000000001');
insert into mm_req_sessions(code,user_id,dj_key_hash,expires_at,closed_at)
select c,'00000000-0000-0000-0000-000000000001',c,now()-e::interval,now()-k::interval from (values
 ('SCADUTA','40 days',null),('CHIUSA','28 days 20 hours','29 days 1 hour'),('LIMITE','28 days 23 hours',null),('IERI','1 day','1 day 3 hours'),('APERTA','-6 hours',null)) v(c,e,k);
insert into mm_requests(session_id,title,name,norm_key,client_hash) select id,'Brano','Anna','brano|','tel-'||code from mm_req_sessions;
insert into mm_req_votes select id,client_hash from mm_requests;
SQL
bad=0; ok() { if [ "$2" = "$3" ]; then echo "OK   $1"; else echo "FAIL $1: '$2' invece di '$3'"; bad=1; fi; }
ok "un lavoro programmato per tipo" "$(q -c 'select count(*) from cron.job')" 3
ok "amici: chi era già iscritto ha un numero suo, di 4 cifre" "$(q -c 'select count(distinct friend_no) from mm_profiles where friend_no between 1000 and 9999')" 30
ok "amici: rilanciando i numeri non cambiano" "$NUM2" "$NUM"
q -c "insert into mm_profiles(id,avatar) values('00000000-0000-0000-0000-000000000001','foto')"
ok "amici: chi si iscrive adesso lo riceve subito" "$(q -c "select friend_no between 1000 and 9999 and length(inbox)=32 and avatar_h=md5('foto') from mm_profiles where avatar='foto'")" t
q -c "insert into auth.users select ('00000000-0000-0000-0001-'||lpad(g::text,12,'0'))::uuid from generate_series(1,9100) g" -c "insert into mm_profiles(id) select id from auth.users u where not exists(select 1 from mm_profiles p where p.id=u.id)" >/dev/null
ok "amici: finiti quelli a 4 cifre si passa a 5" "$(q -c 'select count(*)=count(distinct friend_no) and max(friend_no) between 10000 and 99999 from mm_profiles')" t
q -c "insert into mm_friends(a,b) select '00000000-0000-0000-0001-000000000001','00000000-0000-0000-0001-000000000002'"
ok "amici: una coppia sola, da qualunque parte" "$(q -c "insert into mm_friends(a,b) values('00000000-0000-0000-0001-000000000002','00000000-0000-0000-0001-000000000001') on conflict do nothing returning 1")" ""
q -c "insert into mm_friend_msgs(pair,by,kind,body,cid) select f.id,f.a,'text','{}','c'||g from mm_friends f, generate_series(1,1005) g" -c "$(q -c "select command from cron.job where jobname='mm-pulizia-amici'")" >/dev/null
ok "amici: ogni chat tiene gli ultimi 1000 messaggi" "$(q -c "select count(*)||' '||min(id) from mm_friend_msgs")" "1000 6"
q -c "update mm_friend_msgs set created_at=now()-interval '31 days' where id<=105" -c "update mm_friend_msgs set created_at=now()-interval '29 days' where id=106" -c "update mm_friends set last=jsonb_build_object('text','ciao','at',now()-interval '31 days')" -c "select mm_friends_cleanup()" >/dev/null
ok "amici: dopo 30 giorni i messaggi si cancellano, prima no, e nemmeno il riassunto resta" "$(q -c "select count(*)||' '||min(id)||' '||(select count(*) from mm_friends where last is not null) from mm_friend_msgs")" "900 106 0"
q -c "update mm_friends set last=jsonb_build_object('text','ciao','at',now())" -c "select mm_friends_cleanup()" >/dev/null; ok "amici: il riassunto recente resta" "$(q -c "select last->>'text' from mm_friends")" ciao
ok "amici: il pubblico non può lanciare le funzioni" "$(q -c "select bool_or(has_function_privilege(r,f,'execute')) from unnest(array['anon','authenticated']) r, unnest(array['mm_new_no()','mm_friends_cleanup()']) f")" f
q -c "delete from auth.users where id='00000000-0000-0000-0001-000000000002'"; ok "amici: cancellato un account spariscono amicizia e chat" "$(q -c 'select (select count(*) from mm_friends)+(select count(*) from mm_friend_msgs)')" 0
q -c "delete from auth.users where id<>'00000000-0000-0000-0000-000000000001'"
ok "tabelle senza permessi per chi non è il server" "$(q -c "select count(*) from pg_tables t, unnest(array['anon','authenticated']) r where schemaname='public' and has_table_privilege(r,'public.'||tablename,'select,insert,update,delete,truncate')")" 0
ok "il server le usa ancora" "$(q -c "select bool_and(has_table_privilege('service_role','public.'||tablename,'select')) from pg_tables where schemaname='public'")" t
q -c 'create table prova_futura(id int)'
ok "anche le tabelle future nascono chiuse" "$(q -c "select has_table_privilege('anon','prova_futura','select') or has_table_privilege('authenticated','prova_futura','select')")" f
q -c 'drop table prova_futura' -c "insert into mm_device_codes(user_code,device_code_hash,expires_at) values('VECCHIO','a',now()-interval '2 days'),('ATTIVO','b',now()+interval '10 minutes')" \
  -c "insert into mm_redeem_attempts(user_id,created_at) values('00000000-0000-0000-0000-000000000001',now()-interval '2 days'),('00000000-0000-0000-0000-000000000001',now())"
q -c "$(q -c "select command from cron.job where jobname='mm-pulizia-codici'")" >/dev/null
ok "codici scaduti via, quelli attivi restano" "$(q -c "select string_agg(user_code,',') from mm_device_codes")" ATTIVO
ok "tentativi di oggi ancora contati" "$(q -c 'select count(*) from mm_redeem_attempts')" 1
ok "il pubblico non può lanciare la pulizia dei codici" "$(q -c "select has_function_privilege('anon','mm_codes_cleanup()','execute') or has_function_privilege('authenticated','mm_codes_cleanup()','execute')")" f
ok "il pubblico non può lanciarla" "$(q -c "select has_function_privilege('anon','mm_req_cleanup()','execute') or has_function_privilege('authenticated','mm_req_cleanup()','execute')")" f
ok "cancella le due serate vecchie" "$(q -c "$(q -c "select command from cron.job where jobname='mm-pulizia-richieste'")")" 2
ok "restano le altre" "$(q -c "select string_agg(code,',' order by code) from mm_req_sessions")" "APERTA,IERI,LIMITE"
ok "richieste e codici dei telefoni spariti con la serata" "$(q -c "select string_agg(client_hash,',' order by client_hash) from mm_requests")" "tel-APERTA,tel-IERI,tel-LIMITE"
ok "voti spariti con la serata" "$(q -c 'select count(*) from mm_req_votes')" 3
ok "account intatto" "$(q -c 'select count(*) from auth.users')" 1
ok "la seconda volta non cancella niente" "$(q -c 'select mm_req_cleanup()')" 0
exit $bad
