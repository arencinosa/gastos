import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, StyleSheet, View, type AppStateStatus } from 'react-native';
import { Text } from './Text';
import { Button, Muted, colors } from './ui';
import { store, useStoreVersion } from '../lib/db';
import { t } from '../lib/i18n';
import { lockDelay, lockOnResume } from '../lib/appLock';
import { authenticate, biometricName, biometricSupport, type BiometricKind } from '../lib/biometric';
import { fs } from '../lib/theme';
import { Icon } from './Icon';

// La app arranca bloqueada; se desbloquea al pasar la huella o el rostro.
let locked = true;
const listeners = new Set<() => void>();
function setLocked(v: boolean) {
  if (locked === v) return;
  locked = v;
  for (const l of listeners) l();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Al activar el bloqueo desde Ajustes ya se pasó la huella: no se vuelve a pedir. */
export function markUnlocked() {
  setLocked(false);
}

/**
 * Bloqueo con huella, rostro o código (opcional, propio de cada dispositivo).
 * Devuelve qué mostrar: la pantalla de bloqueo, una tapa mientras la app no
 * está en primer plano (para que no se vean los gastos al cambiar de app), o
 * nada.
 */
export function useAppLock(): 'locked' | 'cover' | null {
  useStoreVersion();
  const enabled = Platform.OS !== 'web' && store.settings.appLock === true;
  const isLocked = useSyncExternalStore(subscribe, () => locked);
  const [appState, setAppState] = useState<AppStateStatus>(() => (AppState.currentState as AppStateStatus | null) ?? 'active');
  const backgroundAt = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (s) => {
      setAppState(s);
      if (s === 'background') backgroundAt.current ??= Date.now();
      else if (s === 'active') {
        if (lockOnResume(backgroundAt.current, Date.now(), lockDelay(store.settings.appLockDelay))) setLocked(true);
        backgroundAt.current = null;
      }
    });
    return () => sub.remove();
  }, [enabled]);

  if (!enabled) return null;
  if (isLocked) return 'locked';
  return appState === 'active' ? null : 'cover';
}

/**
 * Tapa toda la app cuando está bloqueada o en segundo plano. Va por encima
 * (no en lugar) de la navegación, para no perder lo que se estaba haciendo,
 * p. ej. un gasto a medias mientras se elige la foto del recibo.
 */
export function AppLockOverlay() {
  const state = useAppLock();
  if (!state) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <LockScreen prompt={state === 'locked'} />
    </View>
  );
}

/** Pantalla de bloqueo: pide la huella o el rostro al aparecer, al volver a la app y con el botón. */
function LockScreen({ prompt }: { prompt: boolean }) {
  const [kind, setKind] = useState<BiometricKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const asked = useRef(false);

  const unlock = async () => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    const support = await biometricSupport();
    setKind(support.kind);
    if (!support.available) {
      // el dispositivo ya no tiene huella, rostro ni código: el bloqueo no protege nada
      store.setSettings({ appLock: false });
      setLocked(false);
      setBusy(false);
      return;
    }
    const r = await authenticate();
    setBusy(false);
    if (r === 'ok') setLocked(false);
    else if (r === 'unavailable') {
      store.setSettings({ appLock: false });
      setLocked(false);
    } else if (r === 'failed') setMsg(t('No se reconoció. Inténtalo de nuevo.'));
  };

  // se pide sola una vez cada vez que se vuelve a la app; si se cancela, queda el botón
  useEffect(() => {
    const ask = () => {
      if (prompt && !asked.current && AppState.currentState === 'active') {
        asked.current = true;
        void unlock();
      }
    };
    ask();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') asked.current = false;
      else if (s === 'active') ask();
    });
    return () => sub.remove();
  }, [prompt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void biometricSupport().then((s) => setKind(s.kind));
  }, []);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
      <View style={{ marginBottom: 12 }} accessibilityElementsHidden importantForAccessibility="no">
        <Icon name="lock" size={44} color={colors.primary} strokeWidth={1.6} />
      </View>
      <Text style={{ fontSize: fs.title, fontWeight: '800', color: colors.text, marginBottom: 4 }}>Gastos</Text>
      {prompt ? (
        <>
          <Muted style={{ marginBottom: 20, textAlign: 'center' }}>{t('La app está bloqueada.')}</Muted>
          <Button
            title={kind ? t('Desbloquear con {x}', { x: biometricName(kind) }) : t('Desbloquear')}
            onPress={() => void unlock()}
            disabled={busy}
          />
          {msg ? <Text style={{ color: colors.danger, marginTop: 12 }}>{msg}</Text> : null}
        </>
      ) : null}
    </View>
  );
}
