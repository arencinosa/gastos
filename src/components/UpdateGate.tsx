import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import * as Updates from 'expo-updates';
import { Text } from './Text';
import { Button, colors } from './ui';
import { t } from '../lib/i18n';
import { fs, space } from '../lib/theme';

/** Pasado este tiempo buscando o descargando, se ofrece entrar ya y actualizar la próxima vez. */
const CHOICE_AFTER_MS = 3000;

type Phase = 'checking' | 'downloading' | 'ready';

/**
 * Al abrir la app (en el APK), busca una actualización publicada con EAS Update y, si
 * hay, la descarga y recarga la app antes de mostrarla, para que se abra ya al día.
 * Mientras, muestra qué está haciendo; si tarda, deja elegir entre seguir esperando o
 * entrar ya y aplicarla la próxima vez que se abra (se sigue descargando por detrás).
 * Tras recargar por una actualización no se vuelve a buscar.
 */
export function UpdateGate({ fontsReady, children }: { fontsReady: boolean; children: ReactNode }) {
  const { restartCount, downloadProgress } = Updates.useUpdates();
  const [phase, setPhase] = useState<Phase>(() =>
    Platform.OS !== 'web' && Updates.isEnabled && !__DEV__ && restartCount === 0 ? 'checking' : 'ready',
  );
  // null: aún no toca preguntar; true: se pregunta; false: eligió esperar
  const [ask, setAsk] = useState<boolean | null>(null);

  useEffect(() => {
    if (phase === 'ready') return;
    let gone = false;
    (async () => {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (gone) return;
        if (!check.isAvailable) return setPhase('ready');
        setPhase('downloading');
        const fetched = await Updates.fetchUpdateAsync();
        if (gone) return;
        if (!fetched.isNew) return setPhase('ready');
        await Updates.reloadAsync({
          reloadScreenOptions: { backgroundColor: colors.bg, spinner: { color: colors.primary } },
        });
      } catch {
        // sin conexión o el servidor no responde: se abre con lo que hay
        if (!gone) setPhase('ready');
      }
    })();
    return () => {
      gone = true;
    };
    // solo una vez, al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === 'ready') return;
    const timer = setTimeout(() => setAsk((a) => a ?? true), CHOICE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === 'ready') return <>{children}</>;

  const pct =
    phase === 'downloading' && downloadProgress != null && downloadProgress > 0
      ? ` ${Math.round(downloadProgress * 100)} %`
      : '';
  return (
    <View
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, gap: space.md, backgroundColor: colors.bg }}
      accessibilityLiveRegion="polite"
    >
      <ActivityIndicator color={colors.primary} size="large" />
      {fontsReady ? (
        <>
          <Text style={{ color: colors.text, fontSize: fs.md, textAlign: 'center' }}>
            {phase === 'checking' ? t('Buscando actualizaciones…') : t('Descargando la actualización…') + pct}
          </Text>
          {ask ? (
            <View style={{ alignSelf: 'stretch', maxWidth: 360, width: '100%', marginTop: space.md, gap: space.sm }}>
              <Text style={{ color: colors.muted, fontSize: fs.sm, textAlign: 'center' }}>
                {t('Está tardando más de lo normal. Puedes seguir esperando o entrar ya y actualizar la próxima vez que abras la app.')}
              </Text>
              <Button title={t('Seguir esperando')} onPress={() => setAsk(false)} />
              <Button title={t('Actualizar la próxima vez')} kind="secondary" onPress={() => setPhase('ready')} />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
