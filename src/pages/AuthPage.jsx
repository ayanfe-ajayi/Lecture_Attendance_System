import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { BookOpen, Check, Eye, EyeOff } from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { Feedback } from '../components/Feedback.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { supabase } from '../lib/supabase.js';
import { friendlyError, validateRegistration } from '../lib/validation.js';

export function AuthPage({ attendanceLogin = false }) {
  const { pathname } = useLocation();
  const lecturer = pathname.startsWith('/lecturer/');
  const mode = pathname.endsWith('/register') ? 'register' : pathname === '/forgot-password' ? 'reset' : 'login';
  const { session, recovery } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  if (session) return <Navigate to={recovery ? '/reset-password' : '/'} replace />;

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setError(''); setMessage('');
    if (mode === 'register') {
      const issue = validateRegistration(fields, lecturer);
      if (issue) { setError(issue); return; }
    }
    setBusy(true);
    try {
      if (mode === 'register') {
        const { error: authError } = await supabase.auth.signUp({
          email: fields.email.trim(), password: fields.password,
          options: { emailRedirectTo: window.location.origin, data: {
            full_name: fields.fullName.trim(),
            ...(lecturer ? { account_type: 'LECTURER', lecturer_code: fields.lecturerCode.trim() }
              : { matric_number: fields.matricNumber.trim().toUpperCase() }),
          } },
        });
        if (authError) throw authError;
        setMessage('If registration is available for these details, you’ll receive a confirmation email. Check your inbox before signing in.');
        form.reset();
      } else if (mode === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(fields.email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
        if (authError) throw authError;
        setMessage('If an account exists for this email, a password reset link has been sent.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: fields.email.trim(), password: fields.password });
        if (authError) throw authError;
      }
    } catch (issue) {
      setError(lecturer && mode === 'register' && /database error saving new user/i.test(issue.message)
        ? 'We could not create your lecturer account. Check your access code and details, then try again.'
        : friendlyError(issue));
    }
    finally { setBusy(false); }
  }

  return <div className="auth-page">
    <section className="auth-story" aria-label="About SmartAttend">
      <Brand />
      <div className="story-content">
        <h1>Lecture<br />attendance.</h1>
        <div className="attendance-illustration" aria-hidden="true">
          <div className="illustration-top"><span className="mini-icon"><BookOpen size={22} /></span><strong>Attendance register</strong><span className="small-check"><Check size={17} /></span></div>
          {[80, 56, 68].map((width, i) => <div className="illustration-row" key={width}><span className="fake-avatar">{['A', 'B', 'C'][i]}</span><div><i style={{ width: `${width}%` }} /><i /></div><span className="illustration-check"><Check size={16} /></span></div>)}
        </div>
      </div>
    </section>
    <main className="auth-main"><div className="mobile-brand"><Brand /></div><div className="auth-form-wrap">
      <h2>{mode === 'register' ? `Create ${lecturer ? 'lecturer' : 'student'} account` : mode === 'reset' ? 'Reset password' : lecturer ? 'Lecturer sign in' : 'Sign in'}</h2>
      {attendanceLogin && <p className="subtitle">Sign in with your student account to record attendance for the code you scanned. If it expires while you sign in, scan the lecturer’s current code again.</p>}
      {mode === 'reset' && <p className="subtitle">Enter your email to receive a password reset link.</p>}
      <Feedback error={error} message={message} />
      <form onSubmit={submit} className="form-stack">
        {mode === 'register' && <><label>Full name<input name="fullName" autoComplete="name" placeholder="Your first and last name" required minLength={2} maxLength={100} /></label>{lecturer
          ? <label>Lecturer access code<input name="lecturerCode" type="password" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="off" placeholder="Six-digit code" required /></label>
          : <label>Matriculation number<input name="matricNumber" placeholder="e.g. 22110590001" required minLength={5} maxLength={30} autoCapitalize="characters" spellCheck="false" /></label>}</>}
        <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} /></label>
        {mode !== 'reset' && <label>Password<span className="password-input"><input name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder={mode === 'register' ? 'At least 12 characters' : 'Enter your password'} required minLength={mode === 'register' ? 12 : 1} /><button type="button" className="icon-button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></label>}
        {mode === 'register' && <label>Confirm password<input name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Enter your password again" required minLength={12} /></label>}
        {mode === 'login' && <Link className="forgot-link" to="/forgot-password">Forgot password?</Link>}
        <button className="button primary full" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? `Create ${lecturer ? 'lecturer' : 'student'} account` : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button>
      </form>
      <p className="auth-switch">{mode === 'login' ? <>New to SmartAttend? <Link to={lecturer ? '/lecturer/register' : '/register'}>Create an account</Link></> : <>Already have an account? <Link to={lecturer ? '/lecturer/login' : '/login'}>Sign in</Link></>}</p>
      {mode !== 'reset' && <p className="auth-switch"><Link to={lecturer ? '/login' : '/lecturer/login'}>{lecturer ? 'Student sign in' : 'Lecturer sign in'}</Link></p>}
    </div></main>
  </div>;
}
