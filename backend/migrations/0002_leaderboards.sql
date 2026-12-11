-- HORDEN leaderboards, phase 2 (docs/design/17-backend-and-services.md §15, D-653).
-- Apply once in the Supabase SQL editor, after 0001. Idempotent where practical.
--
-- Trust model: the client submits a run tape; only the verifier worker (service role) can write a
-- verdict, and only the worker's own replay result ever reaches `leaderboard_entries`. Nothing
-- the client claims is ranked. The `saves` table is never read here.

-- ---------------------------------------------------------------------------------------------
-- Players: the public face of a signed-in user. No email, no Google name, ever.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.leaderboard_players (
  user_id          uuid primary key references auth.users on delete cascade,
  display_name     text        not null,
  name_key         text        not null,
  hidden           boolean     not null default false,
  banned           boolean     not null default false,
  created_at       timestamptz not null default now(),
  name_changed_at  timestamptz not null default now(),
  constraint display_name_shape check (
    char_length(display_name) between 2 and 16
    and display_name = btrim(display_name)
    and display_name !~ '[[:cntrl:]<>&"''`\\]'
  )
);
create unique index if not exists leaderboard_players_name_key on public.leaderboard_players (name_key);

-- ---------------------------------------------------------------------------------------------
-- Submissions: the verification queue. The tape is deleted once a verdict exists (free-tier disk).
-- ---------------------------------------------------------------------------------------------
create table if not exists public.run_submissions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid        not null references auth.users on delete cascade,
  created_at    timestamptz not null default now(),
  status        text        not null default 'pending'
                check (status in ('pending', 'running', 'verified', 'rejected', 'stale', 'error')),
  reason        text,
  tape          bytea,
  tape_sha256   text        not null,
  tape_bytes    integer     not null,
  claim         jsonb       not null,
  result        jsonb,
  attempts      smallint    not null default 0,
  locked_until  timestamptz,
  worker        text,
  verified_at   timestamptz,
  unique (user_id, tape_sha256)
);
create index if not exists run_submissions_queue on public.run_submissions (created_at)
  where status in ('pending', 'running');
create index if not exists run_submissions_user on public.run_submissions (user_id, created_at desc);

-- ---------------------------------------------------------------------------------------------
-- Entries: one best verified run per player and board. Boards are per content version, so a
-- balance change starts a fresh board instead of mixing incomparable scores.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.leaderboard_entries (
  user_id          uuid        not null references auth.users on delete cascade,
  mode             text        not null check (mode in ('classic', 'survival')),
  creature_id      text        not null,
  difficulty       text        not null check (difficulty in ('Easy', 'Normal', 'Hard')),
  map_id           text        not null default '',
  content_version  text        not null,
  value            double precision not null,   -- classic: run seconds (lower wins); survival: score (higher wins)
  run_time_s       double precision not null,
  score            double precision not null,
  total_kills      integer     not null,
  player_level     integer     not null,
  has_build        boolean     not null default false,
  submission_id    uuid        not null,
  verified_at      timestamptz not null default now(),
  primary key (user_id, mode, creature_id, difficulty, map_id, content_version)
);
create index if not exists leaderboard_entries_board
  on public.leaderboard_entries (mode, creature_id, difficulty, map_id, content_version, value);

alter table public.leaderboard_players enable row level security;
alter table public.run_submissions     enable row level security;
alter table public.leaderboard_entries enable row level security;

-- Players read only their own rows; every other read goes through the security-definer
-- functions below, which never expose a user id.
drop policy if exists players_select_own on public.leaderboard_players;
create policy players_select_own on public.leaderboard_players
  for select to authenticated using (user_id = auth.uid());
drop policy if exists submissions_select_own on public.run_submissions;
create policy submissions_select_own on public.run_submissions
  for select to authenticated using (user_id = auth.uid());
drop policy if exists entries_select_own on public.leaderboard_entries;
create policy entries_select_own on public.leaderboard_entries
  for select to authenticated using (user_id = auth.uid());

revoke all on public.leaderboard_players, public.run_submissions, public.leaderboard_entries
  from anon, authenticated;
grant select (user_id, display_name, hidden, created_at) on public.leaderboard_players to authenticated;
-- The tape and the worker's bookkeeping are not readable by the owner.
grant select (id, created_at, status, reason, tape_bytes, claim, result, verified_at)
  on public.run_submissions to authenticated;
grant select on public.leaderboard_entries to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Player RPCs
-- ---------------------------------------------------------------------------------------------

-- Join the boards or change the name / visibility. Returns {status:'ok'} or {status:'rejected', reason}.
create or replace function public.leaderboard_set_profile(p_name text, p_hidden boolean default false)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  name text := btrim(coalesce(p_name, ''));
  cur public.leaderboard_players%rowtype;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if char_length(name) < 2 or char_length(name) > 16 or name ~ '[[:cntrl:]<>&"''`\\]' then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-name');
  end if;
  select * into cur from public.leaderboard_players where user_id = uid for update;
  if not found then
    insert into public.leaderboard_players (user_id, display_name, name_key, hidden)
      values (uid, name, lower(name), coalesce(p_hidden, false));
  else
    if cur.display_name <> name then
      if cur.name_changed_at > now() - interval '10 minutes' then
        return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
      end if;
      update public.leaderboard_players
        set display_name = name, name_key = lower(name), name_changed_at = now()
        where user_id = uid;
    end if;
    update public.leaderboard_players set hidden = coalesce(p_hidden, false) where user_id = uid;
  end if;
  return jsonb_build_object('status', 'ok');
exception when unique_violation then
  return jsonb_build_object('status', 'rejected', 'reason', 'name-taken');
end $$;

-- The caller's own profile: {display_name, hidden} or null.
create or replace function public.leaderboard_my_profile() returns jsonb
language sql security definer stable set search_path = public, pg_temp as $$
  select jsonb_build_object('display_name', display_name, 'hidden', hidden)
  from public.leaderboard_players where user_id = auth.uid();
$$;

-- Leave: remove the profile, every entry and every submission. The account itself stays.
create or replace function public.leaderboard_leave() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'unauthenticated'; end if;
  delete from public.leaderboard_entries where user_id = uid;
  delete from public.run_submissions where user_id = uid and status in ('pending', 'verified', 'rejected', 'stale', 'error');
  delete from public.leaderboard_players where user_id = uid;
end $$;

-- Submit a run tape (base64 of the gzip blob) with the client's claim. The claim only routes the
-- job and is compared with the replay; it never ranks.
create or replace function public.run_submit(p_tape text, p_claim jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  raw bytea;
  digest text;
  existing uuid;
  new_id uuid;
  player public.leaderboard_players%rowtype;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  select * into player from public.leaderboard_players where user_id = uid;
  if not found then return jsonb_build_object('status', 'rejected', 'reason', 'not-joined'); end if;
  if player.banned then return jsonb_build_object('status', 'rejected', 'reason', 'banned'); end if;

  if p_tape is null or char_length(p_tape) > 4400000 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too-large');
  end if;
  begin
    raw := decode(p_tape, 'base64');
  exception when others then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-tape');
  end;
  if octet_length(raw) < 32 or octet_length(raw) > 3145728 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too-large');
  end if;
  -- gzip magic
  if get_byte(raw, 0) <> 31 or get_byte(raw, 1) <> 139 then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-tape');
  end if;

  if jsonb_typeof(p_claim) <> 'object'
     or p_claim ->> 'mode' not in ('classic', 'survival')
     or p_claim ->> 'difficulty' not in ('Easy', 'Normal', 'Hard')
     or p_claim ->> 'outcome' not in ('victory', 'failure')
     or coalesce(p_claim ->> 'final_hash', '') !~ '^[0-9a-f]{16}$'
     or char_length(coalesce(p_claim ->> 'creature_id', '')) not between 1 and 32
     or char_length(coalesce(p_claim ->> 'content_version', '')) not between 1 and 32
     or coalesce(p_claim ->> 'seed', '') !~ '^[0-9]{1,10}$'
     or jsonb_typeof(p_claim -> 'score') <> 'number'
     or jsonb_typeof(p_claim -> 'run_time_s') <> 'number'
     or octet_length(p_claim::text) > 2048 then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-claim');
  end if;
  if p_claim ->> 'mode' = 'classic' and p_claim ->> 'outcome' <> 'victory' then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-ranked');
  end if;
  if p_claim ? 'challenge_id' and jsonb_typeof(p_claim -> 'challenge_id') <> 'null' then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-ranked');
  end if;

  digest := encode(sha256(raw), 'hex');
  perform pg_advisory_xact_lock(hashtextextended('run_submit:' || uid::text, 0));

  select id into existing from public.run_submissions where user_id = uid and tape_sha256 = digest;
  if found then return jsonb_build_object('status', 'duplicate', 'id', existing); end if;

  -- Rate limits: 3 in flight, 20 an hour, 100 a day, and 5 cheating-shaped rejections in 24 hours.
  if (select count(*) from public.run_submissions
        where user_id = uid and status in ('pending', 'running')) >= 3 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too-many-pending');
  end if;
  if (select count(*) from public.run_submissions
        where user_id = uid and created_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.run_submissions
        where user_id = uid and created_at > now() - interval '1 day') >= 100 then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;
  if (select count(*) from public.run_submissions
        where user_id = uid and status = 'rejected' and created_at > now() - interval '1 day'
          and reason in ('hash-mismatch', 'claim-mismatch', 'bad-tape', 'illegal-build')) >= 5 then
    return jsonb_build_object('status', 'rejected', 'reason', 'blocked');
  end if;
  -- The queue is bounded so tapes cannot fill the free-tier disk.
  if (select count(*) from public.run_submissions where status in ('pending', 'running')) >= 300 then
    return jsonb_build_object('status', 'rejected', 'reason', 'busy');
  end if;

  insert into public.run_submissions (user_id, tape, tape_sha256, tape_bytes, claim)
    values (uid, raw, digest, octet_length(raw), p_claim)
    returning id into new_id;
  return jsonb_build_object('status', 'queued', 'id', new_id);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Reads for everyone. Display names only; a hidden or banned player never appears.
-- ---------------------------------------------------------------------------------------------

create or replace function public.leaderboard_top(
  p_mode text, p_creature text, p_difficulty text, p_content_version text,
  p_map text default '', p_limit integer default 50, p_offset integer default 0
) returns table (
  rank bigint, display_name text, value double precision, run_time_s double precision,
  score double precision, total_kills integer, player_level integer, has_build boolean,
  verified_at timestamptz, is_me boolean
)
language sql security definer stable set search_path = public, pg_temp as $$
  select r.rank, r.display_name, r.value, r.run_time_s, r.score, r.total_kills, r.player_level,
         r.has_build, r.verified_at, coalesce(r.user_id = auth.uid(), false)
  from (
    select row_number() over (
             order by case when p_mode = 'classic' then e.value else -e.value end, e.verified_at, e.user_id
           ) as rank,
           p.display_name, e.value, e.run_time_s, e.score, e.total_kills, e.player_level,
           e.has_build, e.verified_at, e.user_id
    from public.leaderboard_entries e
    join public.leaderboard_players p on p.user_id = e.user_id and not p.hidden and not p.banned
    where e.mode = p_mode and e.creature_id = p_creature and e.difficulty = p_difficulty
      and e.map_id = coalesce(p_map, '') and e.content_version = p_content_version
  ) r
  order by r.rank
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

-- The caller's own rank on a board (even outside the top), or no row.
create or replace function public.leaderboard_my_rank(
  p_mode text, p_creature text, p_difficulty text, p_content_version text, p_map text default ''
) returns table (rank bigint, value double precision, run_time_s double precision, score double precision)
language sql security definer stable set search_path = public, pg_temp as $$
  select (select count(*) + 1 from public.leaderboard_entries o
            join public.leaderboard_players op on op.user_id = o.user_id and not op.hidden and not op.banned
          where o.mode = p_mode and o.creature_id = p_creature and o.difficulty = p_difficulty
            and o.map_id = coalesce(p_map, '') and o.content_version = p_content_version
            and (case when p_mode = 'classic' then o.value < e.value else o.value > e.value end
                 or (o.value = e.value and (o.verified_at, o.user_id) < (e.verified_at, e.user_id)))),
         e.value, e.run_time_s, e.score
  from public.leaderboard_entries e
  where e.user_id = auth.uid() and e.mode = p_mode and e.creature_id = p_creature
    and e.difficulty = p_difficulty and e.map_id = coalesce(p_map, '') and e.content_version = p_content_version;
$$;

-- ---------------------------------------------------------------------------------------------
-- Verifier worker (service role only). The worker holds the service key; it never ships.
-- ---------------------------------------------------------------------------------------------

-- Lease the oldest pending job (or a job whose lease ran out). Three attempts, then 'error'.
create or replace function public.run_claim_next(p_worker text, p_lease_seconds integer default 900)
returns table (id uuid, tape_b64 text, claim jsonb)
language plpgsql security definer set search_path = public, pg_temp as $$
declare job public.run_submissions%rowtype;
begin
  update public.run_submissions
    set status = 'error', reason = 'worker-timeout', tape = null, locked_until = null
    where status = 'running' and locked_until < now() and attempts >= 3;
  select * into job from public.run_submissions s
    where s.status = 'pending' or (s.status = 'running' and s.locked_until < now())
    order by s.created_at
    for update skip locked
    limit 1;
  if not found then return; end if;
  update public.run_submissions
    set status = 'running', attempts = attempts + 1, worker = left(p_worker, 64),
        locked_until = now() + make_interval(secs => least(greatest(p_lease_seconds, 30), 3600))
    where run_submissions.id = job.id;
  return query select job.id, translate(encode(job.tape, 'base64'), E'\n', ''), job.claim;
end $$;

-- Record the worker's verdict. `p_result` is the replay's own figures; for 'verified' it must carry
-- mode, creature_id, difficulty, map_id, content_version, outcome, run_time_s, score, total_kills,
-- player_level. Only this function writes `leaderboard_entries`.
create or replace function public.run_complete(
  p_id uuid, p_verdict text, p_reason text default null, p_result jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  job public.run_submissions%rowtype;
  v double precision;
  better boolean;
  cur public.leaderboard_entries%rowtype;
  r jsonb := p_result;
  has_build boolean;
begin
  if p_verdict not in ('verified', 'rejected', 'stale', 'error') then
    return jsonb_build_object('status', 'bad-verdict');
  end if;
  select * into job from public.run_submissions where id = p_id and status = 'running' for update;
  if not found then return jsonb_build_object('status', 'not-running'); end if;

  if p_verdict = 'verified' then
    if r ->> 'mode' not in ('classic', 'survival') or r ->> 'outcome' not in ('victory', 'failure')
       or (r ->> 'mode' = 'classic' and r ->> 'outcome' <> 'victory') then
      p_verdict := 'rejected'; p_reason := 'not-ranked';
    end if;
  end if;

  update public.run_submissions
    set status = p_verdict, reason = left(p_reason, 64), result = r, tape = null,
        locked_until = null, verified_at = now()
    where id = p_id;

  if p_verdict <> 'verified' then
    return jsonb_build_object('status', p_verdict);
  end if;

  has_build := coalesce((job.claim ->> 'has_build')::boolean, false);
  v := case when r ->> 'mode' = 'classic' then (r ->> 'run_time_s')::double precision
            else (r ->> 'score')::double precision end;
  select * into cur from public.leaderboard_entries
    where user_id = job.user_id and mode = r ->> 'mode' and creature_id = r ->> 'creature_id'
      and difficulty = r ->> 'difficulty' and map_id = coalesce(r ->> 'map_id', '')
      and content_version = r ->> 'content_version';
  better := not found
            or (r ->> 'mode' = 'classic' and v < cur.value)
            or (r ->> 'mode' = 'survival' and v > cur.value);
  if better then
    insert into public.leaderboard_entries
      (user_id, mode, creature_id, difficulty, map_id, content_version, value, run_time_s, score,
       total_kills, player_level, has_build, submission_id)
    values
      (job.user_id, r ->> 'mode', r ->> 'creature_id', r ->> 'difficulty', coalesce(r ->> 'map_id', ''),
       r ->> 'content_version', v, (r ->> 'run_time_s')::double precision, (r ->> 'score')::double precision,
       (r ->> 'total_kills')::integer, (r ->> 'player_level')::integer, has_build, job.id)
    on conflict (user_id, mode, creature_id, difficulty, map_id, content_version) do update
      set value = excluded.value, run_time_s = excluded.run_time_s, score = excluded.score,
          total_kills = excluded.total_kills, player_level = excluded.player_level,
          has_build = excluded.has_build, submission_id = excluded.submission_id, verified_at = now();
  end if;
  return jsonb_build_object('status', 'verified', 'improved', better);
end $$;

-- Moderation, by the owner in the SQL editor: select public.leaderboard_ban('<user uuid>', true);
create or replace function public.leaderboard_ban(p_user uuid, p_banned boolean) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.leaderboard_players set banned = p_banned where user_id = p_user;
$$;

revoke all on function public.leaderboard_set_profile(text, boolean) from public, anon;
revoke all on function public.leaderboard_my_profile() from public, anon;
revoke all on function public.leaderboard_leave() from public, anon;
revoke all on function public.run_submit(text, jsonb) from public, anon;
revoke all on function public.leaderboard_top(text, text, text, text, text, integer, integer) from public;
revoke all on function public.leaderboard_my_rank(text, text, text, text, text) from public, anon;
revoke all on function public.run_claim_next(text, integer) from public, anon, authenticated;
revoke all on function public.run_complete(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.leaderboard_ban(uuid, boolean) from public, anon, authenticated;

grant execute on function public.leaderboard_set_profile(text, boolean) to authenticated;
grant execute on function public.leaderboard_my_profile() to authenticated;
grant execute on function public.leaderboard_leave() to authenticated;
grant execute on function public.run_submit(text, jsonb) to authenticated;
grant execute on function public.leaderboard_top(text, text, text, text, text, integer, integer) to anon, authenticated;
grant execute on function public.leaderboard_my_rank(text, text, text, text, text) to authenticated;
grant execute on function public.run_claim_next(text, integer) to service_role;
grant execute on function public.run_complete(uuid, text, text, jsonb) to service_role;
