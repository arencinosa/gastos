import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { fromB64, toB64 } from './crypto';
import { biometricSupport } from './biometric';
import { t } from './i18n';

/**
 * Entrar con huella o Face ID sin escribir la contraseña. Se guarda en el
 * Keychain/Keystore la clave derivada de la contraseña (nunca la contraseña),
 * protegida por la biometría del sistema: solo se puede leer tras pasar la
 * huella o el rostro. Sobrevive a «Cerrar sesión», que es justo cuando hace
 * falta; se borra al desactivarlo o si deja de servir.
 */
const EMAIL = 'gastos_bio_email';
const SECRET = 'gastos_bio_master';

/** Correo con el que se puede entrar con huella en este dispositivo, si hay. */
export async function bioLoginEmail(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    return await SecureStore.getItemAsync(EMAIL);
  } catch {
    return null;
  }
}

/** ¿Se puede ofrecer en este dispositivo? Hace falta huella o rostro (el PIN solo no vale). */
export async function bioLoginAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const s = await biometricSupport();
  return s.available && s.kind !== 'passcode' && SecureStore.canUseBiometricAuthentication();
}

/**
 * Guarda (o sustituye) el acceso. No se borra antes lo anterior: si se cancela
 * la huella que pide el sistema al guardar, se conserva el acceso que ya había.
 */
export async function saveBioLogin(email: string, master: Uint8Array): Promise<void> {
  await SecureStore.setItemAsync(SECRET, toB64(master), {
    requireAuthentication: true,
    authenticationPrompt: t('Desbloquear Gastos'),
    keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
  });
  await SecureStore.setItemAsync(EMAIL, email.trim());
}

export async function forgetBioLogin(): Promise<void> {
  if (Platform.OS === 'web') return;
  await SecureStore.deleteItemAsync(SECRET).catch(() => undefined);
  await SecureStore.deleteItemAsync(EMAIL).catch(() => undefined);
}

export type BioLoginRead = { email: string; master: Uint8Array } | 'cancel' | 'invalid' | 'error';

/**
 * Pide la huella y devuelve lo guardado. «invalid»: ya no se puede leer (p. ej.
 * se añadió o quitó una huella en el sistema, que invalida la clave): se borra.
 * «error»: falló por otra causa; no se borra, por si era algo pasajero.
 */
export async function readBioLogin(): Promise<BioLoginRead> {
  const email = await bioLoginEmail();
  if (!email) return 'invalid';
  try {
    const v = await SecureStore.getItemAsync(SECRET, {
      requireAuthentication: true,
      authenticationPrompt: t('Desbloquear Gastos'),
    });
    if (!v) {
      await forgetBioLogin();
      return 'invalid';
    }
    return { email, master: fromB64(v) };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/cancel/i.test(m)) return 'cancel';
    // solo se borra si el sistema dice claramente que la clave ya no existe o no vale
    if (/invalidat|key ?permanently|no corresponding keystore key|could not find the encryption scheme/i.test(m)) {
      await forgetBioLogin();
      return 'invalid';
    }
    // bloqueo temporal por intentos o un fallo pasajero: se puede reintentar
    if (/lockout|timeout|already in progress|not in the foreground/i.test(m)) return 'cancel';
    return 'error';
  }
}
