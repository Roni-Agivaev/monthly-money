import './styles.css';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './data/supabase';
import { reload } from './ui/actions';
import { hooks, mountApp, VIEWS } from './ui/shell';
import { renderOverview } from './ui/overview';
import { renderInsights } from './ui/insightsTab';
import { renderTransactions } from './ui/transactionsTab';
import { renderPlan } from './ui/planTab';
import { openSettings } from './ui/settings';
import { renderSignIn } from './ui/signIn';
import { resetState } from './ui/store';
import { startImport } from './ui/importSheet';

hooks.startImport = (file) => { void startImport(file); };
VIEWS.overview = renderOverview;
VIEWS.insights = renderInsights;
VIEWS.transactions = renderTransactions;
VIEWS.plan = renderPlan;
hooks.openSettings = openSettings;

const root = document.getElementById('app')!;
let view: 'signin' | 'app' | null = null;

function show(session: Session | null): void {
  if (!session) {
    // Idempotent: a repeated SIGNED_OUT must not wipe the typed email or the "session expired" notice.
    if (view === 'signin') return;
    view = 'signin';
    resetState();
    root.replaceChildren(renderSignIn());
    return;
  }
  if (view === 'app') return;
  view = 'app';
  mountApp(root);
  void reload();
}

// Defer: Supabase warns against awaiting its own calls inside this callback.
supabase.auth.onAuthStateChange((_event, session) => {
  setTimeout(() => show(session), 0);
});
