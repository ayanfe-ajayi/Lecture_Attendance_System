import { useState } from 'react';
import { Feedback } from './Feedback.jsx';
import { validateCourse, friendlyError } from '../lib/validation.js';
import { formatCourseTitle, formatTeachingPeriod } from '../lib/course-display.js';

export function CourseForm({ course, onSave, actionLabel = 'Save changes', catalogue = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const issue = validateCourse(fields);
    if (issue) { setError(issue); return; }
    if (catalogue && ![100, 200, 300, 400, 500].includes(Number(fields.level))) { setError('Choose a course level.'); return; }
    setBusy(true);
    try { await onSave(fields); }
    catch (failure) { setError(friendlyError(failure)); }
    finally { setBusy(false); }
  }
  return <><Feedback error={error} /><form onSubmit={submit} className="form-stack">
    <label>Course code<input name="courseCode" defaultValue={course?.course_code ?? ''} readOnly={Boolean(course?.catalog_course_id)} placeholder="e.g. CSC 394" required minLength={2} maxLength={30} autoCapitalize="characters" /></label>
    <label>Course title<input name={course?.catalog_course_id ? undefined : 'courseTitle'} defaultValue={formatCourseTitle(course?.course_title ?? '')} readOnly={Boolean(course?.catalog_course_id)} required minLength={2} maxLength={200} /></label>
    {course?.catalog_course_id && <input type="hidden" name="courseTitle" value={course.course_title} />}
    {catalogue ? <label>Course level<select name="level" defaultValue="100" required>{[100,200,300,400,500].map(level => <option key={level} value={level}>{level}L</option>)}</select></label> : <><label>Teaching period <span className="optional">Optional</span><input name="semester" defaultValue={formatTeachingPeriod(course?.semester)} placeholder="e.g. 2026/2027" maxLength={100} /></label><label>Description <span className="optional">Optional</span><textarea name="description" defaultValue={course?.description ?? ''} maxLength={2000} rows={4} /></label></>}
    <div><button className="button primary" disabled={busy}>{busy ? 'Saving…' : actionLabel}</button></div>
  </form></>;
}
