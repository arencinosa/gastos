import { describe, expect, it } from 'vitest';
import { FetchTimeoutError } from '../fetchTimeout';
import { userError } from '../userError';

const NET = 'No hay conexión con el servidor. Verifica tu conexión a internet e inténtalo de nuevo.';

describe('errores para el usuario', () => {
  it('los de red no enseñan el servidor ni las clases internas', () => {
    const raw =
      'Error al leer las claves de grupo: Error: fetch failed: java.net.UnknownHostException: Unable to resolve host "x.supabase.co": No address associated with hostname';
    expect(userError(new Error(raw))).toBe(NET);
    expect(userError(new TypeError('Network request failed'))).toBe(NET);
    expect(userError(new FetchTimeoutError(45_000))).toBe(NET);
    expect(userError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' })).toBe(NET);
  });

  it('los del servidor y las excepciones, con un texto general', () => {
    expect(userError(new Error('503 Service Unavailable'))).toMatch(/servidor no está disponible/);
    expect(userError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe('Algo salió mal. Inténtalo de nuevo.');
  });

  it('los mensajes de la app se quedan como están', () => {
    expect(userError(new Error('Correo o contraseña incorrectos.'))).toBe('Correo o contraseña incorrectos.');
    expect(userError('Ese correo ya tiene cuenta.')).toBe('Ese correo ya tiene cuenta.');
  });
});
