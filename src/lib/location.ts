import { lang } from './i18n';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export interface Place {
  latitude: number;
  longitude: number;
  country: string | null;
  country_code: string | null;
  region: string | null;
  city: string | null;
}

/** Ubicación actual con país y ciudad. null si no hay permiso o falla. */
export async function currentPlace(): Promise<Place | null> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const last = Platform.OS === 'web' ? null : await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 });
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    const { latitude, longitude } = pos.coords;
    const base: Place = { latitude, longitude, country: null, country_code: null, region: null, city: null };
    try {
      return { ...base, ...(await reverseGeocode(latitude, longitude)) };
    } catch {
      return base; // sin conexión: se guardan las coordenadas
    }
  } catch {
    return null;
  }
}

async function reverseGeocode(latitude: number, longitude: number): Promise<Partial<Place>> {
  if (Platform.OS !== 'web') {
    const [a] = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (!a) return {};
    return {
      country: a.country ?? null,
      country_code: a.isoCountryCode ?? null,
      region: a.region ?? null,
      city: a.city ?? a.subregion ?? a.district ?? null,
    };
  }
  // En web expo-location no geocodifica: servicio gratuito pensado para el navegador.
  const res = await fetch(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=${lang()}`,
  );
  if (!res.ok) return {};
  const b = (await res.json()) as {
    countryName?: string;
    countryCode?: string;
    principalSubdivision?: string;
    city?: string;
    locality?: string;
  };
  return {
    country: b.countryName || null,
    country_code: b.countryCode || null,
    region: b.principalSubdivision || null,
    city: b.city || b.locality || null,
  };
}
