import { lang } from './i18n';
import { resolveCountryCode } from './countries';
import { learnPlace } from './placeNames';
import type { Place } from './types';

interface NominatimResult {
  name?: string;
  osm_type?: string;
  osm_id?: number;
  namedetails?: Record<string, string> | null;
  display_name: string;
  lat: string;
  lon: string;
  addresstype?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
    region?: string;
    province?: string;
    country?: string;
    country_code?: string;
  };
}

export function parseNominatim(r: NominatimResult): Place | null {
  const a = r.address ?? {};
  const city = a.city ?? a.town ?? a.village ?? a.municipality ?? null;
  const region = a.state ?? a.region ?? a.province ?? null;
  const country = a.country ?? null;
  const country_code = a.country_code ? a.country_code.toUpperCase() : null;
  const lat = Number(r.lat);
  const lon = Number(r.lon);
  const t = r.addresstype ?? '';
  let kind: Place['kind'];
  let name: string;
  if (t === 'country') {
    kind = 'country';
    name = country ?? r.name ?? r.display_name;
  } else if (['state', 'region', 'province', 'county', 'state_district'].includes(t)) {
    kind = 'region';
    name = r.name ?? region ?? r.display_name;
  } else {
    kind = 'city';
    name = city ?? r.name ?? r.display_name.split(',')[0];
  }
  if (!name) return null;
  return {
    kind,
    name,
    city: kind === 'city' ? name : null,
    region,
    country,
    country_code,
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lon) ? lon : null,
  };
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties: {
    name?: string;
    type?: string;
    city?: string;
    state?: string;
    country?: string;
    countrycode?: string;
  };
}

export function parsePhoton(f: PhotonFeature): Place | null {
  const p = f.properties;
  const [lon, lat] = f.geometry?.coordinates ?? [NaN, NaN];
  const t = p.type ?? '';
  const kind: Place['kind'] = t === 'country' ? 'country' : t === 'state' || t === 'county' ? 'region' : 'city';
  const name = kind === 'country' ? (p.country ?? p.name) : p.name;
  if (!name) return null;
  return {
    kind,
    name,
    city: kind === 'city' ? (p.city ?? name) : null,
    region: kind === 'region' ? name : (p.state ?? null),
    country: p.country ?? (kind === 'country' ? name : null),
    country_code: p.countrycode ? p.countrycode.toUpperCase() : null,
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lon) ? lon : null,
  };
}

function dedupe(places: (Place | null)[]): Place[] {
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const p of places) {
    if (!p) continue;
    const k = `${p.kind}|${p.name}|${p.country_code}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

// Nominatim bloquea los clientes sin un User-Agent propio (el del móvil es genérico).
// El navegador no deja cambiarlo, pero allí envía el suyo y la página de origen.
export const APP_HEADERS: Record<string, string> =
  typeof navigator !== 'undefined' && navigator.product !== 'ReactNative' && typeof document !== 'undefined'
    ? { Accept: 'application/json' }
    : { Accept: 'application/json', 'User-Agent': 'GastosApp/0.1 (personal expense tracker)' };

async function searchNominatim(q: string, fetchFn: typeof fetch): Promise<Place[]> {
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&namedetails=1&limit=8&accept-language=' + lang() + '&q=' +
    encodeURIComponent(q);
  const res = await fetchFn(url, { headers: APP_HEADERS });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const results = (await res.json()) as NominatimResult[];
  const places = results.map(parseNominatim);
  // de paso se aprenden sus nombres en los demás idiomas (ver placeNames)
  results.forEach((r, i) => {
    const p = places[i];
    if (p && p.kind !== 'country' && r.osm_type && r.osm_id != null) {
      learnPlace(`${r.osm_type[0].toUpperCase()}${r.osm_id}`, p.kind, p.country_code, r.namedetails, p.name);
    }
  });
  return dedupe(places);
}

async function searchPhoton(q: string, fetchFn: typeof fetch): Promise<Place[]> {
  const url = 'https://photon.komoot.io/api/?limit=8&q=' + encodeURIComponent(q);
  const res = await fetchFn(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const body = (await res.json()) as { features?: PhotonFeature[] };
  return dedupe((body.features ?? []).map(parsePhoton));
}

/**
 * Busca lugares en OpenStreetMap: primero Nominatim (nombres en español) y,
 * si falla, Photon. Solo se envía el texto buscado, nunca datos de gastos.
 */
export async function searchPlaces(query: string, fetchFn: typeof fetch = fetch): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    return await searchNominatim(q, fetchFn);
  } catch (first) {
    try {
      return await searchPhoton(q, fetchFn);
    } catch (second) {
      throw new Error(`${(first as Error).message}; ${(second as Error).message}`);
    }
  }
}

export const PLACE_KIND_LABEL: Record<Place['kind'], string> = {
  country: 'País',
  region: 'Región',
  city: 'Ciudad',
};

export function flagOf(countryCode: string | null | undefined): string {
  if (!countryCode || !/^[A-Za-z]{2}$/.test(countryCode)) return '📍';
  return String.fromCodePoint(...[...countryCode.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** Bandera a partir del código o, si falta, del nombre del país. */
export function flagFor(code: string | null | undefined, countryName: string | null | undefined): string {
  return flagOf(resolveCountryCode(code, countryName));
}

/**
 * Coordenadas de la dirección de un recibo, para situar el gasto en un mapa.
 * Solo se envía la dirección (calle, código postal, ciudad), nunca el importe
 * ni otros datos del gasto. Sin conexión o sin resultado, null.
 */
export async function geocodeAddress(parts: (string | null | undefined)[], fetchFn: typeof fetch = fetch): Promise<Place | null> {
  const q = parts.filter((p): p is string => !!p && !!p.trim()).join(', ');
  if (q.length < 4) return null;
  try {
    return (await searchPlaces(q, fetchFn)).find((p) => p.latitude != null && p.longitude != null) ?? null;
  } catch {
    return null;
  }
}
