import { describe, expect, it } from 'vitest';
import { batchDuplicates, draftFromFields, draftIssues, emptyDraft, expenseFromDraft, isBlankPage, isScanFile, sortScanFiles, type ScanDraft } from '../receiptBatch';
import { localDay } from '../dates';
import { ev, exp } from './helpers';

const draft = (extra: Partial<ScanDraft>): ScanDraft => ({ ...emptyDraft(), ...extra });
const opts = { userId: 'u1', baseCurrency: 'CAD', today: '2026-12-19', events: [] };

describe('recibos escaneados en lote', () => {
  it('páginas en blanco (dorso a doble cara, ruido del escáner)', () => {
    expect(isBlankPage('')).toBe(true);
    expect(isBlankPage('  . , ~ i l\n')).toBe(true);
    expect(isBlankPage('ll ii\n— ..')).toBe(true);
    expect(isBlankPage('METRO\nTOTAL 12,50\nMerci')).toBe(false);
  });

  it('archivos de la carpeta del escáner, en orden natural', () => {
    expect(isScanFile('scan0001.pdf')).toBe(true);
    expect(isScanFile('Recibo.JPG')).toBe(true);
    expect(isScanFile('correo.eml')).toBe(true);
    expect(isScanFile('.DS_Store')).toBe(false);
    expect(isScanFile('desktop.ini')).toBe(false);
    expect(sortScanFiles([{ name: 'scan10.pdf' }, { name: 'scan2.pdf' }, { name: 'Scan1.pdf' }]).map((f) => f.name)).toEqual([
      'Scan1.pdf',
      'scan2.pdf',
      'scan10.pdf',
    ]);
  });

  it('lo que falta revisar', () => {
    expect(draftIssues(draft({}))).toEqual(['amount', 'date', 'merchant']);
    expect(draftIssues(draft({ amount: 12.5, day: '2026-12-10', merchant: 'Metro' }))).toEqual([]);
    expect(draftIssues(draft({ amount: 0, day: '2026-12-10', merchant: 'Metro' }))).toEqual(['amount']);
  });

  it('el gasto que sale de un recibo', () => {
    const d = draftFromFields(
      {
        amount: 45.678,
        currency: null,
        day: '2026-12-10',
        time: '19:42',
        merchant: 'Chez Paul',
        name: null,
        categoryId: 'c2',
        countryCode: 'CA',
        city: 'Montreal',
        address: '123 rue Saint-Denis',
        postalCode: 'H2X 1K1',
        isRefund: false,
      },
      'Factura diciembre',
    );
    const e = expenseFromDraft(d, { ...opts, countryName: (c) => (c === 'CA' ? 'Canadá' : null) });
    expect(e).toMatchObject({
      name: 'Chez Paul',
      category_id: 'c2',
      amount: 45.68,
      currency: 'CAD',
      fx_rate: 1,
      amount_base: 45.68,
      country: 'Canadá',
      city: 'Montreal',
      address: '123 rue Saint-Denis',
      postal_code: 'H2X 1K1',
      note: 'Factura diciembre',
      source: 'receipt',
      paid_by: 'u1',
    });
    expect(localDay(e.spent_at)).toBe('2026-12-10');
    expect(new Date(e.spent_at).getHours()).toBe(19);
  });

  it('otra moneda (por el país), reembolsos, sin fecha y dentro de un viaje', () => {
    const trip = ev('e1', 'París', '2026-12-01', '2026-12-08');
    const e = expenseFromDraft(draft({ amount: 20, countryCode: 'FR', day: '2026-12-03', isRefund: true }), { ...opts, events: [trip] });
    expect(e).toMatchObject({ amount: -20, currency: 'EUR', fx_rate: null, amount_base: null, event_id: 'e1' });
    expect(new Date(e.spent_at).getHours()).toBe(12);
    const undated = expenseFromDraft(draft({ amount: 5 }), opts);
    expect(localDay(undated.spent_at)).toBe('2026-12-19');
    expect(() => expenseFromDraft(draft({}), opts)).toThrow();
  });

  it('avisa de duplicados: con lo ya registrado y dentro del lote', () => {
    const saved = exp('x1', { amount: 12.5, spent_at: new Date(2026, 11, 10, 12).toISOString(), merchant_id: 'm1' });
    const drafts = [
      draft({ amount: 12.5, day: '2026-12-10', merchant: 'Metro' }), // ya registrado
      draft({ amount: 30, day: '2026-12-11', merchant: 'IGA' }),
      null, // ilegible
      draft({ amount: 30, day: '2026-12-11', merchant: 'IGA' }), // el mismo recibo escaneado dos veces
      draft({ amount: 8, day: '2026-12-11', merchant: 'Café' }),
    ];
    const out = batchDuplicates(drafts, [saved], { baseCurrency: 'CAD', today: '2026-12-19', merchantName: () => 'Metro' });
    expect(out[0]?.expense?.id).toBe('x1');
    expect(out[1]).toBeNull();
    expect(out[2]).toBeNull();
    expect(out[3]).toMatchObject({ index: 1, reason: 'same' });
    expect(out[4]).toBeNull();
  });
});
