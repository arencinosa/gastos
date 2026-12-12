import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';
import { LocalStore } from './store';

export const store = new LocalStore(AsyncStorage);

export const newId = (): string => randomUUID();

/** Re-renderiza el componente cuando cambia cualquier dato local. */
export function useStoreVersion(): number {
  return useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
}
