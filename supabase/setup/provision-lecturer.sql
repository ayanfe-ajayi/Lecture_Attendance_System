-- OPTIONAL, owner-only setup. Run later in the Supabase SQL Editor.
-- Register and confirm a separate account first, then replace the placeholder email.
-- This is not an application API and must never be exposed as an RPC.
begin;
do $$
declare
  lecturer_email text := 'replace-with-lecturer-email@example.com';
  account_id uuid;
begin
  if lecturer_email = 'replace-with-lecturer-email@example.com' then
    raise exception 'Replace the placeholder with the registered lecturer email first.';
  end if;
  select id into account_id from auth.users
    where lower(email) = lower(btrim(lecturer_email)) and email_confirmed_at is not null;
  if not found then
    raise exception 'A confirmed account with this email was not found. Register and confirm it first.';
  end if;
  if exists(select 1 from public.course_enrollments where student_id = account_id)
    or exists(select 1 from public.attendance_records where student_id = account_id) then
    raise exception 'Use a separate account without student enrollments or attendance records.';
  end if;
  update public.profiles set role = 'LECTURER', matric_number = null where id = account_id;
  if not found then
    raise exception 'This account has no application profile.';
  end if;
  raise notice 'Lecturer access enabled. Sign out and sign in again to load the new role.';
end;
$$;
commit;
