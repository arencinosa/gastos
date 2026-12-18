import { View } from 'react-native';
import { Text } from './Text';
import { InlineIcon } from './Icon';
import type { AutosaveStatus } from '../lib/autosave';
import { t } from '../lib/i18n';
import { colors, fs } from '../lib/theme';

/**
 * Indica que el formulario se guarda solo: «Guardando…» mientras tanto y «Guardado» al terminar.
 * `waiting` es el texto antes del primer guardado (p. ej. qué falta para crear el gasto).
 */
export function AutosaveNote({ status, waiting }: { status: AutosaveStatus; waiting?: string | null }) {
  const busy = status === 'pending' || status === 'saving';
  const text =
    status === 'saved'
      ? t('Guardado')
      : busy
        ? t('Guardando…')
        : status === 'invalid'
          ? t('Sin guardar: revisa los datos.')
          : (waiting ?? t('Los cambios se guardan solos.'));
  const color = status === 'invalid' ? colors.danger : colors.muted;
  return (
    <View accessibilityLiveRegion="polite" style={{ marginBottom: 12 }}>
      <Text style={{ color, fontSize: fs.sm }}>
        {status === 'saved' ? <InlineIcon name="check" size={13} color={colors.ok} /> : null}
        {status === 'saved' ? ' ' : ''}
        {text}
      </Text>
    </View>
  );
}
