import { isAuthRetryableFetchError } from '@supabase/supabase-js';

export class AuthExpiredError extends Error {
  constructor() {
    super('Your session expired — sign in again, then add the file again.');
    this.name = 'AuthExpiredError';
  }
}

/** Only real auth failures count; network and other errors are ordinary errors. */
export function isAuthFailure(error: { message: string; code?: string }, status: number): boolean {
  return status === 401
    || error.code === 'PGRST301'
    || error.code === 'PGRST303'
    || /jwt expired/i.test(error.message);
}

/** What to throw when no stored session is usable: a flaky network is an ordinary error, never a sign-out. */
export function sessionError(error: unknown): Error {
  if (error && isAuthRetryableFetchError(error)) return error instanceof Error ? error : new Error('Network error');
  return new AuthExpiredError();
}
