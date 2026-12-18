import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import { Text, TextInput } from './Text';
import { currentPlace } from '../lib/location';
import { flagOf, PLACE_KIND_LABEL, searchPlaces } from '../lib/places';
import type { Place } from '../lib/types';
import { Sheet } from './Sheet';
import { colors, Muted, styles } from './ui';
import { t } from '../lib/i18n';
import { fs } from '../lib/theme';
import { Icon } from './Icon';
import { countryName } from '../lib/placeNames';
import { userError } from '../lib/userError';

export function placeFromGeo(g: NonNullable<Awaited<ReturnType<typeof currentPlace>>>): Place {
  return {
    kind: g.city ? 'city' : g.region ? 'region' : 'country',
    name: g.city ?? g.region ?? g.country ?? t('Ubicación actual'),
    city: g.city,
    region: g.region,
    country: g.country,
    country_code: g.country_code,
    latitude: g.latitude,
    longitude: g.longitude,
  };
}

/** Selector de lugares: búsqueda por nombre o ubicación actual. */
export function PlacePicker({
  visible,
  onClose,
  onPick,
  title = 'Lugar',
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (p: Place) => void;
  title?: string;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setStatus('loading');
      searchPlaces(q)
        .then((r) => {
          if (cancelled) return;
          setResults(r);
          setStatus('idle');
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          setErrorText(userError(e));
          setStatus('error');
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  const pick = (p: Place) => {
    onPick(p);
    setQ('');
    setResults([]);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      title={title}
      onClose={onClose}
      header={
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('Buscar ciudad, región o país')}
          placeholderTextColor={colors.muted}
          autoFocus
          style={[styles.input, { marginBottom: 4 }]}
        />
      }
    >
      <Pressable
        onPress={async () => {
          setLocating(true);
          const g = await currentPlace();
          setLocating(false);
          if (g) pick(placeFromGeo(g));
          else {
            setErrorText(t('No se pudo obtener tu ubicación (¿permiso de ubicación?).'));
            setStatus('error');
          }
        }}
        style={{ paddingVertical: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}
      >
        <Icon name="pin" size={20} color={colors.primary} />
        <Text style={{ color: colors.primary, fontSize: fs.lg }}>{t('Usar mi ubicación actual')}</Text>
        {locating ? <ActivityIndicator /> : null}
      </Pressable>
      {status === 'loading' ? <ActivityIndicator style={{ marginVertical: 12 }} /> : null}
      {status === 'error' ? (
        <Muted>{t('No se pudo buscar. Comprueba la conexión.')}{errorText ? ` (${errorText})` : ''}
        </Muted>
      ) : null}
      {q.trim().length >= 2
        ? results.map((p, i) => (
            <Pressable
              key={`${p.kind}-${p.name}-${p.country_code}-${i}`}
              onPress={() => pick(p)}
              style={({ pressed }) => ({
                paddingVertical: 10,
                flexDirection: 'row',
                gap: 10,
                alignItems: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text style={{ fontSize: fs.xxl }}>{flagOf(p.country_code)}</Text>
              <Text style={{ flex: 1, color: colors.text, fontSize: fs.lg }}>
                {p.name}
                <Text style={{ color: colors.muted, fontSize: fs.sm }}>
                  {'  '}
                  {[t(PLACE_KIND_LABEL[p.kind]), p.kind !== 'region' ? p.region : null, p.kind !== 'country' ? countryName(p.country_code, p.country) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Text>
            </Pressable>
          ))
        : null}
      {q.trim().length >= 2 && status === 'idle' && !results.length ? <Muted>{t('Sin resultados.')}</Muted> : null}
      <Muted style={{ marginTop: 16, fontSize: fs.xs }}>{t('Búsqueda con OpenStreetMap. Solo se envía el texto que escribes.')}</Muted>
    </Sheet>
  );
}
