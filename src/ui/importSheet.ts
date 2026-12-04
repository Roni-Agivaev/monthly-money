import { describePlan, planImport, type ImportPlan } from '../data/importPlan';
import { AuthExpiredError, fetchTransactions, signOut, upsertTransactions } from '../data/supabase';
import { defaultMonth } from '../insights/prep';
import { normalize, type NormalizeResult } from '../parse/normalize';
import { ExportFormatError, importErrorText, readWorkbook } from '../parse/readWorkbook';
import { errorText, reload } from './actions';
import { h, showDialog } from './dom';
import { setSignInNotice } from './signIn';
import { setState } from './store';

function message(title: string, text: string): HTMLDialogElement {
  return h('dialog', { class: 'sheet' }, h('h2', {}, title), h('p', {}, text),
    h('form', { method: 'dialog', class: 'actions' }, h('button', { class: 'btn' }, 'OK')));
}

async function parse(file: File): Promise<NormalizeResult | null> {
  try {
    const result = normalize(readWorkbook(await file.arrayBuffer()));
    if (!result.transactions.length) throw new ExportFormatError('no-table');
    return result;
  } catch (e) {
    showDialog(message("Couldn't read this file", importErrorText(e)));
    return null;
  }
}

async function endExpiredSession(e: AuthExpiredError): Promise<void> {
  setSignInNotice(`${e.message.replace(/\.$/, '')}, then add the file again.`);
  try {
    await signOut('local');
  } catch {
    // Offline sign-out can reject after the local session is already cleared; nothing more to do.
  }
}

export async function startImport(file: File): Promise<void> {
  const result = await parse(file);
  if (!result) return;

  // Plan against what is saved right now, never against client state that may be loading or stale.
  let plan: ImportPlan | null = null;
  let loadError = '';
  try {
    plan = planImport(result.transactions, await fetchTransactions());
  } catch (e) {
    if (e instanceof AuthExpiredError) {
      await endExpiredSession(e);
      return;
    }
    loadError = `Couldn't check what's already saved: ${errorText(e)}`;
  }

  const err = h('p', { class: 'error', role: 'alert' }, loadError);
  const offline = h('p', { class: 'muted' }, "You're offline — saving will be possible when you're back online.");
  const save = h('button', { type: 'button', class: 'btn-main' }, 'Save');
  const sync = () => {
    offline.hidden = navigator.onLine;
    save.disabled = !navigator.onLine || !plan || plan.toSave.length === 0;
  };

  const dlg: HTMLDialogElement = h('dialog', { class: 'sheet' },
    h('h2', {}, 'Add export'),
    h('p', { class: 'muted' }, h('bdi', {}, file.name)),
    plan ? h('ul', { class: 'plan' }, ...describePlan(plan, result.unknownCategories).map((line) => h('li', {}, line))) : null,
    offline, err,
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, plan?.toSave.length ? 'Cancel' : 'Close'),
      save));

  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  dlg.addEventListener('close', () => {
    window.removeEventListener('online', sync);
    window.removeEventListener('offline', sync);
  });

  save.addEventListener('click', async () => {
    if (!plan) return;
    save.disabled = true;
    save.textContent = 'Saving…';
    err.textContent = '';
    try {
      await upsertTransactions(plan.toSave);
      dlg.close();
      await reload();
      setState({ month: defaultMonth(result.transactions), tab: 'overview' });
    } catch (e) {
      if (e instanceof AuthExpiredError) {
        dlg.close();
        await endExpiredSession(e);
        return;
      }
      err.textContent = `Couldn't save: ${errorText(e)}`;
      save.textContent = 'Save';
      sync();
    }
  });

  sync();
  showDialog(dlg);
}
