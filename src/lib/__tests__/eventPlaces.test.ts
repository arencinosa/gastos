import { describe, expect, it } from 'vitest';
import { eventPatch } from '../assign';
import { cityGroups, computeBalance } from '../balances';
import { placeLabel, placeOf, placesFromExpenses, placesOnDay, samePlace, suggestPlace } from '../events';
import type { Place } from '../types';
import { ev, exp } from './helpers';

const city = (name: string, country: string, country_code: string | null, from?: string, to?: string): Place => ({
  kind: 'city', name, city: name, region: null, country, country_code, latitude: null, longitude: null, from: from ?? null, to: to ?? null,
});
const country = (name: string, country_code: string | null): Place => ({
  kind: 'country', name, city: null, region: null, country: name, country_code, latitude: null, longitude: null,
});

const italia = {
  ...ev('e1', 'Italia', '2026-05-01', '2026-05-10'),
  places: [
    country('Italia', 'IT'),
    city('Roma', 'Italia', 'IT', '2026-05-01', '2026-05-04'),
    city('Florencia', 'Italia', 'IT', '2026-05-04', '2026-05-08'),
    city('Roma', 'Italia', 'IT', '2026-05-08', '2026-05-10'),
  ],
};

describe('lugares del evento por fechas', () => {
  it('sugiere el lugar con fechas que cubre el día', () => {
    expect(suggestPlace(italia, '2026-05-02')?.name).toBe('Roma');
    expect(suggestPlace(italia, '2026-05-06')?.name).toBe('Florencia');
    expect(suggestPlace(italia, '2026-05-09')?.name).toBe('Roma');
  });

  it('el día de viaje gana el tramo más corto', () => {
    // 4 may: Roma (1–4, 3 días) y Florencia (4–8, 4 días)
    expect(placesOnDay(italia, '2026-05-04').map((p) => p.name)).toEqual(['Roma', 'Florencia', 'Italia']);
    expect(suggestPlace(italia, '2026-05-04')?.name).toBe('Roma');
  });

  it('fuera de las fechas del evento no sugiere nada', () => {
    expect(suggestPlace(italia, '2026-04-20')).toBeNull();
  });

  it('sin fechas: la ciudad antes que el país; dos ciudades empatadas, su país', () => {
    const viaje = { ...ev('e2', 'Viaje', '2026-06-01', '2026-06-05'), places: [country('Francia', 'FR'), city('París', 'Francia', 'FR')] };
    expect(suggestPlace(viaje, '2026-06-03')?.name).toBe('París');
    const dos = { ...viaje, places: [city('París', 'Francia', 'FR'), city('Lyon', 'Francia', 'FR')] };
    expect(suggestPlace(dos, '2026-06-03')).toMatchObject({ kind: 'country', name: 'Francia', country_code: 'FR' });
    const mezcla = { ...viaje, places: [city('París', 'Francia', 'FR'), city('Madrid', 'España', 'ES')] };
    expect(suggestPlace(mezcla, '2026-06-03')).toBeNull();
  });

  it('al pasar a un evento, un gasto sin lugar toma el de su fecha', () => {
    const sinLugar = exp('x1', { spent_at: '2026-05-06T12:00:00', country: null, country_code: null, city: null });
    expect(eventPatch(sinLugar, italia)).toMatchObject({ event_id: 'e1', city: 'Florencia', country: 'Italia', country_code: 'IT' });
    const conLugar = exp('x2', { spent_at: '2026-05-06T12:00:00' });
    expect(eventPatch(conLugar, italia)).not.toHaveProperty('city');
  });

  it('lugar de un gasto', () => {
    expect(placeOf({ city: null, region: null, country: null, country_code: null })).toBeNull();
    expect(placeOf({ city: 'Roma', region: null, country: 'Italia', country_code: 'IT' })?.kind).toBe('city');
  });
});

describe('el mismo lugar en otro idioma', () => {
  const valencia: Place = { ...city('Valencia', 'España', 'ES'), latitude: 39.4697, longitude: -0.3774 };

  it('reconoce la ciudad por sus coordenadas o por un nombre casi igual', () => {
    expect(samePlace(valencia, { ...city('Valence', 'Espagne', 'ES'), latitude: 39.47, longitude: -0.376 })).toBe(true);
    expect(samePlace(valencia, city('Valence', 'Espagne', 'ES'))).toBe(true);
    expect(samePlace(city('Sevilla', 'España', 'ES'), city('Séville', 'Espagne', null))).toBe(true);
    expect(samePlace(city('Malaga', 'España', 'ES'), city('Málaga', 'Espagne', 'ES'))).toBe(true);
  });

  it('no junta lugares distintos', () => {
    expect(samePlace(valencia, city('Valence', 'France', 'FR'))).toBe(false);
    expect(samePlace(valencia, { ...city('Valenzuela', 'España', 'ES'), latitude: 37.78, longitude: -4.53 })).toBe(false);
    expect(samePlace(valencia, country('España', 'ES'))).toBe(false);
  });

  it('el país, por su código aunque el nombre esté en otro idioma', () => {
    expect(samePlace(country('España', 'ES'), country('Espagne', null))).toBe(true);
    expect(samePlace(country('España', 'ES'), country('France', 'FR'))).toBe(false);
  });

  it('no propone en el evento un lugar que ya tiene en otro idioma', () => {
    const viaje = { ...ev('e3', 'Fallas', '2026-03-15', '2026-03-19'), places: [valencia] };
    const gastos = [
      exp('y1', { event_id: 'e3', city: 'Valence', country: 'Espagne', country_code: 'ES', latitude: 39.47, longitude: -0.376 }),
      exp('y2', { event_id: 'e3', city: 'Valencia', country: 'España', country_code: 'ES', latitude: null, longitude: null }),
    ];
    expect(placesFromExpenses(viaje, gastos).map(placeLabel)).toEqual(['España']);
  });
});

describe('balances por ciudad', () => {
  it('une la misma ciudad en otro idioma y la muestra con el nombre del evento', () => {
    const viaje = { ...ev('e4', 'Fallas', '2026-03-15', '2026-03-19'), places: [city('Valencia', 'España', 'ES')] };
    const gastos = [
      exp('z1', { city: 'Valence', country: 'Espagne', country_code: 'ES', amount_base: 10 }),
      exp('z2', { city: 'Valence', country: 'Espagne', country_code: 'ES', amount_base: 5 }),
      exp('z3', { city: 'Valencia', country: 'España', country_code: 'ES', amount_base: 20 }),
      exp('z4', { city: 'Valence', country: 'France', country_code: 'FR', amount_base: 7 }),
    ];
    const l = { categories: new Map(), merchants: new Map(), events: new Map(), cities: cityGroups(gastos, [viaje]) };
    const rows = computeBalance(gastos, 'city', l).rows.map((r) => [r.label, r.total]);
    expect(rows).toEqual([['Valencia, España', 35], ['Valence, Francia', 7]]);
  });
});
