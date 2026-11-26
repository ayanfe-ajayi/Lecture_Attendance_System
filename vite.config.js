import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    let url;
    try { url = new URL(env.VITE_SUPABASE_URL); } catch { /* Report below. */ }
    if (!url || url.protocol !== 'https:' || url.hostname.includes('your-project')) {
      throw new Error('Set VITE_SUPABASE_URL to your HTTPS Supabase project URL before building.');
    }
    const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
    let legacyRole;
    try { legacyRole = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch { /* Publishable keys are not JWTs. */ }
    if (!key || !(key.startsWith('sb_publishable_') || legacyRole === 'anon')) {
      throw new Error('Set VITE_SUPABASE_PUBLISHABLE_KEY to a publishable or legacy anon key. Server secret/service-role keys must never be bundled.');
    }
  }
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/@supabase/')) return 'supabase';
          },
        },
      },
    },
  };
});
