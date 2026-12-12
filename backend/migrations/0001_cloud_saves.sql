-- HORDEN cloud save, phase 1 (docs/design/17-backend-and-services.md §7).
-- Apply once in the Supabase SQL editor. Idempotent where practical.

create table if not exists public.saves (
  user_id    uuid        not null references auth.users on delete cascade,
  store      text        not null check (store in ('profile', 'settings', 'characters')),
  key        text        not null default '' check (char_length(key) <= 64),
  envelope   jsonb       not null,
  rev        bigint      not null default 1,
  device_id  text        not null check (char_length(device_id) between 1 and 64),
  updated_at timestamptz not null default now(),
  primary key (user_id, store, key),
  check (octet_length(envelope::text) <= 262144),
  check ((store = 'characters') = (key <> ''))
);

alter table public.saves enable row level security;

-- Reads only: all writes go through save_put, so the compare-and-set cannot be bypassed.
drop policy if exists saves_select_own on public.saves;
create policy saves_select_own on public.saves
  for select to authenticated using (user_id = auth.uid());

revoke all on public.saves from anon, authenticated;
grant select on public.saves to authenticated;

-- Compare-and-set write. Returns {status:'ok', rev} or {status:'conflict', rev, envelope, device_id, updated_at}
-- or {status:'rejected', reason}. p_base_rev = 0 means "I believe no row exists".
create or replace function public.save_put(
  p_store text, p_key text, p_envelope jsonb, p_base_rev bigint, p_device_id text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  cur public.saves%rowtype;
  new_v text; old_v text;
begin
  if uid is null then return jsonb_build_object('status', 'rejected', 'reason', 'unauthenticated'); end if;
  if p_store not in ('profile', 'settings', 'characters') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-store');
  end if;
  if (p_store = 'characters') <> (coalesce(p_key, '') <> '') then
    return jsonb_build_object('status', 'rejected', 'reason', 'bad-key');
  end if;
  if jsonb_typeof(p_envelope) <> 'object' or jsonb_typeof(p_envelope -> 'payload') <> 'object'
     or jsonb_typeof(p_envelope -> 'saveVersion') <> 'string' then
    return jsonb_build_object('status', 'rejected', 'reason', 'not-an-envelope');
  end if;
  if octet_length(p_envelope::text) > 262144 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too-large');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_store || ':' || coalesce(p_key, ''), 0));
  select * into cur from public.saves where user_id = uid and store = p_store and key = coalesce(p_key, '');

  if not found then
    if p_base_rev <> 0 then
      return jsonb_build_object('status', 'conflict', 'rev', 0);
    end if;
    insert into public.saves (user_id, store, key, envelope, rev, device_id)
      values (uid, p_store, coalesce(p_key, ''), p_envelope, 1, p_device_id);
    return jsonb_build_object('status', 'ok', 'rev', 1);
  end if;

  if cur.rev <> p_base_rev then
    return jsonb_build_object('status', 'conflict', 'rev', cur.rev, 'envelope', cur.envelope,
                              'device_id', cur.device_id, 'updated_at', cur.updated_at);
  end if;

  -- Never let an older save format overwrite a newer one (17 §9.6). saveVersion is "major.minor".
  new_v := p_envelope ->> 'saveVersion'; old_v := cur.envelope ->> 'saveVersion';
  if split_part(new_v, '.', 1)::int < split_part(old_v, '.', 1)::int
     or (split_part(new_v, '.', 1)::int = split_part(old_v, '.', 1)::int
         and split_part(new_v, '.', 2)::int < split_part(old_v, '.', 2)::int) then
    return jsonb_build_object('status', 'rejected', 'reason', 'older-save-version');
  end if;

  -- Rate limit: one write per record per 10 seconds.
  if cur.updated_at > now() - interval '10 seconds' then
    return jsonb_build_object('status', 'rejected', 'reason', 'rate-limited');
  end if;

  update public.saves set envelope = p_envelope, rev = cur.rev + 1, device_id = p_device_id, updated_at = now()
    where user_id = uid and store = p_store and key = cur.key;
  return jsonb_build_object('status', 'ok', 'rev', cur.rev + 1);
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('status', 'rejected', 'reason', 'bad-save-version');
end $$;

-- All of the caller's records, for boot-time reconciliation.
create or replace function public.save_get_all() returns setof public.saves
language sql security invoker stable set search_path = public, pg_temp as $$
  select * from public.saves where user_id = auth.uid();
$$;

-- "Delete my cloud data": removes the caller's saves and their auth user (17 §10).
create or replace function public.save_delete_account() returns void
language plpgsql security definer set search_path = public, auth, pg_temp as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'unauthenticated'; end if;
  delete from public.saves where user_id = uid;
  delete from auth.users where id = uid;
end $$;

revoke all on function public.save_put(text, text, jsonb, bigint, text) from public, anon;
revoke all on function public.save_get_all() from public, anon;
revoke all on function public.save_delete_account() from public, anon;
grant execute on function public.save_put(text, text, jsonb, bigint, text) to authenticated;
grant execute on function public.save_get_all() to authenticated;
grant execute on function public.save_delete_account() to authenticated;
