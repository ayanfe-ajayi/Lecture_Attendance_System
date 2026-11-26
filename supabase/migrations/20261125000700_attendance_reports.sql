-- Stage 5: protected reports. Read-only: absence is calculated, never stored.
begin;

create function public.student_attendance_report(p_catalog_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := private.require_role('STUDENT'); result jsonb;
begin
  if p_catalog_id is not null and not exists(select 1 from public.student_course_selections
    where student_id = actor and catalog_course_id = p_catalog_id) then
    raise exception 'Course not found in your courses.' using errcode = '42501';
  end if;
  with selected as (
    select cat.id as catalog_course_id, cat.course_code, cat.course_title
    from public.student_course_selections sc join public.course_catalog cat on cat.id = sc.catalog_course_id
    where sc.student_id = actor and (p_catalog_id is null or cat.id = p_catalog_id)
  ), history as (
    select s.id, c.id as course_id, c.catalog_course_id, cat.course_code, cat.course_title,
      p.full_name as lecturer_name, s.started_at, s.expires_at, s.closed_at, r.checked_in_at,
      case when s.status = 'ACTIVE' and s.expires_at <= now() then 'CLOSED' else s.status::text end as status,
      case when s.status = 'CANCELLED' then 'Cancelled'
        when r.id is not null then 'Present'
        when s.status = 'CLOSED' or s.expires_at <= now() then 'Absent'
        else 'Awaiting check-in' end as attendance_status,
      (s.status <> 'CANCELLED' and (s.status = 'CLOSED' or s.expires_at <= now())) as completed
    from selected cat join public.courses c on c.catalog_course_id = cat.catalog_course_id
    join public.course_enrollments e on e.course_id = c.id and e.student_id = actor and e.status = 'APPROVED'
    join public.attendance_sessions s on s.course_id = c.id and e.approved_at <= s.started_at
    join public.profiles p on p.id = c.lecturer_id
    left join public.attendance_records r on r.attendance_session_id = s.id and r.student_id = actor
  ), counts as (
    select cat.catalog_course_id, cat.course_code, cat.course_title,
      count(h.id) filter(where h.completed) as eligible_sessions,
      count(h.id) filter(where h.completed and h.attendance_status = 'Present') as present,
      count(h.id) filter(where h.completed and h.attendance_status = 'Absent') as absent
    from selected cat left join history h on h.catalog_course_id = cat.catalog_course_id
    group by cat.catalog_course_id, cat.course_code, cat.course_title
  ), summaries as (
    select counts.*, round(100.0 * present / nullif(eligible_sessions, 0), 1) as percentage from counts
  )
  select jsonb_build_object(
    'summaries', coalesce((select jsonb_agg(to_jsonb(x) order by x.course_code) from summaries x), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(to_jsonb(h) - 'completed' order by h.started_at desc, h.id) from history h), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create function public.lecturer_attendance_report(p_course_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); result jsonb;
begin
  if not exists(select 1 from public.courses c where c.id = p_course_id and c.lecturer_id = actor) then
    raise exception 'Course not found or access denied.' using errcode = '42501';
  end if;
  with sessions as (
    select s.id, s.started_at, s.expires_at, s.closed_at,
      case when s.status = 'ACTIVE' and s.expires_at <= now() then 'CLOSED' else s.status::text end as status
    from public.attendance_sessions s where s.course_id = p_course_id
  ), students as (
    select p.id as student_id, p.full_name, p.matric_number, e.approved_at
    from public.course_enrollments e join public.profiles p on p.id = e.student_id
    where e.course_id = p_course_id and e.status = 'APPROVED'
  ), eligible as (
    select s.id as session_id, st.student_id, s.status, r.checked_in_at
    from sessions s join students st on st.approved_at <= s.started_at
    left join public.attendance_records r on r.attendance_session_id = s.id and r.student_id = st.student_id
  ), student_counts as (
    select st.student_id, st.full_name, st.matric_number,
      count(e.session_id) filter(where e.status = 'CLOSED') as eligible_sessions,
      count(e.session_id) filter(where e.status = 'CLOSED' and e.checked_in_at is not null) as present,
      count(e.session_id) filter(where e.status = 'CLOSED' and e.checked_in_at is null) as absent
    from students st left join eligible e on e.student_id = st.student_id
    group by st.student_id, st.full_name, st.matric_number
  ), student_summaries as (
    select sc.*, round(100.0 * present / nullif(eligible_sessions, 0), 1) as percentage from student_counts sc
  ), session_summaries as (
    select s.*, count(e.student_id) as eligible_students,
      count(e.student_id) filter(where s.status <> 'CANCELLED' and e.checked_in_at is not null) as present,
      count(e.student_id) filter(where s.status = 'CLOSED' and e.checked_in_at is null) as absent,
      count(e.student_id) filter(where s.status = 'ACTIVE' and e.checked_in_at is null) as awaiting
    from sessions s left join eligible e on e.session_id = s.id
    group by s.id, s.started_at, s.expires_at, s.closed_at, s.status
  )
  select jsonb_build_object(
    'students', coalesce((select jsonb_agg(to_jsonb(st) order by st.full_name, st.student_id) from student_summaries st), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(to_jsonb(s) order by s.started_at desc, s.id) from session_summaries s), '[]'::jsonb),
    'completed_sessions', (select count(*) from sessions where status = 'CLOSED')
  ) into result;
  return result;
end;
$$;

create function public.lecturer_student_attendance(p_course_id uuid, p_student_id uuid)
returns table(id uuid, started_at timestamptz, expires_at timestamptz, status text,
  attendance_status text, checked_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := private.require_role('LECTURER'); approved timestamptz;
begin
  if not exists(select 1 from public.courses c where c.id = p_course_id and c.lecturer_id = actor) then
    raise exception 'Course not found or access denied.' using errcode = '42501';
  end if;
  select e.approved_at into approved from public.course_enrollments e
    where e.course_id = p_course_id and e.student_id = p_student_id and e.status = 'APPROVED';
  if not found then raise exception 'Student not found in this class.' using errcode = '42501'; end if;
  return query select s.id, s.started_at, s.expires_at,
    case when s.status = 'ACTIVE' and s.expires_at <= now() then 'CLOSED' else s.status::text end,
    case when s.status = 'CANCELLED' then 'Cancelled' when r.id is not null then 'Present'
      when s.status = 'CLOSED' or s.expires_at <= now() then 'Absent' else 'Awaiting check-in' end,
    r.checked_in_at
    from public.attendance_sessions s left join public.attendance_records r
      on r.attendance_session_id = s.id and r.student_id = p_student_id
    where s.course_id = p_course_id and s.started_at >= approved order by s.started_at desc, s.id;
end;
$$;

revoke all on function public.student_attendance_report(uuid), public.lecturer_attendance_report(uuid),
  public.lecturer_student_attendance(uuid,uuid) from public, anon, authenticated;
grant execute on function public.student_attendance_report(uuid), public.lecturer_attendance_report(uuid),
  public.lecturer_student_attendance(uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
