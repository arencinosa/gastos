import { useCallback, useEffect, useState } from 'react';
import { onLeave } from './leave';
import { Autosaver, type AutosaveStatus, type SaveResult } from './autosaver';

export type { AutosaveStatus, SaveResult };

/**
 * Hook de React sobre `Autosaver`. `key` son los valores del formulario serializados (JSON) y `save` la función
 * que guarda. Con `hold` no se guarda hasta que deja de estar activo. Al desmontar el formulario o al pasar la
 * app a segundo plano se guarda lo pendiente.
 */
export function useAutosave(
  key: string,
  save: () => SaveResult | Promise<SaveResult>,
  { delay = 700, hold = false }: { delay?: number; hold?: boolean } = {},
) {
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [saver] = useState(() => new Autosaver(key, save, delay));
  const [initialKey] = useState(key);

  // la función de guardado de la última renderización, con los valores actuales
  useEffect(() => {
    saver.setSave(save);
  });

  useEffect(() => {
    saver.change(key, hold);
  }, [saver, key, hold]);

  useEffect(() => {
    saver.listen(setStatus);
    // si la app pasa a segundo plano (o se cierra la pestaña), se guarda ya lo pendiente
    const stop = onLeave(() => void saver.flush());
    return () => {
      stop();
      saver.listen(() => undefined);
      void saver.flush();
    };
  }, [saver]);

  const flush = useCallback(() => saver.flush(), [saver]);
  const cancel = useCallback(() => saver.cancel(), [saver]);
  /** Ya se volvió a dejar todo como al abrir el formulario (sin guardar nada más). */
  const reset = useCallback(() => saver.reset(initialKey), [saver, initialKey]);
  // hay algo que deshacer: el formulario ya no está como al abrirlo
  const changed = key !== initialKey || status === 'saved';
  return { status, flush, cancel, reset, changed };
}
