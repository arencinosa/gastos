import type { Place } from './types';

/**
 * Búsqueda de lugares con Nominatim (OpenStreetMap). Solo se envía el texto
 * buscado, nunca datos de gastos.
 */
interface NominatimResult {
  name?: string;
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

export async function searchPlaces(query: string, fetchFn: typeof fetch = fetch): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=es&q=' +
    encodeURIComponent(q);
  const res = await fetchFn(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Búsqueda no disponible (${res.status})`);
  const rows = (await res.json()) as NominatimResult[];
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const r of rows) {
    const p = parseNominatim(r);
    if (!p) continue;
    const k = `${p.kind}|${p.name}|${p.country_code}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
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
