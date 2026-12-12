-- SQL tests for 0003_lobbies.sql on plain Postgres with supabase-stub.sql. Run with run.sh.
\set ON_ERROR_STOP 1
create or replace function pg_temp.eq(label text, got anyelement, want anyelement) returns void
language plpgsql as $$ begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
end $$;
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'h@example.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'g1@example.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'g2@example.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'g3@example.test'),
  ('00000000-0000-0000-0000-0000000000e1', 'out@example.test');

-- host creates
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
set role authenticated;
create temp table t as select public.lobby_create('Host', 'emberling', 'survival', 'Normal', 'cv1', 3) as r;
grant all on t to public;
select pg_temp.eq('create ok', (select r->>'status' from t), 'ok');
select pg_temp.eq('code shape', (select (r#>>'{snapshot,lobby,code}') ~ '^[A-HJ-NP-Z2-9]{6}$' from t), true);
select pg_temp.eq('host in slot 0', (select r#>>'{snapshot,members,0,slot}' from t), '0');
select pg_temp.eq('bad name', public.lobby_create('<b>', '', 'survival', 'Normal', 'cv1', 3)->>'reason', 'bad-name');
select pg_temp.eq('bad setup', public.lobby_create('H', '', 'survival', 'Normal', 'cv1', 9)->>'reason', 'bad-setup');
-- creating again closes the first lobby (one live lobby per player)
create temp table t2 as select public.lobby_create('Host', 'emberling', 'survival', 'Normal', 'cv1', 3) as r;
grant all on t2 to public;
reset role;
select pg_temp.eq('old closed', (select status from public.lobbies where code = (select r#>>'{snapshot,lobby,code}' from t)), 'closed');
select pg_temp.eq('one live lobby', (select count(*) from public.lobbies where status = 'open')::int, 1);
set role authenticated;
select pg_temp.eq('rate limit after 5', (select count(*) from (select public.lobby_create('Host', '', 'survival', 'Normal', 'cv1', 3) r from generate_series(1, 4)) x where r->>'reason' = 'rate-limited')::int, 1);
-- the last create above may have rate limited, so re-read the open lobby
reset role;
create temp table open_l as select id, code from public.lobbies where status = 'open' and host_id = '00000000-0000-0000-0000-0000000000a1';
grant all on open_l to public;
select pg_temp.eq('exactly one open', (select count(*) from open_l)::int, 1);

-- guests join
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
set role authenticated;
select pg_temp.eq('not found', public.lobby_join('ZZZZZZ', 'G1', '', 'cv1')->>'reason', 'not-found');
select pg_temp.eq('version mismatch', public.lobby_join((select code from open_l), 'G1', '', 'cv0')->>'reason', 'version-mismatch');
select pg_temp.eq('join ok', public.lobby_join(lower((select code from open_l)), 'G1', 'archer', 'cv1')->>'status', 'ok');
select pg_temp.eq('rejoin is idempotent', public.lobby_join((select code from open_l), 'G1', 'archer', 'cv1')->>'status', 'ok');
select pg_temp.eq('member reads lobby', (select count(*) from public.lobbies)::int, 1);
select pg_temp.eq('member reads both members', (select count(*) from public.lobby_members)::int, 2);
select pg_temp.eq('no direct insert', (select has_table_privilege('authenticated', 'public.lobby_members', 'insert')), false);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select pg_temp.eq('g2 joins slot 2', public.lobby_join((select code from open_l), 'G2', '', 'cv1')#>>'{snapshot,members,2,slot}', '2');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.eq('full', public.lobby_join((select code from open_l), 'G3', '', 'cv1')->>'reason', 'full');

-- outsider sees nothing
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pg_temp.eq('outsider sees no lobby', (select count(*) from public.lobbies)::int, 0);
select pg_temp.eq('outsider sees no members', (select count(*) from public.lobby_members)::int, 0);
select pg_temp.eq('outsider get is null', public.lobby_get((select id from open_l)) is null, true);
select pg_temp.eq('outsider cannot ready', public.lobby_set_ready((select id from open_l), true, null)->>'reason', 'not-member');
select pg_temp.eq('outsider cannot start', public.lobby_start((select id from open_l))->>'reason', 'not-host');

-- ready + start
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
select pg_temp.eq('guest cannot start', public.lobby_start((select id from open_l))->>'reason', 'not-host');
select pg_temp.eq('guest ready', public.lobby_set_ready((select id from open_l), true, 'mage')->>'status', 'ok');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select pg_temp.eq('not everyone ready', public.lobby_start((select id from open_l))->>'reason', 'not-ready');
select public.lobby_set_ready((select id from open_l), true, null);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select public.lobby_set_ready((select id from open_l), true, null);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select pg_temp.eq('start ok', public.lobby_start((select id from open_l))->>'status', 'ok');
select pg_temp.eq('started', (select status from public.lobbies where id = (select id from open_l)), 'started');
select pg_temp.eq('session row', (select count(*) from public.coop_sessions)::int, 1);
select pg_temp.eq('cannot start twice', public.lobby_start((select id from open_l))->>'reason', 'not-open');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select pg_temp.eq('late join refused', public.lobby_join((select code from open_l), 'G3', '', 'cv1')->>'reason', 'started');

-- host leaving closes the lobby
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select pg_temp.eq('leave ok', public.lobby_leave()->>'status', 'ok');
reset role;
select pg_temp.eq('closed on host leave', (select status from public.lobbies where id = (select id from open_l)), 'closed');

-- cleanup removes stale
update public.lobbies set created_at = now() - interval '2 days', started_at = null;
select public.lobby_cleanup();
select pg_temp.eq('cleaned', (select count(*) from public.lobbies)::int, 0);
