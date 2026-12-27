import { describe, expect, it } from 'vitest';
import { parseAuthLink } from '../authLink';

describe('enlaces del correo', () => {
  it('confirmación y contraseña nueva', () => {
    expect(parseAuthLink('gastos:///#access_token=a.b.c&refresh_token=r&type=signup')).toEqual({
      type: 'signup',
      error: false,
      accessToken: 'a.b.c',
      refreshToken: 'r',
    });
    expect(parseAuthLink('https://web.example/#access_token=a&refresh_token=r&type=recovery')?.type).toBe('recovery');
  });

  it('enlace caducado o ya usado', () => {
    const l = parseAuthLink('gastos:///#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid');
    expect(l?.error).toBe(true);
    expect(l?.accessToken).toBeNull();
  });

  it('otras direcciones no son enlaces del correo', () => {
    for (const u of [null, undefined, '', 'gastos:///', 'gastos://join?code=X', 'https://web.example/join#k=abc'])
      expect(parseAuthLink(u)).toBeNull();
  });
});
