import { useState } from 'react';
import { View } from 'react-native';
import { t } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Text } from './Text';
import { Button, colors, Muted } from './ui';

/**
 * «Cerrar sesión». Antes de borrar los datos del dispositivo sube lo pendiente; si algo no se pudo subir (sin
 * conexión, por ejemplo), no cierra: avisa y deja elegir entre cerrar guardando esos cambios para la próxima vez
 * que la misma persona entre en este dispositivo, o cerrar perdiéndolos.
 */
export function SignOutButton({ small }: { small?: boolean }) {
  const { signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ n: number; canKeep: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (mode?: 'keep' | 'discard') => {
    setBusy(true);
    setError(null);
    const r = await signOut({ pending: mode });
    setBusy(false);
    if ('pending' in r) setPending({ n: r.pending, canKeep: r.canKeep });
    else if ('error' in r) setError(r.error);
    else setPending(null);
  };

  return (
    <View style={{ gap: 8 }}>
      <Button
        small={small}
        kind="secondary"
        icon="logOut"
        title={busy ? t('Cerrando sesión…') : t('Cerrar sesión')}
        disabled={busy}
        onPress={() => void run()}
      />
      {pending ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.danger }}>
            {pending.n === 1
              ? t('Hay 1 cambio que aún no está en tu cuenta.')
              : t('Hay {n} cambios que aún no están en tu cuenta.', { n: pending.n })}
          </Text>
          <Muted>
            {pending.canKeep
              ? t('Conéctate a internet y vuelve a intentarlo, o cierra sesión de todas formas: se guardarán cifrados en este dispositivo y se subirán cuando vuelvas a entrar con esta cuenta.')
              : t('Conéctate a internet y vuelve a intentarlo. Para guardarlos hasta la próxima vez, primero desbloquea la cuenta.')}
          </Muted>
          {pending.canKeep ? (
            <Button
              small={small}
              kind="secondary"
              title={t('Cerrar sesión de todas formas')}
              disabled={busy}
              onPress={() => void run('keep')}
            />
          ) : null}
          <Button
            small={small}
            kind="danger"
            title={t('Cerrar sesión y perder los cambios')}
            disabled={busy}
            onPress={() => void run('discard')}
          />
        </View>
      ) : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}
