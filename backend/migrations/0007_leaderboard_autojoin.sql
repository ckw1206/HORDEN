-- HORDEN leaderboards: every signed-in player is on the boards (docs/design/17-backend-and-services.md
-- §15.6, D-692). Apply once in the Supabase SQL editor, after 0006. Idempotent.
--
-- `leaderboard_join` replaces `leaderboard_my_profile`: it returns the caller's profile and, the first
-- time, creates it with a default name the player can change. There is no way to leave the boards;
-- "Delete my cloud data" deletes the account and, through `on delete cascade`, every leaderboard row.

-- The caller's profile {display_name, hidden, created}; `created` is true when this call made it.
create or replace function public.leaderboard_join() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  hex text;
  name text;
  cur public.leaderboard_players%rowtype;
begin
  if uid is null then raise exception 'unauthenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended('leaderboard_join:' || uid::text, 0));
  select * into cur from public.leaderboard_players where user_id = uid;
  if found then
    return jsonb_build_object('display_name', cur.display_name, 'hidden', cur.hidden, 'created', false);
  end if;
  hex := upper(replace(uid::text, '-', ''));
  for n in 6..9 loop
    name := 'Player ' || substr(hex, 1, n);
    begin
      -- '-infinity' leaves the first rename free of the ten-minute limit, so the welcome prompt can save.
      insert into public.leaderboard_players (user_id, display_name, name_key, name_changed_at)
        values (uid, name, lower(name), '-infinity');
      return jsonb_build_object('display_name', name, 'hidden', false, 'created', true);
    exception when unique_violation then
      null; -- another player chose this name; try a longer one
    end;
  end loop;
  raise exception 'no free default name';
end $$;

drop function if exists public.leaderboard_my_profile();
drop function if exists public.leaderboard_leave();

revoke all on function public.leaderboard_join() from public, anon;
grant execute on function public.leaderboard_join() to authenticated;
