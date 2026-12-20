/**
 * Escanear recibos con un escáner o impresora multifunción de la red (eSCL,
 * también llamado AirScan o «AirPrint para escanear»), sin controladores ni
 * la app del fabricante. Solo en el APK (y la app de iOS): en la web el
 * navegador no deja hablar con la impresora (la página es https y la
 * impresora http, y no permite peticiones de otros sitios).
 *
 * Para encontrarlo se prueba /eSCL/ScannerCapabilities en cada dirección de
 * la subred del wifi, sin módulos nativos de descubrimiento (mDNS). El último
 * escáner usado se recuerda en el dispositivo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { chooseScan, jobUrl, parseCapabilities, parseStatus, scanSettingsXml, subnetHosts, type EsclCapabilities } from './escl';
import { fetchWithTimeout } from './fetchTimeout';
import { t } from './i18n';

export interface NetworkScanner {
  /** «http://192.168.1.20» */
  base: string;
  name: string;
}

const KEY = 'gastos:escaner';

/** ¿Se puede escanear por la red en esta plataforma? */
export const canUseNetworkScanner = () => Platform.OS !== 'web';

export async function savedScanner(): Promise<NetworkScanner | null> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as NetworkScanner;
    return typeof s?.base === 'string' ? s : null;
  } catch {
    return null;
  }
}

export async function rememberScanner(s: NetworkScanner | null): Promise<void> {
  if (s) await AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => undefined);
  else await AsyncStorage.removeItem(KEY).catch(() => undefined);
}

/** Capacidades del escáner en `base`, o null si ahí no hay un escáner eSCL. */
export async function probe(base: string, ms = 2500): Promise<EsclCapabilities | null> {
  try {
    const res = await fetchWithTimeout(ms)(`${base}/eSCL/ScannerCapabilities`, { headers: { Accept: 'text/xml' } });
    if (!res.ok) return null;
    return parseCapabilities(await res.text());
  } catch {
    return null;
  }
}

/** La subred del wifi del teléfono, o un error que se puede mostrar si no hay wifi. */
async function wifiHosts(): Promise<string[]> {
  const state = await NetInfo.fetch();
  if (state.type !== 'wifi' || !state.details) throw new Error(t('Conéctate al wifi de casa para buscar el escáner.'));
  const details = state.details as { ipAddress?: string | null; subnet?: string | null };
  const hosts = subnetHosts(details.ipAddress, details.subnet);
  if (!hosts.length) throw new Error(t('No pude saber la dirección del teléfono en el wifi. Escribe la del escáner.'));
  return hosts;
}

/**
 * Busca escáneres en el wifi. Llama a `onFound` con cada uno según aparecen y
 * a `onProgress` con la fracción probada. Tarda unos segundos (las direcciones
 * vacías no responden y hay que esperar).
 */
export async function findScanners(
  onFound: (s: NetworkScanner) => void,
  onProgress?: (done: number) => void,
  signal?: { cancelled: boolean },
): Promise<NetworkScanner[]> {
  const hosts = await wifiHosts();
  const found: NetworkScanner[] = [];
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < hosts.length && !signal?.cancelled) {
      const ip = hosts[next++];
      const base = `http://${ip}`;
      const caps = await probe(base, 1500);
      done++;
      onProgress?.(done / hosts.length);
      if (caps && !signal?.cancelled) {
        const s = { base, name: caps.model ?? ip };
        found.push(s);
        onFound(s);
      }
    }
  };
  await Promise.all(Array.from({ length: 32 }, worker));
  return found;
}

export interface ScannedPage {
  /** Archivo local con lo escaneado. */
  uri: string;
  mime: 'image/jpeg' | 'application/pdf';
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Escanea lo que hay en el cristal (o en el alimentador si no hay cristal). */
export async function scanFrom(scanner: NetworkScanner, onStage?: (s: 'start' | 'scanning') => void): Promise<ScannedPage> {
  onStage?.('start');
  const caps = await probe(scanner.base, 5000);
  if (!caps) throw new Error(t('El escáner no responde. Comprueba que está encendido y en el mismo wifi.'));
  const choice = chooseScan(caps);
  if (!choice) throw new Error(t('Este escáner no puede enviar JPEG ni PDF.'));

  const http = fetchWithTimeout(15000);
  const status = await http(`${scanner.base}/eSCL/ScannerStatus`)
    .then(async (r) => (r.ok ? parseStatus(await r.text()) : null))
    .catch(() => null);
  if (status?.state && status.state !== 'Idle') throw new Error(t('El escáner está ocupado. Inténtalo en un momento.'));
  if (choice.source.kind === 'Feeder' && status?.adfState && /Empty/i.test(status.adfState))
    throw new Error(t('Pon el recibo en el alimentador del escáner.'));

  const res = await http(`${scanner.base}/eSCL/ScanJobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml' },
    body: scanSettingsXml(caps.version, choice),
  });
  const location = res.headers.get('location');
  if (res.status === 503) throw new Error(t('El escáner está ocupado. Inténtalo en un momento.'));
  if (!res.ok || !location) throw new Error(t('El escáner rechazó el escaneo (error {n}).', { n: res.status }));
  const job = jobUrl(scanner.base, location);

  onStage?.('scanning');
  const ext = choice.format === 'application/pdf' ? 'pdf' : 'jpg';
  const dest = new File(Paths.cache, `escaneo-${Date.now()}.${ext}`);
  // El escáner responde cuando termina; mientras calienta o mueve el cabezal puede contestar 503.
  const deadline = Date.now() + 120000;
  for (;;) {
    try {
      const file = await File.downloadFileAsync(`${job}/NextDocument`, dest, { idempotent: true });
      return { uri: file.uri, mime: choice.format };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/\b404\b/.test(msg)) throw new Error(t('El escáner no devolvió ninguna página. ¿Está el recibo en el cristal?'));
      if (Date.now() > deadline) throw new Error(t('El escáner tardó demasiado en responder.'));
      await sleep(1500);
    }
  }
}
