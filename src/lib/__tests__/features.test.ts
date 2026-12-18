import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeBalance, dailyAverage } from '../balances';
import { daysBetween, expandSpread, mergeParts, splitAmount } from '../spread';
import type { Expense } from '../types';
import { addCategory, seedCategoriesIfEmpty, upgradeCategories } from '../categories';
import { currencyForCountry } from '../currencies';
import { DEFAULT_CATEGORIES } from '../defaults';
import { durationSummary, eventAmount, excludedEventIds, globalExpenses, hiddenEventIds, placesFromExpenses } from '../events';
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

  it('versión 2 → 3: añade las nuevas al final, sin resucitar las borradas ni duplicar las propias', async () => {
    const s = await newStore();
    const v2 = ['Restaurantes', 'Cafés', 'Vuelos', 'Otros gastos', 'Salario'];
    for (const d of DEFAULT_CATEGORIES.filter((x) => v2.includes(x.name)))
      s.insert('categories', { id: id(), archived: false, ...d, sort_order: v2.indexOf(d.name) });
    s.insert('categories', { ...cat('mine', 'gasolina'), owner_id: undefined, sort_order: 7 } as never);
    s.remove('categories', s.all('categories').find((c) => c.name === 'Vuelos')!.id);
    s.setSettings({ categoriesVersion: 2 });

    expect(upgradeCategories(s, id)).toBe(true);
    const byName = new Map(s.all('categories').map((c) => [c.name, c]));
    expect(byName.has('Vuelos')).toBe(false);
    expect(s.all('categories').filter((c) => c.name.toLowerCase() === 'gasolina').map((c) => c.id)).toEqual(['mine']);
    for (const n of ['Bares', 'Vida nocturna', 'Medicamentos', 'Souvenirs', 'Misceláneas', 'Estacionamiento', 'Peajes', 'Ropa', 'Vehículo', 'Mantenimiento', 'Salud', 'Servicios', 'Taxis'])
      expect(byName.get(n)?.sort_order).toBeGreaterThan(7);
    expect(byName.get('Otros gastos')?.sort_order).toBe(3);
    expect(byName.get('Bares')!.sort_order).toBeLessThan(byName.get('Misceláneas')!.sort_order);
    expect(upgradeCategories(s, id)).toBe(false);
  });

  it('crear una categoría: al final, sin duplicar y restaurando una archivada', async () => {
    const s = await newStore();
    seedCategoriesIfEmpty(s, id);
    const last = Math.max(...s.all('categories').map((c) => c.sort_order));
    const gym = addCategory(s, id, { name: '  Gimnasio ', icon: '🏋️' })!;
    expect(gym.name).toBe('Gimnasio');
    expect(gym.sort_order).toBe(last + 1);
    expect(gym.kind).toBeUndefined();
    expect(addCategory(s, id, { name: 'gimnasio' })!.id).toBe(gym.id);
    expect(addCategory(s, id, { name: '   ' })).toBeNull();
    const bonus = addCategory(s, id, { name: 'Bono', kind: 'income' })!;
    expect(bonus.kind).toBe('income');
    s.update('categories', bonus.id, { archived: true });
    const again = addCategory(s, id, { name: 'Bono' })!;
    expect(again.id).toBe(bonus.id);
    expect(again.archived).toBe(false);
    expect(s.all('categories').filter((c) => c.name === 'Bono')).toHaveLength(1);
    const pet = addCategory(s, id, { name: 'Mascotas', names: { en: 'Pets' } })!;
    expect(pet.names).toEqual({ en: 'Pets' });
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

  it('no pide a la red las monedas sin conversión automática, y no repite enseguida un fallo', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return new Response('error', { status: 500 });
    });
    const s = await newStore();
    for (let i = 0; i < 5; i++)
      s.insert('expenses', exp(`c${i}`, { currency: 'CUP', amount: 1000, fx_rate: null, amount_base: null }) as never);
    s.insert('expenses', exp('u1', { currency: 'USD', amount: 10, fx_rate: null, amount_base: null, spent_at: '2026-03-11T15:00:00.000Z' }) as never);
    await fillMissingRates(s);
    await fillMissingRates(s);
    expect(calls.filter((u) => u.includes('CUP'))).toEqual([]);
    // el USD falló una vez: la segunda pasada no lo vuelve a pedir
    expect(calls.filter((u) => u.includes('base=USD'))).toHaveLength(1);
    expect(s.get('expenses', 'c0')?.amount_base).toBeNull();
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
    expect(listFieldOrder(['place']).map((x) => `${x.field}:${x.on}`).slice(0, 3)).toEqual(['place:true', 'group:false', 'paidBy:false']);
  });

  it('los datos del grupo forman parte de la lista; las listas guardadas antes los reciben delante', async () => {
    const { effectiveListFields, DEFAULT_LIST_FIELDS, LIST_FIELDS_VERSION } = await import('../listFields');
    expect(effectiveListFields(undefined, undefined)).toBe(DEFAULT_LIST_FIELDS);
    expect(DEFAULT_LIST_FIELDS.slice(0, 3)).toEqual(['group', 'paidBy', 'myShare']);
    // lista de la versión 1: se mostraban siempre, así que siguen visibles
    expect(effectiveListFields(['place', 'note'], undefined)).toEqual(['group', 'paidBy', 'myShare', 'spread', 'noAverage', 'place', 'note', 'tags']);
    // guardada con la versión actual: se respeta aunque oculte los del grupo
    expect(effectiveListFields(['note', 'myShare'], LIST_FIELDS_VERSION)).toEqual(['note', 'myShare']);
  });

  it('las listas guardadas antes de las etiquetas las reciben tras la nota', async () => {
    const { effectiveListFields, DEFAULT_LIST_FIELDS } = await import('../listFields');
    expect(DEFAULT_LIST_FIELDS.includes('tags')).toBe(true);
    expect(effectiveListFields(['note', 'place'], 2)).toEqual(['note', 'tags', 'place']);
    expect(effectiveListFields(['place'], 2)).toEqual(['place', 'tags']);
  });

  it('la descripción del banco en mayúsculas no sale en la lista; una nota escrita a mano, sí', async () => {
    const { isBankDescriptor } = await import('../listFields');
    expect(isBankDescriptor({ source: 'bank', note: 'IDP PURCHASE - 5521 TIM HORTONS #1234' })).toBe(true);
    expect(isBankDescriptor({ source: 'bank', note: 'Contactless Interac purchase - 2213 SAQ 23045' })).toBe(true);
    expect(isBankDescriptor({ source: 'bank', note: 'café con Ana' })).toBe(false);
    expect(isBankDescriptor({ source: 'bank', note: 'Regalo de cumpleaños, 2 entradas' })).toBe(false);
    expect(isBankDescriptor({ source: 'manual', note: 'TAXI AEROPUERTO' })).toBe(false);
    expect(isBankDescriptor({ source: 'bank', note: '#12' })).toBe(false);
    expect(isBankDescriptor({ source: 'bank', note: null })).toBe(false);
  });
});

describe('orden de la lista', () => {
  const lookups = async () => {
    const { buildSections } = await import('../listSort');
    const groups: Record<string, { name: string }> = { g1: { name: 'Familia' }, g2: { name: 'Amigos' } };
    const events: Record<string, { name: string; icon: string; start_date: string; deleted_at: string | null }> = {
      e1: { name: 'Japón', icon: '🗾', start_date: '2026-03-01', deleted_at: null },
      e2: { name: 'Roma', icon: '🏛', start_date: '2026-05-01', deleted_at: null },
    };
    const l = {
      group: (gid: string) => groups[gid],
      event: (eid: string) => events[eid],
      category: (e: Expense) => (e.category_id ? { name: e.category_id, icon: null } : undefined),
      mine: (e: Expense) => e.amount_base ?? 0,
      labels: { personal: 'Personales', noEvent: 'Sin evento', noCategory: 'Sin categoría', byAmount: 'Por importe' },
    };
    return (list: Expense[], sort: Parameters<typeof buildSections>[1]) => buildSections(list, sort, l);
  };
  const list = [
    exp('a', { spent_at: '2026-03-10T15:00:00Z', group_id: 'g1', event_id: 'e1', category_id: 'Comida', amount: 30, amount_base: 30 }),
    exp('b', { spent_at: '2026-03-11T15:00:00Z', event_id: 'e2', category_id: 'Comida', amount: 5, amount_base: 5 }),
    exp('c', { spent_at: '2026-03-10T16:00:00Z', group_id: 'g2', amount: 80, amount_base: 80 }),
    exp('d', { spent_at: '2026-03-12T15:00:00Z', category_id: 'Taxi', amount: 20, amount_base: 20 }),
  ];
  const ids = (s: { data: Expense[] }[]) => s.map((x) => x.data.map((e) => e.id).join(''));

  it('por fecha, grupo, evento, categoría e importe', async () => {
    const build = await lookups();
    expect(ids(build(list, 'date'))).toEqual(['d', 'b', 'ca']);
    const byGroup = build(list, 'group');
    expect(byGroup.map((s) => s.title)).toEqual(['Amigos', 'Familia', 'Personales']);
    expect(ids(byGroup)).toEqual(['c', 'a', 'db']);
    const byEvent = build(list, 'event');
    expect(byEvent.map((s) => `${s.icon ?? ''}${s.title}`)).toEqual(['🏛Roma', '🗾Japón', 'Sin evento']);
    const byCat = build(list, 'category');
    expect(byCat.map((s) => `${s.title}:${s.total}`)).toEqual(['Comida:35', 'Taxi:20', 'Sin categoría:80']);
    expect(ids(build(list, 'amount'))).toEqual(['cadb']);
    expect(build([], 'amount')).toEqual([]);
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

describe('avisos de límites ya mostrados', () => {
  const fakeSb = () => {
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
    return { sb, row };
  };
  const now = new Date('2026-12-14T12:00:00');

  it('sobreviven a cerrar sesión y pasan a otros dispositivos', async () => {
    const { syncPrefs } = await import('../prefs');
    const { randomBytes } = await import('@noble/hashes/utils.js');
    const key = randomBytes(32);
    const { sb, row } = fakeSb();
    const phone = await newStore();
    phone.setSettings({ userId: 'u1', budgetAlertsShown: { 'e1:total:500:80': '2026-12-14' } });
    await syncPrefs(sb, phone, 'u1', key, now);
    expect(phone.settings.alertsReadyFor).toBe('u1');
    expect(String(row.prefs)).not.toContain('e1:total');
    // al cerrar sesión se borra todo; al volver, la lista vuelve del servidor
    await phone.reset();
    expect(phone.settings.budgetAlertsShown).toBeUndefined();
    expect(phone.settings.alertsReadyFor).toBeUndefined();
    phone.setSettings({ userId: 'u1' });
    await syncPrefs(sb, phone, 'u1', key, now);
    expect(phone.settings.budgetAlertsShown).toEqual({ 'e1:total:500:80': '2026-12-14' });
    expect(phone.settings.alertsReadyFor).toBe('u1');
  });

  it('se unen entre dispositivos sin perder ninguno ni pisar las preferencias', async () => {
    const { setSyncedPrefs, syncPrefs } = await import('../prefs');
    const { randomBytes } = await import('@noble/hashes/utils.js');
    const key = randomBytes(32);
    const { sb } = fakeSb();
    const phone = await newStore();
    const web = await newStore();
    setSyncedPrefs(phone, { listFields: ['place'] }, new Date('2026-12-14T10:00:00Z'));
    phone.setSettings({ budgetAlertsShown: { a: '2026-12-14' } });
    await syncPrefs(sb, phone, 'u1', key, now);
    web.setSettings({ budgetAlertsShown: { b: '2026-12-13', old: '2026-01-01' } });
    await syncPrefs(sb, web, 'u1', key, now);
    expect(web.settings.listFields).toEqual(['place']);
    expect(web.settings.budgetAlertsShown).toEqual({ a: '2026-12-14', b: '2026-12-13' });
    await syncPrefs(sb, phone, 'u1', key, now);
    expect(phone.settings.budgetAlertsShown).toEqual({ a: '2026-12-14', b: '2026-12-13' });
    expect(phone.settings.listFields).toEqual(['place']);
  });
});

describe('gastos repartidos y promedio diario', () => {
  const at = (day: string) => new Date(`${day}T12:00:00`).toISOString();
  const lookups = { categories: new Map(), merchants: new Map(), events: new Map() };
  const mk = (over: Partial<Expense>): Expense =>
    ({
      id: 'x', owner_id: 'u', group_id: null, created_at: '', updated_at: '', deleted_at: null,
      name: null, paid_by: null, event_id: null, category_id: null, merchant_id: null,
      amount: 100, currency: 'CAD', base_currency: 'CAD', fx_rate: 1, amount_base: 100,
      spent_at: at('2026-12-01'), country_code: null, country: null, region: null, city: null,
      latitude: null, longitude: null, note: null, source: 'manual', ...over,
    }) as Expense;

  it('reparte en céntimos exactos', () => {
    expect(splitAmount(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(splitAmount(-10, 4)).toEqual([-2.5, -2.5, -2.5, -2.5]);
  });

  it('cuenta una parte en cada día y el gasto una sola vez', () => {
    const e = mk({ spread_days: 4 });
    const byDay = computeBalance([e], 'day', lookups);
    expect(byDay.rows.map((r) => [r.key, r.total, r.count])).toEqual([
      ['2026-12-04', 25, 1],
      ['2026-12-03', 25, 1],
      ['2026-12-02', 25, 1],
      ['2026-12-01', 25, 1],
    ]);
    expect(byDay.count).toBe(1);
    expect(byDay.total).toBe(100);
    // al filtrar por fechas solo entra la parte del periodo
    expect(computeBalance([e], 'category', lookups, { from: '2026-12-03', to: '2026-12-31' }).total).toBe(50);
    expect(computeBalance([e], 'category', lookups).rows[0].count).toBe(1);
  });

  it('el promedio diario deja fuera los gastos excluidos', () => {
    const r = computeBalance(
      [mk({ id: 'a', amount: 60, amount_base: 60 }), mk({ id: 'b', amount: 500, amount_base: 500, exclude_from_average: true })],
      'day',
      lookups,
    );
    expect(r.total).toBe(560);
    expect(r.excluded).toBe(500);
    expect(dailyAverage(r, 3)).toBe(20);
  });

  it('une las partes para listarlas', () => {
    const parts = expandSpread([mk({ spread_days: 5 })]).filter((p) => p.spent_at >= at('2026-12-02'));
    const [m] = mergeParts(parts);
    expect(m.amount).toBe(80);
    expect(m.amount_base).toBe(80);
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(31);
  });

  it('agrupa por semanas de lunes a domingo', () => {
    const r = computeBalance([mk({ id: 'a', spent_at: at('2026-12-13') }), mk({ id: 'b', spent_at: at('2026-12-14') })], 'week', lookups);
    expect(r.rows.map((x) => x.key)).toEqual(['2026-12-14', '2026-12-07']);
  });
});

describe('eventos fuera de los gastos globales', () => {
  const lookups = () => ({ categories: new Map(), merchants: new Map(), events: new Map() });
  const trip = { ...ev('e1', 'Boda', '2026-03-01', '2026-03-31'), exclude_from_global: true };
  const hidden = { ...ev('e2', 'Obra', '2026-03-01', '2026-03-31'), exclude_from_global: true, hide_from_list: true };
  const normal = ev('e3', 'Viaje', '2026-03-01', '2026-03-31');
  const onlyHide = { ...ev('e4', 'Raro', '2026-03-01', '2026-03-31'), hide_from_list: true };
  const gone = { ...ev('e5', 'Borrado', '2026-03-01', '2026-03-31'), exclude_from_global: true, deleted_at: '2026-03-02T00:00:00.000Z' };
  const events = [trip, hidden, normal, onlyHide, gone];

  it('qué eventos quedan fuera y cuáles se ocultan', () => {
    expect([...excludedEventIds(events)].sort()).toEqual(['e1', 'e2']);
    // ocultar solo vale si además no cuenta en los globales
    expect([...hiddenEventIds(events)]).toEqual(['e2']);
  });

  it('no cuentan en el total global, pero sí al elegir el evento', () => {
    const list = [exp('a', { event_id: 'e1' }), exp('b', { event_id: 'e3' }), exp('c'), exp('d', { event_id: 'e2' })];
    const excludeEvents = excludedEventIds(events);
    expect(computeBalance(list, 'category', lookups(), { excludeEvents }).total).toBe(20);
    expect(computeBalance(list, 'category', lookups(), {}).total).toBe(40);
    expect(computeBalance(list, 'category', lookups(), { eventId: 'e1', excludeEvents }).total).toBe(10);
    expect(globalExpenses(list, events).map((e) => e.id)).toEqual(['b', 'c']);
  });
});
