import { afterEach, describe, expect, it } from 'vitest';
import { EVENT_KIND_LABEL, eventKind, eventKindLabel, PHOTO_FIT_LABEL, photoFit, usedEventKinds } from '../events';
import { applyLanguage } from '../i18n';
import { EN } from '../i18n.en';
import { FR } from '../i18n.fr';
import { EVENT_KINDS, PHOTO_FITS, type TripEvent } from '../types';
import { ev } from './helpers';

afterEach(() => {
  applyLanguage('es');
});

describe('tipos de evento', () => {
  it('cada tipo tiene nombre e icono traducidos', () => {
    for (const k of EVENT_KINDS) {
      expect(EN[EVENT_KIND_LABEL[k]]).toBeTruthy();
      expect(FR[EVENT_KIND_LABEL[k]]).toBeTruthy();
    }
  });

  it('ignora tipos desconocidos (de una versión más nueva)', () => {
    expect(eventKind({ ...ev('e1', 'Feria', '2026-03-01', '2026-03-03'), kind: 'business' })).toBe('business');
    expect(eventKind({ ...ev('e1', 'Feria', '2026-03-01', '2026-03-03'), kind: 'nuevo' as TripEvent['kind'] })).toBeNull();
    expect(eventKind(ev('e1', 'Feria', '2026-03-01', '2026-03-03'))).toBeNull();
  });

  it('nombre en el idioma elegido', () => {
    const e = { ...ev('e1', 'Boda', '2026-03-01', '2026-03-03'), kind: 'party' as const };
    expect(eventKindLabel(e)).toBe('Fiesta');
    applyLanguage('en');
    expect(eventKindLabel(e)).toBe('Party');
    expect(eventKindLabel(ev('e2', 'X', '2026-03-01', '2026-03-03'))).toBe('');
  });

  it('tipos usados, en orden y sin los borrados', () => {
    const list = [
      { ...ev('a', 'A', '2026-01-01', '2026-01-02'), kind: 'party' as const },
      { ...ev('b', 'B', '2026-01-01', '2026-01-02'), kind: 'business' as const },
      { ...ev('c', 'C', '2026-01-01', '2026-01-02'), kind: 'party' as const },
      { ...ev('d', 'D', '2026-01-01', '2026-01-02'), kind: 'sport' as const, deleted_at: '2026-01-03T00:00:00.000Z' },
      ev('e', 'E', '2026-01-01', '2026-01-02'),
    ];
    expect(usedEventKinds(list)).toEqual(['business', 'party']);
  });
});

describe('encaje de la foto', () => {
  it('rellenar por defecto o si es desconocido', () => {
    expect(photoFit({})).toBe('cover');
    expect(photoFit({ photo_fit: 'contain' })).toBe('contain');
    expect(photoFit({ photo_fit: 'zoom' as TripEvent['photo_fit'] })).toBe('cover');
    for (const f of PHOTO_FITS) expect(EN[PHOTO_FIT_LABEL[f]]).toBeTruthy();
  });
});
