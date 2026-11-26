import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { CourseForm } from '../components/CourseForm.jsx';
import { createCourse } from '../lib/courses.js';

export function NewCoursePage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  if (profile.role !== 'LECTURER') return <Navigate to="/courses" replace />;
  return <><Link className="back-link" to="/courses/browse">Back to catalogue</Link><div className="page-heading"><h1>Add missing course</h1></div><section className="panel form-panel"><CourseForm catalogue actionLabel="Add course" onSave={async fields => {
    const id = await createCourse(fields);
    navigate(`/courses/${id}`, { replace: true, state: { message: 'Course added to the catalogue and your courses.' } });
  }} /></section></>;
}
