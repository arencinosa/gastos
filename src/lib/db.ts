import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { useIsFocused } from 'expo-router';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createRowPersistence } from './localDb';
import { onLeave } from './leave';
import { configurePlaceNames } from './placeNames';
import { APP_HEADERS } from './places';
import { LocalStore } from './store';
import { getThemeVersion, subscribeTheme } from './theme';

export const store = new LocalStore(AsyncStorage, undefined, createRowPersistence(AsyncStorage));

// Al pasar a segundo plano o cerrar la pestaña se escribe ya lo pendiente, sin esperar al guardado diferido.
// Va en una microtarea para que antes guarden los formularios abiertos (ver useAutosave).
onLeave(() => void Promise.resolve().then(() => store.flush()));

// nombres de los lugares en el idioma de la app: al llegar, se vuelve a pintar
void configurePlaceNames({ kv: AsyncStorage, headers: APP_HEADERS, onChange: () => store.refresh() });

export const newId = (): string => randomUUID();

/** Re-renderiza el componente cuando cambia cualquier dato local o el tema (claro/oscuro). */
export function useStoreVersion(): number {
  useSyncExternalStore(subscribeTheme, getThemeVersion, getThemeVersion);
  return useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
}

const noSubscription = () => () => undefined;

/**
 * Como useStoreVersion, para las pantallas: mientras la pantalla no se ve
 * (otra pestaña, o tapada por otra pantalla) no se vuelve a pintar con cada
 * cambio, p. ej. durante la sincronización; al volver a ella se pone al día.
 */
export function useScreenStoreVersion(): number {
  const focused = useIsFocused();
  useSyncExternalStore(subscribeTheme, getThemeVersion, getThemeVersion);
  // la versión del momento en que dejó de verse
  // eslint-disable-next-line react-hooks/exhaustive-deps -- se vuelve a leer al cambiar el foco
  const frozen = useMemo(() => store.getVersion(), [focused]);
  const getVersion = useCallback(() => (focused ? store.getVersion() : frozen), [focused, frozen]);
  return useSyncExternalStore(focused ? store.subscribe : noSubscription, getVersion, getVersion);
}
