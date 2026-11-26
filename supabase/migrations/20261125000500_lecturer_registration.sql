-- Apply after migrations 001, 003, and 004.
-- Registration code is kept out of the browser bundle and stored only as a
-- salted hash in an unexposed schema. Supabase Auth controls signup throttling.
begin;

create table private.lecturer_registration_access (
  singleton boolean primary key default true check (singleton),
  salt text not null,
  code_hash bytea not null,
  enabled boolean not null default true
);
revoke all on private.lecturer_registration_access from public, anon, authenticated, service_role;
alter table private.lecturer_registration_access enable row level security;

-- Start disabled with an unknown random code. Configure a private code using
-- supabase/setup/configure-lecturer-registration.sql in SQL Editor.
with access_seed as (select gen_random_uuid()::text as salt)
insert into private.lecturer_registration_access (salt, code_hash, enabled)
select salt, sha256(convert_to(salt || gen_random_uuid()::text, 'UTF8')), false from access_seed;

create function private.validate_lecturer_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  supplied_code text := btrim(coalesce(new.raw_user_meta_data ->> 'lecturer_code', ''));
begin
  -- Only trusted Auth admin metadata or a server-validated code grants the role.
  -- This runs before the existing AFTER INSERT profile-creation trigger.
  if coalesce(new.raw_app_meta_data ->> 'role', '') <> 'LECTURER'
    and new.raw_user_meta_data ->> 'account_type' = 'LECTURER' then
    if supplied_code !~ '^[0-9]{6}$' or not exists (
      select 1 from private.lecturer_registration_access a
      where a.enabled and a.code_hash = pg_catalog.sha256(
        pg_catalog.convert_to(a.salt || supplied_code, 'UTF8'))
    ) then
      raise exception 'Invalid lecturer registration access code.';
    end if;
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || '{"role":"LECTURER"}'::jsonb;
    new.raw_user_meta_data := new.raw_user_meta_data - 'matric_number';
  end if;
  -- Never persist the access code in user metadata or return it in sessions.
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb)
    - 'lecturer_code' - 'account_type';
  return new;
end;
$$;
revoke all on function private.validate_lecturer_signup() from public, anon, authenticated, service_role;

create trigger validate_lecturer_registration before insert on auth.users
for each row execute function private.validate_lecturer_signup();

commit;
