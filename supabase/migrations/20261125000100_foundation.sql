-- Stage 1: hosted Supabase foundation. Apply once in the project's SQL Editor.
-- Supabase Auth owns identities/passwords; profiles contain application data only.
begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create type public.account_role as enum ('STUDENT', 'LECTURER');
create type public.enrollment_status as enum ('PENDING', 'APPROVED', 'REJECTED');
create type public.session_status as enum ('ACTIVE', 'CLOSED', 'CANCELLED');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 100),
  matric_number text unique,
  role public.account_role not null default 'STUDENT',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_matric_number check (matric_number is null or matric_number ~ '^[A-Z0-9/._-]{5,30}$'),
  constraint student_requires_matric check (role <> 'STUDENT' or matric_number is not null)
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references public.profiles(id) on delete restrict,
  course_code text not null check (char_length(btrim(course_code)) between 2 and 30),
  course_title text not null check (char_length(btrim(course_title)) between 2 and 200),
  description text check (char_length(description) <= 2000),
  semester text check (char_length(semester) <= 100),
  -- Enrollment codes will be handled through authorized database functions in Stage 2.
  enrollment_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lecturer_id, course_code)
);

create table public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  status public.enrollment_status not null default 'PENDING',
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (student_id, course_id),
  constraint approval_timestamp check (
    (status = 'APPROVED' and approved_at is not null and approved_at >= requested_at)
    or (status <> 'APPROVED' and approved_at is null)
  )
);

create table public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete restrict,
  created_by_lecturer_id uuid not null references public.profiles(id) on delete restrict,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  status public.session_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  constraint valid_session_window check (expires_at > started_at),
  constraint valid_closed_at check (closed_at is null or closed_at >= started_at),
  constraint session_state_matches_close check (
    (status = 'ACTIVE' and closed_at is null) or
    (status in ('CLOSED', 'CANCELLED') and closed_at is not null)
  )
);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  attendance_session_id uuid not null references public.attendance_sessions(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  checked_in_at timestamptz not null default now(),
  unique (attendance_session_id, student_id)
);

create unique index one_active_session_per_course on public.attendance_sessions(course_id) where status = 'ACTIVE';
create index enrollment_student_status on public.course_enrollments(student_id, status);
create index enrollment_course_status on public.course_enrollments(course_id, status);
create index sessions_course_started on public.attendance_sessions(course_id, started_at desc);
create index records_student_time on public.attendance_records(student_id, checked_in_at desc);

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger profiles_updated before update on public.profiles for each row execute function private.touch_updated_at();
create trigger courses_updated before update on public.courses for each row execute function private.touch_updated_at();

create function private.create_auth_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  assigned_role public.account_role := 'STUDENT';
begin
  -- raw_app_meta_data is admin-controlled. Never trust a role in raw_user_meta_data.
  if new.raw_app_meta_data ->> 'role' = 'LECTURER' then
    assigned_role := 'LECTURER';
  end if;
  insert into public.profiles (id, full_name, matric_number, role)
  values (new.id, btrim(new.raw_user_meta_data ->> 'full_name'),
    nullif(upper(btrim(new.raw_user_meta_data ->> 'matric_number')), ''), assigned_role);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function private.create_auth_profile();

-- SECURITY DEFINER lookup helpers prevent recursive RLS evaluation.
-- They use a fixed search_path and return booleans only.
create function private.owns_course(target_course uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.courses where id = target_course and lecturer_id = (select auth.uid()));
$$;
create function private.can_read_course(target_course uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.courses where id = target_course and lecturer_id = (select auth.uid()))
    or exists(select 1 from public.course_enrollments where course_id = target_course and student_id = (select auth.uid()));
$$;
create function private.can_read_session(target_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.attendance_sessions s join public.courses c on c.id = s.course_id
    where s.id = target_session and (
      c.lecturer_id = (select auth.uid()) or exists (
        select 1 from public.course_enrollments e where e.course_id = c.id
          and e.student_id = (select auth.uid()) and e.status = 'APPROVED' and e.approved_at <= s.started_at
      )
    )
  );
$$;
create function private.can_read_student(target_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.course_enrollments e join public.courses c on c.id = e.course_id
    where e.student_id = target_student and c.lecturer_id = (select auth.uid())
  );
$$;

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.course_enrollments enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;

revoke all on public.profiles, public.courses, public.course_enrollments,
  public.attendance_sessions, public.attendance_records from anon, authenticated;
grant select on public.profiles, public.course_enrollments, public.attendance_sessions, public.attendance_records to authenticated;
-- The enrollment code is private to controlled functions; never expose it through a student SELECT.
grant select (id, lecturer_id, course_code, course_title, description, semester, is_archived, created_at, updated_at) on public.courses to authenticated;
grant update (full_name, matric_number) on public.profiles to authenticated;
grant all on public.profiles, public.courses, public.course_enrollments, public.attendance_sessions, public.attendance_records to service_role;

create policy profile_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.can_read_student(id));
create policy profile_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy course_read on public.courses for select to authenticated
  using (private.can_read_course(id));
create policy enrollment_read on public.course_enrollments for select to authenticated
  using (student_id = (select auth.uid()) or private.owns_course(course_id));
create policy session_read on public.attendance_sessions for select to authenticated
  using (private.can_read_session(id));
create policy record_read on public.attendance_records for select to authenticated
  using (student_id = (select auth.uid()) or exists (
    select 1 from public.attendance_sessions s where s.id = attendance_session_id and private.owns_course(s.course_id)
  ));

-- No client writes to courses, enrollment, sessions, or records in Stage 1.
-- Later stages add narrowly scoped RPCs instead of broad INSERT/UPDATE policies.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.owns_course(uuid), private.can_read_course(uuid),
  private.can_read_session(uuid), private.can_read_student(uuid) to authenticated;

commit;
