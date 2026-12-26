import { afterEach, describe, expect, it, vi } from 'vitest';
import { setting } from '../../src/ui/setting';

afterEach(() => vi.unstubAllGlobals());

/** Un navegador que ya tenía eso guardado. */
function browser(saved: Record<string, string> = {}) {
  const store = new Map(Object.entries(saved));
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  return store;
}

describe('ajustes de sí o no', () => {
  it('empieza como se diga y avisa una vez por cambio', () => {
    browser();
    const s = setting('x', false);
    const seen: boolean[] = [];
    const stop = s.onChange(() => seen.push(s.get()));
    s.set(false);
    s.set(true);
    s.set(true);
    s.set(false);
    stop();
    s.set(true);
    expect(seen).toEqual([true, false]);
  });

  it('se recuerda, y algo que no es sí ni no cuenta como sin elegir', () => {
    const store = browser({ no: 'false', si: 'true', roto: '{' });
    expect([setting('no', true).get(), setting('si', false).get(), setting('roto', true).get(), setting('nuevo', true).get()]).toEqual([false, true, true, true]);
    setting('nuevo', true).set(false);
    expect(store.get('nuevo')).toBe('false');
    expect(setting('nuevo', true).get()).toBe(false);
  });

  it('sin almacenamiento sigue funcionando', () => {
    vi.stubGlobal('localStorage', undefined);
    const s = setting('x', true);
    s.set(false);
    expect(s.get()).toBe(false);
  });
});
