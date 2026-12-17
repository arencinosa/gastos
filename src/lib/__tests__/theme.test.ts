import { describe, expect, it } from 'vitest';
import { applyTheme, colors, contrast, currentScheme, DARK, LIGHT, onColor, readable, resolveScheme, themed } from '../theme';
import { CATEGORY_COLORS, DEFAULT_CATEGORIES } from '../defaults';

describe('tema claro/oscuro', () => {
  it('sigue al sistema salvo que se elija uno', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme(undefined, 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it('cambia los colores en su sitio y recalcula los estilos', () => {
    const styles = themed((c) => ({ bg: c.bg }));
    applyTheme('light', null);
    expect(styles().bg).toBe(LIGHT.bg);
    expect(applyTheme('dark', null)).toBe(true);
    expect(currentScheme()).toBe('dark');
    expect(colors.bg).toBe(DARK.bg);
    expect(styles().bg).toBe(DARK.bg);
    expect(applyTheme('system', 'dark')).toBe(false);
    applyTheme('light', null);
    expect(colors).toEqual(LIGHT);
  });

  it('las dos paletas tienen los mismos colores', () => {
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).sort());
  });

  it('el texto se lee sobre el fondo y las tarjetas (WCAG AA, 4,5:1)', () => {
    for (const p of [LIGHT, DARK])
      for (const fg of [p.text, p.muted, p.primary, p.danger, p.warn, p.ok])
        for (const bg of [p.bg, p.card]) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('el texto de un botón se lee sobre su color', () => {
    for (const p of [LIGHT, DARK]) for (const bg of [p.primary, p.danger]) expect(contrast(onColor(bg), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('los colores de categoría se distinguen sobre las tarjetas en los dos temas', () => {
    const all = [...CATEGORY_COLORS, ...DEFAULT_CATEGORIES.map((c) => c.color!)];
    for (const pref of ['light', 'dark'] as const) {
      applyTheme(pref, null);
      for (const c of all) expect(contrast(readable(c), colors.card)).toBeGreaterThanOrEqual(3);
    }
    applyTheme('light', null);
    // los que ya se leían no cambian
    expect(readable('#E4572E')).toBe('#E4572E');
  });
});
