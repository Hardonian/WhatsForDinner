-- Apply after the root consolidated schema. Never attach private lists to shared households.
create table if not exists public.pantry_items (
  id bigint generated always as identity primary key check (id between 1 and 9007199254740991),
  user_id uuid not null default auth.uid(),
  ingredient text not null check (length(trim(ingredient)) between 1 and 160),
  quantity integer default 1 check (quantity > 0)
);
create table if not exists public.mobile_shopping_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  name text,
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  updated_at timestamptz not null default clock_timestamp()
);

-- Restrictive ownership remains mandatory even alongside permissive tenant policies.
do $$
declare
  t text;

begin
  foreach t in array array['pantry_items','mobile_shopping_lists','meal_prefs','telemetry_events','user_preferences']
  loop
    if to_regclass('public.' || t) is null then
      if t = 'user_preferences' then continue; end if;
      raise exception 'Missing required table %', t;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('alter table public.%I alter column user_id set default auth.uid()', t);
    -- A still-valid access token must not be able to repopulate deleted data.
    -- NOT VALID preserves historical rows for a separate identity reconciliation.
    if not exists (select 1 from pg_constraint
        where conrelid=to_regclass('public.' || t) and conname='mobile_auth_owner') then
      execute format('alter table public.%I add constraint mobile_auth_owner
        foreign key (user_id) references auth.users(id) on delete cascade not valid',t);
    end if;
    if t='user_preferences' then
      drop policy if exists "Server can read all preferences" on public.user_preferences;
    end if;
    execute format('drop policy if exists mobile_owner on public.%I', t);
    execute format('drop policy if exists mobile_owner_guard on public.%I', t);
    execute format('create policy mobile_owner_guard on public.%I as restrictive for all to public
      using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy mobile_owner on public.%I for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
  if to_regclass('public.admin_user_analytics') is not null then
    revoke all on public.admin_user_analytics from public, anon, authenticated;
  end if;
end $$;

create or replace function public.mobile_touch_list() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end $$;
drop trigger if exists mobile_list_version on public.mobile_shopping_lists;
create trigger mobile_list_version before update on public.mobile_shopping_lists
for each row execute function public.mobile_touch_list();
