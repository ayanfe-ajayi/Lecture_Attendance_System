import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider.jsx';
import { isConfigured } from './lib/supabase.js';
import { AuthPage } from './pages/AuthPage.jsx';
import { SetupPage } from './pages/SetupPage.jsx';
import { Workspace } from './pages/Workspace.jsx';
import { ResetPassword } from './pages/ResetPassword.jsx';
import { CheckInPage } from './pages/CheckInPage.jsx';

export function App() {
  const { session, loading, error, refreshProfile, signOut, recovery } = useAuth();
  if (!isConfigured) return <SetupPage />;
  if (loading) return <main className="center-state" role="status"><span className="loader" />Loading your workspace…</main>;
  if (session && error) return <main className="center-state"><h1>We couldn’t open your workspace.</h1><p role="alert">{error}</p><button className="button primary" onClick={refreshProfile}>Try again</button><button className="button" onClick={() => signOut().catch(() => window.location.reload())}>Sign out</button></main>;
  if (session && recovery) return <ResetPassword />;
  return <Routes>
    <Route path="/check-in" element={<CheckInPage />} />
    <Route path="/login" element={<AuthPage key="login" />} />
    <Route path="/register" element={<AuthPage key="register" />} />
    <Route path="/lecturer/login" element={<AuthPage key="lecturer-login" />} />
    <Route path="/lecturer/register" element={<AuthPage key="lecturer-register" />} />
    <Route path="/forgot-password" element={<AuthPage key="forgot" />} />
    <Route path="/reset-password" element={session ? <ResetPassword /> : <AuthPage key="recovery-login" />} />
    <Route path="/*" element={session ? <Workspace /> : <Navigate to="/login" replace />} />
  </Routes>;
}
