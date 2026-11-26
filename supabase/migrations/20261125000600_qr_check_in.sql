-- Stage 4: short-lived, opaque QR challenges and transactional attendance.
-- Run once after migrations 001, 003, 004, and 005.
begin;

create table private.attendance_qr_challenges (
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  rotation bigint not null,
  token text not null check (token ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  primary key (session_id, rotation)
);
create table private.attendance_scan_limits (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);
revoke all on private.attendance_qr_challenges, private.attendance_scan_limits
  from public, anon, authenticated, service_role;
alter table private.attendance_qr_challenges enable row level security;
alter table private.attendance_scan_limits enable row level security;

create function public.attendance_qr_token(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('LECTURER');
  class_id uuid;
  target public.attendance_sessions%rowtype;
  challenge private.attendance_qr_challenges%rowtype;
  issued_at timestamptz;
  current_rotation bigint;
begin
  select s.course_id into class_id from public.attendance_sessions s
    join public.courses c on c.id = s.course_id
    where s.id = p_session_id and c.lecturer_id = actor;
  if not found then raise exception 'Session not found or access denied.' using errcode = '42501'; end if;
  -- Match the course -> session lock order used by close, archive and enrollment.
  perform 1 from public.courses where id = class_id and not is_archived for update;
  if not found then raise exception 'This course is archived.' using errcode = '22023'; end if;
  select * into target from public.attendance_sessions where id = p_session_id for update;
  issued_at := clock_timestamp();
  if target.status <> 'ACTIVE' or target.expires_at <= issued_at then
    raise exception 'Attendance is closed. Refresh the session.' using errcode = '22023';
  end if;
  current_rotation := floor(extract(epoch from issued_at) / 15)::bigint;
  delete from private.attendance_qr_challenges where session_id = target.id and expires_at <= issued_at;
  insert into private.attendance_qr_challenges(session_id, rotation, token, expires_at)
    values(target.id, current_rotation,
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      least(target.expires_at, to_timestamp((current_rotation + 2) * 15)))
    on conflict(session_id, rotation) do nothing;
  select * into challenge from private.attendance_qr_challenges
    where session_id = target.id and rotation = current_rotation;
  return jsonb_build_object(
    'payload', 'smartattend:v1:' || target.id::text || ':' || challenge.token,
    'expires_at', challenge.expires_at,
    'rotates_at', least(target.expires_at, to_timestamp((current_rotation + 1) * 15)),
    'server_now', issued_at);
end;
$$;

create function public.check_in_attendance(p_session_id uuid, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.require_role('STUDENT');
  checked_at timestamptz;
  class_id uuid;
  class_code text;
  target public.attendance_sessions%rowtype;
  previous_check_in timestamptz;
  scan_attempts integer;
  attempt_at timestamptz := clock_timestamp();
begin
  -- Return expected failures as JSON so this counter commits even for bad scans.
  -- Raising an exception would roll back the limit and allow unlimited guesses.
  insert into private.attendance_scan_limits as limits(student_id, window_started_at, attempts)
    values(actor, attempt_at, 1)
    on conflict(student_id) do update set
      attempts = case when limits.window_started_at <= attempt_at - interval '1 minute'
        then 1 else least(limits.attempts + 1, 11) end,
      window_started_at = case when limits.window_started_at <= attempt_at - interval '1 minute'
        then attempt_at else limits.window_started_at end
    returning attempts into scan_attempts;
  if scan_attempts > 10 then
    return jsonb_build_object('error', 'Too many scan attempts. Wait a minute before trying again.');
  end if;
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('error', 'This is not a valid attendance QR code.');
  end if;
  select course_id into class_id from public.attendance_sessions where id = p_session_id;
  if not found then return jsonb_build_object('error', 'Attendance session not found.'); end if;
  select course_code into class_code from public.courses where id = class_id and not is_archived for update;
  if not found then return jsonb_build_object('error', 'This course is archived.'); end if;
  select * into target from public.attendance_sessions where id = p_session_id for update;
  checked_at := clock_timestamp();
  if target.status <> 'ACTIVE' or target.expires_at <= checked_at then
    return jsonb_build_object('error', 'Attendance is closed. You can no longer check in.');
  end if;
  if not exists(select 1 from public.course_enrollments e where e.course_id = class_id
    and e.student_id = actor and e.status = 'APPROVED' and e.approved_at <= target.started_at) then
    return jsonb_build_object('error', 'You must have added this course before attendance started.');
  end if;
  -- An acknowledged retry can report an existing record, never create another.
  select checked_in_at into previous_check_in from public.attendance_records
    where attendance_session_id = target.id and student_id = actor;
  if found then
    return jsonb_build_object('status', 'ALREADY_CHECKED_IN', 'checked_in_at', previous_check_in, 'course_code', class_code);
  end if;
  if not exists(select 1 from private.attendance_qr_challenges q where q.session_id = target.id
    and q.token = p_token and q.expires_at > checked_at) then
    return jsonb_build_object('error', 'The QR code is invalid or expired. Scan the lecturer’s current code.');
  end if;
  insert into public.attendance_records(attendance_session_id, student_id, checked_in_at)
    values(target.id, actor, checked_at);
  return jsonb_build_object('status', 'CHECKED_IN', 'checked_in_at', checked_at, 'course_code', class_code);
end;
$$;

revoke all on function public.attendance_qr_token(uuid), public.check_in_attendance(uuid,text)
  from public, anon, authenticated;
grant execute on function public.attendance_qr_token(uuid), public.check_in_attendance(uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;
