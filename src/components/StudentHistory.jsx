import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, RefreshCw } from 'lucide-react';
import { useResource } from '../hooks/useResource.js';
import { studentReport } from '../lib/reports.js';
import { attendanceTotals, percentageLabel, downloadCsv, utcTimestamp } from '../lib/report-utils.js';
import { formatCourseTitle } from '../lib/course-display.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from './Feedback.jsx';
import { ReportStats } from './ReportStats.jsx';
import { SessionHistory } from './SessionHistory.jsx';

export function StudentHistory({ catalogId = null }) {
  const load = useCallback(() => studentReport(catalogId), [catalogId]);
  const { data, error, loading, reload } = useResource(load);
  const [filter, setFilter] = useState('');
  const summaries = (data?.summaries ?? []).filter(row => !filter || row.catalog_course_id === filter);
  const sessions = (data?.sessions ?? []).filter(row => !filter || row.catalog_course_id === filter)
    .map(row => ({ ...row, course_title: formatCourseTitle(row.course_title) }));
  function exportHistory() {
    downloadCsv('my-attendance-history', ['Course code', 'Course title', 'Lecturer', 'Session start (UTC)', 'Session status', 'Attendance', 'Check-in (UTC)'],
      sessions.map(row => [row.course_code, row.course_title, row.lecturer_name, utcTimestamp(row.started_at), row.status, row.attendance_status, utcTimestamp(row.checked_in_at)]));
  }
  return <div className="report-layout"><section className="panel">
    <div className="list-heading"><h2>Attendance summary</h2><button className="button compact" disabled={loading} onClick={reload}><RefreshCw size={16} />Refresh</button></div>
    <Feedback error={error && friendlyError(error)} />
    {loading ? <p role="status">Loading attendance…</p> : data && <>
      {!catalogId && data.summaries.length > 0 && <label className="report-course-filter">Course<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All courses</option>{data.summaries.map(row => <option key={row.catalog_course_id} value={row.catalog_course_id}>{row.course_code} — {formatCourseTitle(row.course_title)}</option>)}</select></label>}
      <ReportStats totals={attendanceTotals(summaries)} />
      <p className="report-note">Percentages use eligible completed sessions. Cancelled sessions are excluded.</p>
      {!catalogId && (summaries.length ? <div className="table-scroll"><table className="roster-table"><caption className="sr-only">Attendance totals by course</caption><thead><tr><th scope="col">Course</th><th scope="col">Eligible sessions</th><th scope="col">Present</th><th scope="col">Absent</th><th scope="col">Attendance</th></tr></thead><tbody>{summaries.map(row => <tr key={row.catalog_course_id}><td><strong><Link to={`/courses/catalog/${row.catalog_course_id}`}>{row.course_code}</Link></strong><span>{formatCourseTitle(row.course_title)}</span></td><td>{row.eligible_sessions}</td><td>{row.present}</td><td>{row.absent}</td><td>{percentageLabel(row.percentage)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><p>Add a course to see your attendance history.</p><Link className="button spaced-button" to="/courses/browse">Browse courses</Link></div>)}
    </>}
  </section>
    {data && <section className="panel"><div className="list-heading"><h2>Session history</h2><button className="button compact" disabled={!sessions.length} onClick={exportHistory}><Download size={16} />Export history</button></div><SessionHistory key={filter} rows={sessions} showCourse={!catalogId} /></section>}
  </div>;
}
