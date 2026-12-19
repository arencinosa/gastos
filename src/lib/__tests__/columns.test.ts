import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { columnBox, findColumns, type Box } from '../receiptLayout';

/** Palabras que leyó Tesseract en escaneos reales (x, y, ancho y alto en fracciones). */
const words = (name: string): Box[] =>
  (JSON.parse(readFileSync(join(__dirname, 'fixtures', `${name}-palabras.json`), 'utf8')) as number[][]).map(([x, y, w, h]) => ({ x, y, w, h }));

describe('varios recibos en una misma imagen', () => {
  it('tres recibos uno al lado del otro: Costco, Esso y La Cantina', () => {
    const cols = findColumns(words('tres-recibos'));
    expect(cols).toHaveLength(3);
    // los huecos entre recibos, hacia el 36 % y el 64 % del ancho
    expect(cols[0].x1).toBeGreaterThan(0.3);
    expect(cols[0].x1).toBeLessThan(0.41);
    expect(cols[1].x0).toBeGreaterThan(0.36);
    expect(cols[1].x1).toBeLessThan(0.67);
    expect(cols[2].x0).toBeGreaterThan(0.6);
  });

  it('un solo recibo no se parte, aunque tenga columnas de importes', () => {
    for (const name of ['costco', 'esso', 'cantina']) expect(findColumns(words(name))).toEqual([{ x0: 0, x1: 1 }]);
  });

  it('pocas palabras o una franja estrecha no bastan para partir', () => {
    expect(findColumns([{ x: 0.1, y: 0.1, w: 0.1, h: 0.02 }])).toEqual([{ x0: 0, x1: 1 }]);
    // un sello o un número suelto a la derecha del recibo
    const receipt = Array.from({ length: 30 }, (_, i) => ({ x: i % 2 ? 0.1 : 0.3, y: i * 0.03, w: 0.4, h: 0.02 }));
    expect(findColumns([...receipt, { x: 0.9, y: 0.5, w: 0.04, h: 0.02 }])).toEqual([{ x0: 0, x1: 1 }]);
  });

  it('recuadro de cada recibo: su franja y la altura de su texto', () => {
    const b = columnBox({ x0: 0.4, x1: 0.6 }, [
      { x: 0.45, y: 0.2, w: 0.1, h: 0.02 },
      { x: 0.42, y: 0.5, w: 0.1, h: 0.02 },
      { x: 0.1, y: 0.9, w: 0.1, h: 0.02 }, // de otro recibo
    ]);
    expect(b.x).toBeCloseTo(0.39);
    expect(b.w).toBeCloseTo(0.22);
    expect(b.y).toBeCloseTo(0.185);
    expect(b.y + b.h).toBeCloseTo(0.535);
  });
});
