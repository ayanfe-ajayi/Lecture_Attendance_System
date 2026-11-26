-- Stage 2. Apply once, after 20261125000100_foundation.sql.
-- Keep table writes locked down; each RPC validates identity, role, and ownership.
begin;

create function private.require_role(expected_role public.account_role) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'Sign in to continue.' using errcode = '42501';
  end if;
  if not exists(select 1 from public.profiles where id = actor and role = expected_role) then
    raise exception 'Your account cannot perform this action.' using errcode = '42501';
  end if;
  return actor;
end;
$$;
revoke execute on function private.require_role(public.account_role) from public, anon, authenticated;

create function public.create_course(
  p_course_code text, p_course_title text,
  p_description text default null, p_semester text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  created_id uuid;
begin
  insert into public.courses (lecturer_id, course_code, course_title, description, semester)
  values (actor, upper(regexp_replace(btrim(p_course_code), '[[:space:]]+', ' ', 'g')),
    btrim(p_course_title), nullif(btrim(p_description), ''), nullif(btrim(p_semester), ''))
  returning id into created_id;
  return created_id;
exception
  when unique_violation then
    raise exception 'You already have a course with this code.' using errcode = '23505';
  when check_violation or not_null_violation then
    raise exception 'Check the course details and required fields.' using errcode = '22023';
end;
$$;

create function public.update_course(
  p_course_id uuid, p_course_code text, p_course_title text,
  p_description text default null, p_semester text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  target public.courses%rowtype;
begin
  select * into target from public.courses where id = p_course_id and lecturer_id = actor for update;
  if not found then
    raise exception 'Course not found or access denied.' using errcode = '42501';
  end if;
  if target.is_archived then
    raise exception 'Archived courses cannot be edited.' using errcode = '22023';
  end if;
  update public.courses set
    course_code = upper(regexp_replace(btrim(p_course_code), '[[:space:]]+', ' ', 'g')),
    course_title = btrim(p_course_title), description = nullif(btrim(p_description), ''),
    semester = nullif(btrim(p_semester), '')
  where id = target.id;
exception
  when unique_violation then
    raise exception 'You already have a course with this code.' using errcode = '23505';
  when check_violation or not_null_violation then
    raise exception 'Check the course details and required fields.' using errcode = '22023';
end;
$$;

create function public.archive_course(p_course_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  target public.courses%rowtype;
begin
  select * into target from public.courses where id = p_course_id and lecturer_id = actor for update;
  if not found then
    raise exception 'Course not found or access denied.' using errcode = '42501';
  end if;
  if exists(select 1 from public.attendance_sessions
    where course_id = target.id and status = 'ACTIVE' and expires_at > clock_timestamp()) then
    raise exception 'Close the active attendance session before archiving this course.' using errcode = '22023';
  end if;
  -- Expired windows must not remain ACTIVE when the course is archived.
  update public.attendance_sessions set status = 'CLOSED', closed_at = expires_at
    where course_id = target.id and status = 'ACTIVE' and expires_at <= clock_timestamp();
  update public.courses set is_archived = true where id = target.id;
end;
$$;

create function public.get_course_enrollment_code(p_course_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  code text;
begin
  select enrollment_code into code from public.courses where id = p_course_id and lecturer_id = actor;
  if not found then
    raise exception 'Course not found or access denied.' using errcode = '42501';
  end if;
  return code;
end;
$$;

create function public.regenerate_enrollment_code(p_course_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  target public.courses%rowtype;
  next_code text;
begin
  select * into target from public.courses where id = p_course_id and lecturer_id = actor for update;
  if not found then
    raise exception 'Course not found or access denied.' using errcode = '42501';
  end if;
  if target.is_archived then
    raise exception 'Archived courses cannot accept enrollment.' using errcode = '22023';
  end if;
  -- A full random UUID gives a new, unguessable enrollment code on regeneration.
  next_code := upper(replace(gen_random_uuid()::text, '-', ''));
  update public.courses set enrollment_code = next_code where id = target.id;
  return next_code;
end;
$$;

create function public.request_course_enrollment(p_enrollment_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('STUDENT');
  target public.courses%rowtype;
begin
  if p_enrollment_code is null or char_length(btrim(p_enrollment_code)) not between 6 and 64 then
    raise exception 'Invalid enrollment code. Check the code with your lecturer.' using errcode = '22023';
  end if;
  -- Lock the course to serialize joining with code regeneration and archiving.
  select * into target from public.courses
    where enrollment_code = upper(btrim(p_enrollment_code)) and not is_archived for update;
  if not found then
    raise exception 'Invalid enrollment code. Check the code with your lecturer.' using errcode = '22023';
  end if;
  insert into public.course_enrollments(student_id, course_id, status, requested_at)
    values (actor, target.id, 'PENDING', clock_timestamp());
  -- Return the course ID for the requesting student's permitted detail screen.
  return target.id;
exception
  when unique_violation then
    raise exception 'You already requested enrollment for this course. Check Courses for its status.' using errcode = '23505';
end;
$$;

create function public.review_enrollment(p_enrollment_id uuid, p_decision public.enrollment_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  target_course uuid;
  target public.course_enrollments%rowtype;
  course_archived boolean;
begin
  if p_decision is null or p_decision not in ('APPROVED', 'REJECTED') then
    raise exception 'Choose Approve or Reject.' using errcode = '22023';
  end if;
  select e.course_id into target_course from public.course_enrollments e
    join public.courses c on c.id = e.course_id
    where e.id = p_enrollment_id and c.lecturer_id = actor;
  if not found then
    raise exception 'Enrollment not found or access denied.' using errcode = '42501';
  end if;
  -- All course workflows lock the course first, then dependent rows.
  select is_archived into course_archived from public.courses where id = target_course for update;
  if course_archived then
    raise exception 'Archived courses cannot accept enrollment changes.' using errcode = '22023';
  end if;
  select * into target from public.course_enrollments where id = p_enrollment_id for update;
  if target.status <> 'PENDING' then
    raise exception 'This request has already been reviewed. Refresh the list.' using errcode = '22023';
  end if;
  update public.course_enrollments set status = p_decision,
    approved_at = case when p_decision = 'APPROVED' then clock_timestamp() else null end
    where id = target.id;
end;
$$;

-- Longer random codes for all newly created courses. Existing codes stay valid.
alter table public.courses alter column enrollment_code
  set default upper(replace(gen_random_uuid()::text, '-', ''));

revoke execute on function public.create_course(text, text, text, text),
  public.update_course(uuid, text, text, text, text), public.archive_course(uuid),
  public.get_course_enrollment_code(uuid), public.regenerate_enrollment_code(uuid),
  public.request_course_enrollment(text), public.review_enrollment(uuid, public.enrollment_status)
  from public, anon, authenticated;
grant execute on function public.create_course(text, text, text, text),
  public.update_course(uuid, text, text, text, text), public.archive_course(uuid),
  public.get_course_enrollment_code(uuid), public.regenerate_enrollment_code(uuid),
  public.request_course_enrollment(text), public.review_enrollment(uuid, public.enrollment_status)
  to authenticated;

notify pgrst, 'reload schema';
commit;
