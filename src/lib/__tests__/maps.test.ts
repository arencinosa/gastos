import { describe, expect, it } from 'vitest';
import { mapsUrl } from '../maps';

const point = { latitude: 45.5, longitude: -73.56, label: 'Café (Plateau), Montréal' };

describe('mapsUrl', () => {
  it('abre Apple Maps en iOS', () => {
    expect(mapsUrl(point, 'ios')).toBe(
      'https://maps.apple.com/?ll=45.5,-73.56&q=Caf%C3%A9%20(Plateau)%2C%20Montr%C3%A9al',
    );
  });

  it('usa geo: en Android, sin paréntesis en la etiqueta', () => {
    expect(mapsUrl(point, 'android')).toBe('geo:45.5,-73.56?q=45.5,-73.56(Caf%C3%A9%20Plateau%20%2C%20Montr%C3%A9al)');
  });

  it('usa Google Maps en la web', () => {
    expect(mapsUrl(point, 'web')).toBe('https://www.google.com/maps/search/?api=1&query=45.5,-73.56');
  });

  it('sin coordenadas, busca la dirección', () => {
    const addr = { latitude: null, longitude: null, label: '1 rue Saint-Denis, H2X' };
    expect(mapsUrl(addr, 'ios')).toBe('https://maps.apple.com/?q=1%20rue%20Saint-Denis%2C%20H2X');
    expect(mapsUrl(addr, 'android')).toBe('geo:0,0?q=1%20rue%20Saint-Denis%2C%20H2X');
    expect(mapsUrl(addr, 'web')).toBe('https://www.google.com/maps/search/?api=1&query=1%20rue%20Saint-Denis%2C%20H2X');
  });

  it('sin coordenadas ni dirección, nada', () => {
    expect(mapsUrl({ latitude: null, longitude: null, label: ' ' }, 'ios')).toBeNull();
  });

  it('sitúa el punto aunque no haya nombre', () => {
    expect(mapsUrl({ latitude: 1, longitude: 2 }, 'ios')).toBe('https://maps.apple.com/?ll=1,2&q=1,2');
    expect(mapsUrl({ latitude: 1, longitude: 2 }, 'android')).toBe('geo:1,2?q=1,2');
  });
});
