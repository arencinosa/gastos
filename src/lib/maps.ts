/**
 * Enlace para abrir un punto en la app de mapas del dispositivo:
 * - iOS: Apple Maps (los enlaces de maps.apple.com abren la app).
 * - Android: un enlace `geo:`, que abre Google Maps o deja elegir otra app de mapas.
 * - Web (y lo demás): Google Maps en el navegador; en el móvil abre la app si está instalada.
 * Con coordenadas se sitúa el punto exacto; sin ellas, se busca la dirección.
 */
export interface MapTarget {
  latitude?: number | null;
  longitude?: number | null;
  /** Nombre o dirección que se muestra junto al punto, o que se busca si no hay coordenadas. */
  label?: string | null;
}

export function mapsUrl(target: MapTarget, os: string): string | null {
  const { latitude: lat, longitude: lng } = target;
  const label = target.label?.trim() || '';
  const hasCoords = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  if (!hasCoords && !label) return null;
  const ll = hasCoords ? `${lat},${lng}` : '';
  if (os === 'ios') {
    const params = [hasCoords ? `ll=${ll}` : '', label ? `q=${encodeURIComponent(label)}` : `q=${ll}`].filter(Boolean);
    return `https://maps.apple.com/?${params.join('&')}`;
  }
  if (os === 'android') {
    if (!hasCoords) return `geo:0,0?q=${encodeURIComponent(label)}`;
    // Los paréntesis rompen la etiqueta de `geo:`; se quitan.
    const name = label.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    return `geo:${ll}?q=${ll}${name ? `(${encodeURIComponent(name)})` : ''}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${hasCoords ? ll : encodeURIComponent(label)}`;
}
