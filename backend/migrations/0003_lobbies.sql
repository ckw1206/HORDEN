-- HORDEN co-op lobbies (docs/design/17-backend-and-services.md co-op amendment; D-672 provisional).
-- Apply once in the Supabase SQL editor, after 0001 and 0002. Idempotent where practical.
-- Lobbies are the rendezvous only: gameplay is peer to peer (lockstep). Nothing here is authoritative
-- about a run. All writes go through the RPCs below; clients only read what they belong to.

create table if not exists public.lobbies (
  id              uuid        primary key default gen_random_uuid(),
  host_id         uuid        not null references auth.users on delete cascade,
  code            text        not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  mode_id         text        not null default 'survival' check (mode_id in ('survival', 'defense')),
  difficulty      text        not null default 'Normal' check (difficulty in ('Easy', 'Normal', 'Hard')),
  seed            bigint      not null,
  content_version text        not null check (char_length(content_version) between 1 and 32),
  max_players     int         not null default 4 check (max_players between 2 and 4),
  status          text        not null default 'open' check (status in ('open', 'started', 'closed')),
  created_at      timestamptz not null default now(),
  started_at      timestamptz
);

create table if not exists public.lobby_members (
  lobby_id     uuid        not null references public.lobbies on delete cascade,
  user_id      uuid        not null references auth.users on delete cascade,
  slot         int         not null check (slot between 0 and 3),
  display_name text        not null check (char_length(display_name) between 1 and 24),
  creature_id  text        not null default '' check (char_length(creature_id) <= 32),
  ready        boolean     not null default false,
  joined_at    timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  primary key (lobby_id, user_id),
  unique (lobby_id, slot)
);
create index if not exists lobby_members_user_idx on public.lobby_members (user_id);
create index if not exists lobbies_status_created_idx on public.lobbies (status, created_at);

create table if not exists public.lobby_join_attempts (
  user_id uuid        not null references auth.users on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists lobby_join_attempts_idx on public.lobby_join_attempts (user_id, at);
alter table public.lobby_join_attempts enable row level security;
revoke all on public.lobby_join_attempts from anon, authenticated;

-- Written when a started lobby's run ends, for later verification by replaying the tape (phase D3+).
create table if not exists public.coop_sessions (
  id          uuid        primary key default gen_random_uuid(),
  lobby_id    uuid        not null references public.lobbies on delete cascade,
  seed        bigint      not null,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  tape_url    text,
  result_hash text
);

alter table public.lobbies enable row level security;
alter table public.lobby_members enable row level security;
alter table public.coop_sessions enable row level security;

-- Membership check as a definer function so the members policy does not recurse into itself.
create or replace function public.lobby_is_member(p_lobby uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.lobby_members where lobby_id = p_lobby and user_id = auth.uid())
$$;

drop policy if exists lobbies_select_member on public.lobbies;
create policy lobbies_select_member on public.lobbies
  for select to authenticated using (host_id = auth.uid() or public.lobby_is_member(id));
drop policy if exists lobby_members_select_member on public.lobby_members;
create policy lobby_members_select_member on public.lobby_members
  for select to authenticated using (public.lobby_is_member(lobby_id));
drop policy if exists coop_sessions_select_member on public.coop_sessions;
create policy coop_sessions_select_member on public.coop_sessions
  for select to authenticated using (public.lobby_is_member(lobby_id));

revoke all on public.lobbies, public.lobby_members, public.coop_sessions from anon, authenticated;
grant select on public.lobbies, public.lobby_members, public.coop_sessions to authenticated;

-- Rows the caller sees, as one jsonb document: {lobby: {...}, members: [...]}.
create or replace function public.lobby_snapshot(p_lobby uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'lobby', jsonb_build_object(
      'id', l.id, 'code', l.code, 'host_id', l.host_id, 'mode_id', l.mode_id, 'difficulty', l.difficulty,
      'seed', l.seed::text, 'content_version', l.content_version, 'max_players', l.max_players,
      'status', l.status),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'slot', m.slot, 'display_name', m.display_name,
        'creature_id', m.creature_id, 'ready', m.ready) order by m.slot)
      from public.lobby_members m where m.lobby_id = l.id), '[]'::jsonb))
  from public.lobbies l where l.id = p_lobby
$$;
revoke all on function public.lobby_snapshot(uuid) from public, anon, authenticated;

-- Create a lobby and take slot 0. A player is in at most one live lobby (they leave the old one).
create or replace function public.lobby_create(
  p_display_name text, p_creature_id text, p_mode_id text, p_difficulty text, p_content_version text, p_max_players int
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  new_code text; tries int := 0; lid uuid; name text := btrim(coalesce(p_display_name, ''));
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if char_length(name) not between 1 and 24 or name ~ '[<>&"''\\]' then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-name');
  end if;
  if p_mode_id not in ('survival', 'defense') or p_difficulty not in ('Easy', 'Normal', 'Hard')
     or coalesce(char_length(p_content_version), 0) not between 1 and 32
     or p_max_players not between 2 and 4 then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-setup');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lobby:' || uid::text, 0));
  -- Rate limit: at most 5 lobbies an hour.
  if (select count(*) from public.lobbies where host_id = uid and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  perform public.lobby_leave_internal(uid);
  loop
    new_code := '';
    for i in 1..6 loop
      new_code := new_code || substr(alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from public.lobbies where code = new_code);
    tries := tries + 1;
    if tries > 20 then return jsonb_build_object('status', 'rejected', 'reason', 'busy'); end if;
  end loop;
  insert into public.lobbies (host_id, code, mode_id, difficulty, seed, content_version, max_players)
    values (uid, new_code, p_mode_id, p_difficulty, (floor(random() * 2147483647))::bigint + 1, p_content_version, p_max_players)
    returning id into lid;
  insert into public.lobby_members (lobby_id, user_id, slot, display_name, creature_id)
    values (lid, uid, 0, name, coalesce(p_creature_id, ''));
  return jsonb_build_object('status', 'ok', 'snapshot', public.lobby_snapshot(lid));
end $$;

-- Remove the user from every live lobby. Hosts leaving close the lobby (no host migration in v1).
create or replace function public.lobby_leave_internal(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.lobbies set status = 'closed' where host_id = p_user and status in ('open', 'started');
  delete from public.lobby_members where user_id = p_user;
end $$;
revoke all on function public.lobby_leave_internal(uuid) from public, anon, authenticated;

-- Join by code: capacity, version and status checks, a free slot, and a per-user rate limit.
create or replace function public.lobby_join(
  p_code text, p_display_name text, p_creature_id text, p_content_version text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  lob public.lobbies%rowtype;
  name text := btrim(coalesce(p_display_name, ''));
  free_slot int;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if char_length(name) not between 1 and 24 or name ~ '[<>&"''\\]' then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-name');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lobby:' || uid::text, 0));
  -- Rate limit joins: brute-forcing a six-character code must stay slow. 30 attempts a minute is plenty.
  insert into public.lobby_join_attempts (user_id) values (uid);
  if (select count(*) from public.lobby_join_attempts where user_id = uid and at > now() - interval '1 minute') > 30 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  select * into lob from public.lobbies where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found or lob.status = 'closed' then return jsonb_build_object('status', 'rejected', 'reason', 'not-found'); end if;
  if lob.status = 'started' then return jsonb_build_object('status', 'rejected', 'reason', 'started'); end if;
  if lob.content_version <> p_content_version then
    return jsonb_build_object('status', 'rejected', 'reason', 'version-mismatch');
  end if;
  if exists (select 1 from public.lobby_members where lobby_id = lob.id and user_id = uid) then
    return jsonb_build_object('status', 'ok', 'snapshot', public.lobby_snapshot(lob.id));
  end if;
  select s into free_slot from generate_series(0, lob.max_players - 1) s
    where not exists (select 1 from public.lobby_members where lobby_id = lob.id and slot = s) order by s limit 1;
  if free_slot is null then return jsonb_build_object('status', 'rejected', 'reason', 'full'); end if;
  perform public.lobby_leave_internal(uid);
  insert into public.lobby_members (lobby_id, user_id, slot, display_name, creature_id)
    values (lob.id, uid, free_slot, name, coalesce(p_creature_id, ''));
  return jsonb_build_object('status', 'ok', 'snapshot', public.lobby_snapshot(lob.id));
end $$;


create or replace function public.lobby_leave() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  perform public.lobby_leave_internal(uid);
  return jsonb_build_object('status', 'ok');
end $$;

-- A member's own ready flag and hero pick. Only while the lobby is open.
create or replace function public.lobby_set_ready(p_lobby uuid, p_ready boolean, p_creature_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); st text;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  select status into st from public.lobbies where id = p_lobby;
  if st is distinct from 'open' then return jsonb_build_object('status', 'rejected', 'reason', 'not-open'); end if;
  update public.lobby_members set ready = coalesce(p_ready, false),
      creature_id = coalesce(p_creature_id, creature_id), last_seen = now()
    where lobby_id = p_lobby and user_id = uid;
  if not found then return jsonb_build_object('status', 'rejected', 'reason', 'not-member'); end if;
  return jsonb_build_object('status', 'ok', 'snapshot', public.lobby_snapshot(p_lobby));
end $$;

-- Heartbeat so stale members can be swept.
create or replace function public.lobby_touch(p_lobby uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.lobby_members set last_seen = now() where lobby_id = p_lobby and user_id = auth.uid()
$$;

-- Host only: start once at least two players are in and everyone is ready.
create or replace function public.lobby_start(p_lobby uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); lob public.lobbies%rowtype; n int; not_ready int;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  select * into lob from public.lobbies where id = p_lobby for update;
  if not found or lob.host_id <> uid then return jsonb_build_object('status', 'rejected', 'reason', 'not-host'); end if;
  if lob.status <> 'open' then return jsonb_build_object('status', 'rejected', 'reason', 'not-open'); end if;
  select count(*), count(*) filter (where not ready) into n, not_ready from public.lobby_members where lobby_id = p_lobby;
  if n < 2 then return jsonb_build_object('status', 'rejected', 'reason', 'too-few'); end if;
  if not_ready > 0 then return jsonb_build_object('status', 'rejected', 'reason', 'not-ready'); end if;
  update public.lobbies set status = 'started', started_at = now() where id = p_lobby;
  insert into public.coop_sessions (lobby_id, seed) values (p_lobby, lob.seed);
  return jsonb_build_object('status', 'ok', 'snapshot', public.lobby_snapshot(p_lobby));
end $$;

create or replace function public.lobby_get(p_lobby uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when public.lobby_is_member(p_lobby) then public.lobby_snapshot(p_lobby) else null end
$$;

-- Cleanup: close open lobbies idle for 30 minutes, drop members silent for 2 minutes in an open lobby,
-- delete closed lobbies after a day and old join attempts. Schedule with pg_cron:
--   select cron.schedule('lobby-cleanup', '*/5 * * * *', 'select public.lobby_cleanup()');
create or replace function public.lobby_cleanup() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.lobby_members m using public.lobbies l
    where l.id = m.lobby_id and l.status = 'open' and m.last_seen < now() - interval '2 minutes';
  update public.lobbies l set status = 'closed'
    where status = 'open' and (created_at < now() - interval '30 minutes'
      and not exists (select 1 from public.lobby_members m where m.lobby_id = l.id and m.last_seen > now() - interval '2 minutes')
      or not exists (select 1 from public.lobby_members m where m.lobby_id = l.id and m.user_id = l.host_id));
  update public.lobbies set status = 'closed' where status = 'started' and started_at < now() - interval '4 hours';
  delete from public.lobbies where status = 'closed' and coalesce(started_at, created_at) < now() - interval '1 day';
  delete from public.lobby_join_attempts where at < now() - interval '1 hour';
end $$;
revoke all on function public.lobby_cleanup() from public, anon, authenticated;

revoke all on function public.lobby_create(text, text, text, text, text, int), public.lobby_join(text, text, text, text),
  public.lobby_leave(), public.lobby_set_ready(uuid, boolean, text), public.lobby_touch(uuid),
  public.lobby_start(uuid), public.lobby_get(uuid), public.lobby_is_member(uuid) from public, anon;
grant execute on function public.lobby_create(text, text, text, text, text, int), public.lobby_join(text, text, text, text),
  public.lobby_leave(), public.lobby_set_ready(uuid, boolean, text), public.lobby_touch(uuid),
  public.lobby_start(uuid), public.lobby_get(uuid), public.lobby_is_member(uuid) to authenticated;

-- Realtime row-change notifications for the lobby screens (RLS filters them per member). Supabase only;
-- skipped on a plain Postgres.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.lobbies; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.lobby_members; exception when duplicate_object then null; end;
  end if;
end $$;
