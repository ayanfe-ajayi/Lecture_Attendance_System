-- Allow time to sign in after opening an attendance link with a phone camera.
-- Codes still rotate every 15 seconds and never outlive their session.
-- Each code can be used for up to two minutes; eligibility and student-only
-- check-in validation remain enforced by check_in_attendance.
begin;

create or replace function public.attendance_qr_token(p_session_id uuid) returns jsonb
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
      least(target.expires_at, to_timestamp(current_rotation * 15) + interval '2 minutes'))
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

notify pgrst, 'reload schema';
commit;

