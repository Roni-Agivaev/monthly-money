import { describe, expect, it } from 'vitest';
import { getEpoch, getState, resetState, setState } from '../../src/ui/store';

describe('store epoch', () => {
  it('increments on resetState so in-flight work can detect a sign-out', () => {
    const before = getEpoch();
    setState({ loading: true });
    expect(getEpoch()).toBe(before);
    resetState();
    expect(getEpoch()).toBe(before + 1);
    expect(getState().loading).toBe(false);
  });
});
