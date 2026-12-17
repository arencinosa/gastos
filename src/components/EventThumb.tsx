import { Image, View } from 'react-native';
import { EventPhoto } from './EventPhoto';
import { colors } from './ui';
import { EVENT_KIND_ICONS, Glyph, Icon } from './Icon';
import { eventKind, photoFit } from '../lib/events';
import { readable } from '../lib/theme';
import type { PhotoFit, TripEvent } from '../lib/types';

/** Ancho de la foto en la tarjeta de un evento. */
export const THUMB = 104;

type ThumbEvent = Pick<TripEvent, 'icon' | 'kind' | 'photo_id' | 'photo_fit' | 'owner_id' | 'group_id'>;

const tint = () => readable(colors.primary);
const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

/** Lo que va a la izquierda de la tarjeta si no hay foto: el ícono del evento o el de su tipo. */
function ThumbPlaceholder({ ev }: { ev: ThumbEvent }) {
  const kind = eventKind(ev as TripEvent);
  return (
    <View style={{ width: THUMB, alignSelf: 'stretch', minHeight: THUMB, alignItems: 'center', justifyContent: 'center', backgroundColor: tint() + '1F' }}>
      {ev.icon ? (
        <Glyph emoji={ev.icon} size={36} color={tint()} strokeWidth={1.6} />
      ) : (
        <Icon name={kind ? EVENT_KIND_ICONS[kind] : 'luggage'} size={36} color={tint()} strokeWidth={1.6} />
      )}
    </View>
  );
}

/**
 * Foto de la tarjeta de un evento, a la izquierda y del alto de la tarjeta (lo marca el texto de la derecha).
 * `previewB64` muestra una foto aún sin guardar (formulario) y `fit` sustituye al encaje guardado.
 */
export function EventThumb({ ev, fit, previewB64 }: { ev: ThumbEvent; fit?: PhotoFit; previewB64?: string | null }) {
  const mode = fit ?? photoFit(ev);
  if (!previewB64 && !ev.photo_id) return <ThumbPlaceholder ev={ev} />;
  return (
    // al ajustar, lo que no cubre la foto queda con un fondo suave
    <View style={{ width: THUMB, alignSelf: 'stretch', minHeight: THUMB, backgroundColor: tint() + '1F' }}>
      {previewB64 ? (
        <Image source={{ uri: `data:image/jpeg;base64,${previewB64}` }} style={fill} resizeMode={mode} />
      ) : (
        <EventPhoto
          photoId={ev.photo_id!}
          ownerId={ev.owner_id ?? ''}
          groupId={ev.group_id}
          resizeMode={mode}
          style={{ ...fill, width: undefined, height: undefined, borderRadius: 0 }}
          fallback={<ThumbPlaceholder ev={ev} />}
        />
      )}
    </View>
  );
}
