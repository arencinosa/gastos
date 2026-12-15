import { describe, expect, it } from 'vitest';
import { bioAfterPassword } from '../bioChoice';

describe('huella al entrar con la contraseña', () => {
  const base = { available: true, savedEmail: 'ana@ejemplo.com', email: 'ana@ejemplo.com', remember: true };

  it('entrar con la contraseña no quita la huella guardada de la misma cuenta', () => {
    expect(bioAfterPassword(base)).toBe('keep');
    expect(bioAfterPassword({ ...base, email: '  ANA@ejemplo.com ' })).toBe('keep');
  });

  it('si la huella falló, se vuelve a guardar con la contraseña', () => {
    expect(bioAfterPassword({ ...base, broken: true })).toBe('save');
  });

  it('se guarda si no había nada o era de otra cuenta', () => {
    expect(bioAfterPassword({ ...base, savedEmail: null })).toBe('save');
    expect(bioAfterPassword({ ...base, email: 'otra@ejemplo.com' })).toBe('save');
  });

  it('solo se quita si se desactiva el interruptor para esa misma cuenta', () => {
    expect(bioAfterPassword({ ...base, remember: false })).toBe('forget');
    expect(bioAfterPassword({ ...base, remember: false, email: 'otra@ejemplo.com' })).toBe('keep');
    expect(bioAfterPassword({ ...base, remember: false, savedEmail: null })).toBe('keep');
  });

  it('sin huella en el dispositivo no se toca nada', () => {
    expect(bioAfterPassword({ ...base, available: false, savedEmail: null })).toBe('keep');
  });
});
