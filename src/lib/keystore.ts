import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { fromB64, toB64 } from './crypto';

/**
 * Guarda la clave de cuenta en el dispositivo para no pedir la contraseña en
 * cada arranque: Keychain/Keystore en el móvil, almacenamiento del navegador en web.
 */
const name = (userId: string) => `gastos_mk_${userId}`;

export async function saveAccountKey(userId: string, mk: Uint8Array): Promise<void> {
  if (Platform.OS === 'web') localStorage.setItem(name(userId), toB64(mk));
  else await SecureStore.setItemAsync(name(userId), toB64(mk));
}

export async function loadAccountKey(userId: string): Promise<Uint8Array | null> {
  const v =
    Platform.OS === 'web' ? localStorage.getItem(name(userId)) : await SecureStore.getItemAsync(name(userId));
  return v ? fromB64(v) : null;
}

export async function deleteAccountKey(userId: string): Promise<void> {
  if (Platform.OS === 'web') localStorage.removeItem(name(userId));
  else await SecureStore.deleteItemAsync(name(userId));
}
