import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { AuthPage } from './AuthPage.jsx';
import { Brand } from '../components/Brand.jsx';
import { Feedback } from '../components/Feedback.jsx';
import { parseAttendanceQr } from '../lib/qr.js';
import { checkInAttendance, formatTime } from '../lib/attendance.js';
import { friendlyError } from '../lib/validation.js';

export function CheckInPage() {
  const { session, profile } = useAuth();
  const location = useLocation();
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const request = useRef(null);
  let intent;
  let invalid = '';
  try { intent = parseAttendanceQr(`${window.location.origin}${location.pathname}${location.search}${location.hash}`); }
  catch (issue) { invalid = issue.message; }
  const sessionId = intent?.sessionId;
  const token = intent?.token;
  const userId = session?.user.id;

  useEffect(() => {
    if (!sessionId || !token || !userId || profile?.role !== 'STUDENT') return;
    let active = true;
    setError(''); setReceipt(null);
    // Share the request across StrictMode effect replays; database retries are
    // also idempotent if the response is lost or the page is opened again.
    const key = `${userId}:${sessionId}:${token}:${attempt}`;
    if (request.current?.key !== key) {
      request.current = { key, promise: checkInAttendance(sessionId, token) };
    }
    request.current.promise.then(result => {
      if (active) setReceipt(result);
    }).catch(issue => {
      if (active) setError(friendlyError(issue));
    });
    return () => { active = false; };
  }, [sessionId, token, userId, profile?.role, attempt]);

  if (!invalid && !session) return <AuthPage attendanceLogin />;
  const wrongRole = session && profile?.role !== 'STUDENT';
  return <main className="setup-page"><Brand /><section className="setup-card">
    <h1>{receipt ? 'Attendance confirmed.' : 'Attendance check-in'}</h1>
    <Feedback error={invalid || (wrongRole ? 'Sign in with a student account to record attendance.' : error)}
      message={receipt && `${receipt.status === 'ALREADY_CHECKED_IN' ? 'Already checked in' : 'Attendance recorded'} for ${receipt.course_code} at ${formatTime(receipt.checked_in_at)}.`} />
    {!invalid && !wrongRole && !error && !receipt && <p role="status">Recording your attendance…</p>}
    {error && <><p>If this code has expired, scan the lecturer’s current QR code again. Attendance must still be open.</p><button className="button" onClick={() => setAttempt(value => value + 1)}>Retry check-in</button></>}
    <Link className="button primary" to="/">{receipt ? 'Open my dashboard' : 'Go to dashboard'}</Link>
  </section></main>;
}
