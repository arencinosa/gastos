import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform } from 'react-native';
import { Text } from '../components/Text';
import { Button, Card, colors, Muted, Screen } from '../components/ui';
import { acceptInvite } from '../lib/groups';
import { activeKey } from '../lib/keyring';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import { t } from '../lib/i18n';
import { userError } from '../lib/userError';

/**
 * Enlace de invitación: /join?code=… (app) o /join#… (web: el código no llega
 * al servidor que aloja la página).
 */
export default function JoinScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { syncNow } = useSession();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const code =
    params.code ?? (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '');

  useEffect(() => {
    if (started.current || !code || !supabase) return;
    started.current = true;
    (async () => {
      const k = activeKey();
      if (!k) throw new Error(t('Tu cuenta está bloqueada.'));
      const id = await acceptInvite(supabase, { userId: k.userId, dataKey: k.key }, code);
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.history.replaceState(null, '', '/join');
      await syncNow();
      router.replace(`/group/${id}`);
    })().catch((e) => setError(userError(e)));
  }, [code, syncNow]);

  return (
    <Screen>
      <Stack.Screen options={{ title: t('Unirme a un grupo') }} />
      <Card>
        {!code ? (
          <Muted>{t('El enlace no trae ningún código. Pega el código en Grupos › Unirme.')}</Muted>
        ) : error ? (
          <Text style={{ color: colors.danger }}>{error}</Text>
        ) : (
          <>
            <ActivityIndicator />
            <Muted style={{ marginTop: 8, textAlign: 'center' }}>{t('Entrando en el grupo…')}</Muted>
          </>
        )}
      </Card>
      {error || !code ? <Button kind="secondary" title={t('Ir a Grupos')} onPress={() => router.replace('/groups')} /> : null}
    </Screen>
  );
}
