import { describe, expect, it } from 'vitest';
import { amountSpots, linesToRows, normalizeBox, type OcrLine } from '../receiptLayout';
import { parseReceiptText } from '../receiptText';

const hints = { today: '2026-12-13', baseCurrency: 'CAD', countryCode: 'CA' };
const line = (text: string, x: number, y: number, w = 0.3, h = 0.02): OcrLine => ({ text, box: { x, y, w, h } });

// Como lo devuelve ML Kit: las etiquetas en un bloque y los importes en otro.
const BLOCKS: OcrLine[] = [
  line('CAFE OLIMPICO', 0.3, 0.05, 0.4),
  line('Subtotal', 0.1, 0.5),
  line('TPS', 0.1, 0.53),
  line('TVQ', 0.1, 0.56),
  line('Total', 0.1, 0.6),
  line('20,00 $', 0.7, 0.502, 0.2),
  line('1,00 $', 0.7, 0.531, 0.2),
  line('2,00 $', 0.7, 0.561, 0.2),
  line('23,00 $', 0.7, 0.599, 0.2),
];

describe('filas del recibo por posición', () => {
  it('junta cada etiqueta con su importe', () => {
    expect(linesToRows(BLOCKS).split('\n')).toEqual([
      'CAFE OLIMPICO',
      'Subtotal  20,00 $',
      'TPS  1,00 $',
      'TVQ  2,00 $',
      'Total  23,00 $',
    ]);
  });

  it('no junta líneas que están una encima de otra', () => {
    expect(linesToRows([line('Merci', 0.1, 0.1, 0.5, 0.03), line('Bonne journée', 0.12, 0.115, 0.5, 0.03)]).split('\n')).toHaveLength(2);
  });

  it('con las filas rehechas el total cuadra y no hay dudas', () => {
    const r = parseReceiptText(linesToRows(BLOCKS), hints);
    expect(r.total).toBe(23);
    expect(r.doubts).not.toContain('total');
  });

  it('importes que se pueden tocar en la foto', () => {
    expect(amountSpots(BLOCKS).map((s) => s.value)).toEqual([20, 1, 2, 23]);
  });

  it('pasa píxeles a fracciones de la imagen', () => {
    const b = normalizeBox({ left: 100, top: 50, right: 300, bottom: 100 }, 1000, 500);
    expect([b.x, b.y, b.w, b.h].map((n) => Math.round(n * 1000) / 1000)).toEqual([0.1, 0.1, 0.2, 0.1]);
  });
});

describe('datos dudosos', () => {
  it('el total no cuadra con el subtotal y los impuestos', () => {
    const r = parseReceiptText('MERCADO\nSubtotal 20,00\nTPS 1,00\nTotal 25,00\n2026-12-10', hints);
    expect(r.total).toBe(25);
    expect(r.doubts).toEqual(['total']);
  });

  it('elige la línea de total que sí cuadra', () => {
    const r = parseReceiptText('MERCADO\nSubtotal 20,00\nTPS 1,00\nTotal 21,00\nTotal points 35,00\n2026-12-10', hints);
    expect(r.total).toBe(21);
    expect(r.doubts).toEqual([]);
  });

  it('sin palabra de total, sin fecha ni comercio: todo dudoso', () => {
    const r = parseReceiptText('12,50\n3,00', hints);
    expect(r.total).toBe(12.5);
    expect(r.doubts).toEqual(['total', 'date', 'merchant']);
  });
});
