-- SQL tests for 0006_lobby_chat.sql (needs 0003 to 0005). Run with run.sh.
\set ON_ERROR_STOP 1
create or replace function pg_temp.eq(label text, got anyelement, want anyelement) returns void
language plpgsql as $$ begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
end $$;
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a4', 'h@example.test'),
  ('00000000-0000-0000-0000-0000000000b4', 'g@example.test'),
  ('00000000-0000-0000-0000-0000000000c4', 'out@example.test');
insert into public.leaderboard_players (user_id, display_name, name_key) values
  ('00000000-0000-0000-0000-0000000000a4', 'ChatHost', 'chathost'),
  ('00000000-0000-0000-0000-0000000000b4', 'ChatGuest', 'chatguest'),
  ('00000000-0000-0000-0000-0000000000c4', 'ChatOut', 'chatout');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', false);
set role authenticated;
create temp table lb as select public.lobby_create('Hosty', '', 'survival', 'Normal', 'cv1', 3) as r;
grant all on lb to public;
create temp table lid as select (r#>>'{snapshot,lobby,id}')::uuid as id, r#>>'{snapshot,lobby,code}' as code from lb;
grant all on lid to public;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
select public.lobby_join((select code from lid), 'Guesty', '', 'cv1');

-- outsider cannot send, read or report
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c4', false);
select pg_temp.eq('outsider cannot send', public.chat_send((select id from lid), 'hi')->>'reason', 'not-member');
select pg_temp.eq('outsider history is null', public.chat_history((select id from lid), 0) is null, true);

-- host sends
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', false);
select pg_temp.eq('send ok', public.chat_send((select id from lid), '  hello   there ')->>'status', 'ok');
select pg_temp.eq('empty rejected', public.chat_send((select id from lid), '  ' || chr(8203) || ' ')->>'reason', 'bad-body');
select pg_temp.eq('too long', public.chat_send((select id from lid), repeat('x', 201))->>'reason', 'too-long');
select pg_temp.eq('200 is fine', public.chat_send((select id from lid), repeat('y', 200))->>'status', 'ok');
select pg_temp.eq('control chars stripped', public.chat_send((select id from lid), 'a' || chr(7) || 'b' || chr(8238) || 'c')->>'status', 'ok');
select pg_temp.eq('body cleaned', (select body from public.lobby_chat order by id desc limit 1), 'abc');
select pg_temp.eq('no direct write', (select has_table_privilege('authenticated', 'public.lobby_chat', 'insert')), false);

-- duplicates: third identical in 30 s refused
select public.chat_send((select id from lid), 'same');
select public.chat_send((select id from lid), 'same');
select pg_temp.eq('duplicate', public.chat_send((select id from lid), 'same')->>'reason', 'duplicate');

-- rate limit: 6 per 10 s (4 already sent above: hello, y.., abc, same x2 = 5)
select pg_temp.eq('sixth ok', public.chat_send((select id from lid), 'n1')->>'status', 'ok');
select pg_temp.eq('seventh rate limited', public.chat_send((select id from lid), 'n2')->>'reason', 'rate-limited');

-- guest reads, blocks the host, no longer sees host messages
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
select pg_temp.eq('guest sees history', jsonb_array_length(public.chat_history((select id from lid), 0)) > 0, true);
select pg_temp.eq('table read as member', (select count(*) from public.lobby_chat) > 0, true);
select pg_temp.eq('guest sends', public.chat_send((select id from lid), 'hey host')->>'status', 'ok');
select pg_temp.eq('sender name is the lobby name', (select sender_name from public.lobby_chat order by id desc limit 1), 'Guesty');
select pg_temp.eq('after cursor', jsonb_array_length(public.chat_history((select id from lid), (select max(id) from public.lobby_chat))), 0);
create temp table first_msg as select min(id) as id from public.lobby_chat;
grant all on first_msg to public;
select pg_temp.eq('report ok', public.chat_report((select id from first_msg), 'abuse')->>'status', 'ok');
select pg_temp.eq('bad reason', public.chat_report((select id from first_msg), 'meh')->>'reason', 'bad-reason');
select pg_temp.eq('cannot report self', public.chat_report((select max(id) from public.lobby_chat), 'spam')->>'reason', 'self');
select public.social_block('00000000-0000-0000-0000-0000000000a4');
select pg_temp.eq('blocked host hidden', jsonb_array_length(public.chat_history((select id from lid), 0)), 1);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', false);
select pg_temp.eq('host also does not see the blocker', jsonb_array_length(public.chat_history((select id from lid), 0)), 6);

-- report rows are not readable by players
select pg_temp.eq('reports not readable', (select has_table_privilege('authenticated', 'public.social_reports', 'select')), false);

-- banned users cannot send; leaving the lobby ends chat; chat goes with the lobby
reset role;
update public.leaderboard_players set banned = true where user_id = '00000000-0000-0000-0000-0000000000b4';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', false);
set role authenticated;
select pg_temp.eq('banned cannot send', public.chat_send((select id from lid), 'x')->>'reason', 'banned');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', false);
select public.lobby_leave();
reset role;
update public.lobbies set created_at = now() - interval '2 days';
select public.lobby_cleanup();
select pg_temp.eq('chat deleted with lobby', (select count(*) from public.lobby_chat)::int, 0);
