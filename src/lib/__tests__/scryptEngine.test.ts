import { scryptAsync } from '@noble/hashes/scrypt.js';
import { describe, expect, it } from 'vitest';
import { KDF_PARAMS, toB64 } from '../crypto';
import { SCRYPT_JS } from '../scryptEngine';

type Scrypt = (P: Uint8Array, S: Uint8Array, N: number, r: number, p: number, dkLen: number) => Uint8Array;
const scrypt = new Function(`${SCRYPT_JS}; return scrypt;`)() as Scrypt;
const enc = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

describe('scrypt de la WebView', () => {
  it('coincide con el vector de la RFC 7914', () => {
    expect(hex(scrypt(enc('password'), enc('NaCl'), 1024, 8, 16, 64))).toBe(
      'fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b3731622eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640',
    );
  });

  it('da lo mismo que @noble/hashes con varias entradas', async () => {
    const cases: [string, string, number, number, number, number][] = [
      ['', '', 16, 1, 1, 64],
      ['contraseña larga ñ€', 'gastos:v1:ana@example.com', 1024, 8, 1, 32],
      ['x'.repeat(100), 's'.repeat(70), 256, 2, 3, 100],
    ];
    for (const [pw, salt, N, r, p, dkLen] of cases) {
      const want = await scryptAsync(enc(pw), enc(salt), { N, r, p, dkLen });
      expect(hex(scrypt(enc(pw), enc(salt), N, r, p, dkLen))).toBe(hex(want));
    }
  });

  it('da lo mismo que @noble/hashes con los parámetros reales de la cuenta', async () => {
    const pw = enc('una contraseña de verdad');
    const salt = enc('gastos:v1:yo@example.com');
    const want = await scryptAsync(pw, salt, KDF_PARAMS);
    const { N, r, p, dkLen } = KDF_PARAMS;
    expect(toB64(scrypt(pw, salt, N, r, p, dkLen))).toBe(toB64(want));
  }, 30_000);
});
