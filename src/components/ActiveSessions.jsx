import { useCallback, useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { useResource } from '../hooks/useResource.js';
import { useClock } from '../hooks/useClock.js';
import { activeStudentSessions, remainingTime, formatTime } from '../lib/attendance.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from './Feedback.jsx';
import { formatCourseTitle } from '../lib/course-display.js';
import { ScannerDialog } from './ScannerDialog.jsx';

export function ActiveSessions() {
  const load = useCallback(() => activeStudentSessions(), []);
  const { data, error, loading, reload } = useResource(load, 5000);
  const now = useClock();
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const sessions = data?.filter(session => Date.parse(session.expires_at) > now) ?? [];
  useEffect(() => {
    if (!selected) return;
    const current = data?.find(session => session.id === selected.id);
    if (Date.parse(selected.expires_at) <= now || (data && !current)) {
      setSelected(null); setMessage('This attendance session is no longer open.');
    } else if (current?.checked_in_at) {
      setSelected(null); setMessage(`Attendance recorded for ${current.course_code} at ${formatTime(current.checked_in_at)}.`);
    }
  }, [selected, data, now]);
  function checkedIn(receipt) {
    setSelected(null);
    setMessage(`${receipt.status === 'ALREADY_CHECKED_IN' ? 'Already checked in' : 'Attendance recorded'} for ${receipt.course_code} at ${formatTime(receipt.checked_in_at)}.`);
    reload();
  }
  return <section className="panel active-sessions-panel">
    <div className="panel-heading"><h2>Active sessions</h2><Clock3 size={22} className="muted" /></div>
    <Feedback error={error && friendlyError(error)} message={message} />
    {loading ? <p className="course-description" role="status">Loading sessions…</p> : sessions.length ? <div className="active-session-list">{sessions.map(session => <article className="student-session" key={session.id}>
      <div><h3>{session.course_code}</h3><p>{formatCourseTitle(session.course_title)}</p><span>{session.lecturer_name} · Started {formatTime(session.started_at)}</span></div>
      <div className="student-session-actions"><span className="status-tag">{session.checked_in_at ? `Attended · ${formatTime(session.checked_in_at)}` : `Open · ${remainingTime(session.expires_at, now)}`}</span>
        {!session.checked_in_at && <button className="button primary compact" onClick={() => { setMessage(''); setSelected(session); }}>Scan &amp; check in</button>}
      </div>
    </article>)}</div> : !error && <div className="empty-state"><p>No attendance sessions are open right now.</p></div>}
    {error && <button className="button" onClick={reload}>Retry</button>}
    {selected && <ScannerDialog key={selected.id} session={selected} onClose={() => setSelected(null)} onCheckedIn={checkedIn} />}
  </section>;
}
