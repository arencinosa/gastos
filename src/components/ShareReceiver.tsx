import { router, useRootNavigationState } from 'expo-router';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useShareIntent } from 'expo-share-intent';
import { Platform } from 'react-native';
import { addSharedFiles, sharedBatch, subscribeShared } from '../lib/sharedReceipts';

/**
 * Recibe lo que se comparte con Gastos desde otra app (HP Smart, Canon PRINT,
 * la galería…): imágenes y PDF. Va en la raíz para no perder lo compartido
 * mientras la app arranca o pide desbloquear; los pone en la cola.
 */
const OPTIONS = { disabled: Platform.OS !== 'android', resetOnBackground: false };

export function ShareReceiver() {
  // en la web y en Expo Go no hay módulo nativo: no hace nada
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent(OPTIONS);
  const last = useRef<unknown>(null);
  useEffect(() => {
    if (!hasShareIntent || last.current === shareIntent) return;
    last.current = shareIntent;
    addSharedFiles(
      (shareIntent.files ?? []).map((f) => ({ path: f.path, mimeType: f.mimeType, fileName: f.fileName, size: f.size })),
    );
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent]);
  return null;
}

/** Última tanda cuyo formulario ya se abrió (al desbloquear no se vuelve a abrir). */
let opened = 0;

/** Ya dentro de la app (sesión abierta): abre el formulario del primer recibo de cada tanda. */
export function SharedReceiptOpener() {
  const batch = useSyncExternalStore(subscribeShared, sharedBatch, sharedBatch);
  const navReady = !!useRootNavigationState()?.key;
  useEffect(() => {
    if (!batch || batch <= opened || !navReady) return;
    opened = batch;
    router.push({ pathname: '/expense/[id]', params: { id: 'new', shared: `b${batch}` } });
  }, [batch, navReady]);
  return null;
}
