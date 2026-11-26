import { supabase } from './supabase.js';

const catalogFields = 'id, course_code, course_title, level, term, source_kind, source_url';
const courseFields = 'id, catalog_course_id, course_code, course_title, description, semester, is_archived, lecturer_id, created_at';
export async function unwrap(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export const listCatalog = () => unwrap(supabase.from('course_catalog').select(catalogFields).order('level').order('course_code'));
export async function listCourses(profile) {
  if (profile.role === 'LECTURER') {
    const rows = await unwrap(supabase.from('courses').select(`${courseFields}, catalog:course_catalog(level, term)`)
      .eq('lecturer_id', profile.id).order('created_at', { ascending: false }));
    return rows.map(row => ({ ...row, level: row.catalog?.level, term: row.catalog?.term }));
  }
  const selections = await unwrap(supabase.from('student_course_selections')
    .select(`id, selected_at, course_catalog(${catalogFields})`).eq('student_id', profile.id).order('selected_at', { ascending: false }));
  return selections.filter(row => row.course_catalog).map(row => ({ ...row.course_catalog,
    catalog_course_id: row.course_catalog.id, is_archived: false,
    enrollment: { id: row.id, status: 'APPROVED', approved_at: row.selected_at } }));
}
export async function getCourse(id, profile) {
  const course = await unwrap(supabase.from('courses').select(courseFields).eq('id', id).single());
  if (profile.role === 'STUDENT') {
    course.enrollment = await unwrap(supabase.from('course_enrollments').select('id, status, approved_at')
      .eq('course_id', id).eq('student_id', profile.id).single());
  }
  return course;
}
export async function getSelectedCourse(catalogId, studentId) {
  const selection = await unwrap(supabase.from('student_course_selections')
    .select(`selected_at, course_catalog(${catalogFields})`).eq('catalog_course_id', catalogId).eq('student_id', studentId).single());
  const lecturers = await unwrap(supabase.rpc('catalog_course_lecturers', { p_catalog_id: catalogId }));
  return { ...selection.course_catalog, selected_at: selection.selected_at, lecturers };
}
export const courseHref = (course, role) => role === 'STUDENT' ? `/courses/catalog/${course.id}` : `/courses/${course.id}`;
export const addCatalogCourse = (id, role) => unwrap(supabase.rpc(role === 'LECTURER' ? 'add_teaching_course' : 'add_student_course', { p_catalog_id: id }));
export const listRoster = courseId => unwrap(supabase.from('course_enrollments')
  .select('id, student_id, status, approved_at, student:profiles!course_enrollments_student_id_fkey(full_name, matric_number)')
  .eq('course_id', courseId).eq('status', 'APPROVED').order('approved_at'));
export const createCourse = fields => unwrap(supabase.rpc('create_catalog_course', {
  p_course_code: fields.courseCode.trim().replace(/\s+/g, ' ').toUpperCase(),
  p_course_title: fields.courseTitle.trim(), p_level: Number(fields.level), p_term: fields.term || null,
}));
export const updateCourse = (id, fields) => unwrap(supabase.rpc('update_course', {
  p_course_id: id, p_course_code: fields.courseCode, p_course_title: fields.courseTitle,
  p_description: fields.description.trim() || null, p_semester: fields.semester.trim() || null,
}));
export const archiveCourse = id => unwrap(supabase.rpc('archive_course', { p_course_id: id }));
