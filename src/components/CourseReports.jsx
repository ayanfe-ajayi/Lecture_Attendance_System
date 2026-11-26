import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, RefreshCw } from 'lucide-react';
import { useResource } from '../hooks/useResource.js';
import { lecturerReport, lecturerStudentHistory } from '../lib/reports.js';
import { attendanceTotals, percentageLabel, downloadCsv, reportTime as formatTime, utcTimestamp } from '../lib/report-utils.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from './Feedback.jsx';
import { SessionHistory } from './SessionHistory.jsx';

export function CourseReports({ course }) {
  const load = useCallback(() => lecturerReport(course.id), [course.id]);
  const { data, error, loading, reload } = useResource(load);
  const [search, setSearch] = useState('');
  const [student, setStudent] = useState(null);
  const students = (data?.students ?? []).filter(row => `${row.full_name} ${row.matric_number}`.toLowerCase().includes(search.trim().toLowerCase()));
  const totals = attendanceTotals(data?.students ?? []);
  function exportSummary() {
    downloadCsv(`${course.course_code}-attendance-summary`, ['Course', 'Student', 'Matriculation number', 'Eligible completed sessions', 'Present', 'Absent', 'Attendance (%)'],
      students.map(row => [course.course_code, row.full_name, row.matric_number, row.eligible_sessions, row.present, row.absent, row.percentage]));
  }
  function exportSessions() {
    downloadCsv(`${course.course_code}-sessions`, ['Course', 'Session start (UTC)', 'Status', 'Eligible students', 'Present', 'Absent', 'Awaiting check-in'],
      data.sessions.map(row => [course.course_code, utcTimestamp(row.started_at), row.status, row.eligible_students, row.present, row.absent, row.awaiting]));
  }
  return <div className="report-layout"><section className="panel">
    <div className="list-heading"><h2>Course summary</h2><button className="button compact" onClick={reload} disabled={loading}><RefreshCw size={16} />Refresh</button></div>
    <Feedback error={error && friendlyError(error)} />
    {loading ? <p role="status">Loading report…</p> : data && <><div className="report-stats">
      {[['Completed sessions', data.completed_sessions], ['Students', data.students.length], ['Present / eligible', `${totals.present} / ${totals.eligible_sessions}`], ['Attendance rate', percentageLabel(totals.percentage)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </div><p className="report-note">The rate combines all eligible student attendances in completed sessions. Cancelled sessions are excluded.</p></>}
  </section>
    {data && <><section className="panel"><div className="list-heading"><h2>Students</h2><div className="form-actions"><label><span className="sr-only">Search students</span><input type="search" placeholder="Name or matric number" value={search} onChange={event => setSearch(event.target.value)} /></label><button className="button compact" disabled={!students.length} onClick={exportSummary}><Download size={16} />Export summary</button></div></div>
      {students.length ? <div className="table-scroll"><table className="roster-table"><caption className="sr-only">Student attendance summary</caption><thead><tr><th scope="col">Student</th><th scope="col">Eligible sessions</th><th scope="col">Present</th><th scope="col">Absent</th><th scope="col">Attendance</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead><tbody>{students.map(row => <tr key={row.student_id}><td><strong>{row.full_name}</strong><span>{row.matric_number}</span></td><td>{row.eligible_sessions}</td><td>{row.present}</td><td>{row.absent}</td><td>{percentageLabel(row.percentage)}</td><td><button className="button compact" onClick={() => setStudent(row)}>History</button></td></tr>)}</tbody></table></div> : <div className="empty-state"><p>{search ? 'No matching students.' : 'No enrolled students yet.'}</p></div>}
    </section>
      {student && <StudentDetail key={student.student_id} course={course} student={student} onClose={() => setStudent(null)} />}
      <section className="panel"><div className="list-heading"><h2>Sessions</h2><button className="button compact" disabled={!data.sessions.length} onClick={exportSessions}><Download size={16} />Export sessions</button></div>
        {data.sessions.length ? <div className="table-scroll"><table className="roster-table"><caption className="sr-only">Attendance sessions</caption><thead><tr><th scope="col">Session</th><th scope="col">Status</th><th scope="col">Present</th><th scope="col">Absent</th><th scope="col">Awaiting</th></tr></thead><tbody>{data.sessions.map(row => <tr key={row.id}><td><Link to={`/courses/${course.id}?tab=attendance&session=${row.id}`}>{formatTime(row.started_at)}</Link></td><td>{row.status === 'ACTIVE' ? 'Open' : row.status === 'CANCELLED' ? 'Cancelled' : 'Closed'}</td><td>{row.status === 'CANCELLED' ? '—' : row.present}</td><td>{row.status === 'CLOSED' ? row.absent : '—'}</td><td>{row.status === 'ACTIVE' ? row.awaiting : '—'}</td></tr>)}</tbody></table></div> : <div className="empty-state"><p>No attendance sessions yet.</p></div>}
      </section>
    </>}
  </div>;
}

function StudentDetail({ course, student, onClose }) {
  const load = useCallback(() => lecturerStudentHistory(course.id, student.student_id), [course.id, student.student_id]);
  const { data, error, loading, reload } = useResource(load);
  function exportHistory() {
    downloadCsv(`${course.course_code}-${student.matric_number}-history`, ['Course', 'Student', 'Matriculation number', 'Session start (UTC)', 'Session status', 'Attendance', 'Check-in (UTC)'],
      data.map(row => [course.course_code, student.full_name, student.matric_number, utcTimestamp(row.started_at), row.status, row.attendance_status, utcTimestamp(row.checked_in_at)]));
  }
  return <section className="panel student-history-detail"><div className="list-heading"><div><h2>{student.full_name}</h2><p className="muted">{student.matric_number}</p></div><div className="form-actions"><button className="button compact" disabled={!data?.length} onClick={exportHistory}><Download size={16} />Export history</button><button className="button compact" onClick={onClose}>Close</button></div></div><Feedback error={error && friendlyError(error)} />{loading ? <p role="status">Loading student history…</p> : data && <SessionHistory rows={data} />}{error && <button className="button" onClick={reload}>Retry</button>}</section>;
}
