-- Apply after migration 001. Migration 002 is optional historical setup.
-- Supersedes approval/code-based enrollment without requiring its old functions.
begin;

create or replace function private.require_role(expected_role public.account_role) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in to continue.' using errcode = '42501'; end if;
  if not exists(select 1 from public.profiles where id = actor and role = expected_role) then
    raise exception 'Your account cannot perform this action.' using errcode = '42501';
  end if;
  return actor;
end;
$$;
revoke execute on function private.require_role(public.account_role) from public, anon, authenticated;

create or replace function public.archive_course(p_course_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); target public.courses%rowtype;
begin
  select * into target from public.courses where id = p_course_id and lecturer_id = actor for update;
  if not found then raise exception 'Course not found or access denied.' using errcode = '42501'; end if;
  if exists(select 1 from public.attendance_sessions
    where course_id = target.id and status = 'ACTIVE' and expires_at > clock_timestamp()) then
    raise exception 'Close the active attendance session before archiving this course.' using errcode = '22023';
  end if;
  update public.attendance_sessions set status = 'CLOSED', closed_at = expires_at
    where course_id = target.id and status = 'ACTIVE' and expires_at <= clock_timestamp();
  update public.courses set is_archived = true where id = target.id;
end;
$$;

create table public.course_catalog (
  id uuid primary key default gen_random_uuid(),
  course_code text not null unique check (char_length(btrim(course_code)) between 2 and 30),
  course_title text not null check (char_length(btrim(course_title)) between 2 and 200),
  level smallint check (level in (100, 200, 300, 400, 500)),
  term text check (term in ('Harmattan', 'Rain')),
  source_kind text not null check (source_kind in ('LASU_PUBLISHED', 'LECTURER', 'LEGACY')),
  source_url text,
  created_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);
create table public.student_course_selections (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  catalog_course_id uuid not null references public.course_catalog(id) on delete restrict,
  selected_at timestamptz not null default clock_timestamp(),
  unique (student_id, catalog_course_id)
);
alter table public.courses add column catalog_course_id uuid references public.course_catalog(id) on delete restrict;

-- Retain pre-existing teaching classes and their attendance history.
insert into public.course_catalog(course_code, course_title, source_kind)
  select distinct on (upper(btrim(course_code))) upper(btrim(course_code)), course_title, 'LEGACY'
  from public.courses order by upper(btrim(course_code)), created_at;
update public.courses c set catalog_course_id = k.id from public.course_catalog k
  where upper(btrim(c.course_code)) = k.course_code;
create unique index one_teaching_class_per_lecturer_catalog on public.courses(lecturer_id, catalog_course_id);
create index selections_by_catalog on public.student_course_selections(catalog_course_id);

-- Existing approved memberships retain their eligibility date. Pending requests
-- become immediate selections at migration time; rejected requests are not selected.
insert into public.student_course_selections(student_id, catalog_course_id, selected_at)
  select e.student_id, c.catalog_course_id,
    min(case when e.status = 'APPROVED' then e.approved_at else clock_timestamp() end)
  from public.course_enrollments e join public.courses c on c.id = e.course_id
  where e.status in ('APPROVED', 'PENDING') group by e.student_id, c.catalog_course_id;

alter table public.course_catalog enable row level security;
alter table public.student_course_selections enable row level security;
revoke all on public.course_catalog, public.student_course_selections from public, anon, authenticated;
grant select on public.course_catalog, public.student_course_selections to authenticated;
grant all on public.course_catalog, public.student_course_selections to service_role;
grant select(catalog_course_id) on public.courses to authenticated;
create policy catalog_read on public.course_catalog for select to authenticated using (true);
create policy own_selections on public.student_course_selections for select to authenticated
  using (student_id = (select auth.uid()));

create function private.sync_catalog_membership(target_catalog uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare teaching public.courses%rowtype;
begin
  -- Callers hold the catalog row lock. Lock classes in a fixed order, matching
  -- session creation/closing, before assigning server-generated eligibility dates.
  for teaching in select * from public.courses where catalog_course_id = target_catalog and not is_archived order by id for update loop
    insert into public.course_enrollments(student_id, course_id, status, requested_at, approved_at)
      select s.student_id, teaching.id, 'APPROVED', s.selected_at, greatest(s.selected_at, clock_timestamp())
      from public.student_course_selections s where s.catalog_course_id = target_catalog
      on conflict(student_id, course_id) do update set status = 'APPROVED',
        approved_at = case when course_enrollments.status = 'APPROVED' then course_enrollments.approved_at
          else greatest(excluded.approved_at, course_enrollments.requested_at) end;
  end loop;
end;
$$;
revoke execute on function private.sync_catalog_membership(uuid) from public, anon, authenticated;
do $$ declare catalog_id uuid; begin
  for catalog_id in select id from public.course_catalog order by id loop
    perform private.sync_catalog_membership(catalog_id);
  end loop;
end; $$;

create function public.add_student_course(p_catalog_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_role('STUDENT');
begin
  perform 1 from public.course_catalog where id = p_catalog_id for update;
  if not found then raise exception 'Course not found.' using errcode = '22023'; end if;
  insert into public.student_course_selections(student_id, catalog_course_id)
    values(actor, p_catalog_id) on conflict(student_id, catalog_course_id) do nothing;
  perform private.sync_catalog_membership(p_catalog_id);
  return p_catalog_id;
end;
$$;

create function public.add_teaching_course(p_catalog_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  catalog public.course_catalog%rowtype;
  teaching public.courses%rowtype;
begin
  select * into catalog from public.course_catalog where id = p_catalog_id for update;
  if not found then raise exception 'Course not found.' using errcode = '22023'; end if;
  select * into teaching from public.courses where lecturer_id = actor and catalog_course_id = catalog.id for update;
  if found then
    if teaching.is_archived then raise exception 'You already have an archived class for this course.' using errcode = '22023'; end if;
  else
    insert into public.courses(lecturer_id, catalog_course_id, course_code, course_title, semester)
      values(actor, catalog.id, catalog.course_code, catalog.course_title, catalog.term) returning * into teaching;
  end if;
  perform private.sync_catalog_membership(catalog.id);
  return teaching.id;
end;
$$;

create function public.create_catalog_course(p_course_code text, p_course_title text, p_level integer, p_term text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); catalog_id uuid;
begin
  if p_level is null or p_level not in (100,200,300,400,500) then
    raise exception 'Choose a course level from 100L to 500L.' using errcode = '22023';
  end if;
  insert into public.course_catalog(course_code, course_title, level, term, source_kind, created_by)
    values(upper(regexp_replace(btrim(p_course_code), '[[:space:]]+', ' ', 'g')), btrim(p_course_title), p_level,
      nullif(btrim(p_term), ''), 'LECTURER', actor) returning id into catalog_id;
  return public.add_teaching_course(catalog_id);
exception
  when unique_violation then raise exception 'This course code is already in the catalogue. Search and add it from there.' using errcode = '23505';
  when check_violation or not_null_violation then raise exception 'Check the course code, title, level, and semester.' using errcode = '22023';
end;
$$;

-- Shared catalog labels cannot be changed through an individual teaching class.
create or replace function public.update_course(p_course_id uuid, p_course_code text, p_course_title text,
  p_description text default null, p_semester text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); target public.courses%rowtype;
begin
  select * into target from public.courses where id = p_course_id and lecturer_id = actor for update;
  if not found then raise exception 'Course not found or access denied.' using errcode = '42501'; end if;
  if target.is_archived then raise exception 'Archived courses cannot be edited.' using errcode = '22023'; end if;
  if p_course_code is distinct from target.course_code or p_course_title is distinct from target.course_title then
    raise exception 'The shared catalogue course code and title cannot be changed here.' using errcode = '22023';
  end if;
  update public.courses set description = nullif(btrim(p_description), ''), semester = nullif(btrim(p_semester), '') where id = target.id;
end;
$$;

create function public.catalog_course_lecturers(p_catalog_id uuid)
returns table(course_id uuid, lecturer_name text, semester text)
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := private.require_role('STUDENT');
begin
  if not exists(select 1 from public.student_course_selections where student_id = actor and catalog_course_id = p_catalog_id) then
    raise exception 'Add this course to view its lecturers.' using errcode = '42501';
  end if;
  return query select c.id, p.full_name, c.semester from public.courses c
    join public.profiles p on p.id = c.lecturer_id
    join public.course_enrollments e on e.course_id = c.id and e.student_id = actor and e.status = 'APPROVED'
    where c.catalog_course_id = p_catalog_id and not c.is_archived order by p.full_name;
end;
$$;

-- Old enrollment/approval/code endpoints are retired, including the old create
-- endpoint which could otherwise create a class outside the shared catalog.
do $$
declare legacy_signature text; legacy_function regprocedure;
begin
  foreach legacy_signature in array array[
    'public.create_course(text,text,text,text)',
    'public.request_course_enrollment(text)',
    'public.review_enrollment(uuid,public.enrollment_status)',
    'public.get_course_enrollment_code(uuid)',
    'public.regenerate_enrollment_code(uuid)'
  ] loop
    legacy_function := to_regprocedure(legacy_signature);
    if legacy_function is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', legacy_function);
    end if;
  end loop;
end;
$$;

create function public.start_attendance_session(p_course_id uuid, p_duration_minutes integer default 10)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); target public.courses%rowtype; session_id uuid; starts timestamptz;
begin
  if p_duration_minutes is null or p_duration_minutes not in (5,10,15,20) then
    raise exception 'Choose a duration of 5, 10, 15, or 20 minutes.' using errcode = '22023';
  end if;
  select * into target from public.courses where id = p_course_id and lecturer_id = actor for update;
  if not found then raise exception 'Course not found or access denied.' using errcode = '42501'; end if;
  if target.is_archived then raise exception 'Archived courses cannot start attendance.' using errcode = '22023'; end if;
  update public.attendance_sessions set status = 'CLOSED', closed_at = expires_at
    where course_id = target.id and status = 'ACTIVE' and expires_at <= clock_timestamp();
  if exists(select 1 from public.attendance_sessions where course_id = target.id and status = 'ACTIVE') then
    raise exception 'Attendance is already open for this course. Refresh to view it.' using errcode = '22023';
  end if;
  starts := clock_timestamp();
  insert into public.attendance_sessions(course_id, created_by_lecturer_id, started_at, expires_at)
    values(target.id, actor, starts, starts + make_interval(mins => p_duration_minutes)) returning id into session_id;
  return session_id;
end;
$$;

create function public.list_course_sessions(p_course_id uuid) returns setof public.attendance_sessions
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER');
begin
  perform 1 from public.courses where id = p_course_id and lecturer_id = actor for update;
  if not found then raise exception 'Course not found or access denied.' using errcode = '42501'; end if;
  update public.attendance_sessions set status = 'CLOSED', closed_at = expires_at
    where course_id = p_course_id and status = 'ACTIVE' and expires_at <= clock_timestamp();
  return query select * from public.attendance_sessions where course_id = p_course_id order by started_at desc;
end;
$$;

create function public.finish_attendance_session(p_session_id uuid, p_cancel boolean default false)
returns public.session_status language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); target_course uuid; target public.attendance_sessions%rowtype;
begin
  if p_cancel is null then raise exception 'Choose close or cancel.' using errcode = '22023'; end if;
  select s.course_id into target_course from public.attendance_sessions s join public.courses c on c.id = s.course_id
    where s.id = p_session_id and c.lecturer_id = actor;
  if not found then raise exception 'Session not found or access denied.' using errcode = '42501'; end if;
  perform 1 from public.courses where id = target_course for update;
  select * into target from public.attendance_sessions where id = p_session_id for update;
  if target.status <> 'ACTIVE' then return target.status; end if;
  if target.expires_at <= clock_timestamp() then
    update public.attendance_sessions set status = 'CLOSED', closed_at = expires_at where id = target.id;
    return 'CLOSED';
  end if;
  update public.attendance_sessions set status = case when p_cancel then 'CANCELLED'::public.session_status else 'CLOSED'::public.session_status end,
    closed_at = clock_timestamp() where id = target.id returning * into target;
  return target.status;
end;
$$;

create function public.active_student_sessions()
returns table(id uuid, course_id uuid, course_code text, course_title text, lecturer_name text,
  started_at timestamptz, expires_at timestamptz, checked_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := private.require_role('STUDENT');
begin
  return query select s.id, c.id, c.course_code, c.course_title, p.full_name, s.started_at, s.expires_at, r.checked_in_at
    from public.attendance_sessions s join public.courses c on c.id = s.course_id
    join public.profiles p on p.id = c.lecturer_id
    join public.course_enrollments e on e.course_id = c.id and e.student_id = actor and e.status = 'APPROVED' and e.approved_at <= s.started_at
    left join public.attendance_records r on r.attendance_session_id = s.id and r.student_id = actor
    where not c.is_archived and s.status = 'ACTIVE' and s.expires_at > now() order by s.started_at desc;
end;
$$;

create function public.session_register(p_session_id uuid)
returns table(student_id uuid, full_name text, matric_number text, checked_in_at timestamptz, attendance_status text)
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); target public.attendance_sessions%rowtype;
begin
  select s.* into target from public.attendance_sessions s join public.courses c on c.id = s.course_id
    where s.id = p_session_id and c.lecturer_id = actor;
  if not found then raise exception 'Session not found or access denied.' using errcode = '42501'; end if;
  return query select p.id, p.full_name, p.matric_number, r.checked_in_at,
    case when target.status = 'CANCELLED' then 'Cancelled' when r.id is not null then 'Present'
      when target.status = 'ACTIVE' and target.expires_at > now() then 'Awaiting check-in' else 'Absent' end
    from public.course_enrollments e join public.profiles p on p.id = e.student_id
    left join public.attendance_records r on r.student_id = e.student_id and r.attendance_session_id = target.id
    where e.course_id = target.course_id and e.status = 'APPROVED' and e.approved_at <= target.started_at order by p.full_name;
end;
$$;

revoke execute on function public.update_course(uuid,text,text,text,text), public.archive_course(uuid),
  public.add_student_course(uuid), public.add_teaching_course(uuid),
  public.create_catalog_course(text,text,integer,text), public.catalog_course_lecturers(uuid),
  public.start_attendance_session(uuid,integer), public.list_course_sessions(uuid),
  public.finish_attendance_session(uuid,boolean), public.active_student_sessions(), public.session_register(uuid)
  from public, anon, authenticated;
grant execute on function public.update_course(uuid,text,text,text,text), public.archive_course(uuid),
  public.add_student_course(uuid), public.add_teaching_course(uuid),
  public.create_catalog_course(text,text,integer,text), public.catalog_course_lecturers(uuid),
  public.start_attendance_session(uuid,integer), public.list_course_sessions(uuid),
  public.finish_attendance_session(uuid,boolean), public.active_student_sessions(), public.session_register(uuid)
  to authenticated;
notify pgrst, 'reload schema';
commit;
