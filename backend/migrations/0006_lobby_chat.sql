-- HORDEN lobby chat (docs/design/26-social-friends-party-chat.md §3.3, D-689).
-- Apply once in the Supabase SQL editor, after 0001 to 0005. Idempotent where practical.
-- Chat belongs to a lobby (also while its run is under way) and goes away with it. It is plain text, not
-- part of the sim and not on the lockstep transport. All writes go through the RPCs below.

create table if not exists public.lobby_chat (
  id          bigint      generated always as identity primary key,
  lobby_id    uuid        not null references public.lobbies on delete cascade,
  user_id     uuid        not null references auth.users on delete cascade,
  sender_name text        not null check (char_length(sender_name) between 1 and 24),
  body        text        not null check (char_length(body) between 1 and 200),
  created_at  timestamptz not null default now()
);
create index if not exists lobby_chat_lobby_idx on public.lobby_chat (lobby_id, id);
create index if not exists lobby_chat_user_idx on public.lobby_chat (user_id, created_at);

-- Reports are write-only for players; the owner reads them in the dashboard.
create table if not exists public.social_reports (
  id          bigint      generated always as identity primary key,
  reporter    uuid        not null references auth.users on delete cascade,
  reported    uuid        not null references auth.users on delete cascade,
  lobby_id    uuid,
  message_id  bigint,
  message     text        not null,
  reason      text        not null check (reason in ('abuse', 'spam', 'other')),
  created_at  timestamptz not null default now()
);
create index if not exists social_reports_reporter_idx on public.social_reports (reporter, created_at);

alter table public.lobby_chat enable row level security;
alter table public.social_reports enable row level security;
revoke all on public.lobby_chat, public.social_reports from anon, authenticated;
drop policy if exists lobby_chat_select_member on public.lobby_chat;
create policy lobby_chat_select_member on public.lobby_chat
  for select to authenticated using (public.lobby_is_member(lobby_id));
grant select on public.lobby_chat to authenticated;

-- Send one message. Returns {status:'ok', id} or {status:'rejected', reason}.
create or replace function public.chat_send(p_lobby uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  lob public.lobbies%rowtype;
  who text;
  clean text;
  new_id bigint;
  cutoff bigint;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  select * into lob from public.lobbies where id = p_lobby;
  select display_name into who from public.lobby_members where lobby_id = p_lobby and user_id = uid;
  if not found or lob.status = 'closed' then return jsonb_build_object('status', 'rejected', 'reason', 'not-member'); end if;
  if exists (select 1 from public.leaderboard_players where user_id = uid and banned) then
    return jsonb_build_object('status', 'rejected', 'reason', 'banned');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('chat:' || uid::text, 0));
  -- Plain text only: strip control, zero-width and bidi characters, collapse whitespace.
  clean := regexp_replace(coalesce(p_body, ''), '[[:cntrl:]​-‏ -‮⁠-⁤﻿]', '', 'g');
  clean := btrim(regexp_replace(clean, '\s+', ' ', 'g'));
  if char_length(clean) = 0 then return jsonb_build_object('status', 'rejected', 'reason', 'bad-body'); end if;
  if char_length(clean) > 200 then return jsonb_build_object('status', 'rejected', 'reason', 'too-long'); end if;
  if (select count(*) from public.lobby_chat where user_id = uid and created_at > now() - interval '10 seconds') >= 6
     or (select count(*) from public.lobby_chat where user_id = uid and created_at > now() - interval '1 minute') >= 40 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  if (select count(*) from public.lobby_chat
      where user_id = uid and lobby_id = p_lobby and lobby_chat.body = clean and created_at > now() - interval '30 seconds') >= 2 then
    return jsonb_build_object('status', 'rejected', 'reason', 'duplicate');
  end if;
  insert into public.lobby_chat (lobby_id, user_id, sender_name, body) values (p_lobby, uid, who, clean)
    returning id into new_id;
  -- Keep the last 300 messages per lobby.
  select id into cutoff from public.lobby_chat where lobby_id = p_lobby order by id desc offset 299 limit 1;
  if cutoff is not null then delete from public.lobby_chat where lobby_id = p_lobby and id <= cutoff; end if;
  return jsonb_build_object('status', 'ok', 'id', new_id);
end $$;

-- Messages after p_after (the last 50 at most), oldest first, never from someone the caller blocked or who blocked them.
create or replace function public.chat_history(p_lobby uuid, p_after bigint default 0) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when not public.lobby_is_member(p_lobby) then null else coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', m.id, 'user_id', m.user_id, 'name', m.sender_name, 'body', m.body, 'at', m.created_at) order by m.id)
    from (select * from public.lobby_chat
          where lobby_id = p_lobby and id > coalesce(p_after, 0)
            and not public.social_is_blocked(auth.uid(), user_id)
          order by id desc limit 50) m), '[]'::jsonb) end
$$;

-- Report a message from a lobby the caller is in. At most ten a day.
create or replace function public.chat_report(p_message bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); m public.lobby_chat%rowtype;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if p_reason not in ('abuse', 'spam', 'other') then return jsonb_build_object('status', 'rejected', 'reason', 'bad-reason'); end if;
  select * into m from public.lobby_chat where id = p_message;
  if not found or not public.lobby_is_member(m.lobby_id) then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-found');
  end if;
  if m.user_id = uid then return jsonb_build_object('status', 'rejected', 'reason', 'self'); end if;
  if (select count(*) from public.social_reports where reporter = uid and created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  insert into public.social_reports (reporter, reported, lobby_id, message_id, message, reason)
    values (uid, m.user_id, m.lobby_id, m.id, m.body, p_reason);
  return jsonb_build_object('status', 'ok');
end $$;

revoke all on function public.chat_send(uuid, text), public.chat_history(uuid, bigint),
  public.chat_report(bigint, text) from public, anon;
grant execute on function public.chat_send(uuid, text), public.chat_history(uuid, bigint),
  public.chat_report(bigint, text) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.lobby_chat; exception when duplicate_object then null; end;
  end if;
end $$;
