import { useCallback } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useResource } from '../hooks/useResource.js';
import { getSelectedCourse } from '../lib/courses.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from '../components/Feedback.jsx';
import { formatCourseTitle } from '../lib/course-display.js';
import { StudentHistory } from '../components/StudentHistory.jsx';
export function SelectedCoursePage() {
  const { profile } = useAuth();
  const { catalogId } = useParams();
  const load = useCallback(() => getSelectedCourse(catalogId, profile.id), [catalogId, profile.id]);
  const { data, error, loading, reload } = useResource(load);
  if (profile.role !== 'STUDENT') return <Navigate to="/courses" replace />;
  return <><Link className="back-link" to="/courses">Back to courses</Link><Feedback error={error && (error.code === 'PGRST116' ? 'Course not found in your courses.' : friendlyError(error))} />{loading ? <div className="loading-panel" role="status"><span className="loader" />Loading course…</div> : data ? <><div className="page-heading"><div><h1>{data.course_code}</h1><p>{formatCourseTitle(data.course_title)}</p></div><span className="status-tag">Added</span></div><p className="course-detail-semester">{data.level ? `${data.level}L` : null}</p><section className="panel"><h2>Lecturers</h2>{data.lecturers.length ? <div className="course-list">{data.lecturers.map(lecturer => <div className="course-row" key={lecturer.course_id}><div><strong>{lecturer.lecturer_name}</strong></div></div>)}</div> : <div className="empty-state"><p>No lecturer has added this course yet.</p></div>}</section><div className="spaced-report"><StudentHistory catalogId={catalogId} /></div></> : <button className="button" onClick={reload}>Retry</button>}</>;
}
