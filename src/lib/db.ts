import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';
import { LocalStore } from './store';
import { getThemeVersion, subscribeTheme } from './theme';

export const store = new LocalStore(AsyncStorage);

export const newId = (): string => randomUUID();

/** Re-renderiza el componente cuando cambia cualquier dato local o el tema (claro/oscuro). */
export function useStoreVersion(): number {
  useSyncExternalStore(subscribeTheme, getThemeVersion, getThemeVersion);
  return useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
}
