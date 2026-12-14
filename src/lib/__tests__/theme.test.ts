import { describe, expect, it } from 'vitest';
import { applyTheme, colors, currentScheme, DARK, LIGHT, resolveScheme, themed } from '../theme';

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
});
