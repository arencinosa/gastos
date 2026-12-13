import { describe, expect, it } from 'vitest';
import {
  authPasswordFrom,
  createUserKeys,
  deriveMaster,
  fromB64,
  kekFrom,
  normalizeRecoveryCode,
  open,
  rewrapForKek,
  seal,
  toB64,
  unwrapWithKek,
  unwrapWithRecovery,
} from '../crypto';

// Parámetros de scrypt reducidos para que las pruebas sean rápidas.
const FAST = { N: 2 ** 10, r: 8, p: 1, dkLen: 32 } as const;

describe('crypto', () => {
  it('base64 de ida y vuelta', () => {
    for (let n = 0; n < 40; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect(fromB64(toB64(b))).toEqual(b);
    }
    expect(toB64(new TextEncoder().encode('hola'))).toBe('aG9sYQ==');
  });

  it('cifra y rechaza clave o datos asociados distintos', () => {
    const key = new Uint8Array(32).fill(7);
    const s = seal(key, new TextEncoder().encode('secreto'), 'expenses:1');
    expect(s.startsWith('v1.')).toBe(true);
    expect(new TextDecoder().decode(open(key, s, 'expenses:1'))).toBe('secreto');
    expect(() => open(key, s, 'expenses:2')).toThrow();
    expect(() => open(new Uint8Array(32).fill(8), s, 'expenses:1')).toThrow();
  });

  it('la contraseña de acceso no revela la KEK y depende del correo', async () => {
    const m1 = await deriveMaster('Ana@Example.com ', 'contraseña larga', FAST);
    const m2 = await deriveMaster('ana@example.com', 'contraseña larga', FAST);
    const m3 = await deriveMaster('otra@example.com', 'contraseña larga', FAST);
    expect(m1).toEqual(m2);
    expect(m1).not.toEqual(m3);
    expect(authPasswordFrom(m1)).not.toBe(toB64(kekFrom(m1)));
  });

  it('claves de cuenta: contraseña, recuperación y cambio de contraseña', async () => {
    const kek = kekFrom(await deriveMaster('a@b.c', 'primera clave', FAST));
    const { record, mk, recoveryCode } = createUserKeys('u1', kek);
    expect(recoveryCode).toMatch(/^([A-Z0-9]{4}-){7}[A-Z0-9]{4}$/);
    expect(unwrapWithKek(record, kek)).toEqual(mk);
    expect(unwrapWithRecovery(record, recoveryCode.toLowerCase().replace(/-/g, ' '))).toEqual(mk);
    expect(() => unwrapWithRecovery(record, 'AAAA-BBBB')).toThrow();
    expect(() => unwrapWithKek({ ...record, user_id: 'u2' }, kek)).toThrow();
    const kek2 = kekFrom(await deriveMaster('a@b.c', 'segunda clave', FAST));
    const rec2 = { ...record, wrapped_master_key: rewrapForKek('u1', mk, kek2) };
    expect(unwrapWithKek(rec2, kek2)).toEqual(mk);
    expect(() => unwrapWithKek(rec2, kek)).toThrow();
  });

  it('normaliza el código de recuperación', () => {
    expect(normalizeRecoveryCode('abcd efgh-0o1l')).toBe('ABCD-EFGH-0011');
  });
});
