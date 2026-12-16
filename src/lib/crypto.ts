/**
 * Cifrado de extremo a extremo.
 *
 * Jerarquía de claves:
 *   contraseña ──scrypt(email)──▶ secreto maestro ──HKDF──▶ contraseña de acceso (va a Supabase Auth)
 *                                                  └─HKDF──▶ KEK (nunca sale del dispositivo)
 *   KEK ──descifra──▶ clave de cuenta (MK, aleatoria) ──HKDF──▶ clave de datos
 *   código de recuperación ──HKDF──▶ otra KEK que también descifra la MK
 *
 * Supabase solo ve la contraseña de acceso derivada (no puede obtener la KEK
 * a partir de ella), la MK cifrada y los registros cifrados.
 * Cifrado: XChaCha20-Poly1305 con datos asociados (tabla e id) para que un
 * registro cifrado no pueda moverse a otra fila.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export const KDF_PARAMS = { N: 2 ** 15, r: 8, p: 1, dkLen: 32 } as const;
const VERSION = 'v1';

// --- base64 ------------------------------------------------------------------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toB64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}
/** Valor de cada carácter base64 por su código (más rápido que buscarlo en B64). */
const B64_INDEX = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();
const b64At = (s: string, i: number) => B64_INDEX[s.charCodeAt(i) & 127];
export function fromB64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (b64At(clean, i) << 18) |
      (b64At(clean, i + 1) << 12) |
      ((i + 2 < clean.length ? b64At(clean, i + 2) : 0) << 6) |
      (i + 3 < clean.length ? b64At(clean, i + 3) : 0);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < clean.length) out[o++] = n & 255;
  }
  return out;
}

const enc = (s: string) => utf8ToBytes(s);
const dec = (b: Uint8Array): string => {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(b);
  // respaldo por si el motor JS no trae TextDecoder
  return decodeURIComponent(Array.from(b, (x) => '%' + x.toString(16).padStart(2, '0')).join(''));
};
const derive = (ikm: Uint8Array, info: string) => hkdf(sha256, ikm, undefined, enc(info), 32);

// --- contraseña --------------------------------------------------------------
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type ScryptFn = (
  password: Uint8Array,
  salt: Uint8Array,
  params: { N: number; r: number; p: number; dkLen: number },
) => Promise<Uint8Array>;

/**
 * Secreto maestro a partir de la contraseña. Lento a propósito (~1 s con un
 * motor JavaScript que compila; en el móvil la app pasa `fastScrypt` de kdf.ts).
 */
export function deriveMaster(
  email: string,
  password: string,
  params = KDF_PARAMS,
  scrypt: ScryptFn = scryptAsync,
): Promise<Uint8Array> {
  return scrypt(enc(password.normalize('NFKC')), enc(`gastos:${VERSION}:${normalizeEmail(email)}`), params);
}

/** Lo que se envía a Supabase Auth como contraseña: no permite obtener la KEK. */
export function authPasswordFrom(master: Uint8Array): string {
  return toB64(derive(master, 'gastos auth v1'));
}

export function kekFrom(master: Uint8Array): Uint8Array {
  return derive(master, 'gastos kek v1');
}

export function dataKeyFrom(mk: Uint8Array): Uint8Array {
  return derive(mk, 'gastos data v1');
}

// --- cifrado simétrico -------------------------------------------------------
export function seal(key: Uint8Array, plaintext: Uint8Array, aad: string): string {
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(key, nonce, enc(aad)).encrypt(plaintext);
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce);
  out.set(ct, nonce.length);
  return `${VERSION}.${toB64(out)}`;
}

export function open(key: Uint8Array, sealed: string, aad: string): Uint8Array {
  const [v, body] = sealed.split('.');
  if (v !== VERSION || !body) throw new Error('Formato cifrado desconocido');
  const raw = fromB64(body);
  return xchacha20poly1305(key, raw.subarray(0, 24), enc(aad)).decrypt(raw.subarray(24));
}

/** Cifrado binario (para fotos): nonce || texto cifrado. */
export function sealBytes(key: Uint8Array, plaintext: Uint8Array, aad: string): Uint8Array {
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(key, nonce, enc(aad)).encrypt(plaintext);
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce);
  out.set(ct, nonce.length);
  return out;
}

export function openBytes(key: Uint8Array, sealed: Uint8Array, aad: string): Uint8Array {
  return xchacha20poly1305(key, sealed.subarray(0, 24), enc(aad)).decrypt(sealed.subarray(24));
}

export function sealJson(key: Uint8Array, value: unknown, aad: string): string {
  return seal(key, enc(JSON.stringify(value)), aad);
}

export function openJson<T>(key: Uint8Array, sealed: string, aad: string): T {
  return JSON.parse(dec(open(key, sealed, aad))) as T;
}

// --- código de recuperación -------------------------------------------------
const B32 = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789'; // sin I, L, O, U para evitar confusiones

/** 20 bytes aleatorios como 32 caracteres en grupos de 4: XXXX-XXXX-… */
export function newRecoveryCode(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.match(/.{4}/g)!.join('-');
}

export function normalizeRecoveryCode(code: string): string {
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return c.match(/.{1,4}/g)?.join('-') ?? '';
}

function recoveryKek(code: string): Uint8Array {
  return derive(enc(normalizeRecoveryCode(code)), 'gastos recovery v1');
}

// --- claves de cuenta -------------------------------------------------------
/** Fila de la tabla user_keys: todo cifrado salvo la clave pública. */
export interface UserKeysRecord {
  user_id: string;
  kdf: { alg: 'scrypt'; N: number; r: number; p: number };
  wrapped_master_key: string;
  recovery_wrapped_master_key: string;
  public_key: string;
  wrapped_private_key: string;
}

export function createUserKeys(userId: string, kek: Uint8Array): { record: UserKeysRecord; mk: Uint8Array; recoveryCode: string } {
  const mk = randomBytes(32);
  const recoveryCode = newRecoveryCode();
  // par de claves X25519 para recibir claves de grupos compartidos (fase 2)
  const priv = x25519.utils.randomSecretKey();
  const pub = x25519.getPublicKey(priv);
  return {
    mk,
    recoveryCode,
    record: {
      user_id: userId,
      kdf: { alg: 'scrypt', N: KDF_PARAMS.N, r: KDF_PARAMS.r, p: KDF_PARAMS.p },
      wrapped_master_key: seal(kek, mk, `mk:${userId}`),
      recovery_wrapped_master_key: seal(recoveryKek(recoveryCode), mk, `mk-recovery:${userId}`),
      public_key: toB64(pub),
      wrapped_private_key: seal(mk, priv, `x25519:${userId}`),
    },
  };
}

export function unwrapWithKek(rec: UserKeysRecord, kek: Uint8Array): Uint8Array {
  return open(kek, rec.wrapped_master_key, `mk:${rec.user_id}`);
}

export function unwrapWithRecovery(rec: UserKeysRecord, code: string): Uint8Array {
  return open(recoveryKek(code), rec.recovery_wrapped_master_key, `mk-recovery:${rec.user_id}`);
}

export function rewrapForKek(userId: string, mk: Uint8Array, kek: Uint8Array): string {
  return seal(kek, mk, `mk:${userId}`);
}

// --- grupos (fase 2) ----------------------------------------------------------
/** Clave aleatoria de un grupo: cifra sus gastos, eventos y nombre. */
export function newGroupKey(): Uint8Array {
  return randomBytes(32);
}

/** Copia de la clave del grupo para un miembro, cifrada con su clave de datos. */
export function wrapGroupKeyForSelf(dataKey: Uint8Array, groupKey: Uint8Array, groupId: string, userId: string): string {
  return seal(dataKey, groupKey, `group-key:${groupId}:${userId}`);
}

export function unwrapGroupKeyForSelf(dataKey: Uint8Array, wrapped: string, groupId: string, userId: string): Uint8Array {
  return open(dataKey, wrapped, `group-key:${groupId}:${userId}`);
}

/** Código de invitación: 160 bits aleatorios, mismo formato que el de recuperación. */
export const newInviteCode = newRecoveryCode;
export const normalizeInviteCode = normalizeRecoveryCode;

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Lo que ve el servidor para encontrar la invitación: no permite obtener la clave. */
export function inviteLookup(code: string): string {
  return hex(derive(enc(normalizeInviteCode(code)), 'gastos invite lookup v1'));
}

function inviteKey(code: string): Uint8Array {
  return derive(enc(normalizeInviteCode(code)), 'gastos invite key v1');
}

export function wrapGroupKeyForInvite(code: string, groupKey: Uint8Array, groupId: string): string {
  return seal(inviteKey(code), groupKey, `invite:${groupId}`);
}

export function unwrapGroupKeyFromInvite(code: string, wrapped: string, groupId: string): Uint8Array {
  return open(inviteKey(code), wrapped, `invite:${groupId}`);
}
