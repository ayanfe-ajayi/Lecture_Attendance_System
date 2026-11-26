import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { friendlyError } from '../lib/validation.js';
import { Feedback } from '../components/Feedback.jsx';
import { Brand } from '../components/Brand.jsx';

export function ResetPassword() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { setRecovery } = useAuth();
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault(); setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (fields.password.length < 12) { setError('Use at least 12 characters.'); return; }
    if (fields.password !== fields.confirmPassword) { setError('Your passwords do not match.'); return; }
    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: fields.password });
      if (updateError) throw updateError;
      setRecovery(false); navigate('/', { replace: true });
    } catch (issue) { setError(friendlyError(issue)); }
    finally { setBusy(false); }
  }
  return <main className="setup-page"><Brand /><section className="setup-card"><h1>Choose a new password.</h1><Feedback error={error} /><form className="form-stack" onSubmit={submit}><label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} required /></label><label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} required /></label><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button></form></section></main>;
}
