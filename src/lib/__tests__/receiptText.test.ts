import { describe, expect, it } from 'vitest';
import { findDate, findTime, parseMoney, parseReceiptText } from '../receiptText';

const hints = { today: '2026-12-13', baseCurrency: 'CAD', countryCode: 'CA' };

describe('lectura de recibos por texto', () => {
  it('recibo de café en Montreal (francés)', () => {
    const r = parseReceiptText(
      `CAFE OLIMPICO #12
124 St-Viateur O
Montreal QC H2V 1Y1
Tél: 514-495-0746
10/12/2026   19:42
Latte            5,25
Croissant        3,50
Sous-total       8,75
TPS              0,44
TVQ              0,87
TOTAL           10,06
VISA            10,06
MERCI!`,
      hints,
    );
    expect(r).toMatchObject({
      is_receipt: true,
      total: 10.06,
      currency: 'CAD',
      date: '2026-12-10',
      time: '19:42',
      merchant: 'CAFE OLIMPICO #12',
      category: 'Cafés',
      country_code: 'CA',
      city: 'Montreal',
      is_refund: false,
    });
  });

  it('recibo de supermercado en EE. UU. con fecha en inglés y AM/PM', () => {
    const r = parseReceiptText(
      `Welcome to
WHOLE FOODS MARKET
10 Columbus Cir, New York, NY 10019
Dec 8, 2026 6:05 PM
BANANAS          1.29
SUBTOTAL        54.20
TAX              2.10
BALANCE DUE     56.30
CHANGE           0.00
Thank you`,
      { ...hints, countryCode: null },
    );
    expect(r).toMatchObject({ total: 56.3, currency: 'USD', date: '2026-12-08', time: '18:05', merchant: 'WHOLE FOODS MARKET', country_code: 'US', city: 'New York', category: 'Mercado' });
  });

  it('ticket en euros con importe en la línea siguiente y devolución', () => {
    const r = parseReceiptText(
      `MERCADONA, S.A.
C/ Mayor 5, Madrid
NIF A-46103834
FACTURA SIMPLIFICADA
05/12/2026 10:31
DEVOLUCIÓN
TOTAL (€)
1.234,50`,
      hints,
    );
    expect(r).toMatchObject({ total: 1234.5, currency: 'EUR', date: '2026-12-05', merchant: 'MERCADONA, S.A.', country_code: 'ES', is_refund: true });
  });

  it('correo: el remitente es el comercio', () => {
    const r = parseReceiptText('Gracias por viajar\nTotal CA$42.50\nMontreal', {
      ...hints,
      from: 'Uber Receipts <noreply@uber.com>',
      subject: 'Tu viaje del martes 8 de diciembre de 2026',
    });
    expect(r).toMatchObject({ total: 42.5, currency: 'CAD', merchant: 'Uber', category: 'Transporte', date: '2026-12-08' });
  });

  it('factura de hotel en PDF', () => {
    const r = parseReceiptText(
      'HOTEL LE GERMAIN\n2050 Rue Mansfield\nMontreal QC H3A 1Y9\nFacture / Invoice\nDate: 2026-12-06\nChambre 2 nuits 420.00\nTPS 21.00\nTVQ 41.90\nTOTAL CAD 482.90\nBienvenue',
      hints,
    );
    expect(r).toMatchObject({ total: 482.9, merchant: 'HOTEL LE GERMAIN', date: '2026-12-06', category: 'Alojamiento', city: 'Montreal' });
  });

  it('sin importe no es un recibo', () => {
    expect(parseReceiptText('Hola, ¿qué tal?', hints).is_receipt).toBe(false);
  });

  it('importes, fechas y horas', () => {
    expect(parseMoney('1 234,56')).toBe(1234.56);
    expect(parseMoney('1,234.56')).toBe(1234.56);
    expect(parseMoney('-12.5')).toBeNull();
    expect(findDate('le 3 déc. 2026', '2026-12-13', true)).toBe('2026-12-03');
    expect(findDate('2026-11-30', '2026-12-13', false)).toBe('2026-11-30');
    expect(findDate('12/03/2026', '2026-12-13', false)).toBe('2026-12-03'); // 3 de dic. (el 12 de marzo también vale: gana el orden preferido)
    expect(findDate('13/12/2026 y 01/01/2030', '2026-12-13', false)).toBe('2026-12-13');
    expect(findTime('Heure 7h05')).toBe('07:05');
    expect(findTime('12:15 AM')).toBe('00:15');
  });
});
