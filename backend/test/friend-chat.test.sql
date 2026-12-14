-- SQL tests for 0011_friend_chat.sql (needs 0004 and 0006). Run with run.sh.
\set ON_ERROR_STOP 1
create or replace function pg_temp.eq(label text, got anyelement, want anyelement) returns void
language plpgsql as $$ begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
end $$;
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a6', 'dm-a@example.test'),
  ('00000000-0000-0000-0000-0000000000b6', 'dm-b@example.test'),
  ('00000000-0000-0000-0000-0000000000c6', 'dm-c@example.test');
insert into public.leaderboard_players (user_id, display_name, name_key) values
  ('00000000-0000-0000-0000-0000000000a6', 'DmAnn', 'dmann'),
  ('00000000-0000-0000-0000-0000000000b6', 'DmBen', 'dmben'),
  ('00000000-0000-0000-0000-0000000000c6', 'DmCat', 'dmcat');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b6', false);
select public.social_ensure_profile();
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c6', false);
select public.social_ensure_profile();
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a6', false);
select public.social_ensure_profile();

-- only accepted friends can message
select pg_temp.eq('stranger cannot send', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'hi')->>'reason', 'not-member');
select public.friend_request('DmBen');
select pg_temp.eq('pending cannot send', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'hi')->>'reason', 'not-member');
select pg_temp.eq('stranger history is null', public.friend_chat_history('00000000-0000-0000-0000-0000000000b6', 0) is null, true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b6', false);
select public.friend_respond('00000000-0000-0000-0000-0000000000a6', true);

-- Ann writes while Ben is away (an offline message)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a6', false);
select pg_temp.eq('send ok', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', '  hello   ben ')->>'status', 'ok');
select pg_temp.eq('body cleaned', (select body from public.friend_messages order by id desc limit 1), 'hello ben');
select pg_temp.eq('control chars stripped', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'a' || chr(7) || 'b' || chr(8238) || 'c')->>'status', 'ok');
select pg_temp.eq('empty rejected', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', ' ' || chr(8203))->>'reason', 'bad-body');
select pg_temp.eq('too long', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', repeat('x', 201))->>'reason', 'too-long');
select pg_temp.eq('no direct write', (select has_table_privilege('authenticated', 'public.friend_messages', 'insert')), false);
select pg_temp.eq('cannot message self', public.friend_chat_send('00000000-0000-0000-0000-0000000000a6', 'me')->>'reason', 'not-member');
select public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'same');
select public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'same');
select pg_temp.eq('duplicate', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'same')->>'reason', 'duplicate');
select pg_temp.eq('fifth ok', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'n1')->>'status', 'ok');
select pg_temp.eq('sixth ok', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'n2')->>'status', 'ok');
select pg_temp.eq('seventh rate limited', public.friend_chat_send('00000000-0000-0000-0000-0000000000b6', 'n3')->>'reason', 'rate-limited');
select pg_temp.eq('sender has nothing unread', jsonb_array_length(public.friend_chat_unread()), 0);

-- Ben comes back: one unread conversation, reading it clears it
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b6', false);
create temp table un as select public.friend_chat_unread() as r;
grant all on un to public;
select pg_temp.eq('one unread friend', jsonb_array_length((select r from un)), 1);
select pg_temp.eq('unread count', (select (r->0->>'count')::int from un), 6);
select pg_temp.eq('unread handle', (select r->0->>'handle' from un), 'DmAnn');
select pg_temp.eq('unread preview is the last', (select r->0->>'preview' from un), 'n2');
select pg_temp.eq('history', jsonb_array_length(public.friend_chat_history('00000000-0000-0000-0000-0000000000a6', 0)), 6);
select pg_temp.eq('read after history', jsonb_array_length(public.friend_chat_unread()), 0);
select pg_temp.eq('history after cursor', jsonb_array_length(public.friend_chat_history('00000000-0000-0000-0000-0000000000a6', (select max(id) from public.friend_messages))), 0);
select pg_temp.eq('pair rows readable', (select count(*) from public.friend_messages)::int, 6);
select pg_temp.eq('reply ok', public.friend_chat_send('00000000-0000-0000-0000-0000000000a6', 'hey ann')->>'status', 'ok');
create temp table firstdm as select min(id) as id from public.friend_messages;
grant all on firstdm to public;
select pg_temp.eq('report ok', public.friend_chat_report((select id from firstdm), 'spam')->>'status', 'ok');
select pg_temp.eq('cannot report own', public.friend_chat_report((select max(id) from public.friend_messages), 'spam')->>'reason', 'self');
select pg_temp.eq('bad reason', public.friend_chat_report((select id from firstdm), 'meh')->>'reason', 'bad-reason');

-- a third player sees nothing
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c6', false);
select pg_temp.eq('outsider reads no rows', (select count(*) from public.friend_messages)::int, 0);
select pg_temp.eq('outsider cannot report', public.friend_chat_report((select id from firstdm), 'spam')->>'reason', 'not-found');

-- notices: owner writes, everyone signed in reads, expired ones hide
reset role;
insert into public.system_notices (title, body, title_zh) values ('Maintenance', 'Back soon', '維修');
insert into public.system_notices (title, expires_at) values ('Old news', now() - interval '1 hour');
set role authenticated;
select pg_temp.eq('one live notice', jsonb_array_length(public.system_notices_list()), 1);
select pg_temp.eq('notice zh title', public.system_notices_list()->0->>'title_zh', '維修');
select pg_temp.eq('notices not writable', (select has_table_privilege('authenticated', 'public.system_notices', 'insert')), false);

-- blocking ends the friendship and its messages
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b6', false);
select public.social_block('00000000-0000-0000-0000-0000000000a6');
select pg_temp.eq('blocked cannot send', public.friend_chat_send('00000000-0000-0000-0000-0000000000a6', 'x')->>'reason', 'not-member');
reset role;
select pg_temp.eq('messages gone with the friendship', (select count(*) from public.friend_messages)::int, 0);
