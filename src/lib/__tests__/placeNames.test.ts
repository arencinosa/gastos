import { afterEach, describe, expect, it } from 'vitest';
import { cityGroups, computeBalance } from '../balances';
import { placeLabel, samePlace } from '../events';
import { applyLanguage } from '../i18n';
import { configurePlaceNames, learnPlace, localExpensePlace, localName, resetPlaceNames, resolvePlace } from '../placeNames';
import type { Place } from '../types';
import { exp } from './helpers';

const VALENCIA = { name: 'València', 'name:es': 'Valencia', 'name:fr': 'Valence', 'name:en': 'Valencia' };
const city = (name: string, country: string, country_code: string | null): Place => ({
  kind: 'city', name, city: name, region: null, country, country_code, latitude: null, longitude: null,
});

afterEach(() => {
  resetPlaceNames();
  applyLanguage('es');
});

describe('lugares en el idioma de la app', () => {
  it('el país, por su código', () => {
    applyLanguage('fr');
    expect(placeLabel({ ...city('España', 'España', 'ES'), kind: 'country' })).toBe('Espagne');
    applyLanguage('es');
    expect(placeLabel({ ...city('Espagne', 'Espagne', 'ES'), kind: 'country' })).toBe('España');
  });

  it('la ciudad, se escribiera en el idioma que se escribiera', () => {
    learnPlace('R123', 'city', 'ES', VALENCIA, 'Valencia');
    applyLanguage('fr');
    expect(placeLabel(city('Valencia', 'España', 'ES'))).toBe('Valence, Espagne');
    applyLanguage('es');
    expect(placeLabel(city('Valence', 'Espagne', 'ES'))).toBe('Valencia, España');
    expect(localExpensePlace({ city: 'Valence', region: null, country: 'Espagne', country_code: 'ES' }, false)).toBe('Valencia');
  });

  it('sin traducción conocida, el nombre guardado', () => {
    applyLanguage('fr');
    expect(localName('city', 'Albacete', 'ES', 'España')).toBe('Albacete');
  });

  it('dos nombres del mismo lugar de OpenStreetMap son el mismo lugar', () => {
    learnPlace('R41485', 'city', 'IT', { name: 'Roma', 'name:fr': 'Rome', 'name:en': 'Rome', 'name:es': 'Roma' }, 'Roma');
    expect(samePlace(city('Roma', 'Italia', 'IT'), city('Rome', 'Italie', 'IT'))).toBe(true);
  });

  it('busca en Nominatim el más cercano y aprende sus nombres', async () => {
    const urls: string[] = [];
    const fake = (async (url: string) => {
      urls.push(url);
      return new Response(
        JSON.stringify([
          { osm_type: 'relation', osm_id: 1, name: 'Valence', lat: '44.93', lon: '4.89', namedetails: { name: 'Valence' } },
          { osm_type: 'relation', osm_id: 2, name: 'Valence', lat: '39.47', lon: '-0.38', namedetails: VALENCIA },
        ]),
      );
    }) as unknown as typeof fetch;
    expect(await resolvePlace({ kind: 'city', name: 'Valence', code: 'ES', latitude: 39.47, longitude: -0.37 }, fake)).toBe(true);
    expect(urls[0]).toContain('countrycodes=es');
    expect(urls[0]).toContain('namedetails=1');
    expect(localName('city', 'Valence', 'ES', 'Espagne')).toBe('Valencia');
  });

  it('pide los nombres que faltan y avisa al llegar', async () => {
    let calls = 0;
    const fake = (async () => {
      calls++;
      return new Response(JSON.stringify([{ osm_type: 'relation', osm_id: 2, name: 'Valencia', lat: '39.47', lon: '-0.38', namedetails: VALENCIA }]));
    }) as unknown as typeof fetch;
    const store = new Map<string, string>();
    let notified = 0;
    await configurePlaceNames({
      kv: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => void store.set(k, v) },
      fetch: fake,
      onChange: () => notified++,
    });
    applyLanguage('fr');
    expect(localName('city', 'Valencia', 'ES', 'España')).toBe('Valencia');
    expect(localName('city', 'Valencia', 'ES', 'España')).toBe('Valencia'); // una sola petición
    await new Promise((r) => setTimeout(r, 300));
    expect(calls).toBe(1);
    expect(notified).toBeGreaterThan(0);
    expect(localName('city', 'Valencia', 'ES', 'España')).toBe('Valence');
  });

  it('sin país ni coordenadas no busca ni traduce: el nombre es ambiguo', async () => {
    let calls = 0;
    const fake = (async () => {
      calls++;
      return new Response(JSON.stringify([{ osm_type: 'relation', osm_id: 3, name: '安斗乡', lat: '30', lon: '110', namedetails: { name: '安斗乡' } }]));
    }) as unknown as typeof fetch;
    await configurePlaceNames({ kv: { getItem: async () => null, setItem: async () => undefined }, fetch: fake });
    expect(localName('city', 'Anjou', null, null)).toBe('Anjou');
    await new Promise((r) => setTimeout(r, 300));
    expect(calls).toBe(0);
    // aunque ya se hubiera aprendido mal antes
    learnPlace('R3', 'city', null, { name: '安斗乡' }, '安斗乡', ['Anjou']);
    expect(localName('city', 'Anjou', null, null)).toBe('Anjou');
  });

  it('balances por ciudad en el idioma de la app', () => {
    learnPlace('R123', 'city', 'ES', VALENCIA, 'Valencia');
    applyLanguage('fr');
    const gastos = [
      exp('a', { city: 'Valencia', country: 'España', country_code: 'ES', amount_base: 10 }),
      exp('b', { city: 'Valence', country: 'Espagne', country_code: 'ES', amount_base: 5 }),
    ];
    const l = { categories: new Map(), merchants: new Map(), events: new Map(), cities: cityGroups(gastos) };
    expect(computeBalance(gastos, 'city', l).rows.map((r) => [r.label, r.total])).toEqual([['Valence, Espagne', 15]]);
    expect(computeBalance(gastos, 'country', l).rows.map((r) => r.label)).toEqual(['Espagne']);
  });
});
