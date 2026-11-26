import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarCheck, RefreshCw, Users } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useResource } from '../hooks/useResource.js';
import { supabase } from '../lib/supabase.js';
import { listCourses, courseHref } from '../lib/courses.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from '../components/Feedback.jsx';
import { ActiveSessions } from '../components/ActiveSessions.jsx';
import { formatCourseTitle } from '../lib/course-display.js';

export function OverviewPage() {
  const { profile } = useAuth();
  const lecturer = profile.role === 'LECTURER';
  const load = useCallback(async () => {
    const [courses, second, third] = await Promise.all([
      listCourses(profile),
      lecturer ? supabase.from('course_enrollments').select('student_id').eq('status', 'APPROVED')
        : supabase.from('attendance_records').select('id', { count: 'exact', head: true }).eq('student_id', profile.id),
      lecturer ? supabase.from('attendance_sessions').select('id', { count: 'exact', head: true }).eq('status', 'CLOSED') : Promise.resolve({ count: 0 }),
    ]);
    if (second.error || third.error) throw second.error ?? third.error;
    return { courses, second: lecturer ? new Set(second.data.map(row => row.student_id)).size : second.count, third: third.count };
  }, [profile.id, lecturer]);
  const { data, error, loading, reload } = useResource(load);
  return <><div className="page-heading"><h1>Hello, {profile.full_name.split(' ')[0]}.</h1><button className="button refresh" aria-label="Refresh overview" onClick={reload} disabled={loading}><RefreshCw size={17} />Refresh</button></div><Feedback error={error && friendlyError(error)} />
    {loading ? <div className="loading-panel" role="status"><span className="loader" />Loading overview…</div> : data && <>
      <div className={`stats-grid ${lecturer ? '' : 'two-stats'}`}><Stat icon={BookOpen} title="Your courses" value={data.courses.filter(course => !course.is_archived).length} /><Stat icon={lecturer ? Users : CalendarCheck} title={lecturer ? 'Students' : 'Recorded check-ins'} value={data.second} />{lecturer && <Stat icon={CalendarCheck} title="Completed sessions" value={data.third} />}</div>
      {!lecturer && <ActiveSessions />}
      <section className="panel courses-panel"><div className="panel-heading"><h2>Your courses</h2><Link to="/courses">View courses</Link></div>{data.courses.length ? <div className="course-list">{data.courses.map(course => <div className="course-row" key={course.id}><span className="course-icon"><BookOpen size={20} /></span><div><strong><Link to={courseHref(course, profile.role)}>{course.course_code}</Link></strong><span>{formatCourseTitle(course.course_title)}</span></div>{course.is_archived && <span className="status-tag">Archived</span>}</div>)}</div> : <div className="empty-state"><h3>No courses yet</h3><Link className="button primary spaced-button" to="/courses/browse">Add courses</Link></div>}</section>
    </>}{error && <button className="button" onClick={reload}>Retry</button>}
  </>;
}
function Stat({ icon: Icon, title, value }) {
  return <section className="stat"><span className="stat-icon"><Icon size={20} /></span><span className="stat-title">{title}</span><strong>{value}</strong></section>;
}
