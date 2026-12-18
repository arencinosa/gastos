import { AppState, Platform } from 'react-native';

/**
 * Avisa cuando la app pasa a segundo plano o, en la web, cuando se cierra o se recarga la pestaña, para guardar
 * ya lo pendiente. Devuelve la función para dejar de escuchar.
 */
export function onLeave(fn: () => void): () => void {
  const sub = AppState.addEventListener('change', (s) => {
    if (s !== 'active') fn();
  });
  const web = Platform.OS === 'web' && typeof window !== 'undefined';
  if (web) window.addEventListener('pagehide', fn);
  return () => {
    sub.remove();
    if (web) window.removeEventListener('pagehide', fn);
  };
}
