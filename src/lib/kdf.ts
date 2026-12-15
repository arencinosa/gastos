import { scryptAsync } from '@noble/hashes/scrypt.js';
import { Platform } from 'react-native';
import { toB64, fromB64 } from './crypto';

/**
 * scrypt rápido en el móvil. Hermes (el motor de JavaScript de la app) no
 * compila a código máquina y el scrypt de la cuenta tardaba un minuto o más;
 * aquí se hace en una WebView oculta (la monta KdfHost), cuyo motor sí lo
 * compila. Mismo algoritmo y mismos parámetros: el resultado es idéntico.
 * Si la WebView no responde, se hace como antes, con @noble/hashes.
 * En la web ya corre en el navegador, así que se usa @noble/hashes directamente.
 */

type Params = { N: number; r: number; p: number; dkLen: number };
interface Pending {
  resolve: (out: Uint8Array) => void;
  reject: (e: Error) => void;
}

const pending = new Map<string, Pending>();
let transport: ((msg: string) => void) | null = null;
let ready: Promise<void> | null = null;
let markReady: (() => void) | null = null;
let wanted = false;
const listeners = new Set<() => void>();
let seq = 0;

/** Si la WebView no está lista en este tiempo, se calcula sin ella. */
const READY_TIMEOUT_MS = 8_000;
/** Margen de sobra para un cálculo que en la WebView dura menos de un segundo. */
const RUN_TIMEOUT_MS = 30_000;

export const kdfWanted = () => wanted;
export function subscribeKdf(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setKdfTransport(t: ((msg: string) => void) | null): void {
  transport = t;
}

export function onKdfMessage(data: string): void {
  let m: { ready?: boolean; id?: string; out?: string; error?: string } | null = null;
  try {
    m = JSON.parse(data);
  } catch {
    return;
  }
  if (!m) return;
  if (m.ready) return markReady?.();
  const p = m.id ? pending.get(m.id) : undefined;
  if (!p) return;
  pending.delete(m.id!);
  if (m.error || !m.out) p.reject(new Error(m.error ?? 'scrypt'));
  else p.resolve(fromB64(m.out));
}

/** La WebView se cayó: se vuelve a montar en el siguiente uso. */
export function resetKdf(): void {
  ready = null;
  transport = null;
  for (const p of pending.values()) p.reject(new Error('WebView'));
  pending.clear();
  wanted = false;
  listeners.forEach((l) => l());
}

/** Monta la WebView por adelantado (pantallas de entrar y desbloquear). */
export function warmKdf(): void {
  if (Platform.OS === 'web') return;
  void ensureHost().catch(() => undefined);
}

function ensureHost(): Promise<void> {
  if (ready) return ready;
  const r = new Promise<void>((resolve) => {
    markReady = resolve;
  });
  ready = r;
  if (!wanted) {
    wanted = true;
    listeners.forEach((l) => l());
  }
  return r;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e) => (clearTimeout(timer), reject(e)),
    );
  });
}

async function viaWebView(password: Uint8Array, salt: Uint8Array, params: Params): Promise<Uint8Array> {
  await withTimeout(ensureHost(), READY_TIMEOUT_MS);
  if (!transport) throw new Error('WebView');
  const id = `kdf${++seq}`;
  const send = transport;
  const result = new Promise<Uint8Array>((resolve, reject) => pending.set(id, { resolve, reject }));
  send(JSON.stringify({ id, pw: toB64(password), salt: toB64(salt), ...params }));
  try {
    return await withTimeout(result, RUN_TIMEOUT_MS);
  } finally {
    pending.delete(id);
  }
}

/** Misma firma que scryptAsync de @noble/hashes. */
export async function fastScrypt(password: Uint8Array, salt: Uint8Array, params: Params): Promise<Uint8Array> {
  if (Platform.OS !== 'web') {
    try {
      const out = await viaWebView(password, salt, params);
      if (out.length === params.dkLen) return out;
    } catch {
      // se hace con @noble/hashes, como antes
    }
  }
  return scryptAsync(password, salt, params);
}
