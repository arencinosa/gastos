import { describe, expect, it } from 'vitest';
import { LocalStore } from '../store';
import { MemoryKV } from './helpers';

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
