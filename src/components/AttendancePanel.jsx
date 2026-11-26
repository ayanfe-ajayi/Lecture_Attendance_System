import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useClock } from '../hooks/useClock.js';
import { useResource } from '../hooks/useResource.js';
import { listSessions, startSession, finishSession, sessionRegister, effectiveSessionStatus, remainingTime, formatTime } from '../lib/attendance.js';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from './Feedback.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { SessionQr } from './SessionQr.jsx';
import { downloadCsv, utcTimestamp } from '../lib/report-utils.js';

const sessionLabel = status => ({ ACTIVE: 'Open', CLOSED: 'Closed', CANCELLED: 'Cancelled' }[status]);

export function AttendancePanel({ course }) {
  const load = useCallback(() => listSessions(course.id), [course.id]);
  const { data: sessions, error, loading, reload } = useResource(load, 5000);
  const now = useClock();
  const [duration, setDuration] = useState('10');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('session');
  const setSelectedId = id => setParams({ tab: 'attendance', session: id }, { replace: true });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const active = sessions?.find(session => effectiveSessionStatus(session, now) === 'ACTIVE');
  const selected = sessions?.find(session => session.id === selectedId) ?? active ?? sessions?.[0];
  async function start(event) {
    event.preventDefault(); setBusy(true); setActionError(''); setMessage('');
    try { setSelectedId(await startSession(course.id, duration)); setMessage('Attendance started.'); reload(); }
    catch (issue) { setActionError(friendlyError(issue)); }
    finally { setBusy(false); }
  }
  async function finish() {
    setBusy(true); setActionError(''); setMessage('');
    try {
      const status = await finishSession(confirm.id, confirm.cancel);
      setConfirm(null); setMessage(status === 'CANCELLED' ? 'Session cancelled.' : 'Attendance closed.'); reload();
    } catch (issue) { setActionError(friendlyError(issue)); }
    finally { setBusy(false); }
  }
  return <div className="attendance-layout"><section className="panel"><div className="panel-heading"><h2>Attendance</h2>{active && <span className="status-tag">Open · {remainingTime(active.expires_at, now)}</span>}</div>
    <Feedback error={error ? friendlyError(error) : confirm ? '' : actionError} message={message} />
    {!active && !course.is_archived && <form className="session-start-form" onSubmit={start}><label>Duration<select value={duration} onChange={event => setDuration(event.target.value)}>{[5,10,15,20].map(value => <option key={value} value={value}>{value} minutes</option>)}</select></label><button className="button primary" disabled={busy || loading || Boolean(error)}>{busy ? 'Starting…' : 'Start attendance'}</button></form>}
    {active && <div className="active-session-controls"><p>Started {formatTime(active.started_at)} · Ends {formatTime(active.expires_at)}</p><SessionQr key={active.id} session={active} now={now} /><div className="form-actions"><button className="button primary" disabled={busy} onClick={() => { setActionError(''); setConfirm({ id: active.id, cancel: false }); }}>Close attendance</button><button className="button danger-button" disabled={busy} onClick={() => { setActionError(''); setConfirm({ id: active.id, cancel: true }); }}>Cancel session</button></div></div>}
    {loading ? <p className="course-description" role="status">Loading sessions…</p> : sessions?.length ? <div className="session-list">{sessions.map(session => <button key={session.id} className={`session-choice ${selected?.id === session.id ? 'selected' : ''}`} onClick={() => setSelectedId(session.id)}><span>{formatTime(session.started_at)}</span><span className="status-tag">{sessionLabel(effectiveSessionStatus(session, now))}</span></button>)}</div> : !error && <p className="course-description">No attendance sessions yet.</p>}
    {error && <button className="button spaced-button" onClick={reload}>Retry</button>}
  </section>{selected && <SessionRegister key={selected.id} course={course} session={selected} now={now} />}
    {confirm && <ConfirmDialog title={confirm.cancel ? 'Cancel this session?' : 'Close attendance?'} actionLabel={confirm.cancel ? 'Cancel session' : 'Close attendance'} busy={busy} error={actionError} onCancel={() => { setConfirm(null); setActionError(''); }} onConfirm={finish}>{confirm.cancel ? 'This session will be excluded from attendance calculations.' : 'Check-ins will stop. This session cannot be reopened.'}</ConfirmDialog>}
  </div>;
}

function SessionRegister({ course, session, now }) {
  const load = useCallback(() => sessionRegister(session.id), [session.id]);
  const status = effectiveSessionStatus(session, now);
  const { data: rows, error, loading, reload } = useResource(load, status === 'ACTIVE' ? 5000 : 0);
  const present = rows?.filter(row => row.attendance_status === 'Present').length ?? 0;
  function exportRegister() {
    downloadCsv(`${course.course_code}-${session.started_at.slice(0, 10)}-${session.id.slice(0, 8)}-register`, ['Course', 'Session start (UTC)', 'Session status', 'Student', 'Matriculation number', 'Attendance', 'Check-in (UTC)'],
      rows.map(row => [course.course_code, utcTimestamp(session.started_at), status, row.full_name, row.matric_number, row.attendance_status, utcTimestamp(row.checked_in_at)]));
  }
  return <section className="panel"><div className="panel-heading"><h2>Session register</h2><div className="form-actions"><span className="status-tag">{present} present</span><button className="button compact" disabled={!rows?.length || Boolean(error)} onClick={exportRegister}><Download size={16} />Export register</button></div></div><p className="course-description">{formatTime(session.started_at)} · {sessionLabel(status)}</p><Feedback error={error && friendlyError(error)} />{loading ? <p className="course-description" role="status">Loading register…</p> : rows?.length ? <div className="table-scroll"><table className="roster-table"><caption className="sr-only">Attendance register</caption><thead><tr><th scope="col">Student</th><th scope="col">Status</th><th scope="col">Check-in</th></tr></thead><tbody>{rows.map(row => <tr key={row.student_id}><td><strong>{row.full_name}</strong><span>{row.matric_number}</span></td><td>{row.attendance_status}</td><td>{row.checked_in_at ? formatTime(row.checked_in_at) : '—'}</td></tr>)}</tbody></table></div> : rows && <div className="empty-state"><p>No eligible students for this session.</p></div>}{error && <button className="button" onClick={reload}>Retry</button>}</section>;
}
