import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Plus, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useResource } from '../hooks/useResource.js';
import { listCourses, courseHref } from '../lib/courses.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from '../components/Feedback.jsx';
import { formatCourseTitle } from '../lib/course-display.js';

export function CourseStatus({ course }) {
  return <span className="status-tag">{course.is_archived ? 'Archived' : course.enrollment ? 'Added' : 'Teaching'}</span>;
}
export function CoursesPage() {
  const { profile } = useAuth();
  const load = useCallback(() => listCourses(profile), [profile.id, profile.role]);
  const { data: courses, error, loading, reload } = useResource(load);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('CURRENT');
  const visible = (courses ?? []).filter(course => `${course.course_code} ${formatCourseTitle(course.course_title)}`.toLowerCase().includes(search.toLowerCase().trim())
    && (filter === 'ALL' || (filter === 'ARCHIVED' ? course.is_archived : !course.is_archived)));
  return <><div className="page-heading"><h1>Courses</h1><div className="heading-actions"><button className="button refresh" aria-label="Refresh courses" onClick={reload} disabled={loading}><RefreshCw size={17} /></button><Link className="button primary" to="/courses/browse"><Plus size={18} />Add courses</Link></div></div>
    <Feedback error={error && friendlyError(error)} />
    <div className="course-filters"><label className="search-field"><span className="sr-only">Search your courses</span><Search size={19} aria-hidden="true" /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search your courses" /></label>{profile.role === 'LECTURER' && <label><span className="sr-only">Filter courses</span><select value={filter} onChange={event => setFilter(event.target.value)}><option value="CURRENT">Current courses</option><option value="ARCHIVED">Archived</option><option value="ALL">All courses</option></select></label>}</div>
    {loading ? <div className="loading-panel" role="status"><span className="loader" />Loading courses…</div> : courses && (visible.length ? <div className="course-grid">{visible.map(course => <article className="panel course-card" key={course.id}><div className="course-card-top"><span className="course-icon"><BookOpen size={22} /></span><CourseStatus course={course} /></div><h2><Link to={courseHref(course, profile.role)}>{course.course_code}</Link></h2><p className="course-title">{formatCourseTitle(course.course_title)}</p><p className="course-semester">{course.level ? `${course.level}L` : null}</p><Link className="course-open" to={courseHref(course, profile.role)}>View course</Link></article>)}</div> : <section className="panel empty-state"><span className="empty-icon"><BookOpen size={26} /></span><h2>{courses.length ? 'No matching courses' : 'No courses yet'}</h2>{!courses.length && <Link className="button primary spaced-button" to="/courses/browse">Browse courses</Link>}</section>)}
  </>;
}
