import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const isConfigured = Boolean(url && key && !url.includes('your-project') && !key.startsWith('your-'));

// Keep tokens in memory. Reloading the page requires signing in again.
// Persistent HttpOnly sessions need a separate cookie-handling server boundary.
export const supabase = isConfigured ? createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
}) : null;
