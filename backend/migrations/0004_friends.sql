-- HORDEN friends and presence (docs/design/26-social-friends-party-chat.md §3.1).
-- Apply once in the Supabase SQL editor, after 0001, 0002 and 0003. Idempotent where practical.
-- The public face of a player is the leaderboard handle (leaderboard_players.display_name); no email,
-- Google name or user id is ever shown to another player. All writes go through the RPCs below.

create table if not exists public.social_profiles (
  user_id              uuid        primary key references public.leaderboard_players on delete cascade,
  friend_code          text        not null unique check (friend_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  status               text        not null default 'online' check (status in ('online', 'in-lobby', 'in-run')),
  last_seen            timestamptz not null default 'epoch',
  code_changed_at      timestamptz not null default now(),
  friend_requests_open boolean     not null default true
);

-- One row per pair (user_lo < user_hi), so duplicates and crossed requests collapse.
create table if not exists public.friendships (
  user_lo      uuid        not null references auth.users on delete cascade,
  user_hi      uuid        not null references auth.users on delete cascade,
  requested_by uuid        not null references auth.users on delete cascade,
  state        text        not null default 'pending' check (state in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (user_lo, user_hi),
  check (user_lo < user_hi),
  check (requested_by in (user_lo, user_hi))
);
create index if not exists friendships_hi_idx on public.friendships (user_hi);

create table if not exists public.social_blocks (
  blocker    uuid        not null references auth.users on delete cascade,
  blocked    uuid        not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists social_blocks_blocked_idx on public.social_blocks (blocked);

-- Per-user request log for rate limiting. Never readable by clients.
create table if not exists public.friend_request_log (
  user_id uuid        not null references auth.users on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists friend_request_log_idx on public.friend_request_log (user_id, at);

alter table public.social_profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.social_blocks enable row level security;
alter table public.friend_request_log enable row level security;
revoke all on public.social_profiles, public.friendships, public.social_blocks, public.friend_request_log
  from anon, authenticated;

-- The only direct reads: a member of a pair sees their friendship row (Realtime needs it). Everything else is RPC.
drop policy if exists friendships_select_pair on public.friendships;
create policy friendships_select_pair on public.friendships
  for select to authenticated using (auth.uid() in (user_lo, user_hi));
grant select on public.friendships to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Helpers (not callable by clients)
-- ---------------------------------------------------------------------------------------------

create or replace function public.social_is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.social_blocks
    where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;
revoke all on function public.social_is_blocked(uuid, uuid) from public, anon, authenticated;

create or replace function public.social_new_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text; tries int := 0;
begin
  loop
    c := '';
    for i in 1..8 loop c := c || substr(alphabet, 1 + floor(random() * 32)::int, 1); end loop;
    exit when not exists (select 1 from public.social_profiles where friend_code = c);
    tries := tries + 1;
    if tries > 20 then raise exception 'code space busy'; end if;
  end loop;
  return c;
end $$;
revoke all on function public.social_new_code() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Profile and presence
-- ---------------------------------------------------------------------------------------------

-- Create the social profile (needs a leaderboard handle). Returns {status, handle, friend_code}.
create or replace function public.social_ensure_profile() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); h text; code text;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  select display_name into h from public.leaderboard_players where user_id = uid and not banned;
  if h is null then return jsonb_build_object('status', 'rejected', 'reason', 'no-profile'); end if;
  perform pg_advisory_xact_lock(hashtextextended('social:' || uid::text, 0));
  select friend_code into code from public.social_profiles where user_id = uid;
  if code is null then
    code := public.social_new_code();
    insert into public.social_profiles (user_id, friend_code) values (uid, code);
  end if;
  return jsonb_build_object('status', 'ok', 'handle', h, 'friend_code', code);
end $$;

-- A new friend code, at most once a day (a leaked code can be retired).
create or replace function public.social_regenerate_code() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); p public.social_profiles%rowtype; code text;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  select * into p from public.social_profiles where user_id = uid for update;
  if not found then return jsonb_build_object('status', 'rejected', 'reason', 'no-profile'); end if;
  -- code_changed_at starts at creation, so the first rotation is allowed a day after creation.
  if p.code_changed_at > now() - interval '1 day' then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  code := public.social_new_code();
  update public.social_profiles set friend_code = code, code_changed_at = now() where user_id = uid;
  return jsonb_build_object('status', 'ok', 'friend_code', code);
end $$;

-- Whether others may send requests. Existing friends are unaffected.
create or replace function public.social_set_requests_open(p_open boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  update public.social_profiles set friend_requests_open = coalesce(p_open, true) where user_id = auth.uid();
  if not found then return jsonb_build_object('status', 'rejected', 'reason', 'no-profile'); end if;
  return jsonb_build_object('status', 'ok');
end $$;

-- Heartbeat: status plus last_seen. Cheap; every 30 s while the game is open.
create or replace function public.social_heartbeat(p_status text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if p_status not in ('online', 'in-lobby', 'in-run') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-status');
  end if;
  update public.social_profiles set status = p_status, last_seen = now() where user_id = auth.uid();
  if not found then return jsonb_build_object('status', 'rejected', 'reason', 'no-profile'); end if;
  return jsonb_build_object('status', 'ok');
end $$;

-- Sign-out and pagehide: appear offline at once.
create or replace function public.social_go_offline() returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.social_profiles set last_seen = now() - interval '1 day' where user_id = auth.uid()
$$;

-- ---------------------------------------------------------------------------------------------
-- Friends
-- ---------------------------------------------------------------------------------------------

-- Ask by exact handle (case-insensitive) or by friend code. A crossed request accepts the pending one.
-- "not-found" is also returned when the target blocked the caller or closed requests, so existence is not revealed.
create or replace function public.friend_request(p_target text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  t text := btrim(coalesce(p_target, ''));
  tid uuid; tcode text;
  lo uuid; hi uuid;
  f public.friendships%rowtype;
  open_ boolean;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if not exists (select 1 from public.social_profiles where user_id = uid) then
    return jsonb_build_object('status', 'rejected', 'reason', 'no-profile');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('social:' || uid::text, 0));
  insert into public.friend_request_log (user_id) values (uid);
  if (select count(*) from public.friend_request_log where user_id = uid and at > now() - interval '1 hour') > 20 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  tcode := upper(regexp_replace(t, '[\s-]', '', 'g'));
  if tcode ~ '^[A-HJ-NP-Z2-9]{8}$' then
    select user_id into tid from public.social_profiles where friend_code = tcode;
  end if;
  if tid is null and char_length(t) between 2 and 16 then
    select p.user_id into tid from public.leaderboard_players p
      join public.social_profiles s on s.user_id = p.user_id
      where p.name_key = lower(t) and not p.banned;
  end if;
  if tid is null then return jsonb_build_object('status', 'rejected', 'reason', 'not-found'); end if;
  if tid = uid then return jsonb_build_object('status', 'rejected', 'reason', 'self'); end if;
  if public.social_is_blocked(uid, tid) then return jsonb_build_object('status', 'rejected', 'reason', 'not-found'); end if;
  lo := least(uid, tid); hi := greatest(uid, tid);
  select * into f from public.friendships where user_lo = lo and user_hi = hi for update;
  if found then
    if f.state = 'accepted' then return jsonb_build_object('status', 'rejected', 'reason', 'already-friends'); end if;
    if f.requested_by = uid then return jsonb_build_object('status', 'ok', 'result', 'pending'); end if;
    update public.friendships set state = 'accepted', responded_at = now() where user_lo = lo and user_hi = hi;
    return jsonb_build_object('status', 'ok', 'result', 'accepted');
  end if;
  select friend_requests_open into open_ from public.social_profiles where user_id = tid;
  if not open_ then return jsonb_build_object('status', 'rejected', 'reason', 'not-found'); end if;
  if (select count(*) from public.friendships where state = 'pending' and requested_by = uid) >= 30 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too-many');
  end if;
  if (select count(*) from public.friendships where state = 'accepted' and uid in (user_lo, user_hi)) >= 100 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too-many');
  end if;
  insert into public.friendships (user_lo, user_hi, requested_by) values (lo, hi, uid);
  return jsonb_build_object('status', 'ok', 'result', 'pending');
end $$;

-- Accept or decline a request addressed to the caller. Decline deletes the row.
create or replace function public.friend_respond(p_user uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); lo uuid; hi uuid; f public.friendships%rowtype;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  lo := least(uid, p_user); hi := greatest(uid, p_user);
  select * into f from public.friendships where user_lo = lo and user_hi = hi for update;
  if not found or f.state <> 'pending' or f.requested_by = uid then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-found');
  end if;
  if coalesce(p_accept, false) then
    if (select count(*) from public.friendships where state = 'accepted' and uid in (user_lo, user_hi)) >= 100 then
      return jsonb_build_object('status', 'rejected', 'reason', 'too-many');
    end if;
    update public.friendships set state = 'accepted', responded_at = now() where user_lo = lo and user_hi = hi;
  else
    delete from public.friendships where user_lo = lo and user_hi = hi;
  end if;
  return jsonb_build_object('status', 'ok');
end $$;

-- Remove a friend, or cancel your own outgoing request.
create or replace function public.friend_remove(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  delete from public.friendships where user_lo = least(uid, p_user) and user_hi = greatest(uid, p_user);
  return jsonb_build_object('status', 'ok');
end $$;

-- The caller's friends, incoming and outgoing requests with handles, presence computed on read.
create or replace function public.friend_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select auth.uid() as id),
  rows_ as (
    select f.state, f.requested_by, f.created_at,
           case when f.user_lo = me.id then f.user_hi else f.user_lo end as other
    from public.friendships f, me where me.id in (f.user_lo, f.user_hi)
  ),
  joined as (
    select r.state, r.requested_by, r.created_at, r.other, p.display_name, s.status, s.last_seen,
           (s.last_seen > now() - interval '90 seconds') as online
    from rows_ r
    join public.leaderboard_players p on p.user_id = r.other and not p.banned
    left join public.social_profiles s on s.user_id = r.other
    where not public.social_is_blocked((select id from me), r.other)
  )
  select jsonb_build_object(
    'friends', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', other, 'handle', display_name, 'online', coalesce(online, false),
        'status', case when coalesce(online, false) then status else null end,
        'last_seen', last_seen) order by coalesce(online, false) desc, lower(display_name))
      from joined where state = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', other, 'handle', display_name, 'at', created_at) order by created_at)
      from joined where state = 'pending' and requested_by = other), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', other, 'handle', display_name, 'at', created_at) order by created_at)
      from joined where state = 'pending' and requested_by <> other), '[]'::jsonb))
$$;

-- ---------------------------------------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------------------------------------

create or replace function public.social_block(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if p_user is null or p_user = uid then return jsonb_build_object('status', 'rejected', 'reason', 'self'); end if;
  if not exists (select 1 from auth.users where id = p_user) then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-found');
  end if;
  if (select count(*) from public.social_blocks where blocker = uid) >= 200 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too-many');
  end if;
  insert into public.social_blocks (blocker, blocked) values (uid, p_user) on conflict do nothing;
  delete from public.friendships where user_lo = least(uid, p_user) and user_hi = greatest(uid, p_user);
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function public.social_unblock(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  delete from public.social_blocks where blocker = auth.uid() and blocked = p_user;
  return jsonb_build_object('status', 'ok');
end $$;

-- The players the caller blocked: [{user_id, handle}]. A blocked player who left the boards shows as null handle.
create or replace function public.social_block_list() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', b.blocked, 'handle', p.display_name) order by b.created_at), '[]'::jsonb)
  from public.social_blocks b left join public.leaderboard_players p on p.user_id = b.blocked
  where b.blocker = auth.uid()
$$;

revoke all on function
  public.social_ensure_profile(), public.social_regenerate_code(), public.social_set_requests_open(boolean),
  public.social_heartbeat(text), public.social_go_offline(), public.friend_request(text),
  public.friend_respond(uuid, boolean), public.friend_remove(uuid), public.friend_list(),
  public.social_block(uuid), public.social_unblock(uuid), public.social_block_list()
  from public, anon;
grant execute on function
  public.social_ensure_profile(), public.social_regenerate_code(), public.social_set_requests_open(boolean),
  public.social_heartbeat(text), public.social_go_offline(), public.friend_request(text),
  public.friend_respond(uuid, boolean), public.friend_remove(uuid), public.friend_list(),
  public.social_block(uuid), public.social_unblock(uuid), public.social_block_list()
  to authenticated;

-- Cleanup (called from the existing lobby_cleanup schedule or its own): old rate-limit rows.
create or replace function public.social_cleanup() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.friend_request_log where at < now() - interval '1 hour'
$$;
revoke all on function public.social_cleanup() from public, anon, authenticated;

-- Realtime: a new request or acceptance reaches the other client at once (RLS limits it to the pair).
-- Supabase only; skipped on a plain Postgres.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.friendships; exception when duplicate_object then null; end;
  end if;
end $$;
