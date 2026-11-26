import { useState } from 'react';
import { reportTime as formatTime } from '../lib/report-utils.js';

export function SessionHistory({ rows, showCourse = false }) {
  const [page, setPage] = useState(0);
  const lastPage = Math.max(0, Math.ceil(rows.length / 20) - 1);
  const current = Math.min(page, lastPage);
  const visible = rows.slice(current * 20, (current + 1) * 20);
  if (!rows.length) return <div className="empty-state"><p>No eligible attendance sessions yet.</p></div>;
  return <><div className="table-scroll"><table className="roster-table history-table"><caption className="sr-only">Attendance session history</caption><thead><tr>{showCourse && <th scope="col">Course</th>}<th scope="col">Session</th><th scope="col">Attendance</th><th scope="col">Check-in</th></tr></thead><tbody>{visible.map(row => <tr key={row.id}>
    {showCourse && <td><strong>{row.course_code}</strong><span>{row.course_title}</span></td>}
    <td>{formatTime(row.started_at)}{row.lecturer_name && <span>{row.lecturer_name}</span>}</td>
    <td><span className={`attendance-status status-${row.attendance_status === 'Present' ? 'present' : row.attendance_status === 'Absent' ? 'absent' : 'neutral'}`}>{row.attendance_status}</span></td>
    <td>{row.checked_in_at ? formatTime(row.checked_in_at) : '—'}</td>
  </tr>)}</tbody></table></div>
    {lastPage > 0 && <div className="report-pagination"><button className="button compact" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current + 1} of {lastPage + 1}</span><button className="button compact" disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next</button></div>}
  </>;
}
