import { describe, expect, it } from 'vitest';
import { LocalStore } from '../store';
import { MemoryKV } from './helpers';
import { proposedCurrency } from '../currencies';

describe('moneda propuesta para un gasto nuevo', () => {
  it('sin gastos guardados no hay última moneda: se usa la principal', () => {
    const s = new LocalStore(new MemoryKV());
    expect(s.settings.lastCurrency).toBeUndefined();
  });

  it('cambiar la moneda principal olvida la última usada', () => {
    const s = new LocalStore(new MemoryKV());
    s.setSettings({ lastCurrency: 'EUR' });
    s.setSettings({ baseCurrency: 'CAD' });
    expect(s.settings.lastCurrency).toBe('EUR');
    s.setSettings({ baseCurrency: 'USD' });
    expect(s.settings.lastCurrency).toBeUndefined();
  });

  it('otros ajustes no la tocan', () => {
    const s = new LocalStore(new MemoryKV());
    s.setSettings({ lastCurrency: 'EUR' });
    s.setSettings({ language: 'fr' });
    expect(s.settings.lastCurrency).toBe('EUR');
  });

  it('al cerrar sesión se olvida', async () => {
    const s = new LocalStore(new MemoryKV());
    s.setSettings({ lastCurrency: 'EUR' });
    await s.reset();
    expect(s.settings.lastCurrency).toBeUndefined();
  });
});

describe('proposedCurrency', () => {
  const none = { chosen: null, placeCountry: null, eventCurrency: null, last: undefined, base: 'CAD' };
  it('la elegida a mano o leída del recibo manda', () => {
    expect(proposedCurrency({ ...none, chosen: 'USD', placeCountry: 'FR', eventCurrency: 'MXN' })).toBe('USD');
  });
  it('si no, la del país del lugar (elegido, del evento o del GPS)', () => {
    expect(proposedCurrency({ ...none, placeCountry: 'FR', eventCurrency: 'MXN', last: 'USD' })).toBe('EUR');
  });
  it('un país sin moneda conocida no cuenta', () => {
    expect(proposedCurrency({ ...none, placeCountry: 'ZZ', eventCurrency: 'MXN' })).toBe('MXN');
  });
  it('sin lugar: la del evento, luego la última, luego la principal', () => {
    expect(proposedCurrency({ ...none, eventCurrency: 'MXN', last: 'USD' })).toBe('MXN');
    expect(proposedCurrency({ ...none, last: 'USD' })).toBe('USD');
    expect(proposedCurrency(none)).toBe('CAD');
  });
});
