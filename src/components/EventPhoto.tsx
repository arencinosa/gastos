import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { loadPhoto } from '../lib/photos';
import { colors } from './ui';
import { radius } from '../lib/theme';

/** Foto de un evento: se descarga y descifra en el dispositivo. */
export function EventPhoto({
  photoId,
  ownerId,
  groupId,
  height = 180,
}: {
  photoId: string;
  ownerId: string;
  groupId?: string | null;
  height?: number;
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
  if (!current)
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.border, borderRadius: radius.md }}>
        <ActivityIndicator />
      </View>
    );
  if (!current.uri) return null;
  return <Image source={{ uri: current.uri }} style={{ width: '100%', height, borderRadius: radius.md }} resizeMode="cover" />;
}
