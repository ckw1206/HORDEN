-- HORDEN friends: the first friend code change is free (docs/design/26-social-friends-party-chat.md, D-708).
-- Apply once in the Supabase SQL editor, after 0008. Idempotent.
-- social_regenerate_code allows one change a day, counted from code_changed_at. A code that was never
-- changed carries 'epoch', so the first change is never refused. Rows that exist when this runs cannot tell
-- a creation time from a change, so each of those players gets one free change; after it the limit holds.
alter table public.social_profiles alter column code_changed_at set default 'epoch';
update public.social_profiles set code_changed_at = 'epoch' where code_changed_at <> 'epoch';
