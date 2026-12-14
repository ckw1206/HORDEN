-- SQL tests for 0005_lobby_invites.sql (needs 0003 and 0004). Run with run.sh.
\set ON_ERROR_STOP 1
create or replace function pg_temp.eq(label text, got anyelement, want anyelement) returns void
language plpgsql as $$ begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
end $$;
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a3', 'h@example.test'),
  ('00000000-0000-0000-0000-0000000000b3', 'f@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'stranger@example.test'),
  ('00000000-0000-0000-0000-0000000000d3', 'g2@example.test');
insert into public.leaderboard_players (user_id, display_name, name_key) values
  ('00000000-0000-0000-0000-0000000000a3', 'Hosty', 'hosty'),
  ('00000000-0000-0000-0000-0000000000b3', 'Friendo', 'friendo'),
  ('00000000-0000-0000-0000-0000000000c3', 'Stranger', 'stranger'),
  ('00000000-0000-0000-0000-0000000000d3', 'Third', 'third');
insert into public.social_profiles (user_id, friend_code) values
  ('00000000-0000-0000-0000-0000000000a3', 'AAAAAAA2'),
  ('00000000-0000-0000-0000-0000000000b3', 'BBBBBBB2'),
  ('00000000-0000-0000-0000-0000000000c3', 'CCCCCCC2'),
  ('00000000-0000-0000-0000-0000000000d3', 'DDDDDDD2');
insert into public.friendships (user_lo, user_hi, requested_by, state) values
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000a3', 'accepted'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000a3', 'accepted');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', false);
set role authenticated;
create temp table lb as select public.lobby_create('Hosty', 'emberling', 'survival', 'Normal', 'cv1', 2) as r;
grant all on lb to public;
create temp table lid as select (r#>>'{snapshot,lobby,id}')::uuid as id, r#>>'{snapshot,lobby,code}' as code from lb;
grant all on lid to public;

select pg_temp.eq('friend offline', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000b3')->>'reason', 'offline');
select public.social_heartbeat('online');
reset role;
update public.social_profiles set last_seen = now();
set role authenticated;
select pg_temp.eq('stranger refused', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000c3')->>'reason', 'not-friends');
select pg_temp.eq('invite ok', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000b3')->>'status', 'ok');
select pg_temp.eq('reinvite ok', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000b3')->>'status', 'ok');
select pg_temp.eq('one pending', (select count(*) from public.lobby_invites where state = 'pending')::int, 1);

-- an outsider cannot invite into a lobby they are not in
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', false);
select pg_temp.eq('non-member refused', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000b3')->>'reason', 'not-member');
select pg_temp.eq('stranger sees no invites', (select count(*) from public.lobby_invites)::int, 0);

-- the friend sees it and accepts
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
select pg_temp.eq('incoming one', jsonb_array_length(public.lobby_invites_incoming()), 1);
select pg_temp.eq('incoming handle', public.lobby_invites_incoming()#>>'{0,from_handle}', 'Hosty');
create temp table inv as select (public.lobby_invites_incoming()#>>'{0,id}')::uuid as id;
grant all on inv to public;
create temp table res as select public.lobby_invite_resolve((select id from inv), true) as r;
grant all on res to public;
select pg_temp.eq('accept returns the code', (select r->>'code' from res), (select code from lid));
select pg_temp.eq('accepted invite is gone from incoming', jsonb_array_length(public.lobby_invites_incoming()), 0);
select pg_temp.eq('cannot resolve twice', public.lobby_invite_resolve((select id from inv), true)->>'reason', 'expired');
select pg_temp.eq('then joins by code', public.lobby_join((select code from lid), 'Friendo', '', 'cv1')->>'status', 'ok');

-- full lobby, already in
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', false);
select pg_temp.eq('already in', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000b3')->>'reason', 'already-in');
select pg_temp.eq('lobby full', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000d3')->>'reason', 'full');

-- expiry, decline and block
reset role;
delete from public.lobby_members where user_id = '00000000-0000-0000-0000-0000000000b3';
set role authenticated;
select public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000d3');
reset role;
update public.lobby_invites set created_at = now() - interval '6 minutes' where state = 'pending';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
set role authenticated;
select pg_temp.eq('expired not listed', jsonb_array_length(public.lobby_invites_incoming()), 0);
select pg_temp.eq('expired cannot be accepted', public.lobby_invite_resolve((select id from public.lobby_invites where to_user = '00000000-0000-0000-0000-0000000000d3'), true)->>'reason', 'expired');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', false);
select public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000d3');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
select pg_temp.eq('decline', public.lobby_invite_resolve((select id from public.lobby_invites where to_user = '00000000-0000-0000-0000-0000000000d3' and state = 'pending'), false)->>'status', 'ok');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', false);
select public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000d3');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d3', false);
select public.social_block('00000000-0000-0000-0000-0000000000a3');
select pg_temp.eq('blocked inviter hidden', jsonb_array_length(public.lobby_invites_incoming()), 0);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', false);
select pg_temp.eq('block ends friendship', public.lobby_invite((select id from lid), '00000000-0000-0000-0000-0000000000d3')->>'reason', 'not-friends');
select pg_temp.eq('no direct write', (select has_table_privilege('authenticated', 'public.lobby_invites', 'insert')), false);
