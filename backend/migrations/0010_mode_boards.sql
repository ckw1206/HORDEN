-- HORDEN leaderboards by mode and team size (docs/design/17-backend-and-services.md §15.6, D-706).
-- Apply once in the Supabase SQL editor, after 0008. Idempotent.
--
-- What it changes:
--   1. The goddess defense mode ('defense', Vigil of Solenne) gets boards: score, higher wins.
--   2. Every board is also split by team size (1 to 4 players). Every entry so far is a solo run.
--   3. A team board ranks runs, not players: the members of one run (same final hash) share a row.
-- The trust model of 0002 is unchanged: only `run_complete`, with the verifier's own replay
-- figures, writes `leaderboard_entries`. Clients built before this migration keep working: the
-- read functions take the new team size argument with a default of 1.

-- ---------------------------------------------------------------------------------------------
-- Entries: team size and the run they came from.
-- ---------------------------------------------------------------------------------------------
alter table public.leaderboard_entries
  add column if not exists team_size smallint not null default 1,
  add column if not exists run_key   text     not null default '';
alter table public.leaderboard_entries drop constraint if exists leaderboard_entries_team_size_check;
alter table public.leaderboard_entries
  add constraint leaderboard_entries_team_size_check check (team_size between 1 and 4);
alter table public.leaderboard_entries drop constraint if exists leaderboard_entries_mode_check;
alter table public.leaderboard_entries
  add constraint leaderboard_entries_mode_check check (mode in ('classic', 'survival', 'defense'));

alter table public.leaderboard_entries drop constraint if exists leaderboard_entries_pkey;
alter table public.leaderboard_entries
  add constraint leaderboard_entries_pkey
  primary key (user_id, mode, creature_id, difficulty, map_id, content_version, team_size);
drop index if exists public.leaderboard_entries_board;
create index if not exists leaderboard_entries_board
  on public.leaderboard_entries (mode, creature_id, difficulty, map_id, content_version, team_size, value);

-- ---------------------------------------------------------------------------------------------
-- Submit: the defense mode and an optional team size in the claim. Otherwise as 0002.
-- ---------------------------------------------------------------------------------------------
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
  if get_byte(raw, 0) <> 31 or get_byte(raw, 1) <> 139 then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-tape');
  end if;

  if jsonb_typeof(p_claim) <> 'object'
     or p_claim ->> 'mode' not in ('classic', 'survival', 'defense')
     or p_claim ->> 'difficulty' not in ('Easy', 'Normal', 'Hard')
     or p_claim ->> 'outcome' not in ('victory', 'failure')
     or coalesce(p_claim ->> 'final_hash', '') !~ '^[0-9a-f]{16}$'
     or char_length(coalesce(p_claim ->> 'creature_id', '')) not between 1 and 32
     or char_length(coalesce(p_claim ->> 'content_version', '')) not between 1 and 32
     or coalesce(p_claim ->> 'seed', '') !~ '^[0-9]{1,10}$'
     or jsonb_typeof(p_claim -> 'score') <> 'number'
     or jsonb_typeof(p_claim -> 'run_time_s') <> 'number'
     or (p_claim ? 'team_size' and coalesce(p_claim ->> 'team_size', '') !~ '^[1-4]$')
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
  if (select count(*) from public.run_submissions where status in ('pending', 'running')) >= 300 then
    return jsonb_build_object('status', 'rejected', 'reason', 'busy');
  end if;

  insert into public.run_submissions (user_id, tape, tape_sha256, tape_bytes, claim)
    values (uid, raw, digest, octet_length(raw), p_claim)
    returning id into new_id;
  return jsonb_build_object('status', 'queued', 'id', new_id);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Verdict: the defense mode ranks by score like Survival; the replay's team size picks the board.
-- ---------------------------------------------------------------------------------------------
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
  team smallint;
begin
  if p_verdict not in ('verified', 'rejected', 'stale', 'error') then
    return jsonb_build_object('status', 'bad-verdict');
  end if;
  select * into job from public.run_submissions where id = p_id and status = 'running' for update;
  if not found then return jsonb_build_object('status', 'not-running'); end if;

  if p_verdict = 'verified' then
    if r ->> 'mode' not in ('classic', 'survival', 'defense') or r ->> 'outcome' not in ('victory', 'failure')
       or (r ->> 'mode' = 'classic' and r ->> 'outcome' <> 'victory')
       or coalesce(r ->> 'team_size', '1') !~ '^[1-4]$' then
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

  has_build := coalesce((r ->> 'has_build')::boolean, false);
  team := coalesce(r ->> 'team_size', '1')::smallint;
  v := case when r ->> 'mode' = 'classic' then (r ->> 'run_time_s')::double precision
            else (r ->> 'score')::double precision end;
  select * into cur from public.leaderboard_entries
    where user_id = job.user_id and mode = r ->> 'mode' and creature_id = r ->> 'creature_id'
      and difficulty = r ->> 'difficulty' and map_id = coalesce(r ->> 'map_id', '')
      and content_version = r ->> 'content_version' and team_size = team;
  better := not found
            or (r ->> 'mode' = 'classic' and v < cur.value)
            or (r ->> 'mode' <> 'classic' and v > cur.value);
  if better then
    insert into public.leaderboard_entries
      (user_id, mode, creature_id, difficulty, map_id, content_version, team_size, run_key, value,
       run_time_s, score, total_kills, player_level, has_build, submission_id)
    values
      (job.user_id, r ->> 'mode', r ->> 'creature_id', r ->> 'difficulty', coalesce(r ->> 'map_id', ''),
       r ->> 'content_version', team, coalesce(r ->> 'final_hash', '') || ':' || coalesce(r ->> 'seed', ''),
       v, (r ->> 'run_time_s')::double precision, (r ->> 'score')::double precision,
       (r ->> 'total_kills')::integer, (r ->> 'player_level')::integer, has_build, job.id)
    on conflict (user_id, mode, creature_id, difficulty, map_id, content_version, team_size) do update
      set value = excluded.value, run_time_s = excluded.run_time_s, score = excluded.score,
          total_kills = excluded.total_kills, player_level = excluded.player_level,
          has_build = excluded.has_build, run_key = excluded.run_key,
          submission_id = excluded.submission_id, verified_at = now();
  end if;
  return jsonb_build_object('status', 'verified', 'improved', better);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Reads. One ranked list per board; on a team board one row per run, its members' names joined.
-- `leaderboard_board` is internal: the two functions below read it and nothing else may.
-- ---------------------------------------------------------------------------------------------
create or replace function public.leaderboard_board(
  p_mode text, p_creature text, p_difficulty text, p_content_version text, p_map text, p_team_size integer
) returns table (
  rank bigint, display_name text, value double precision, run_time_s double precision,
  score double precision, total_kills integer, player_level integer, has_build boolean,
  verified_at timestamptz, is_me boolean
)
language sql security definer stable set search_path = public, pg_temp as $$
  select row_number() over (
           order by case when p_mode = 'classic' then g.value else -g.value end, g.verified_at, g.grp
         ),
         g.display_name, g.value, g.run_time_s, g.score, g.total_kills, g.player_level, g.has_build,
         g.verified_at, g.is_me
  from (
    select case when p_team_size > 1 and e.run_key <> '' then e.run_key else e.user_id::text end as grp,
           string_agg(p.display_name, ' · ' order by p.display_name) as display_name,
           min(e.value) as value, min(e.run_time_s) as run_time_s, min(e.score) as score,
           min(e.total_kills) as total_kills, min(e.player_level) as player_level,
           bool_or(e.has_build) as has_build, min(e.verified_at) as verified_at,
           coalesce(bool_or(e.user_id = auth.uid()), false) as is_me
    from public.leaderboard_entries e
    join public.leaderboard_players p on p.user_id = e.user_id and not p.hidden and not p.banned
    where e.mode = p_mode and e.creature_id = p_creature and e.difficulty = p_difficulty
      and e.map_id = coalesce(p_map, '') and e.content_version = p_content_version
      and e.team_size = greatest(1, least(coalesce(p_team_size, 1), 4))
    group by 1
  ) g;
$$;

drop function if exists public.leaderboard_top(text, text, text, text, text, integer, integer);
create or replace function public.leaderboard_top(
  p_mode text, p_creature text, p_difficulty text, p_content_version text,
  p_map text default '', p_limit integer default 50, p_offset integer default 0,
  p_team_size integer default 1
) returns table (
  rank bigint, display_name text, value double precision, run_time_s double precision,
  score double precision, total_kills integer, player_level integer, has_build boolean,
  verified_at timestamptz, is_me boolean
)
language sql security definer stable set search_path = public, pg_temp as $$
  select * from public.leaderboard_board(p_mode, p_creature, p_difficulty, p_content_version, p_map, p_team_size) b
  order by b.rank
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

-- The caller's own place on a board (their best run there), even outside the top, or no row.
drop function if exists public.leaderboard_my_rank(text, text, text, text, text);
create or replace function public.leaderboard_my_rank(
  p_mode text, p_creature text, p_difficulty text, p_content_version text, p_map text default '',
  p_team_size integer default 1
) returns table (rank bigint, value double precision, run_time_s double precision, score double precision)
language sql security definer stable set search_path = public, pg_temp as $$
  select b.rank, b.value, b.run_time_s, b.score
  from public.leaderboard_board(p_mode, p_creature, p_difficulty, p_content_version, p_map, p_team_size) b
  where b.is_me
  order by b.rank
  limit 1;
$$;

revoke all on function public.leaderboard_board(text, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.leaderboard_top(text, text, text, text, text, integer, integer, integer) from public;
revoke all on function public.leaderboard_my_rank(text, text, text, text, text, integer) from public, anon;
grant execute on function public.leaderboard_top(text, text, text, text, text, integer, integer, integer) to anon, authenticated;
grant execute on function public.leaderboard_my_rank(text, text, text, text, text, integer) to authenticated;
