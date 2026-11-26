import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [revision, setRevision] = useState(0);
  const currentUserId = useRef(null);

  useEffect(() => {
    if (!supabase) return;
    // Never await a Supabase operation inside its auth callback (it holds a lock).
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      const nextUserId = nextSession?.user.id ?? null;
      if (nextUserId !== currentUserId.current) {
        setLoading(Boolean(nextSession));
        setProfile(null);
        setError('');
      }
      currentUserId.current = nextSession?.user.id ?? null;
      if (!nextSession) { setProfile(null); setRecovery(false); }
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    supabase.from('profiles').select('id, full_name, matric_number, role, created_at').eq('id', session.user.id).single()
      .then(({ data, error: queryError }) => {
        if (cancelled) return;
        if (queryError || !['STUDENT', 'LECTURER'].includes(data?.role)) {
          setProfile(null);
          setError('Your profile could not be loaded. Check the connection and database setup, then retry.');
        } else { setProfile(data); setError(''); }
        setLoading(false);
      }).catch(() => {
        if (!cancelled) { setError('Your profile could not be loaded. Check your connection and retry.'); setLoading(false); }
      });
    return () => { cancelled = true; };
  }, [session?.user.id, revision]);

  return <AuthContext.Provider value={{ session, profile, loading, error, recovery, setRecovery,
    refreshProfile: () => setRevision(value => value + 1),
    updateProfile: setProfile,
    signOut: async () => {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
    },
  }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
