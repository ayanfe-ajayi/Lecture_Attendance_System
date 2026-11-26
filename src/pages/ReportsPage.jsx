import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useResource } from '../hooks/useResource.js';
import { listCourses } from '../lib/courses.js';
import { formatCourseTitle } from '../lib/course-display.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from '../components/Feedback.jsx';
import { StudentHistory } from '../components/StudentHistory.jsx';
import { CourseReports } from '../components/CourseReports.jsx';

export function ReportsPage() {
  const { profile } = useAuth();
  return <><div className="page-heading"><h1>{profile.role === 'LECTURER' ? 'Reports' : 'Attendance history'}</h1></div>{profile.role === 'LECTURER' ? <LecturerReports /> : <StudentHistory />}</>;
}
function LecturerReports() {
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const load = useCallback(() => listCourses(profile), [profile.id]);
  const { data, error, loading, reload } = useResource(load);
  const course = data?.find(row => row.id === params.get('course')) ?? data?.[0];
  return <><Feedback error={error && friendlyError(error)} />{loading ? <div className="loading-panel" role="status"><span className="loader" />Loading courses…</div> : course ? <><label className="report-course-filter">Course<select value={course.id} onChange={event => setParams({ course: event.target.value })}>{data.map(row => <option key={row.id} value={row.id}>{row.course_code} — {formatCourseTitle(row.course_title)}{row.is_archived ? ' (Archived)' : ''}</option>)}</select></label><CourseReports key={course.id} course={course} /></> : data && <section className="panel empty-state"><h2>No courses yet</h2><Link className="button spaced-button" to="/courses/browse">Browse courses</Link></section>}{error && <button className="button" onClick={reload}>Retry</button>}</>;
}
