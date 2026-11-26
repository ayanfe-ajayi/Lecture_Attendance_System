import { useCallback, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, RefreshCw } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useResource } from '../hooks/useResource.js';
import { getCourse, listRoster } from '../lib/courses.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from '../components/Feedback.jsx';
import { StudentRoster } from '../components/StudentRoster.jsx';
import { AttendancePanel } from '../components/AttendancePanel.jsx';
import { CourseStatus } from './CoursesPage.jsx';
import { CourseSettings } from './CourseSettings.jsx';
import { formatCourseTitle } from '../lib/course-display.js';
import { CourseReports } from '../components/CourseReports.jsx';

export function CourseDetailPage() {
  const { courseId } = useParams();
  const { profile } = useAuth();
  const lecturer = profile.role === 'LECTURER';
  const location = useLocation();
  const [message, setMessage] = useState(location.state?.message ?? '');
  const [searchParams, setSearchParams] = useSearchParams();
  const selected = searchParams.get('tab');
  const tab = ['attendance', 'reports', 'settings'].includes(selected) ? selected : 'students';
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    const course = await getCourse(courseId, profile);
    const roster = lecturer ? await listRoster(courseId) : [];
    return { course, roster };
  }, [courseId, profile.id, lecturer]);
  const { data, error, loading, reload } = useResource(load);
  const notFound = error?.code === 'PGRST116' || error?.code === '22P02';
  if (!data || data.course.id !== courseId) return <><Link className="back-link" to="/courses">Back to courses</Link>{loading ? <div className="loading-panel" role="status"><span className="loader" />Loading course…</div> : <section className="panel"><h1>{notFound ? 'Course not found' : 'Unable to load course'}</h1><Feedback error={notFound ? 'This course is unavailable or you don’t have access.' : error && friendlyError(error)} /><button className="button" onClick={reload}>Try again</button></section>}</>;
  const { course, roster } = data;
  const approved = roster.filter(row => row.status === 'APPROVED');
  const list = approved;
  const visible = list.filter(row => `${row.student?.full_name ?? ''} ${row.student?.matric_number ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  function saved(notice) { setMessage(notice); reload(); }

  return <><Link className="back-link" to="/courses">Back to courses</Link><div className="page-heading"><div><h1>{course.course_code}</h1><p>{formatCourseTitle(course.course_title)}</p></div><div className="heading-actions"><CourseStatus course={course} />{lecturer && !course.is_archived && tab !== 'attendance' && <button className="button primary" onClick={() => setSearchParams({ tab: 'attendance' })}>Attendance</button>}<button className="button refresh" aria-label="Refresh course" onClick={reload} disabled={loading}><RefreshCw size={17} /></button></div></div>
    <Feedback error={error && friendlyError(error)} message={message} />
    {!lecturer ? <section className="panel"><h2>Course overview</h2>{course.description && <p className="course-description">{course.description}</p>}{course.enrollment?.status === 'APPROVED' && <p className="course-description">Enrolled since {new Date(course.enrollment.approved_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>}{course.is_archived && <p className="course-description">This course is archived.</p>}</section> : <>
      <nav className="course-tabs" aria-label="Course sections">{[['students', 'Students', approved.length], ['attendance', 'Attendance'], ['reports', 'Reports'], ['settings', 'Settings']].map(([value, label, count]) => <button key={value} className={tab === value ? 'selected' : ''} aria-current={tab === value ? 'page' : undefined} onClick={() => { setSearch(''); setSearchParams(value === 'students' ? {} : { tab: value }); }}>{label}{count !== undefined && <span>{count}</span>}</button>)}</nav>
      {tab === 'settings' ? <CourseSettings course={course} onSaved={saved} /> : tab === 'attendance' ? <AttendancePanel course={course} /> : tab === 'reports' ? <CourseReports key={course.id} course={course} /> : <section className="panel"><div className="list-heading"><h2>Enrolled students</h2><label><span className="sr-only">Search students</span><input type="search" placeholder="Search students" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
        {visible.length ? <StudentRoster rows={visible} /> : <div className="empty-state"><span className="empty-icon"><BookOpen size={26} /></span><h3>{search ? 'No matching students' : 'No enrolled students yet'}</h3></div>}
      </section>}
    </>}
  </>;
}
