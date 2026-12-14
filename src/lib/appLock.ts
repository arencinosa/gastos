/**
 * Bloqueo de la app con huella, rostro o el código del dispositivo.
 * Aquí solo la lógica pura (cuándo bloquear); la parte nativa está en
 * biometric.ts y la pantalla en components/LockScreen.tsx.
 */

/** Tras cuánto tiempo fuera de la app se vuelve a pedir, en segundos. */
export const LOCK_DELAYS: { seconds: number; label: string }[] = [
  { seconds: 0, label: 'Al momento' },
  { seconds: 60, label: 'Tras 1 minuto' },
  { seconds: 300, label: 'Tras 5 minutos' },
];
export const DEFAULT_LOCK_DELAY = 60;

export function lockDelay(seconds: number | null | undefined): number {
  return LOCK_DELAYS.some((d) => d.seconds === seconds) ? seconds! : DEFAULT_LOCK_DELAY;
}

/**
 * ¿Hay que bloquear al volver a la app? Solo si se salió de ella (segundo
 * plano) y pasó al menos el tiempo elegido. Un reloj que retrocede cuenta
 * como «pasó el tiempo», por si acaso.
 */
export function lockOnResume(backgroundAt: number | null, now: number, delaySeconds: number): boolean {
  if (backgroundAt == null) return false;
  const away = now - backgroundAt;
  return away < 0 || away >= delaySeconds * 1000;
}
