import { useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { BookOpen, LayoutDashboard, LogOut, UserRound, History, ChartNoAxesCombined } from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { Feedback } from '../components/Feedback.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { supabase } from '../lib/supabase.js';
import { friendlyError } from '../lib/validation.js';
import { CoursesPage } from './CoursesPage.jsx';
import { CourseDetailPage } from './CourseDetailPage.jsx';
import { NewCoursePage } from './NewCoursePage.jsx';
import { CatalogPage } from './CatalogPage.jsx';
import { SelectedCoursePage } from './SelectedCoursePage.jsx';
import { OverviewPage } from './OverviewPage.jsx';
import { ReportsPage } from './ReportsPage.jsx';

export function Workspace() {
  const location = useLocation();
  const { profile, session, signOut } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lecturer = profile.role === 'LECTURER';
  async function logout() {
    setBusy(true); setError('');
    try { await signOut(); } catch (issue) { setError(friendlyError(issue)); setBusy(false); }
  }
  return <div className="workspace"><a className="skip-link" href="#main-content">Skip to main content</a><aside className="sidebar"><Link to="/" aria-label="SmartAttend overview"><Brand /></Link>
    <nav aria-label="Main navigation"><NavLink to="/" end><LayoutDashboard size={20} />Overview</NavLink><NavLink to="/courses"><BookOpen size={20} />Courses</NavLink><NavLink to="/reports">{lecturer ? <ChartNoAxesCombined size={20} /> : <History size={20} />}{lecturer ? 'Reports' : 'History'}</NavLink><NavLink to="/profile"><UserRound size={20} />Profile</NavLink></nav>
    <div className="sidebar-bottom"><div className="account-mini"><span className="avatar">{profile.full_name.charAt(0).toUpperCase()}</span><div><strong>{profile.full_name}</strong><span>{lecturer ? 'Lecturer' : 'Student'}</span></div></div><button className="logout" onClick={logout} disabled={busy}><LogOut size={18} />{busy ? 'Signing out…' : 'Sign out'}</button></div>
  </aside><div className="workspace-body"><main id="main-content" className="workspace-main"><Feedback error={error} /><Routes><Route index element={<OverviewPage />} /><Route path="courses" element={<CoursesPage />} /><Route path="courses/browse" element={<CatalogPage />} /><Route path="courses/catalog/:catalogId" element={<SelectedCoursePage key={location.pathname} />} /><Route path="courses/new" element={<NewCoursePage />} /><Route path="courses/join" element={<Navigate to="/courses/browse" replace />} /><Route path="courses/:courseId" element={<CourseDetailPage key={location.pathname} />} /><Route path="requests" element={<Navigate to="/courses" replace />} /><Route path="reports" element={<ReportsPage />} /><Route path="profile" element={<Profile />} /><Route path="*" element={<section className="panel"><h1>Page not found</h1><p>This page isn’t available.</p><Link className="button primary" to="/">Back to Overview</Link></section>} /></Routes></main><footer className="workspace-footer">SmartAttend <span>{session.user.email}</span></footer></div></div>;
}

function Profile() {
  const { profile, session, updateProfile } = useAuth();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(''); setMessage('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const fullName = fields.fullName.trim();
    const matricNumber = fields.matricNumber?.trim().toUpperCase();
    if (fullName.length < 2) { setError('Enter your full name.'); return; }
    if (profile.role === 'STUDENT' && !/^[A-Za-z0-9/._-]{5,30}$/.test(matricNumber)) { setError('Enter a valid matriculation number (5–30 characters).'); return; }
    setBusy(true);
    try {
      const updates = { full_name: fullName, ...(profile.role === 'STUDENT' ? { matric_number: matricNumber } : {}) };
      const { data, error: updateError } = await supabase.from('profiles').update(updates).eq('id', profile.id).select('id, full_name, matric_number, role, created_at').single();
      if (updateError || !data) throw updateError || new Error('Your profile could not be saved.');
      updateProfile(data); setMessage('Your profile has been updated.');
    } catch (issue) { setError(issue.code === '23505' ? 'This matriculation number is already registered.' : friendlyError(issue)); }
    finally { setBusy(false); }
  }
  return <><div className="page-heading"><div><h1>Profile</h1></div></div><section className="panel profile-panel"><div className="profile-summary"><span className="avatar large">{profile.full_name.charAt(0)}</span><div><h2>{profile.full_name}</h2><span className="muted">{profile.role === 'LECTURER' ? 'Lecturer' : 'Student'} account</span></div></div><Feedback error={error} message={message} /><form className="form-stack" onSubmit={submit}><label>Full name<input name="fullName" defaultValue={profile.full_name} required minLength={2} maxLength={100} autoComplete="name" /></label><label>Email address<input value={session.user.email} readOnly type="email" /></label>{profile.role === 'STUDENT' && <label>Matriculation number<input name="matricNumber" defaultValue={profile.matric_number} required minLength={5} maxLength={30} /><span className="field-hint">Use the number assigned by your institution.</span></label>}<div><button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div></form></section></>;
}
