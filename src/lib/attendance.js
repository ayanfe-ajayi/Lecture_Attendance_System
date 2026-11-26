import { supabase } from './supabase.js';
import { unwrap } from './courses.js';
export const listSessions = courseId => unwrap(supabase.rpc('list_course_sessions', { p_course_id: courseId }));
export const startSession = (courseId, duration) => unwrap(supabase.rpc('start_attendance_session', { p_course_id: courseId, p_duration_minutes: Number(duration) }));
export const finishSession = (id, cancel = false) => unwrap(supabase.rpc('finish_attendance_session', { p_session_id: id, p_cancel: cancel }));
export const sessionRegister = id => unwrap(supabase.rpc('session_register', { p_session_id: id }));
export const activeStudentSessions = () => unwrap(supabase.rpc('active_student_sessions'));
export async function sessionQr(id) {
  const data = await unwrap(supabase.rpc('attendance_qr_token', { p_session_id: id }));
  return { ...data, received_at: Date.now() };
}
export async function checkInAttendance(sessionId, token) {
  const result = await unwrap(supabase.rpc('check_in_attendance', { p_session_id: sessionId, p_token: token }));
  if (result?.error) throw new Error(result.error);
  if (!['CHECKED_IN', 'ALREADY_CHECKED_IN'].includes(result?.status) || !result.checked_in_at) throw new Error('Check-in could not be confirmed. Please try again.');
  return result;
}
export { effectiveSessionStatus, remainingTime, formatTime } from './session-utils.js';
