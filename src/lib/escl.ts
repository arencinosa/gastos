/**
 * eSCL (AirScan / «AirPrint para escanear»): el protocolo HTTP con el que los
 * escáneres e impresoras multifunción de la red escanean sin controladores.
 * Aquí solo va lo que no toca la red (leer las capacidades, preparar el
 * trabajo de escaneo, qué direcciones probar), para poder probarlo; las
 * peticiones están en networkScanner.ts.
 *
 * Flujo: GET /eSCL/ScannerCapabilities → POST /eSCL/ScanJobs (devuelve la
 * dirección del trabajo en Location) → GET <trabajo>/NextDocument (la imagen).
 */

export interface EsclSource {
  /** Platen (cristal) o Feeder (alimentador automático). */
  kind: 'Platen' | 'Feeder';
  /** Tamaño máximo, en trescientosavos de pulgada. */
  maxWidth: number;
  maxHeight: number;
  colorModes: string[];
  formats: string[];
  resolutions: number[];
}

export interface EsclCapabilities {
  model: string | null;
  version: string;
  sources: EsclSource[];
}

const TAG = (name: string) => new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'g');

/** Contenido de las etiquetas `name` (con cualquier prefijo de espacio de nombres). */
function all(xml: string, name: string): string[] {
  return [...xml.matchAll(TAG(name))].map((m) => m[1]);
}

function first(xml: string, name: string): string | null {
  const v = all(xml, name)[0];
  return v == null ? null : decodeXml(v.trim());
}

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function readSource(kind: EsclSource['kind'], xml: string): EsclSource {
  const num = (name: string) => Number(first(xml, name) ?? 0) || 0;
  const uniq = <T,>(a: T[]) => [...new Set(a)];
  // resoluciones sueltas (DiscreteResolution) o un rango (ResolutionRange)
  const discrete = all(xml, 'DiscreteResolution').map((r) => Number(first(r, 'XResolution')));
  const range = all(xml, 'XResolutionRange').flatMap((r) => [Number(first(r, 'Min')), Number(first(r, 'Max'))]);
  return {
    kind,
    maxWidth: num('MaxWidth'),
    maxHeight: num('MaxHeight'),
    colorModes: uniq(all(xml, 'ColorMode').map((s) => s.trim())),
    formats: uniq([...all(xml, 'DocumentFormatExt'), ...all(xml, 'DocumentFormat')].map((s) => s.trim().toLowerCase())),
    resolutions: uniq([...discrete, ...range].filter((n) => Number.isFinite(n) && n > 0)).sort((a, b) => a - b),
  };
}

/** Lee ScannerCapabilities. Devuelve null si la respuesta no es de un escáner eSCL. */
export function parseCapabilities(xml: string): EsclCapabilities | null {
  if (!/ScannerCapabilities/.test(xml)) return null;
  const sources: EsclSource[] = [];
  const platen = all(xml, 'Platen')[0];
  if (platen) sources.push(readSource('Platen', platen));
  const feeder = all(xml, 'Adf')[0];
  if (feeder) sources.push(readSource('Feeder', feeder));
  if (!sources.length) return null;
  const model = first(xml, 'MakeAndModel') ?? first(xml, 'ServiceName');
  return { model: model || null, version: first(xml, 'Version') ?? '2.0', sources };
}

export interface ScanChoice {
  source: EsclSource;
  colorMode: string;
  format: 'image/jpeg' | 'application/pdf';
  resolution: number;
}

/**
 * Cómo escanear un recibo: en el cristal si lo hay (el papel térmico se atasca
 * en el alimentador), en gris (menos peso; el OCR no usa el color), a 300 ppp
 * (la letra de los recibos es pequeña) y en JPEG para pasarlo directo al OCR.
 * Null si el escáner no da ni JPEG ni PDF.
 */
export function chooseScan(caps: EsclCapabilities): ScanChoice | null {
  const source = caps.sources.find((s) => s.kind === 'Platen') ?? caps.sources[0];
  if (!source) return null;
  const format = source.formats.includes('image/jpeg') ? 'image/jpeg' : source.formats.includes('application/pdf') ? 'application/pdf' : null;
  if (!format) return null;
  const colorMode = ['Grayscale8', 'RGB24'].find((m) => source.colorModes.includes(m)) ?? source.colorModes[0] ?? 'RGB24';
  const res = source.resolutions;
  const resolution = res.length ? (res.filter((r) => r <= 300).pop() ?? res[0]) : 300;
  return { source, colorMode, format, resolution };
}

/** Cuerpo del POST /eSCL/ScanJobs. */
export function scanSettingsXml(version: string, c: ScanChoice): string {
  // carta (8,5 × 11 pulgadas) si el escáner no dice su tamaño
  const width = c.source.maxWidth || 2550;
  const height = c.source.maxHeight || 3300;
  return `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScanSettings xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>${version}</pwg:Version>
  <pwg:ScanRegions>
    <pwg:ScanRegion>
      <pwg:ContentRegionUnits>escl:ThreeHundredthsOfInches</pwg:ContentRegionUnits>
      <pwg:XOffset>0</pwg:XOffset>
      <pwg:YOffset>0</pwg:YOffset>
      <pwg:Width>${width}</pwg:Width>
      <pwg:Height>${height}</pwg:Height>
    </pwg:ScanRegion>
  </pwg:ScanRegions>
  <pwg:InputSource>${c.source.kind}</pwg:InputSource>
  <scan:ColorMode>${c.colorMode}</scan:ColorMode>
  <scan:XResolution>${c.resolution}</scan:XResolution>
  <scan:YResolution>${c.resolution}</scan:YResolution>
  <pwg:DocumentFormat>${c.format}</pwg:DocumentFormat>
  <scan:DocumentFormatExt>${c.format}</scan:DocumentFormatExt>
</scan:ScanSettings>`;
}

/** Estado del escáner (ScannerStatus): Idle, Processing, Testing, Stopped o Down. */
export function parseStatus(xml: string): { state: string | null; adfState: string | null } {
  return { state: first(xml, 'State'), adfState: first(xml, 'AdfState') };
}

/** Dirección absoluta del trabajo a partir de la cabecera Location (a veces relativa, a veces con otro host). */
export function jobUrl(base: string, location: string): string {
  const loc = location.trim().replace(/\/$/, '');
  if (/^https?:\/\//i.test(loc)) {
    // algunas impresoras responden con su nombre .local, que el teléfono no siempre resuelve: se usa la IP conocida
    const path = loc.replace(/^https?:\/\/[^/]+/i, '');
    return `${base}${path}`;
  }
  return `${base}${loc.startsWith('/') ? '' : '/'}${loc}`;
}

/**
 * Lo que el usuario escribe como escáner («192.168.1.20», «http://impresora.local:8080/»)
 * pasado a la base de las peticiones eSCL: «http://host[:puerto]». Null si no se entiende.
 */
export function normalizeHost(input: string): string | null {
  const s = input.trim().replace(/\/+$/, '').replace(/\/eSCL$/i, '');
  if (!s) return null;
  const m = /^(?:(https?):\/\/)?([a-z0-9.-]+|\[[0-9a-f:]+\])(?::(\d{1,5}))?$/i.exec(s);
  if (!m) return null;
  const [, scheme = 'http', host, port] = m;
  return `${scheme.toLowerCase()}://${host.toLowerCase()}${port ? `:${port}` : ''}`;
}

const ipToNum = (ip: string) => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
const numToIp = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
const isIpv4 = (s: string | null | undefined): s is string =>
  !!s && /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every((p) => Number(p) <= 255);

/**
 * Direcciones de la red local donde buscar escáneres: las de la subred del
 * teléfono, sin la suya. Como mucho una /24 (254 direcciones), la de casa casi
 * siempre; si la red es más grande, solo la /24 del teléfono.
 */
export function subnetHosts(ip: string | null | undefined, mask: string | null | undefined): string[] {
  if (!isIpv4(ip)) return [];
  const m = isIpv4(mask) ? Math.max(ipToNum(mask), ipToNum('255.255.255.0')) : ipToNum('255.255.255.0');
  const me = ipToNum(ip);
  const net = me - (me % (2 ** 32 - m));
  const size = 2 ** 32 - m;
  const out: string[] = [];
  for (let i = 1; i < size - 1; i++) if (net + i !== me) out.push(numToIp(net + i));
  return out;
}
