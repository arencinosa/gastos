/**
 * Qué hacer con el acceso con huella al entrar con la contraseña. Es lógica
 * pura (sin el almacenamiento seguro) para poder probarla.
 *
 * Entrar con la contraseña nunca debe quitar la huella por sí solo: elegir
 * «Usar contraseña» una vez no significa no querer la huella la próxima vez.
 */
export type BioAfterPassword = 'save' | 'forget' | 'keep';

export function bioAfterPassword(o: {
  /** El dispositivo admite huella o rostro para guardar el acceso. */
  available: boolean;
  /** Correo con acceso con huella guardado, si hay. */
  savedEmail: string | null;
  /** Correo con el que se entra. */
  email: string;
  /** El interruptor «Entrar con … la próxima vez». */
  remember: boolean;
  /** La lectura de la huella falló en esta pantalla: lo guardado puede no servir. */
  broken?: boolean;
}): BioAfterPassword {
  if (!o.available) return 'keep';
  const same = !!o.savedEmail && o.savedEmail.trim().toLowerCase() === o.email.trim().toLowerCase();
  if (!o.remember) return same ? 'forget' : 'keep';
  // ya está guardado para esta cuenta y funciona: no hace falta pedir la huella otra vez
  if (same && !o.broken) return 'keep';
  return 'save';
}
