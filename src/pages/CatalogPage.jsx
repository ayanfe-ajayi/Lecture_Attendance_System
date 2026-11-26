import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Check, Plus, Search } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useResource } from '../hooks/useResource.js';
import { addCatalogCourse, listCatalog, listCourses } from '../lib/courses.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from '../components/Feedback.jsx';
import { formatCourseTitle } from '../lib/course-display.js';
export function CatalogPage() {
  const { profile } = useAuth();
  const load = useCallback(async () => {
    const [catalog, mine] = await Promise.all([listCatalog(), listCourses(profile)]);
    return { catalog, mine };
  }, [profile.id, profile.role]);
  const { data, error, loading, reload } = useResource(load);
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('ALL');
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const mine = new Set((data?.mine ?? []).map(course => course.catalog_course_id));
  const visible = (data?.catalog ?? []).filter(course => (level === 'ALL' || course.level === Number(level))
    && `${course.course_code} ${formatCourseTitle(course.course_title)}`.toLowerCase().includes(search.trim().toLowerCase()));
  async function add(course) {
    setBusy(course.id); setActionError(''); setNotice('');
    try { await addCatalogCourse(course.id, profile.role); setNotice(`${course.course_code} added to your courses.`); reload(); }
    catch (issue) { setActionError(friendlyError(issue)); }
    finally { setBusy(null); }
  }
  return <><Link className="back-link" to="/courses">Back to your courses</Link><div className="page-heading"><h1>Course catalogue</h1>{profile.role === 'LECTURER' && <Link className="button" to="/courses/new"><Plus size={18} />Add missing course</Link>}</div><Feedback error={error ? friendlyError(error) : actionError} message={notice} />
    <div className="catalog-filters"><label className="search-field"><span className="sr-only">Search catalogue</span><Search size={19} aria-hidden="true" /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Course code or title" /></label><label><span className="sr-only">Course level</span><select value={level} onChange={event => setLevel(event.target.value)}><option value="ALL">All levels</option>{[100,200,300,400,500].map(value => <option key={value} value={value}>{value}L</option>)}</select></label></div>
    {loading ? <div className="loading-panel" role="status"><span className="loader" />Loading catalogue…</div> : data && <section className="panel"><p className="catalog-count" role="status">{visible.length} courses</p>{visible.length ? <div className="catalog-list">{visible.map(course => <article className="catalog-row" key={course.id}><span className="course-icon"><BookOpen size={20} /></span><div className="catalog-course-copy"><h2>{course.course_code}</h2><p>{formatCourseTitle(course.course_title)}</p><span className="course-semester">{course.level ? `${course.level}L` : null}</span></div><button className={`button ${mine.has(course.id) ? '' : 'primary'}`} disabled={busy !== null || mine.has(course.id)} onClick={() => add(course)}>{mine.has(course.id) ? <><Check size={17} />Added</> : busy === course.id ? 'Adding…' : 'Add course'}</button></article>)}</div> : <div className="empty-state"><h2>No matching courses</h2>{level === '500' && <p>No 500L courses have been added yet.</p>}</div>}</section>}
  </>;
}
