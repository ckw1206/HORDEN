-- SQL tests for 0002_leaderboards.sql, 0007_leaderboard_autojoin.sql and 0010_mode_boards.sql on plain Postgres with supabase-stub.sql.
-- Run with run.sh. Every check raises on failure; psql runs with ON_ERROR_STOP.
\set ON_ERROR_STOP 1

create or replace function pg_temp.eq(label text, got anyelement, want anyelement) returns void
language plpgsql as $$ begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test'),
  ('00000000-0000-0000-0000-00000000000e', 'e@example.test');

-- A syntactically valid-looking blob: gzip magic then filler. The worker, not SQL, judges the content.
create or replace function pg_temp.tape(n int) returns text language sql as $$
  select translate(encode(decode('1f8b08', 'hex') || sha256(('t' || n)::bytea) || repeat('ab', 40)::bytea, 'base64'), E'\n', '')
$$;
create or replace function pg_temp.claim(mode text, outcome text default 'victory', hash text default '0123456789abcdef') returns jsonb language sql as $$
  select jsonb_build_object('mode', mode, 'difficulty', 'Normal', 'outcome', outcome, 'creature_id', 'emberling',
    'content_version', 'm3-1', 'seed', '7', 'score', 100, 'run_time_s', 300.5, 'final_hash', hash, 'build', 'x', 'has_build', false)
$$;

-- ---- profile --------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select pg_temp.eq('anon-less join rejects bad name', (public.leaderboard_set_profile('<b>'))->>'reason', 'bad-name');
select pg_temp.eq('too short', (public.leaderboard_set_profile('x'))->>'reason', 'bad-name');
select pg_temp.eq('join', (public.leaderboard_set_profile('Alice'))->>'status', 'ok');
select pg_temp.eq('profile', (public.leaderboard_join())->>'display_name', 'Alice');
select pg_temp.eq('an existing profile is not created again', (public.leaderboard_join())->>'created', 'false');
select pg_temp.eq('rename is rate limited', (public.leaderboard_set_profile('Alice2'))->>'reason', 'rate-limited');
select pg_temp.eq('hide toggle keeps name', (public.leaderboard_set_profile('Alice', true))->>'status', 'ok');
select public.leaderboard_set_profile('Alice', false);
select pg_temp.eq('zh name', (select (public.leaderboard_set_profile('Alice'))->>'status'), 'ok');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.eq('name taken, any case', (public.leaderboard_set_profile('aLiCe'))->>'reason', 'name-taken');
select pg_temp.eq('join b', (public.leaderboard_set_profile('小明'))->>'status', 'ok');

-- ---- automatic join ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
select pg_temp.eq('first join creates the profile', (public.leaderboard_join())->>'created', 'true');
select pg_temp.eq('with a default name', (public.leaderboard_join())->>'display_name', 'Player 000000');
select pg_temp.eq('the first rename is not rate limited', (public.leaderboard_set_profile('Dora'))->>'status', 'ok');
select pg_temp.eq('the second one is', (public.leaderboard_set_profile('Dora2'))->>'reason', 'rate-limited');
reset role;
update public.leaderboard_players set display_name = 'Player 000000', name_key = 'player 000000'
  where user_id = '00000000-0000-0000-0000-00000000000d';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
select pg_temp.eq('a taken default name gets a longer one', (public.leaderboard_join())->>'display_name', 'Player 0000000');

-- ---- submit ---------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.eq('not joined', (public.run_submit(pg_temp.tape(1), pg_temp.claim('classic')))->>'reason', 'not-joined');
select public.leaderboard_set_profile('Carol');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.eq('bad base64', (public.run_submit('@@@', pg_temp.claim('classic')))->>'reason', 'bad-tape');
select pg_temp.eq('not gzip', (public.run_submit(translate(encode(repeat('zz', 50)::bytea, 'base64'), E'\n', ''), pg_temp.claim('classic')))->>'reason', 'bad-tape');
select pg_temp.eq('bad claim', (public.run_submit(pg_temp.tape(1), '{"mode":"classic"}'))->>'reason', 'bad-claim');
select pg_temp.eq('classic needs victory', (public.run_submit(pg_temp.tape(1), pg_temp.claim('classic', 'failure')))->>'reason', 'not-ranked');
select pg_temp.eq('challenge not ranked', (public.run_submit(pg_temp.tape(1), pg_temp.claim('survival') || '{"challenge_id":"c1"}'))->>'reason', 'not-ranked');
select pg_temp.eq('bad hash', (public.run_submit(pg_temp.tape(1), pg_temp.claim('survival', 'failure', 'XYZ')))->>'reason', 'bad-claim');
select pg_temp.eq('queued', (public.run_submit(pg_temp.tape(1), pg_temp.claim('survival', 'failure')))->>'status', 'queued');
select pg_temp.eq('duplicate', (public.run_submit(pg_temp.tape(1), pg_temp.claim('survival', 'failure')))->>'status', 'duplicate');
select pg_temp.eq('queued 2', (public.run_submit(pg_temp.tape(2), pg_temp.claim('survival', 'failure')))->>'status', 'queued');
select pg_temp.eq('queued 3', (public.run_submit(pg_temp.tape(3), pg_temp.claim('classic')))->>'status', 'queued');
select pg_temp.eq('3 pending max', (public.run_submit(pg_temp.tape(4), pg_temp.claim('survival', 'failure')))->>'reason', 'too-many-pending');

-- The owner can read status but never the tape.
select pg_temp.eq('own submissions visible', (select count(*) from public.run_submissions), 3::bigint);
do $$ begin
  begin perform tape from public.run_submissions; raise exception 'tape readable';
  exception when insufficient_privilege then null; end;
end $$;
-- Direct writes are refused.
do $$ begin
  begin insert into public.leaderboard_entries values (gen_random_uuid(),'survival','x','Normal','','m3-1',1,1,1,1,1,false,gen_random_uuid(),now());
    raise exception 'direct insert worked';
  exception when insufficient_privilege then null; end;
end $$;
-- The worker functions are not callable by players.
do $$ begin
  begin perform * from public.run_claim_next('me'); raise exception 'claim callable';
  exception when insufficient_privilege then null; end;
  begin perform public.run_complete(gen_random_uuid(), 'verified'); raise exception 'complete callable';
  exception when insufficient_privilege then null; end;
end $$;
-- B cannot see A's submissions.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.eq('isolation', (select count(*) from public.run_submissions), 0::bigint);

-- ---- worker ---------------------------------------------------------------------------------
reset role;
set role service_role;
create temp table jobs as select * from public.run_claim_next('w1');
select pg_temp.eq('claimed one', (select count(*) from jobs), 1::bigint);
select pg_temp.eq('b64 has no newline', (select position(E'\n' in tape_b64) from jobs), 0);
select pg_temp.eq('second claim gets another', (select count(*) from public.run_claim_next('w2')), 1::bigint);
select pg_temp.eq('third', (select count(*) from public.run_claim_next('w3')), 1::bigint);
select pg_temp.eq('queue empty', (select count(*) from public.run_claim_next('w4')), 0::bigint);

-- Verdicts. Survival score 100 for A.
create temp table ids as select id, claim->>'mode' as mode, tape_bytes from public.run_submissions order by created_at;
select pg_temp.eq('verify survival', (public.run_complete((select id from public.run_submissions where claim->>'mode'='survival' order by created_at limit 1),
  'verified', null, '{"mode":"survival","creature_id":"emberling","difficulty":"Normal","map_id":"","content_version":"m3-1","outcome":"failure","run_time_s":400,"score":900,"total_kills":50,"player_level":9}'))->>'status', 'verified');
select pg_temp.eq('tape cleared', (select count(*) from public.run_submissions where tape is not null and status <> 'running'), 0::bigint);
-- A worse later run does not replace the best.
select pg_temp.eq('worse run', (public.run_complete((select id from public.run_submissions where claim->>'mode'='survival' and status='running' order by created_at limit 1),
  'verified', null, '{"mode":"survival","creature_id":"emberling","difficulty":"Normal","map_id":"","content_version":"m3-1","outcome":"failure","run_time_s":100,"score":300,"total_kills":5,"player_level":3}'))->>'improved', 'false');
select pg_temp.eq('classic verified', (public.run_complete((select id from public.run_submissions where claim->>'mode'='classic' limit 1),
  'verified', null, '{"mode":"classic","creature_id":"emberling","difficulty":"Normal","map_id":"","content_version":"m3-1","outcome":"victory","run_time_s":812.5,"score":0,"total_kills":900,"player_level":20}'))->>'status', 'verified');
select pg_temp.eq('not running', (public.run_complete(gen_random_uuid(), 'verified'))->>'status', 'not-running');
select pg_temp.eq('entries', (select count(*) from public.leaderboard_entries), 2::bigint);
select pg_temp.eq('best kept', (select value from public.leaderboard_entries where mode='survival'), 900::double precision);

-- B posts a better survival score and a faster classic time; C a worse one; a hidden player is excluded.
reset role;
insert into public.leaderboard_entries (user_id, mode, creature_id, difficulty, map_id, content_version, value, run_time_s, score, total_kills, player_level, submission_id)
values ('00000000-0000-0000-0000-00000000000b','survival','emberling','Normal','','m3-1',1500,500,1500,80,12,gen_random_uuid()),
       ('00000000-0000-0000-0000-00000000000b','classic','emberling','Normal','','m3-1',700,700,0,800,20,gen_random_uuid()),
       ('00000000-0000-0000-0000-00000000000c','survival','emberling','Normal','','m3-1',50,60,50,5,2,gen_random_uuid());

set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.eq('anon reads survival board order', (select string_agg(display_name || ':' || rank, ',' order by rank) from public.leaderboard_top('survival','emberling','Normal','m3-1')), '小明:1,Alice:2,Carol:3');
select pg_temp.eq('classic: lower time first', (select string_agg(display_name, ',' order by rank) from public.leaderboard_top('classic','emberling','Normal','m3-1')), '小明,Alice');
select pg_temp.eq('other content version is empty', (select count(*) from public.leaderboard_top('survival','emberling','Normal','m4')), 0::bigint);
select pg_temp.eq('limit clamps', (select count(*) from public.leaderboard_top('survival','emberling','Normal','m3-1', '', 1, 0)), 1::bigint);
select pg_temp.eq('no is_me for anon', (select bool_or(is_me) from public.leaderboard_top('survival','emberling','Normal','m3-1')), false);
do $$ begin
  begin perform * from public.leaderboard_entries; raise exception 'anon reads entries';
  exception when insufficient_privilege then null; end;
end $$;

reset role; set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.eq('my rank', (select rank from public.leaderboard_my_rank('survival','emberling','Normal','m3-1')), 3::bigint);
select pg_temp.eq('is_me flag', (select display_name from public.leaderboard_top('survival','emberling','Normal','m3-1') where is_me), 'Carol');
select public.leaderboard_set_profile('Carol', true);
select pg_temp.eq('hidden player leaves the board', (select count(*) from public.leaderboard_top('survival','emberling','Normal','m3-1')), 2::bigint);
select public.leaderboard_set_profile('Carol', false);

-- ---- abuse ----------------------------------------------------------------------------------
reset role;
update public.leaderboard_players set banned = true where display_name = 'Carol';
select pg_temp.eq('banned leaves the board', (select count(*) from public.leaderboard_top('survival','emberling','Normal','m3-1')), 2::bigint);
set role authenticated;
select pg_temp.eq('banned cannot submit', (public.run_submit(pg_temp.tape(9), pg_temp.claim('survival', 'failure')))->>'reason', 'banned');

-- Five cheating-shaped rejections in a day block the user.
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
insert into public.run_submissions (user_id, status, reason, tape_sha256, tape_bytes, claim)
  select '00000000-0000-0000-0000-00000000000b', 'rejected', 'hash-mismatch', 'h' || g, 10, '{}' from generate_series(1, 5) g;
set role authenticated;
select pg_temp.eq('blocked after strikes', (public.run_submit(pg_temp.tape(10), pg_temp.claim('survival', 'failure')))->>'reason', 'blocked');

-- Hourly limit (an honest-looking user, 20 verified an hour ago... within the hour).
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
delete from public.run_submissions where user_id = '00000000-0000-0000-0000-00000000000a';
insert into public.run_submissions (user_id, status, tape_sha256, tape_bytes, claim)
  select '00000000-0000-0000-0000-00000000000a', 'verified', 'v' || g, 10, '{}' from generate_series(1, 20) g;
set role authenticated;
select pg_temp.eq('hourly limit', (public.run_submit(pg_temp.tape(11), pg_temp.claim('survival', 'failure')))->>'reason', 'rate-limited');

-- ---- worker lease ---------------------------------------------------------------------------
reset role; set role service_role;
reset role;
delete from public.run_submissions;
insert into public.run_submissions (id, user_id, status, tape, tape_sha256, tape_bytes, claim, attempts, locked_until)
values ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-00000000000a','running', decode('1f8b08','hex'),'s1',3,'{}', 1, now() - interval '1 minute'),
       ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-00000000000a','running', decode('1f8b08','hex'),'s2',3,'{}', 3, now() - interval '1 minute');
set role service_role;
select pg_temp.eq('expired lease is re-claimed', (select id from public.run_claim_next('w9')), '11111111-1111-1111-1111-111111111111'::uuid);
select pg_temp.eq('attempts counted', (select attempts from public.run_submissions where id = '11111111-1111-1111-1111-111111111111'), 2::smallint);
select pg_temp.eq('exhausted job is an error', (select status from public.run_submissions where id = '22222222-2222-2222-2222-222222222222'), 'error');

-- ---- mode and team boards (0010) -------------------------------------------------------------
reset role;
delete from public.run_submissions;
update public.leaderboard_players set banned = false;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
select pg_temp.eq('defense is a ranked mode', (public.run_submit(pg_temp.tape(20), pg_temp.claim('defense', 'failure')))->>'status', 'queued');
select pg_temp.eq('team size 1 to 4', (public.run_submit(pg_temp.tape(21), pg_temp.claim('survival', 'failure') || '{"team_size":5}'))->>'reason', 'bad-claim');
select pg_temp.eq('team size 2 accepted', (public.run_submit(pg_temp.tape(22), pg_temp.claim('survival', 'failure') || '{"team_size":2}'))->>'status', 'queued');

reset role;
delete from public.run_submissions;
insert into public.run_submissions (id, user_id, status, tape_sha256, tape_bytes, claim) values
  ('33333333-3333-3333-3333-333333333331','00000000-0000-0000-0000-00000000000d','running','d1',10,'{}'),
  ('33333333-3333-3333-3333-333333333332','00000000-0000-0000-0000-00000000000e','running','e1',10,'{}'),
  ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-00000000000b','running','b1',10,'{}'),
  ('33333333-3333-3333-3333-333333333334','00000000-0000-0000-0000-00000000000b','running','b2',10,'{}'),
  ('33333333-3333-3333-3333-333333333335','00000000-0000-0000-0000-00000000000d','running','d2',10,'{}');
set role service_role;
create or replace function pg_temp.res(mode text, score int, team int, hash text) returns jsonb language sql as $$
  select jsonb_build_object('mode', mode, 'creature_id', 'emberling', 'difficulty', 'Normal', 'map_id', '',
    'content_version', 'm3-1', 'outcome', 'failure', 'run_time_s', 400, 'score', score, 'total_kills', 50,
    'player_level', 9, 'team_size', team, 'final_hash', hash, 'seed', '7')
$$;
-- D and E played one two-player run; B played another two-player run and a defense run alone.
select pg_temp.eq('team run, d', (public.run_complete('33333333-3333-3333-3333-333333333331', 'verified', null, pg_temp.res('survival', 2000, 2, 'aaaaaaaaaaaaaaaa')))->>'status', 'verified');
select pg_temp.eq('team run, e', (public.run_complete('33333333-3333-3333-3333-333333333332', 'verified', null, pg_temp.res('survival', 2000, 2, 'aaaaaaaaaaaaaaaa')))->>'status', 'verified');
select pg_temp.eq('team run, b', (public.run_complete('33333333-3333-3333-3333-333333333333', 'verified', null, pg_temp.res('survival', 2500, 2, 'bbbbbbbbbbbbbbbb')))->>'status', 'verified');
select pg_temp.eq('defense run, b', (public.run_complete('33333333-3333-3333-3333-333333333334', 'verified', null, pg_temp.res('defense', 700, 1, 'cccccccccccccccc')))->>'status', 'verified');
select pg_temp.eq('a team size of 5 is not ranked', (public.run_complete('33333333-3333-3333-3333-333333333335', 'verified', null, pg_temp.res('defense', 900, 5, 'dddddddddddddddd')))->>'status', 'rejected');

reset role; set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.eq('a team board has one row per run', (select string_agg(display_name || ':' || rank, ',' order by rank) from public.leaderboard_top('survival','emberling','Normal','m3-1', '', 50, 0, 2)), '小明:1,Player 000000 · Player 0000000:2');
select pg_temp.eq('the solo board is unchanged', (select string_agg(display_name, ',' order by rank) from public.leaderboard_top('survival','emberling','Normal','m3-1')), '小明,Alice,Carol');
select pg_temp.eq('defense board', (select string_agg(display_name || ':' || value, ',' order by rank) from public.leaderboard_top('defense','emberling','Normal','m3-1')), '小明:700');
select pg_temp.eq('team size is clamped', (select count(*) from public.leaderboard_top('survival','emberling','Normal','m3-1', '', 50, 0, 9)), 0::bigint);
do $$ begin
  begin perform * from public.leaderboard_board('survival','emberling','Normal','m3-1','',2); raise exception 'board callable';
  exception when insufficient_privilege then null; end;
end $$;
reset role; set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
select pg_temp.eq('my team rank', (select rank from public.leaderboard_my_rank('survival','emberling','Normal','m3-1', '', 2)), 2::bigint);
select pg_temp.eq('is_me on a team row', (select rank from public.leaderboard_top('survival','emberling','Normal','m3-1', '', 50, 0, 2) where is_me), 2::bigint);
select pg_temp.eq('no solo rank', (select count(*) from public.leaderboard_my_rank('survival','emberling','Normal','m3-1')), 0::bigint);
reset role;

-- ---- delete ---------------------------------------------------------------------------------
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.eq('account delete cascades', (select count(*) from public.leaderboard_players where user_id = '00000000-0000-0000-0000-00000000000a'), 0::bigint);
select pg_temp.eq('...and entries', (select count(*) from public.leaderboard_entries where user_id = '00000000-0000-0000-0000-00000000000a'), 0::bigint);

