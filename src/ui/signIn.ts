import { sendMagicLink, verifyEmailCode } from '../data/supabase';
import { h } from './dom';

let notice: string | null = null;
const OTP_KEY = 'mm.otpEmail';

function storedEmail(): string {
  try { return localStorage.getItem(OTP_KEY) ?? ''; } catch { return ''; }
}
function storeEmail(v: string | null): void {
  try { if (v) localStorage.setItem(OTP_KEY, v); else localStorage.removeItem(OTP_KEY); } catch { /* storage unavailable */ }
}

export function setSignInNotice(text: string): void {
  notice = text;
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function renderSignIn(): HTMLElement {
  const email = h('input', { type: 'email', id: 'email', class: 'field', required: true, autocomplete: 'email', placeholder: 'you@example.com' });
  const btn = h('button', { type: 'submit', class: 'btn-main' }, 'Send me a sign-in link');
  const status = h('p', { class: 'muted', 'aria-live': 'polite' }, notice ?? '');
  notice = null;
  // iOS may reload a home-screen app after the user switches to Mail, so keep the code form across reloads.
  const pending = storedEmail();
  let sentTo = pending;
  email.value = pending;

  // A home-screen app can't finish a magic link (it opens in the browser), so the emailed code is the fallback.
  const code = h('input', {
    type: 'text', id: 'otp-code', class: 'field', required: true, inputmode: 'numeric',
    autocomplete: 'one-time-code', pattern: '[0-9]{6}', maxlength: 6, placeholder: '123456',
  });
  const codeBtn = h('button', { type: 'submit', id: 'otp-submit', class: 'btn-main' }, 'Sign in with code');
  const codeErr = h('p', { class: 'error', role: 'alert' });
  const codeForm = h('form', {
    class: 'signin-form',
    hidden: !pending,
    onsubmit: async (e: Event) => {
      e.preventDefault();
      codeBtn.disabled = true;
      codeErr.textContent = '';
      try {
        const { error } = await verifyEmailCode(sentTo, code.value.trim());
        if (error) codeErr.textContent = `Couldn't sign in: ${error.message}`;
        else storeEmail(null);
      } catch (err) {
        codeErr.textContent = `Couldn't sign in: ${messageOf(err)}`;
      } finally {
        codeBtn.disabled = false;
      }
    },
  }, h('label', { for: 'otp-code' }, '6-digit code from the email'), code, codeBtn, codeErr);

  const form = h('form', {
    class: 'signin-form',
    onsubmit: async (e: Event) => {
      e.preventDefault();
      btn.disabled = true;
      status.textContent = 'Sending…';
      try {
        const address = email.value.trim();
        const { error } = await sendMagicLink(address);
        if (error) {
          status.textContent = `Couldn't send the link: ${error.message}`;
        } else {
          sentTo = address;
          storeEmail(address);
          codeForm.hidden = false;
          status.textContent = 'Check your email: open the link on this device, or type the 6-digit code below.';
        }
      } catch (err) {
        status.textContent = `Couldn't send the link: ${messageOf(err)}`;
      } finally {
        btn.disabled = false;
      }
    },
  }, h('label', { for: 'email' }, 'Email'), email, btn);
  return h('section', { class: 'signin' },
    h('h1', { class: 'title' }, 'Money flows. ', h('span', { class: 'grad' }, 'You decide where.')),
    h('p', { class: 'muted' }, 'Sign in with a link or code sent to your email.'),
    form, status, codeForm);
}
