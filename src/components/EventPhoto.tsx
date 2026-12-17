import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { loadPhoto } from '../lib/photos';
import { colors } from './ui';
import { radius } from '../lib/theme';

/** Foto de un evento: se descarga y descifra en el dispositivo. */
export function EventPhoto({
  photoId,
  ownerId,
  groupId,
  height = 180,
  style,
  fallback = null,
  resizeMode = 'cover',
}: {
  photoId: string;
  ownerId: string;
  groupId?: string | null;
  height?: number;
  /** Tamaño y forma propios (p. ej. la miniatura de la lista); sustituye al alto y al redondeo por defecto. */
  style?: StyleProp<ImageStyle & ViewStyle>;
  /** Lo que se muestra si la foto no se puede cargar. */
  fallback?: ReactNode;
  /** Cómo encaja la foto en su espacio. */
  resizeMode?: 'cover' | 'contain' | 'stretch';
}) {
  const [uri, setUri] = useState<{ id: string; uri: string | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadPhoto(photoId, ownerId, groupId).then((u) => !cancelled && setUri({ id: photoId, uri: u }));
    return () => {
      cancelled = true;
    };
  }, [photoId, ownerId, groupId]);
  const current = uri?.id === photoId ? uri : null;
  const box = [{ width: '100%' as const, height, borderRadius: radius.md }, style];
  if (!current)
    return (
      <View style={[box, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.border }]}>
        <ActivityIndicator />
      </View>
    );
  if (!current.uri) return <>{fallback}</>;
  return <Image source={{ uri: current.uri }} style={box as StyleProp<ImageStyle>} resizeMode={resizeMode} />;
}
