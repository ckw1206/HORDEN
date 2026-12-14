-- HORDEN party invites (docs/design/26-social-friends-party-chat.md §3.2, D-688).
-- Apply once in the Supabase SQL editor, after 0001 to 0004. Idempotent where practical.
-- An invite is a pointer to a lobby, sent by a member to an online friend. Accepting returns the
-- lobby's join code; the client then joins through the existing lobby_join (capacity, version match,
-- rate limit all stay there). Nothing here changes a lobby.

create table if not exists public.lobby_invites (
  id         uuid        primary key default gen_random_uuid(),
  lobby_id   uuid        not null references public.lobbies on delete cascade,
  from_user  uuid        not null references auth.users on delete cascade,
  to_user    uuid        not null references auth.users on delete cascade,
  state      text        not null default 'pending' check (state in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create unique index if not exists lobby_invites_pending_idx
  on public.lobby_invites (lobby_id, to_user) where state = 'pending';
create index if not exists lobby_invites_to_idx on public.lobby_invites (to_user, state);
create index if not exists lobby_invites_from_idx on public.lobby_invites (from_user, created_at);

alter table public.lobby_invites enable row level security;
revoke all on public.lobby_invites from anon, authenticated;
drop policy if exists lobby_invites_select_party on public.lobby_invites;
create policy lobby_invites_select_party on public.lobby_invites
  for select to authenticated using (auth.uid() in (from_user, to_user));
grant select on public.lobby_invites to authenticated;

-- Invites are valid for five minutes.
create or replace function public.lobby_invite_ttl() returns interval
language sql immutable as $$ select interval '5 minutes' $$;
revoke all on function public.lobby_invite_ttl() from public, anon, authenticated;

-- A member of an open lobby invites an online friend.
create or replace function public.lobby_invite(p_lobby uuid, p_friend uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  lob public.lobbies%rowtype;
  n int;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  perform pg_advisory_xact_lock(hashtextextended('invite:' || uid::text, 0));
  delete from public.lobby_invites where created_at < now() - interval '1 hour';
  select * into lob from public.lobbies where id = p_lobby;
  if not found or not public.lobby_is_member(p_lobby) then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-member');
  end if;
  if lob.status <> 'open' then return jsonb_build_object('status', 'rejected', 'reason', 'not-open'); end if;
  if exists (select 1 from public.lobby_members where lobby_id = p_lobby and user_id = p_friend) then
    return jsonb_build_object('status', 'rejected', 'reason', 'already-in');
  end if;
  select count(*) into n from public.lobby_members where lobby_id = p_lobby;
  if n >= lob.max_players then return jsonb_build_object('status', 'rejected', 'reason', 'full'); end if;
  if p_friend is null or not exists (
       select 1 from public.friendships
       where user_lo = least(uid, p_friend) and user_hi = greatest(uid, p_friend) and state = 'accepted')
     or public.social_is_blocked(uid, p_friend) then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-friends');
  end if;
  if not exists (select 1 from public.social_profiles
                 where user_id = p_friend and last_seen > now() - interval '90 seconds') then
    return jsonb_build_object('status', 'rejected', 'reason', 'offline');
  end if;
  if (select count(*) from public.lobby_invites where from_user = uid and created_at > now() - interval '1 minute') >= 10 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  -- Re-inviting refreshes the pending invite.
  delete from public.lobby_invites where lobby_id = p_lobby and to_user = p_friend and state = 'pending';
  insert into public.lobby_invites (lobby_id, from_user, to_user) values (p_lobby, uid, p_friend);
  return jsonb_build_object('status', 'ok');
end $$;

-- The caller's live invites: pending, not expired, into a lobby that is still open and has room.
create or replace function public.lobby_invites_incoming() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'from_user', i.from_user, 'from_handle', p.display_name,
      'mode_id', l.mode_id, 'difficulty', l.difficulty, 'max_players', l.max_players,
      'players', (select count(*) from public.lobby_members m where m.lobby_id = l.id),
      'at', i.created_at) order by i.created_at desc), '[]'::jsonb)
  from public.lobby_invites i
  join public.lobbies l on l.id = i.lobby_id and l.status = 'open'
  join public.leaderboard_players p on p.user_id = i.from_user
  where i.to_user = auth.uid() and i.state = 'pending'
    and i.created_at > now() - public.lobby_invite_ttl()
    and not public.social_is_blocked(i.from_user, i.to_user)
    and (select count(*) from public.lobby_members m where m.lobby_id = l.id) < l.max_players
$$;

-- Decline, or accept and get the lobby's join code ({status, code}). The client joins with the code.
create or replace function public.lobby_invite_resolve(p_invite uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); inv public.lobby_invites%rowtype; lob public.lobbies%rowtype;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  select * into inv from public.lobby_invites where id = p_invite and to_user = uid for update;
  if not found or inv.state <> 'pending' then return jsonb_build_object('status', 'rejected', 'reason', 'expired'); end if;
  if not coalesce(p_accept, false) then
    update public.lobby_invites set state = 'declined' where id = p_invite;
    return jsonb_build_object('status', 'ok');
  end if;
  select * into lob from public.lobbies where id = inv.lobby_id;
  if not found or lob.status <> 'open' or inv.created_at <= now() - public.lobby_invite_ttl()
     or public.social_is_blocked(inv.from_user, uid) then
    update public.lobby_invites set state = 'declined' where id = p_invite;
    return jsonb_build_object('status', 'rejected', 'reason', 'expired');
  end if;
  update public.lobby_invites set state = 'accepted' where id = p_invite;
  return jsonb_build_object('status', 'ok', 'code', lob.code);
end $$;

revoke all on function public.lobby_invite(uuid, uuid), public.lobby_invites_incoming(),
  public.lobby_invite_resolve(uuid, boolean) from public, anon;
grant execute on function public.lobby_invite(uuid, uuid), public.lobby_invites_incoming(),
  public.lobby_invite_resolve(uuid, boolean) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.lobby_invites; exception when duplicate_object then null; end;
  end if;
end $$;
