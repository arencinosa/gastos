import { useState } from 'react';
import { View } from 'react-native';
import { t } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Text } from './Text';
import { Button, colors, Muted } from './ui';

/**
 * «Cerrar sesión». Antes de borrar los datos del dispositivo sube lo pendiente; si algo no se pudo subir (sin
 * conexión, por ejemplo), no cierra: avisa de cuántos cambios se perderían y pide confirmarlo.
 */
export function SignOutButton({ small }: { small?: boolean }) {
  const { signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (force: boolean) => {
    setBusy(true);
    setError(null);
    const r = await signOut({ force });
    setBusy(false);
    if ('pending' in r) setPending(r.pending);
    else if ('error' in r) setError(r.error);
    else setPending(null);
  };

  return (
    <View style={{ gap: 8 }}>
      <Button
        small={small}
        kind="secondary"
        title={busy ? t('Cerrando sesión…') : t('Cerrar sesión')}
        disabled={busy}
        onPress={() => void run(false)}
      />
      {pending ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.danger }}>
            {pending === 1
              ? t('Hay 1 cambio que aún no está en tu cuenta. Si cierras sesión ahora, se perderá.')
              : t('Hay {n} cambios que aún no están en tu cuenta. Si cierras sesión ahora, se perderán.', { n: pending })}
          </Text>
          <Muted>{t('Conéctate a internet y vuelve a intentarlo para no perderlos.')}</Muted>
          <Button
            small={small}
            kind="danger"
            title={t('Cerrar sesión y perder los cambios')}
            disabled={busy}
            onPress={() => void run(true)}
          />
        </View>
      ) : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}
