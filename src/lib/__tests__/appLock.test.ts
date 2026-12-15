import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCK_DELAY, LOCK_DELAYS, lockDelay, lockOnResume } from '../appLock';
import { EN } from '../i18n.en';
import { FR } from '../i18n.fr';

describe('bloqueo de la app', () => {
  const t0 = Date.parse('2026-12-14T10:00:00Z');

  it('solo bloquea al volver tras pasar el tiempo elegido fuera de la app', () => {
    expect(lockOnResume(null, t0, 0)).toBe(false);
    expect(lockOnResume(t0, t0, 0)).toBe(true);
    expect(lockOnResume(t0, t0 + 59_000, 60)).toBe(false);
    expect(lockOnResume(t0, t0 + 60_000, 60)).toBe(true);
    expect(lockOnResume(t0, t0 + 299_000, 300)).toBe(false);
  });

  it('un reloj que retrocede bloquea', () => {
    expect(lockOnResume(t0, t0 - 1000, 300)).toBe(true);
  });

  it('un tiempo desconocido usa el de por defecto', () => {
    expect(lockDelay(undefined)).toBe(DEFAULT_LOCK_DELAY);
    expect(lockDelay(42)).toBe(DEFAULT_LOCK_DELAY);
    expect(lockDelay(0)).toBe(0);
    expect(lockDelay(300)).toBe(300);
  });

  it('los tiempos están traducidos', () => {
    for (const d of LOCK_DELAYS) {
      expect(EN[d.label]).toBeTruthy();
      expect(FR[d.label]).toBeTruthy();
    }
  });
});
