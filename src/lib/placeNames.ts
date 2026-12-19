/**
 * Nombres de los lugares en el idioma de la app. Un lugar es uno solo, se
 * escribiera en el idioma que se escribiera: «Valencia, España» se muestra
 * «Valence, Espagne» en francés, y un gasto que otra persona guardó como
 * «Valence» se muestra «Valencia» en español.
 *
 * Los países se traducen por su código ISO. Las ciudades y regiones se buscan
 * una vez en OpenStreetMap (Nominatim), que da sus nombres en cada idioma; se
 * guardan en el dispositivo y, mientras llegan, se muestra el nombre guardado.
 * Solo se envía el nombre del lugar y su país, nunca datos de gastos.
 */
import { resolveCountryCode } from './countries';
import { lang, type Lang } from './i18n';
import type { Place } from './types';

const LANGS: Lang[] = ['es', 'en', 'fr'];
type Names = Partial<Record<Lang, string>>;
type Kind = Place['kind'];

interface KV {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
}

interface Saved {
  v: 1;
  /** Lugar (id de OpenStreetMap) → sus nombres. */
  names: Record<string, Names>;
  /** Cualquier forma de escribirlo (tipo|país|nombre) → id del lugar. */
  aliases: Record<string, string>;
  /** Formas que no se encontraron → cuándo se buscaron (se reintenta pasado un tiempo). */
  misses: Record<string, number>;
}

const KEY = 'gastos:place-names';
const RETRY_MS = 30 * 24 * 3600 * 1000;
const GAP_MS = 1100; // Nominatim pide como mucho una petición por segundo

let data: Saved = { v: 1, names: {}, aliases: {}, misses: {} };
let kv: KV | null = null;
let fetchFn: typeof fetch | null = null;
let headers: Record<string, string> = { Accept: 'application/json' };
let onChange: () => void = () => undefined;
const queue = new Map<string, Lookup>();
/** Formas ya pedidas en esta sesión: no se repiten aunque fallen. */
const tried = new Set<string>();
let running = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let changeTimer: ReturnType<typeof setTimeout> | null = null;

interface Lookup {
  kind: Kind;
  name: string;
  code: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** Nombre sin acentos, mayúsculas ni signos. */
export function plainName(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function alias(kind: Kind, code: string | null, name: string): string {
  return `${kind}|${(code ?? '').toUpperCase()}|${plainName(name)}`;
}

/**
 * Pone en marcha la traducción: dónde guardar, cómo pedir y a quién avisar
 * cuando llegan nombres nuevos. Sin llamarla (p. ej. en las pruebas) solo se
 * usan los nombres ya aprendidos.
 */
export async function configurePlaceNames(opts: {
  kv: KV;
  fetch?: typeof fetch;
  headers?: Record<string, string>;
  onChange?: () => void;
}): Promise<void> {
  kv = opts.kv;
  fetchFn = opts.fetch ?? fetch;
  if (opts.headers) headers = opts.headers;
  if (opts.onChange) onChange = opts.onChange;
  try {
    const raw = await kv.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Saved) : null;
    if (saved?.v === 1) {
      data = {
        v: 1,
        names: { ...saved.names, ...data.names },
        aliases: { ...saved.aliases, ...data.aliases },
        misses: { ...saved.misses, ...data.misses },
      };
      changed();
    }
  } catch {
    // caché dañada: se empieza de cero
  }
  void pump();
}

/** Olvida todo lo aprendido (para las pruebas). */
export function resetPlaceNames(): void {
  data = { v: 1, names: {}, aliases: {}, misses: {} };
  queue.clear();
  tried.clear();
  kv = null;
  fetchFn = null;
}

/** Id del lugar si ya se sabe a cuál corresponde esta forma de escribirlo. */
export function placeId(p: Pick<Place, 'kind' | 'name' | 'country' | 'country_code'>): string | null {
  if (p.kind === 'country') {
    const code = resolveCountryCode(p.country_code, p.country ?? p.name);
    return code ? `country:${code}` : null;
  }
  return data.aliases[alias(p.kind, resolveCountryCode(p.country_code, p.country), p.name)] ?? null;
}

/**
 * Apunta los nombres de un lugar en cada idioma, sacados de un resultado de
 * Nominatim con namedetails. `typed` son otras formas en que se escribió.
 */
export function learnPlace(
  id: string,
  kind: Kind,
  code: string | null,
  namedetails: Record<string, string> | null | undefined,
  fallback: string,
  typed: string[] = [],
): void {
  const nd = namedetails ?? {};
  const local = nd.name ?? fallback;
  const names: Names = {};
  for (const l of LANGS) names[l] = nd[`name:${l}`] ?? local;
  data.names[id] = names;
  const forms = new Set([...Object.values(names), local, fallback, ...typed].filter((x): x is string => !!x));
  for (const f of forms) {
    const a = alias(kind, code, f);
    data.aliases[a] = id;
    delete data.misses[a];
  }
  changed();
}

const displayNames = new Map<Lang, Intl.DisplayNames | null>();
function regionNames(l: Lang): Intl.DisplayNames | null {
  if (!displayNames.has(l)) {
    try {
      displayNames.set(l, new Intl.DisplayNames([l], { type: 'region' }));
    } catch {
      displayNames.set(l, null);
    }
  }
  return displayNames.get(l) ?? null;
}

/** Nombre de un país en el idioma de la app, por su código; si no se sabe, el guardado. */
export function countryName(code: string | null | undefined, name: string | null | undefined): string | null {
  const c = resolveCountryCode(code, name);
  if (c) {
    try {
      const n = regionNames(lang())?.of(c);
      if (n && n !== c) return n;
    } catch {
      // código raro: se muestra el nombre guardado
    }
  }
  return name ?? null;
}

/**
 * Nombre de una ciudad o región en el idioma de la app. Si aún no se conoce,
 * devuelve el guardado y lo pide en segundo plano.
 */
export function localName(
  kind: Kind,
  name: string,
  country_code: string | null | undefined,
  country: string | null | undefined,
  latitude: number | null = null,
  longitude: number | null = null,
): string {
  if (kind === 'country') return countryName(country_code, country ?? name) ?? name;
  const code = resolveCountryCode(country_code, country);
  // Sin país ni coordenadas, el nombre es ambiguo («Anjou» está en Quebec y en
  // Francia, y Nominatim puede dar un pueblo de China): se muestra tal cual.
  if (!code && (latitude == null || longitude == null)) return name;
  const a = alias(kind, code, name);
  const id = data.aliases[a];
  const found = id ? data.names[id]?.[lang()] : undefined;
  if (found) return found;
  if (!id) request(a, { kind, name, code, latitude, longitude });
  return name;
}

/** Nombre de un lugar en el idioma de la app. */
export function localPlaceName(p: Pick<Place, 'kind' | 'name' | 'country' | 'country_code'> & Partial<Pick<Place, 'latitude' | 'longitude'>>): string {
  return localName(p.kind, p.name, p.country_code, p.country, p.latitude ?? null, p.longitude ?? null);
}

/** «Ciudad, País» (o solo el país) en el idioma de la app. */
export function localPlaceLabel(p: Pick<Place, 'kind' | 'name' | 'country' | 'country_code'> & Partial<Pick<Place, 'latitude' | 'longitude'>>): string {
  if (p.kind === 'country') return localPlaceName(p);
  return [localPlaceName(p), countryName(p.country_code, p.country)].filter(Boolean).join(', ');
}

/**
 * Texto del lugar de un gasto en el idioma de la app: la ciudad (o, si no
 * hay, la región) y el país; `withCountry` false omite el país si hay ciudad.
 */
export function localExpensePlace(
  e: { city: string | null; region: string | null; country: string | null; country_code: string | null; latitude?: number | null; longitude?: number | null },
  withCountry = true,
): string {
  const lat = e.latitude ?? null;
  const lon = e.longitude ?? null;
  const city = e.city ? localName('city', e.city, e.country_code, e.country, lat, lon) : null;
  const region = !e.city && e.region ? localName('region', e.region, e.country_code, e.country, lat, lon) : null;
  const country = withCountry || !e.city ? countryName(e.country_code, e.country) : null;
  return [city, region, country].filter(Boolean).join(', ');
}

function request(a: string, l: Lookup): void {
  if (!fetchFn || tried.has(a)) return;
  tried.add(a);
  const missed = data.misses[a];
  if (missed && Date.now() - missed < RETRY_MS) return;
  queue.set(a, l);
  void pump();
}

interface Hit {
  osm_type?: string;
  osm_id?: number;
  name?: string;
  lat?: string;
  lon?: string;
  namedetails?: Record<string, string> | null;
}

function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Busca el lugar en Nominatim y aprende sus nombres. */
export async function resolvePlace(l: Lookup, f: typeof fetch): Promise<boolean> {
  const params = [
    'format=jsonv2',
    'namedetails=1',
    'limit=5',
    `featureType=${l.kind === 'city' ? 'settlement' : 'state'}`,
    `accept-language=${lang()}`,
    l.code ? `countrycodes=${l.code.toLowerCase()}` : null,
    `q=${encodeURIComponent(l.name)}`,
  ].filter(Boolean);
  const res = await f(`https://nominatim.openstreetmap.org/search?${params.join('&')}`, { headers });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const hits = ((await res.json()) as Hit[]).filter((h) => h.osm_type && h.osm_id != null);
  let best: Hit | undefined = hits[0];
  if (l.latitude != null && l.longitude != null) {
    const near = hits
      .map((h) => ({ h, d: km(l.latitude!, l.longitude!, Number(h.lat), Number(h.lon)) }))
      .filter((x) => Number.isFinite(x.d) && x.d <= 50)
      .sort((x, y) => x.d - y.d);
    best = near[0]?.h;
  }
  if (!best) return false;
  learnPlace(`${best.osm_type![0].toUpperCase()}${best.osm_id}`, l.kind, l.code, best.namedetails, best.name ?? l.name, [l.name]);
  return true;
}

async function pump(): Promise<void> {
  if (running || !fetchFn) return;
  running = true;
  try {
    while (queue.size && fetchFn) {
      const [a, l] = queue.entries().next().value as [string, Lookup];
      try {
        if (!data.aliases[a] && !(await resolvePlace(l, fetchFn))) {
          data.misses[a] = Date.now();
          save();
        }
      } catch {
        // sin conexión o servicio caído: se vuelve a intentar en otra ocasión
      }
      queue.delete(a);
      if (queue.size) await new Promise((r) => setTimeout(r, GAP_MS));
    }
  } finally {
    running = false;
  }
}

function save(): void {
  if (!kv || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void kv?.setItem(KEY, JSON.stringify(data)).catch(() => undefined);
  }, 1000);
}

function changed(): void {
  save();
  if (changeTimer) return;
  changeTimer = setTimeout(() => {
    changeTimer = null;
    onChange();
  }, 200);
}
