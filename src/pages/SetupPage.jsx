import { Check, Settings2 } from 'lucide-react';
import { Brand } from '../components/Brand.jsx';

export function SetupPage() {
  return <main className="setup-page"><Brand /><section className="setup-card"><span className="empty-icon"><Settings2 size={28} /></span><span className="section-tag">SmartAttend · Local setup</span><h1>Your workspace is ready.</h1><p>Connect your Supabase project to enable account registration and sign-in.</p><ol className="setup-steps"><li>Copy <code>.env.example</code> to <code>.env</code>.</li><li>Add your Supabase project URL and publishable key.</li><li>Apply the migration in <code>supabase/migrations/</code>.</li><li>Restart the development server.</li></ol><p className="setup-note"><Check size={18} /> Full instructions are in the project README.</p></section></main>;
}
