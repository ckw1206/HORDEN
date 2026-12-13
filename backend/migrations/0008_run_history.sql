-- HORDEN play history in the cloud (docs/design/12-save.md §17, 17-backend-and-services.md §7).
-- Apply once in the Supabase SQL editor, after 0007. Idempotent: it re-creates the store check and
-- save_put with 'history' allowed, and changes nothing else. A history row is keyed '' like the
-- profile and settings.

-- The store check was declared inline in 0001, so its name is Postgres's; find it by its text.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.saves'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%store = ANY%'
  loop
    execute format('alter table public.saves drop constraint %I', c);
  end loop;
end $$;
alter table public.saves add constraint saves_store_check
  check (store in ('profile', 'settings', 'characters', 'history'));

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
  if p_store not in ('profile', 'settings', 'characters', 'history') then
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

revoke all on function public.save_put(text, text, jsonb, bigint, text) from public, anon;
grant execute on function public.save_put(text, text, jsonb, bigint, text) to authenticated;
