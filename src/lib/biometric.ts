import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { t } from './i18n';

export type BiometricKind = 'face' | 'fingerprint' | 'iris' | 'passcode';

export interface BiometricSupport {
  /** Se puede usar: el dispositivo tiene biometría o al menos un PIN/código. */
  available: boolean;
  /** Qué pedirá el sistema, para nombrarlo en la interfaz. */
  kind: BiometricKind;
}

const NONE: BiometricSupport = { available: false, kind: 'passcode' };

/** Qué ofrece el dispositivo. En la web no hay bloqueo. */
export async function biometricSupport(): Promise<BiometricSupport> {
  if (Platform.OS === 'web') return NONE;
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    if (level === LocalAuthentication.SecurityLevel.NONE) return NONE;
    if (level === LocalAuthentication.SecurityLevel.SECRET) return { available: true, kind: 'passcode' };
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const T = LocalAuthentication.AuthenticationType;
    // en Android la huella va primero: el rostro de muchos móviles no sirve para guardar claves
    const order =
      Platform.OS === 'android' ? [T.FINGERPRINT, T.FACIAL_RECOGNITION, T.IRIS] : [T.FACIAL_RECOGNITION, T.FINGERPRINT, T.IRIS];
    const names: Record<number, BiometricKind> = { [T.FINGERPRINT]: 'fingerprint', [T.FACIAL_RECOGNITION]: 'face', [T.IRIS]: 'iris' };
    const found = order.find((x) => types.includes(x));
    const kind: BiometricKind = found != null ? names[found] : 'passcode';
    return { available: true, kind };
  } catch {
    // compilación sin el módulo nativo: como si no hubiera
    return NONE;
  }
}

/** Nombre de lo que se pedirá, para los textos («Face ID», «huella»…). */
export function biometricName(kind: BiometricKind): string {
  if (kind === 'face') return Platform.OS === 'ios' ? 'Face ID' : t('el reconocimiento facial');
  if (kind === 'fingerprint') return Platform.OS === 'ios' ? 'Touch ID' : t('la huella');
  if (kind === 'iris') return t('el iris');
  return t('el código del dispositivo');
}

export type AuthOutcome = 'ok' | 'cancel' | 'failed' | 'unavailable';

/**
 * Pide la huella o el rostro. Si falla varias veces, el sistema deja usar
 * el PIN o código del dispositivo, para que nadie se quede fuera.
 */
export async function authenticate(): Promise<AuthOutcome> {
  try {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: t('Desbloquear Gastos'),
      cancelLabel: t('Cancelar'),
      fallbackLabel: t('Usar código'),
      disableDeviceFallback: false,
    });
    if (r.success) return 'ok';
    if (r.error === 'not_enrolled' || r.error === 'not_available' || r.error === 'passcode_not_set') return 'unavailable';
    if (r.error === 'user_cancel' || r.error === 'system_cancel' || r.error === 'app_cancel') return 'cancel';
    return 'failed';
  } catch {
    return 'unavailable';
  }
}
