import { describe, expect, it } from 'vitest';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { AuthExpiredError, isAuthFailure, sessionError } from '../../src/data/authError';

describe('isAuthFailure', () => {
  it('recognises real auth failures', () => {
    expect(isAuthFailure({ message: 'x' }, 401)).toBe(true);
    expect(isAuthFailure({ message: 'x', code: 'PGRST301' }, 400)).toBe(true);
    expect(isAuthFailure({ message: 'x', code: 'PGRST303' }, 400)).toBe(true);
    expect(isAuthFailure({ message: 'JWT expired' }, 400)).toBe(true);
  });

  it('treats network and other errors as ordinary errors', () => {
    expect(isAuthFailure({ message: 'TypeError: Failed to fetch' }, 0)).toBe(false);
    expect(isAuthFailure({ message: 'duplicate key', code: '23505' }, 409)).toBe(false);
    expect(isAuthFailure({ message: 'Internal error' }, 500)).toBe(false);
  });
});

describe('sessionError', () => {
  it('retryable network failures stay ordinary errors', () => {
    const e = new AuthRetryableFetchError('Failed to fetch', 0);
    const out = sessionError(e);
    expect(out).toBeInstanceOf(Error);
    expect(out).not.toBeInstanceOf(AuthExpiredError);
  });

  it('no session and no error means expired', () => {
    expect(sessionError(null)).toBeInstanceOf(AuthExpiredError);
  });

  it('a 401-type auth error means expired', () => {
    expect(sessionError(new AuthApiError('Invalid Refresh Token', 401, 'refresh_token_not_found'))).toBeInstanceOf(AuthExpiredError);
  });
});
