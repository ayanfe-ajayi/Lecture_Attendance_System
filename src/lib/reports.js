import { supabase } from './supabase.js';
import { unwrap } from './courses.js';
export const studentReport = (catalogId = null) => unwrap(supabase.rpc('student_attendance_report', { p_catalog_id: catalogId }));
export const lecturerReport = courseId => unwrap(supabase.rpc('lecturer_attendance_report', { p_course_id: courseId }));
export const lecturerStudentHistory = (courseId, studentId) => unwrap(supabase.rpc('lecturer_student_attendance', { p_course_id: courseId, p_student_id: studentId }));
