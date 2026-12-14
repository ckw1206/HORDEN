-- SQL tests for 0004_friends.sql on plain Postgres with supabase-stub.sql. Run with run.sh.
\set ON_ERROR_STOP 1
create or replace function pg_temp.eq(label text, got anyelement, want anyelement) returns void
language plpgsql as $$ begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
end $$;
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a2', 'a@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'b@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'c@example.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'noprofile@example.test');
insert into public.leaderboard_players (user_id, display_name, name_key) values
  ('00000000-0000-0000-0000-0000000000a2', 'Alice', 'alice'),
  ('00000000-0000-0000-0000-0000000000b2', 'Bob', 'bob'),
  ('00000000-0000-0000-0000-0000000000c2', 'Cara', 'cara');

-- profiles
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
set role authenticated;
select pg_temp.eq('no handle, no profile', public.social_ensure_profile()->>'reason', 'no-profile');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
create temp table pa as select public.social_ensure_profile() as r;
grant all on pa to public;
select pg_temp.eq('alice profile', (select r->>'handle' from pa), 'Alice');
select pg_temp.eq('code shape', (select (r->>'friend_code') ~ '^[A-HJ-NP-Z2-9]{8}$' from pa), true);
select pg_temp.eq('ensure is idempotent', public.social_ensure_profile()->>'friend_code', (select r->>'friend_code' from pa));
select pg_temp.eq('no direct profile read', (select has_table_privilege('authenticated', 'public.social_profiles', 'select')), false);
select pg_temp.eq('first code change is free', public.social_regenerate_code()->>'status', 'ok');
select pg_temp.eq('new code differs', public.social_ensure_profile()->>'friend_code' <> (select r->>'friend_code' from pa), true);
update pa set r = public.social_ensure_profile();
select pg_temp.eq('second change too soon', public.social_regenerate_code()->>'reason', 'rate-limited');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
create temp table pb as select public.social_ensure_profile() as r;
grant all on pb to public;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
create temp table pc as select public.social_ensure_profile() as r;
grant all on pc to public;

-- requests
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
select pg_temp.eq('unknown', public.friend_request('Nobody')->>'reason', 'not-found');
select pg_temp.eq('self', public.friend_request('alice')->>'reason', 'self');
select pg_temp.eq('by handle, any case', public.friend_request('bOb')->>'result', 'pending');
select pg_temp.eq('repeat is pending', public.friend_request('Bob')->>'result', 'pending');
select pg_temp.eq('one row', (select count(*) from public.friendships)::int, 1);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('bob sees incoming', public.friend_list()#>>'{incoming,0,handle}', 'Alice');
select pg_temp.eq('requester cannot accept own', public.friend_respond('00000000-0000-0000-0000-0000000000b2', true)->>'reason', 'not-found');
select pg_temp.eq('accept', public.friend_respond('00000000-0000-0000-0000-0000000000a2', true)->>'status', 'ok');
select pg_temp.eq('already friends', public.friend_request('Alice')->>'reason', 'already-friends');
select pg_temp.eq('friend listed', public.friend_list()#>>'{friends,0,handle}', 'Alice');
select pg_temp.eq('offline before heartbeat', (public.friend_list()#>>'{friends,0,online}')::boolean, false);

-- presence
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
select pg_temp.eq('bad status', public.social_heartbeat('afk')->>'reason', 'bad-status');
select pg_temp.eq('heartbeat', public.social_heartbeat('in-lobby')->>'status', 'ok');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('online seen', (public.friend_list()#>>'{friends,0,online}')::boolean, true);
select pg_temp.eq('status seen', public.friend_list()#>>'{friends,0,status}', 'in-lobby');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
select public.social_go_offline();
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('offline hides status', public.friend_list()#>>'{friends,0,status}' is null, true);

-- crossed request, by code
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
select pg_temp.eq('c asks alice by code', public.friend_request((select r->>'friend_code' from pa))->>'result', 'pending');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
select pg_temp.eq('alice has 1 incoming', jsonb_array_length(public.friend_list()->'incoming'), 1);
select pg_temp.eq('crossed accepts', public.friend_request(lower(substr((select r->>'friend_code' from pc), 1, 4) || '-' || substr((select r->>'friend_code' from pc), 5)))->>'result', 'accepted');
select pg_temp.eq('alice has 2 friends', jsonb_array_length(public.friend_list()->'friends'), 2);

-- RLS: a third user sees no friendship rows
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
select pg_temp.eq('outsider sees no rows', (select count(*) from public.friendships)::int, 0);
select pg_temp.eq('no direct write', (select has_table_privilege('authenticated', 'public.friendships', 'insert')), false);

-- decline deletes
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('remove bob-alice', public.friend_remove('00000000-0000-0000-0000-0000000000a2')->>'status', 'ok');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
select public.friend_request('Bob');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('decline', public.friend_respond('00000000-0000-0000-0000-0000000000a2', false)->>'status', 'ok');
select pg_temp.eq('gone after decline', (select count(*) from public.friendships where user_lo = '00000000-0000-0000-0000-0000000000a2' and user_hi = '00000000-0000-0000-0000-0000000000b2')::int, 0);

-- blocks: no existence leak, removes friendship, hides from lists
select pg_temp.eq('block', public.social_block('00000000-0000-0000-0000-0000000000c2')->>'status', 'ok');
select pg_temp.eq('block self', public.social_block('00000000-0000-0000-0000-0000000000b2')->>'reason', 'self');
select pg_temp.eq('block list', public.social_block_list()#>>'{0,handle}', 'Cara');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
select pg_temp.eq('blocked c cannot ask b (looks not-found)', public.friend_request('Bob')->>'reason', 'not-found');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('b cannot ask blocked c', public.friend_request('Cara')->>'reason', 'not-found');
select pg_temp.eq('unblock', public.social_unblock('00000000-0000-0000-0000-0000000000c2')->>'status', 'ok');
select pg_temp.eq('block list empty', jsonb_array_length(public.social_block_list()), 0);

-- closed requests look like not-found
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
select public.social_set_requests_open(false);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('closed looks not-found', public.friend_request('Cara')->>'reason', 'not-found');

-- rate limit: 20 an hour
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq('rate limit hits', (select count(*) from (select public.friend_request('Nobody' || g) r from generate_series(1, 25) g) x where r->>'reason' = 'rate-limited')::int > 0, true);

-- leaving the boards drops the social profile and hides friendships
reset role;
select public.social_cleanup();
delete from public.leaderboard_players where user_id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.eq('profile cascades', (select count(*) from public.social_profiles where user_id = '00000000-0000-0000-0000-0000000000c2')::int, 0);
