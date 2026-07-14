import { describe, it, expect, vi, afterEach } from 'vitest';
import { getPref, setPref } from './prefs.js';

function fakeStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('getPref', () => {
  it('returns the fallback when the key is absent', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    expect(getPref('missing', 'fallback')).toBe('fallback');
    expect(getPref('missing', false)).toBe(false);
  });

  it('round-trips a value through setPref', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    setPref('k', true);
    expect(getPref('k', false)).toBe(true);
  });

  it('returns the fallback when localStorage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(getPref('k', 'fallback')).toBe('fallback');
  });

  it('returns the fallback when localStorage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    expect(getPref('k', 42)).toBe(42);
  });

  it('returns the fallback when the stored value is corrupt JSON', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => 'not-json',
      setItem: () => {},
    });
    expect(getPref('k', 'fallback')).toBe('fallback');
  });
});

describe('setPref', () => {
  it('does not throw when localStorage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => setPref('k', true)).not.toThrow();
  });

  it('does not throw when localStorage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {},
      setItem: () => { throw new Error('blocked'); },
    });
    expect(() => setPref('k', true)).not.toThrow();
  });
});
