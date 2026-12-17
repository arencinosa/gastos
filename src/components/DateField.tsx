import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { createElement, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { Text } from './Text';
import { formatDay, localDay, localTime } from '../lib/dates';
import { Button, colors, Label, MODAL_ORIENTATIONS, styles } from './ui';
import { Icon } from './Icon';
import { lang, t } from '../lib/i18n';
import { fs, INTER, radius } from '../lib/theme';

type Mode = 'date' | 'time';

function toDate(value: string, mode: Mode): Date {
  const now = new Date();
  if (mode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  }
  if (mode === 'time' && /^\d{2}:\d{2}$/.test(value)) {
    const [h, mi] = value.split(':').map(Number);
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, mi);
  }
  return now;
}

const fromDate = (d: Date, mode: Mode) => (mode === 'date' ? localDay(d) : localTime(d));

/**
 * Campo de fecha u hora con el selector del sistema: calendario nativo en
 * Android e iOS, y el del navegador en la web. Valor: "AAAA-MM-DD" o "HH:MM".
 * `compact` lo dibuja como un texto discreto con un icono, sin recuadro, para
 * colocarlo en una esquina.
 */
export function DateField({
  value,
  onChange,
  mode = 'date',
  label,
  min,
  max,
  compact,
  accessibilityLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  mode?: Mode;
  label?: string;
  min?: string;
  max?: string;
  compact?: boolean;
  accessibilityLabel?: string;
}) {
  const [iosOpen, setIosOpen] = useState(false);
  const [iosValue, setIosValue] = useState(() => toDate(value, mode));
  const text = mode === 'date' ? (value ? formatDay(value) : t('Elegir fecha')) : value || t('Elegir hora');

  const icon = <Icon name="calendar" size={14} color={colors.muted} />;

  if (Platform.OS === 'web' && compact) {
    return (
      // Sin icono propio: el navegador ya pone el suyo para abrir el calendario.
      <View>
        {createElement('input', {
          type: mode,
          value,
          min,
          max,
          'aria-label': accessibilityLabel ?? label,
          onChange: (e: { target: { value: string } }) => e.target.value && onChange(e.target.value),
          style: {
            fontSize: fs.sm,
            padding: '2px 0',
            border: 'none',
            outline: 'none',
            color: colors.muted,
            backgroundColor: 'transparent',
            fontFamily: INTER['400'],
            colorScheme: 'inherit',
            cursor: 'pointer',
          },
        })}
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View style={{ marginBottom: label ? 12 : 0, flex: 1 }}>
        {label ? <Label>{label}</Label> : null}
        {createElement('input', {
          type: mode,
          value,
          min,
          max,
          onChange: (e: { target: { value: string } }) => e.target.value && onChange(e.target.value),
          style: {
            fontSize: fs.lg,
            padding: '9px 12px',
            borderRadius: radius.md,
            border: `1px solid ${colors.border}`,
            color: colors.text,
            backgroundColor: colors.card,
            fontFamily: INTER['400'],
            width: '100%',
            boxSizing: 'border-box',
          },
        })}
      </View>
    );
  }

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: toDate(value, mode),
        mode,
        is24Hour: true,
        minimumDate: min ? toDate(min, 'date') : undefined,
        maximumDate: max ? toDate(max, 'date') : undefined,
        onChange: (ev, d) => {
          if (ev.type === 'set' && d) onChange(fromDate(d, mode));
        },
      });
    } else {
      setIosValue(toDate(value, mode));
      setIosOpen(true);
    }
  };

  return (
    <View style={compact ? undefined : { marginBottom: label ? 12 : 0, flex: 1 }}>
      {label && !compact ? <Label>{label}</Label> : null}
      {compact ? (
        <Pressable
          onPress={open}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 }}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
        >
          {icon}
          <Text style={{ fontSize: fs.sm, color: colors.muted }}>{text}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={open} style={[styles.input, { justifyContent: 'center' }]} accessibilityRole="button">
          <Text style={{ fontSize: fs.lg, color: value ? colors.text : colors.muted }}>{text}</Text>
        </Pressable>
      )}
      {Platform.OS === 'ios' ? (
        <Modal supportedOrientations={[...MODAL_ORIENTATIONS]} visible={iosOpen} transparent animationType="slide" onRequestClose={() => setIosOpen(false)}>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.backdrop }}>
            <View style={{ backgroundColor: colors.card, padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
              <DateTimePicker
                value={iosValue}
                mode={mode}
                display={mode === 'date' ? 'inline' : 'spinner'}
                locale={lang() === 'en' ? 'en-US' : lang() === 'fr' ? 'fr-CA' : 'es-ES'}
                minimumDate={min ? toDate(min, 'date') : undefined}
                maximumDate={max ? toDate(max, 'date') : undefined}
                onChange={(_e, d) => d && setIosValue(d)}
              />
              <Button
                title={t('Listo')}
                onPress={() => {
                  onChange(fromDate(iosValue, mode));
                  setIosOpen(false);
                }}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
