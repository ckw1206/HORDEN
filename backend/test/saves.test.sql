-- SQL tests for 0001_cloud_saves.sql with 0008_run_history.sql on plain Postgres with
-- supabase-stub.sql. Run with run.sh. Every check raises on failure; psql runs with ON_ERROR_STOP.
\set ON_ERROR_STOP 1

create or replace function pg_temp.eq(label text, got anyelement, want anyelement) returns void
language plpgsql as $$ begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000005a7e', 'd@example.test');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000005a7e', false);
set role authenticated;

-- 12-save.md §17: the history record syncs like the profile, keyed ''.
select pg_temp.eq('history put',
  (public.save_put('history', '', '{"saveVersion":"1.7","payload":{"runs":[]}}'::jsonb, 0, 'dev-1'))->>'status', 'ok');
select pg_temp.eq('history is keyed empty',
  (public.save_put('history', 'x', '{"saveVersion":"1.7","payload":{"runs":[]}}'::jsonb, 0, 'dev-1'))->>'reason', 'bad-key');
select pg_temp.eq('history read back', (select count(*)::int from public.save_get_all() where store = 'history'), 1);
select pg_temp.eq('an unknown store is still refused',
  (public.save_put('other', '', '{"saveVersion":"1.7","payload":{}}'::jsonb, 0, 'dev-1'))->>'reason', 'bad-store');

reset role;
