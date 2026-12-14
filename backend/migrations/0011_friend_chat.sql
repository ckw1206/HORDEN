-- HORDEN friend messages and system notices (docs/design/26-social-friends-party-chat.md §3.4).
-- Apply once in the Supabase SQL editor, after 0004 to 0006. Idempotent where practical.
-- A message goes from one accepted friend to the other; the recipient reads it now or later. It is plain
-- text, not part of the sim. All writes go through the RPCs below. Notices are written by the owner in
-- the Table editor and read by every player.

create table if not exists public.friend_messages (
  id         bigint      generated always as identity primary key,
  sender     uuid        not null references auth.users on delete cascade,
  recipient  uuid        not null references auth.users on delete cascade,
  body       text        not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  check (sender <> recipient)
);
create index if not exists friend_messages_pair_idx on public.friend_messages (sender, recipient, id);
create index if not exists friend_messages_unread_idx on public.friend_messages (recipient) where read_at is null;

create table if not exists public.system_notices (
  id         bigint      generated always as identity primary key,
  title      text        not null check (char_length(title) between 1 and 80),
  body       text        not null default '' check (char_length(body) <= 400),
  title_zh   text        check (char_length(title_zh) <= 80),
  body_zh    text        check (char_length(body_zh) <= 400),
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

alter table public.friend_messages enable row level security;
alter table public.system_notices enable row level security;
revoke all on public.friend_messages, public.system_notices from anon, authenticated;
-- The only direct read: the two people of a message (Realtime needs it). Everything else is RPC.
drop policy if exists friend_messages_select_pair on public.friend_messages;
create policy friend_messages_select_pair on public.friend_messages
  for select to authenticated using (auth.uid() in (sender, recipient));
grant select on public.friend_messages to authenticated;

create or replace function public.friend_is_friend(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.friendships
    where user_lo = least(a, b) and user_hi = greatest(a, b) and state = 'accepted')
$$;
revoke all on function public.friend_is_friend(uuid, uuid) from public, anon, authenticated;

-- Send one message to a friend. Returns {status:'ok', id} or {status:'rejected', reason}.
create or replace function public.friend_chat_send(p_friend uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  clean text;
  new_id bigint;
  cutoff bigint;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if p_friend is null or not public.friend_is_friend(uid, p_friend) or public.social_is_blocked(uid, p_friend) then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-member');
  end if;
  if exists (select 1 from public.leaderboard_players where user_id = uid and banned) then
    return jsonb_build_object('status', 'rejected', 'reason', 'banned');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('dm:' || uid::text, 0));
  -- Plain text only, as chat_send: strip control, zero-width and bidi characters, collapse whitespace.
  clean := regexp_replace(coalesce(p_body, ''), '[[:cntrl:]​-‏ -‮⁠-⁤﻿]', '', 'g');
  clean := btrim(regexp_replace(clean, '\s+', ' ', 'g'));
  if char_length(clean) = 0 then return jsonb_build_object('status', 'rejected', 'reason', 'bad-body'); end if;
  if char_length(clean) > 200 then return jsonb_build_object('status', 'rejected', 'reason', 'too-long'); end if;
  if (select count(*) from public.friend_messages where sender = uid and created_at > now() - interval '10 seconds') >= 6
     or (select count(*) from public.friend_messages where sender = uid and created_at > now() - interval '1 minute') >= 40 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  if (select count(*) from public.friend_messages
      where sender = uid and recipient = p_friend and friend_messages.body = clean
        and created_at > now() - interval '30 seconds') >= 2 then
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate');
  end if;
  insert into public.friend_messages (sender, recipient, body) values (uid, p_friend, clean) returning id into new_id;
  -- Keep the last 200 messages per pair.
  select id into cutoff from public.friend_messages
    where (sender, recipient) in ((uid, p_friend), (p_friend, uid)) order by id desc offset 199 limit 1;
  if cutoff is not null then
    delete from public.friend_messages
      where (sender, recipient) in ((uid, p_friend), (p_friend, uid)) and id <= cutoff;
  end if;
  return jsonb_build_object('status', 'ok', 'id', new_id);
end $$;

-- Messages with a friend after p_after (the last 50 at most), oldest first. Reading marks the friend's
-- messages to the caller as read. Null when they are not friends (or either blocked the other).
create or replace function public.friend_chat_history(p_friend uuid, p_after bigint default 0) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); out_ jsonb;
begin
  if uid is null or p_friend is null or not public.friend_is_friend(uid, p_friend)
     or public.social_is_blocked(uid, p_friend) then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'user_id', m.sender, 'name', p.display_name, 'body', m.body, 'at', m.created_at) order by m.id), '[]'::jsonb)
    into out_
    from (select * from public.friend_messages
          where (sender, recipient) in ((uid, p_friend), (p_friend, uid)) and id > coalesce(p_after, 0)
          order by id desc limit 50) m
    left join public.leaderboard_players p on p.user_id = m.sender;
  update public.friend_messages set read_at = now()
    where sender = p_friend and recipient = uid and read_at is null;
  return out_;
end $$;

-- Unread messages per friend: [{user_id, handle, count, preview, at}], newest first.
create or replace function public.friend_chat_unread() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with u as (
    select m.sender, count(*) as n, max(m.id) as last_id
    from public.friend_messages m
    where m.recipient = auth.uid() and m.read_at is null
      and public.friend_is_friend(auth.uid(), m.sender)
      and not public.social_is_blocked(auth.uid(), m.sender)
    group by m.sender
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', u.sender, 'handle', p.display_name, 'count', u.n, 'preview', l.body, 'at', l.created_at)
      order by u.last_id desc), '[]'::jsonb)
  from u
  join public.friend_messages l on l.id = u.last_id
  join public.leaderboard_players p on p.user_id = u.sender and not p.banned
$$;

-- Report a message a friend sent the caller. Shares chat_report's table and its ten-a-day limit.
create or replace function public.friend_chat_report(p_message bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); m public.friend_messages%rowtype;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if p_reason not in ('abuse', 'spam', 'other') then return jsonb_build_object('status', 'rejected', 'reason', 'bad-reason'); end if;
  select * into m from public.friend_messages where id = p_message;
  if not found or uid not in (m.sender, m.recipient) then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-found');
  end if;
  if m.sender = uid then return jsonb_build_object('status', 'rejected', 'reason', 'self'); end if;
  if (select count(*) from public.social_reports where reporter = uid and created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  insert into public.social_reports (reporter, reported, message_id, message, reason)
    values (uid, m.sender, m.id, m.body, p_reason);
  return jsonb_build_object('status', 'ok');
end $$;

-- The notices still showing, newest first (the last 20).
create or replace function public.system_notices_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', n.id, 'title', n.title, 'body', n.body, 'title_zh', n.title_zh, 'body_zh', n.body_zh, 'at', n.created_at)
      order by n.id desc), '[]'::jsonb)
  from (select * from public.system_notices
        where expires_at is null or expires_at > now() order by id desc limit 20) n
$$;

-- When a friendship ends (remove, decline, block), the pair's messages go with it.
create or replace function public.friend_messages_forget() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.friend_messages
    where (sender, recipient) in ((old.user_lo, old.user_hi), (old.user_hi, old.user_lo));
  return old;
end $$;
revoke all on function public.friend_messages_forget() from public, anon, authenticated;
drop trigger if exists friendships_forget_messages on public.friendships;
create trigger friendships_forget_messages after delete on public.friendships
  for each row execute function public.friend_messages_forget();

revoke all on function public.friend_chat_send(uuid, text), public.friend_chat_history(uuid, bigint),
  public.friend_chat_unread(), public.friend_chat_report(bigint, text), public.system_notices_list()
  from public, anon;
grant execute on function public.friend_chat_send(uuid, text), public.friend_chat_history(uuid, bigint),
  public.friend_chat_unread(), public.friend_chat_report(bigint, text), public.system_notices_list()
  to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.friend_messages; exception when duplicate_object then null; end;
  end if;
end $$;
