import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeBalance } from '../balances';
import { seedCategoriesIfEmpty, upgradeCategories } from '../categories';
import { currencyForCountry } from '../currencies';
import { DEFAULT_CATEGORIES } from '../defaults';
import { durationSummary, eventAmount, placesFromExpenses } from '../events';
import { flagOf, parseNominatim } from '../places';
import { LocalStore } from '../store';
import { fillMissingRates } from '../sync';
import { cat, ev, exp, MemoryKV } from './helpers';

let n = 0;
const id = () => `id${++n}`;

async function newStore() {
  const s = new LocalStore(new MemoryKV());
  await s.load();
  return s;
}

describe('categorías por defecto', () => {
  it('cuenta nueva: todas, con ingresos', async () => {
    const s = await newStore();
    seedCategoriesIfEmpty(s, id);
    expect(s.all('categories')).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(s.all('categories').filter((c) => c.kind === 'income').map((c) => c.name)).toEqual([
      'Salario',
      'Regalo',
      'Otros ingresos',
    ]);
    expect(upgradeCategories(s, id)).toBe(false);
  });

  it('cuenta antigua: renombra las equivalentes, añade las nuevas y respeta las propias', async () => {
    const s = await newStore();
    for (const [i, name] of ['Comida', 'Supermercado', 'Transporte', 'Salud', 'Mascotas'].entries())
      s.insert('categories', { ...cat(`old${i}`, name), owner_id: undefined } as never);
    expect(upgradeCategories(s, id)).toBe(true);
    const names = s.all('categories').map((c) => c.name);
    expect(s.get('categories', 'old0')?.name).toBe('Restaurantes');
    expect(s.get('categories', 'old1')?.name).toBe('Mercado');
    expect(names).toContain('Salud');
    expect(names).toContain('Mascotas');
    expect(names.filter((x) => x === 'Transporte')).toHaveLength(1);
    expect(names).toContain('Lavandería');
    expect(upgradeCategories(s, id)).toBe(false);
  });
});

describe('eventos', () => {
  it('resume la duración', () => {
    expect(durationSummary('2026-10-03', '2026-10-18')).toBe('16 días (15 noches) · 2 semanas y 2 días');
    expect(durationSummary('2026-10-03', '2026-10-03')).toBe('1 día');
    expect(durationSummary('2026-10-03', '2026-10-09')).toBe('7 días (6 noches) · 1 semana');
  });

  it('importe en la moneda del evento', () => {
    const e = { ...ev('e1', 'Europa', '2026-10-01', '2026-10-20'), base_currency: 'EUR' };
    expect(eventAmount(exp('a', { currency: 'EUR', amount: 20, amount_base: 30 }), e)).toBe(20);
    expect(eventAmount(exp('b', { currency: 'CHF', amount: 10, event_currency: 'EUR', amount_event: 10.5 }), e)).toBe(10.5);
    expect(eventAmount(exp('c', { currency: 'CHF', amount: 10 }), e)).toBeNull();
    expect(eventAmount(exp('d', { amount_base: 12 }), { ...e, base_currency: null })).toBe(12);
  });

  it('sugiere lugares a partir de los gastos', () => {
    const e = {
      ...ev('e1', 'Europa', '2026-10-01', '2026-10-20'),
      places: [{ kind: 'country' as const, name: 'España', city: null, region: null, country: 'España', country_code: 'ES', latitude: null, longitude: null }],
    };
    const places = placesFromExpenses(e, [
      exp('a', { event_id: 'e1', country: 'España', country_code: 'ES', city: 'Madrid' }),
      exp('b', { event_id: 'e1', country: 'Suiza', country_code: 'CH', city: 'Zúrich' }),
      exp('c', { event_id: 'otro', country: 'Italia', country_code: 'IT', city: 'Roma' }),
    ]);
    expect(places.map((p) => `${p.kind}:${p.name}`)).toEqual(['city:Madrid', 'country:Suiza', 'city:Zúrich']);
  });

  it('moneda por país y banderas', () => {
    expect(currencyForCountry('it')).toBe('EUR');
    expect(currencyForCountry('CH')).toBe('CHF');
    expect(flagOf('es')).toBe('🇪🇸');
    expect(flagOf(null)).toBe('📍');
  });
});

describe('lugares', () => {
  it('interpreta resultados de Nominatim', () => {
    expect(
      parseNominatim({
        display_name: 'Zúrich, Suiza',
        name: 'Zúrich',
        lat: '47.37',
        lon: '8.54',
        addresstype: 'city',
        address: { city: 'Zúrich', state: 'Zúrich', country: 'Suiza', country_code: 'ch' },
      }),
    ).toMatchObject({ kind: 'city', name: 'Zúrich', country: 'Suiza', country_code: 'CH', latitude: 47.37 });
    expect(
      parseNominatim({ display_name: 'Italia', name: 'Italia', lat: '42', lon: '12', addresstype: 'country', address: { country: 'Italia', country_code: 'it' } }),
    ).toMatchObject({ kind: 'country', name: 'Italia' });
    expect(
      parseNominatim({ display_name: 'Baviera, Alemania', name: 'Baviera', lat: '48', lon: '11', addresstype: 'state', address: { state: 'Baviera', country: 'Alemania', country_code: 'de' } }),
    ).toMatchObject({ kind: 'region', name: 'Baviera', region: 'Baviera' });
  });
});

describe('ingresos en balances', () => {
  it('se suman aparte', () => {
    const l = {
      categories: new Map([['sal', cat('sal', 'Salario', { kind: 'income' })], ['food', cat('food', 'Restaurantes')]]),
      merchants: new Map(),
      events: new Map(),
    };
    const r = computeBalance([exp('a', { category_id: 'sal', amount_base: 1000 }), exp('b', { category_id: 'food', amount_base: 30 })], 'category', l);
    expect(r.total).toBe(30);
    expect(r.income).toBe(1000);
    expect(computeBalance([exp('a', { category_id: 'sal', amount_base: 1000 })], 'category', l, { categoryId: 'sal' }).total).toBe(1000);
  });
});

describe('tipos de cambio pendientes', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('completa la moneda principal y la del evento', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      const to = new URL(url).searchParams.get('symbols')!;
      return new Response(JSON.stringify({ rates: { [to]: to === 'CAD' ? 1.5 : 1.05 } }));
    });
    const s = await newStore();
    s.applyRemote('events', [{ ...ev('e1', 'Europa', '2026-03-01', '2026-03-20'), base_currency: 'EUR' }]);
    s.insert('expenses', exp('x', { currency: 'CHF', amount: 10, fx_rate: null, amount_base: null, event_id: 'e1' }) as never);
    s.insert('expenses', exp('y', { currency: 'EUR', amount: 10, fx_rate: null, amount_base: null, event_id: 'e1' }) as never);
    await fillMissingRates(s);
    expect(s.get('expenses', 'x')).toMatchObject({ amount_base: 15, event_currency: 'EUR', amount_event: 10.5 });
    expect(s.get('expenses', 'y')?.amount_base).toBe(15);
    expect(s.get('expenses', 'y')?.amount_event).toBeUndefined();
    expect(calls.some((u) => u.includes('base=CHF&symbols=EUR'))).toBe(true);
  });
});

describe('búsqueda de lugares', () => {
  it('si Nominatim rechaza la petición, usa Photon', async () => {
    const { searchPlaces } = await import('../places');
    const fake = (async (url: string) => {
      if (url.includes('nominatim')) return new Response('blocked', { status: 403 });
      return new Response(
        JSON.stringify({
          features: [
            { geometry: { coordinates: [12.49, 41.9] }, properties: { name: 'Roma', type: 'city', state: 'Lacio', country: 'Italia', countrycode: 'IT' } },
            { geometry: { coordinates: [12, 42] }, properties: { name: 'Italia', type: 'country', country: 'Italia', countrycode: 'IT' } },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    const r = await searchPlaces('Roma', fake);
    expect(r.map((p) => `${p.kind}:${p.name}:${p.country_code}`)).toEqual(['city:Roma:IT', 'country:Italia:IT']);
    expect(r[0]).toMatchObject({ region: 'Lacio', latitude: 41.9, longitude: 12.49 });
  });

  it('informa de ambos errores', async () => {
    const { searchPlaces } = await import('../places');
    const fake = (async () => new Response('x', { status: 503 })) as unknown as typeof fetch;
    await expect(searchPlaces('Roma', fake)).rejects.toThrow('Nominatim 503; Photon 503');
  });
});

describe('países sin código', () => {
  it('deduce el código por el nombre y no duplica', async () => {
    const { countryCodeFor } = await import('../countries');
    expect(countryCodeFor('España')).toBe('ES');
    expect(countryCodeFor('  spain ')).toBe('ES');
    expect(countryCodeFor('Schweiz')).toBe('CH');
    expect(countryCodeFor('Narnia')).toBeNull();
    const e = ev('e1', 'Europa', '2026-10-01', '2026-10-20');
    const places = placesFromExpenses(e, [
      exp('a', { event_id: 'e1', country: 'España', country_code: null, city: 'Madrid' }),
      exp('b', { event_id: 'e1', country: 'España', country_code: 'ES', city: 'Madrid' }),
    ]);
    expect(places.map((p) => `${p.kind}:${p.name}:${p.country_code}`)).toEqual(['country:España:ES', 'city:Madrid:ES']);
  });

  it('agrupa por país aunque falte el código', () => {
    const l = { categories: new Map(), merchants: new Map(), events: new Map() };
    const r = computeBalance(
      [exp('a', { country: 'España', country_code: null, amount_base: 5 }), exp('b', { country: 'España', country_code: 'ES', amount_base: 7 })],
      'country',
      l,
    );
    expect(r.rows).toEqual([expect.objectContaining({ key: 'ES', total: 12, count: 2 })]);
  });
});

describe('campos de la lista', () => {
  it('ordena, oculta y muestra', async () => {
    const { listFieldOrder, moveField, toggleField, DEFAULT_LIST_FIELDS } = await import('../listFields');
    expect(DEFAULT_LIST_FIELDS.includes('time')).toBe(false);
    let f = moveField(['note', 'place', 'category'], 'category', -1);
    expect(f).toEqual(['note', 'category', 'place']);
    f = toggleField(f, 'time');
    expect(f).toEqual(['note', 'category', 'place', 'time']);
    expect(toggleField(f, 'note')).toEqual(['category', 'place', 'time']);
    expect(listFieldOrder(['place']).map((x) => `${x.field}:${x.on}`).slice(0, 3)).toEqual(['place:true', 'note:false', 'category:false']);
  });
});

describe('preferencias sincronizadas', () => {
  it('suben cifradas y otro dispositivo las recibe', async () => {
    const { setSyncedPrefs, syncPrefs } = await import('../prefs');
    const { randomBytes } = await import('@noble/hashes/utils.js');
    const key = randomBytes(32);
    const row: Record<string, unknown> = { prefs: null, prefs_updated_at: null };
    const sb = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...row }, error: null }) }) }),
        update: (patch: Record<string, unknown>) => ({
          eq: async () => {
            Object.assign(row, patch);
            return { error: null };
          },
        }),
      }),
    } as never;
    const phone = await newStore();
    setSyncedPrefs(phone, { listFields: ['place', 'note'] }, new Date('2026-12-13T10:00:00Z'));
    await syncPrefs(sb, phone, 'u1', key);
    expect(phone.settings.prefsDirty).toBe(false);
    expect(String(row.prefs)).not.toContain('place');
    const web = await newStore();
    await syncPrefs(sb, web, 'u1', key);
    expect(web.settings.listFields).toEqual(['place', 'note']);
    // un cambio más antiguo no pisa el del servidor
    setSyncedPrefs(web, { listFields: ['time'] }, new Date('2026-12-13T09:00:00Z'));
    await syncPrefs(sb, web, 'u1', key);
    expect(web.settings.listFields).toEqual(['place', 'note']);
  });
});
