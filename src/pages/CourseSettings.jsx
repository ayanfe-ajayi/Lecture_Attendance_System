import { useState } from 'react';
import { Archive } from 'lucide-react';
import { archiveCourse, updateCourse } from '../lib/courses.js';
import { friendlyError } from '../lib/validation.js';
import { CourseForm } from '../components/CourseForm.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function CourseSettings({ course, onSaved }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (course.is_archived) return <section className="panel"><h2>Archived course</h2><p className="course-description">Your attendance records are retained.</p></section>;
  async function archive() {
    setBusy(true); setError('');
    try { await archiveCourse(course.id); setConfirm(false); onSaved('Your course was archived.'); }
    catch (issue) { setError(friendlyError(issue)); }
    finally { setBusy(false); }
  }
  return <div className="settings-grid"><section className="panel"><h2 className="form-section-heading">Teaching details</h2><CourseForm course={course} onSave={async fields => { await updateCourse(course.id, fields); onSaved('Course updated.'); }} /></section><section className="panel"><h2>Archive course</h2><p className="course-description">Stop attendance in your class while retaining its records. The shared catalogue course stays available.</p><button className="button danger-button spaced-button" onClick={() => setConfirm(true)}><Archive size={18} />Archive course</button></section>{confirm && <ConfirmDialog title="Archive your course?" actionLabel="Archive course" busy={busy} error={error} onCancel={() => { setConfirm(false); setError(''); }} onConfirm={archive}>Your class will stop accepting attendance sessions. Its records will be kept. This cannot be undone in the app.</ConfirmDialog>}</div>;
}
