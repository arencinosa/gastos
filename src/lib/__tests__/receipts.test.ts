import { describe, expect, it } from 'vitest';
import { decodeHeader, findDuplicates, htmlToText, looksLikeEmail, parseEmail, prettyMerchant, toReceiptFields } from '../receipts';
import { cat, exp } from './helpers';

const cats = [cat('c1', 'Mercado'), cat('c2', 'Restaurantes'), cat('c3', 'Cafés'), cat('c4', 'Viejo', { archived: true })];

describe('nombre legible de comercios', () => {
  it.each([
    ['MERCADONA 1234', 'Mercadona'],
    ['TIM HORTONS #0412', 'Tim Hortons'],
    ['SQ *CAFE OLIMPICO', 'Cafe Olimpico'],
    ['IGA EXTRA STORE 8012', 'Iga Extra'],
    ['COSTCO WHOLESALE INC.', 'Costco Wholesale'],
    ['PHARMAPRIX DE LA MONTAGNE', 'Pharmaprix de la Montagne'],
    ["McDonald's", "McDonald's"],
    ['SAQ', 'SAQ'],
  ])('%s -> %s', (raw, pretty) => expect(prettyMerchant(raw)).toBe(pretty));
});

describe('datos leídos de un recibo', () => {
  it('valida y lleva a las categorías del usuario', () => {
    const f = toReceiptFields(
      {
        is_receipt: true,
        total: 45.678,
        currency: 'cad',
        date: '2026-12-10',
        time: '19:42',
        merchant_raw: 'RESTO CHEZ PAUL #12',
        merchant: 'Chez Paul',
        name: 'Cena',
        category: 'restaurantes',
        country_code: 'ca',
        city: 'Montreal',
        is_refund: false,
      },
      cats,
    );
    expect(f).toEqual({
      amount: 45.68,
      currency: 'CAD',
      day: '2026-12-10',
      time: '19:42',
      merchant: 'Chez Paul',
      name: 'Cena',
      categoryId: 'c2',
      countryCode: 'CA',
      city: 'Montreal',
      address: null,
      postalCode: null,
      isRefund: false,
    });
  });

  it('descarta valores inválidos y categorías archivadas', () => {
    const f = toReceiptFields(
      { total: -12, currency: 'dólares', date: '2026-02-31', time: '25:00', category: 'Viejo', country_code: 'Canada', is_refund: true },
      cats,
    );
    expect(f.amount).toBe(12);
    expect(f.currency).toBeNull();
    expect(f.day).toBeNull();
    expect(f.time).toBeNull();
    expect(f.categoryId).toBeNull();
    expect(f.countryCode).toBeNull();
    expect(f.isRefund).toBe(true);
  });

  it('usa el comercio ya conocido y su categoría', () => {
    const f = toReceiptFields({ merchant: 'MERCADONA 0042', category: 'Restaurantes' }, cats, [
      { name: 'Mercadona', normalized_name: 'mercadona', default_category_id: 'c1' },
    ]);
    expect(f.merchant).toBe('Mercadona');
    expect(f.categoryId).toBe('c1');
  });
});

describe('duplicados', () => {
  const merchants: Record<string, string> = { m1: 'Mercadona', m2: 'Uber' };
  const name = (e: { merchant_id: string | null }) => (e.merchant_id ? merchants[e.merchant_id] : null);
  const list = [
    exp('a', { amount: 23.4, merchant_id: 'm1', spent_at: '2026-03-10T15:00:00.000Z' }),
    exp('b', { amount: 23.4, merchant_id: 'm2', spent_at: '2026-03-10T16:00:00.000Z' }),
    exp('c', { amount: 23.4, merchant_id: null, spent_at: '2026-03-11T09:00:00.000Z' }),
    exp('d', { amount: 23.4, merchant_id: 'm1', spent_at: '2026-03-20T15:00:00.000Z' }),
    exp('e', { amount: 23.4, currency: 'USD', merchant_id: 'm1', spent_at: '2026-03-10T15:00:00.000Z' }),
    exp('f', { amount: 23.4, merchant_id: 'm1', deleted_at: '2026-03-12T00:00:00.000Z' }),
  ];

  it('mismo importe, moneda, fecha cercana y comercio compatible', () => {
    const d = findDuplicates({ amount: 23.4, currency: 'CAD', spent_at: '2026-03-10T18:00:00.000Z', merchant: 'MERCADONA 1234' }, list, name);
    expect(d.map((x) => x.item.id)).toEqual(['a', 'c']);
  });

  it('sin comercio, cualquier comercio coincide; nunca el propio gasto', () => {
    const d = findDuplicates({ id: 'a', amount: 23.4, currency: 'CAD', spent_at: '2026-03-10T15:00:00.000Z' }, list, name);
    expect(d.map((x) => x.item.id)).toEqual(['b', 'c']);
  });
});

describe('correos de recibos', () => {
  const eml = [
    'From: =?UTF-8?Q?Caf=C3=A9_Olimpico?= <recus@olimpico.ca>',
    'To: yo@example.com',
    'Subject: =?UTF-8?B?VHUgcmVjaWJvIGRlIGNvbXByYQ==?=',
    'Date: Thu, 10 Dec 2026 09:15:00 -0500',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="XYZ"',
    '',
    '--XYZ',
    'Content-Type: multipart/alternative; boundary="ALT"',
    '',
    '--ALT',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    'Total: 7,50 $ =E2=80=94 gracias',
    '--ALT',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<html><head><style>p{color:red}</style></head><body><table><tr><td>Latte</td><td>5,25&nbsp;$</td></tr><tr><td>Total</td><td>7,50 $</td></tr></table><p>Gracias &amp; hasta pronto</p></body></html>',
    '--ALT--',
    '--XYZ',
    'Content-Type: application/pdf; name="recu.pdf"',
    'Content-Disposition: attachment; filename="recu.pdf"',
    'Content-Transfer-Encoding: base64',
    '',
    'JVBERi0xLjQK',
    'JSVFT0YK',
    '--XYZ--',
    '',
  ].join('\r\n');

  it('extrae cabeceras, texto y PDF adjunto', () => {
    expect(looksLikeEmail(eml)).toBe(true);
    const m = parseEmail(eml);
    expect(m.from).toBe('Café Olimpico <recus@olimpico.ca>');
    expect(m.subject).toBe('Tu recibo de compra');
    expect(m.text).toContain('Latte 5,25 $\nTotal 7,50 $');
    expect(m.text).toContain('Gracias & hasta pronto');
    expect(m.text).not.toContain('color:red');
    expect(m.pdfs).toEqual([{ name: 'recu.pdf', base64: 'JVBERi0xLjQKJSVFT0YK' }]);
  });

  it('texto plano con quoted-printable y base64', () => {
    const qp = parseEmail('Subject: x\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: quoted-printable\n\nCaf=C3=A9 =\n12 $');
    expect(qp.text).toBe('Café 12 $');
    const b64 = parseEmail('Subject: x\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: base64\n\nwqFIb2xhIQ==');
    expect(b64.text).toBe('¡Hola!');
  });

  it('cabeceras codificadas y HTML', () => {
    expect(decodeHeader('=?utf-8?q?Re=C3=A7u?= =?utf-8?q?_n=C2=B0_12?=')).toBe('Reçu n° 12');
    expect(htmlToText('<p>A</p><p>B&#233;</p>')).toBe('A\nBé');
    expect(looksLikeEmail('hola, esto no es un correo')).toBe(false);
  });
});

describe('comercio en recibos escaneados', () => {
  it('«CoSTCO» del OCR pasa a «Costco»; los nombres con mayúsculas y minúsculas se respetan', async () => {
    const { prettyMerchant } = await import('../receipts');
    expect(prettyMerchant('CoSTCO')).toBe('Costco');
    expect(prettyMerchant('McDonald’s')).toBe('McDonald’s');
    expect(prettyMerchant('Café Olimpico')).toBe('Café Olimpico');
  });

  it('cadena conocida aunque no vaya en la primera línea, y sin tomar «Relevé de…» como comercio', async () => {
    const { parseReceiptText } = await import('../receiptText');
    const hints = { today: '2026-12-19', baseCurrency: 'CAD', countryCode: 'CA' };
    const r = parseReceiptText('Releue de transaction\n1234 RUE PRINCIPALE\nMONTREAL QC H3T 1Y8\nESSO 4521\nTOTAL 10,11', hints);
    expect(r.merchant).toMatch(/^esso$/i);
    const r2 = parseReceiptText('Relevé de compte\nBOULANGERIE DUPONT\nTOTAL 5,00', hints);
    expect(r2.merchant).toBe('BOULANGERIE DUPONT');
  });
});

describe('comercio: detección por el propio recibo', () => {
  const hints = { today: '2026-12-19', baseCurrency: 'CAD', countryCode: 'CA' };
  it('uno de los comercios del usuario, aunque no vaya en la primera línea', async () => {
    const { parseReceiptText } = await import('../receiptText');
    const r = parseReceiptText('Bienvenue\nCAISSE 3\nBOUL. ST-LAURENT #503\nMarche Jean Talon Fruits\nTOTAL 12,00', {
      ...hints,
      knownMerchants: [{ name: 'Metro' }, { name: 'Marché Jean-Talon' }],
    });
    expect(r.merchant).toBe('Marché Jean-Talon');
  });

  it('la letra más grande de arriba gana a la primera línea', async () => {
    const { parseReceiptText } = await import('../receiptText');
    const ocrLines = [
      { text: 'Merci de votre visite', box: { y: 0.02, h: 0.02 } },
      { text: 'LA CANTINA', box: { y: 0.05, h: 0.05 } },
      { text: '123 RUE ST-DENIS', box: { y: 0.11, h: 0.02 } },
      { text: 'Tacos 12,00', box: { y: 0.3, h: 0.02 } },
      { text: 'TOTAL 12,00', box: { y: 0.4, h: 0.02 } },
      { text: 'Serveur: Ana', box: { y: 0.45, h: 0.02 } },
    ];
    const r = parseReceiptText(ocrLines.map((l) => l.text).join('\n'), { ...hints, ocrLines });
    expect(r.merchant).toBe('LA CANTINA');
  });

  it('la línea que coincide con la web del recibo', async () => {
    const { parseReceiptText } = await import('../receiptText');
    const r = parseReceiptText('Cafe Central\nBoulangerie Dupont\nTOTAL 5,00\nwww.boulangeriedupont.com\nPaiement Moneris', hints);
    expect(r.merchant).toBe('Boulangerie Dupont');
  });
});

describe('comercio: dirección aprendida y OpenStreetMap', () => {
  const hints = { today: '2026-12-19', baseCurrency: 'CAD', countryCode: 'CA' };
  it('una dirección aprendida de otro recibo manda', async () => {
    const { addressKey, parseReceiptText } = await import('../receiptText');
    const text = 'Releue de transaction\n8425, rue Notre-Dame E\nMontreal QC H1L 3L1\nTOTAL 10,11';
    const first = parseReceiptText(text, hints);
    const key = addressKey(first.address, first.postal_code)!;
    expect(key).toMatch(/^addr:/);
    const r = parseReceiptText(text, { ...hints, knownMerchants: [{ name: 'Esso Couche-Tard', aliases: [key] }] });
    expect(r.merchant).toBe('Esso Couche-Tard');
  });

  it('el comercio de OpenStreetMap que sale escrito en el recibo', async () => {
    const { poiInReceipt } = await import('../places');
    const lines = ['CoSTCO', 'WHOLESALE', '300 Rue Bridge', 'Montreal QC'];
    expect(poiInReceipt(['Banque Nationale', 'Costco', 'Costco Gas'], lines)).toBe('Costco');
    expect(poiInReceipt(['Couche-Tard', 'Esso'], ['ESSO COUCHETARD', '8425 rue Notre-Dame'])).toBe('Couche-Tard');
    expect(poiInReceipt(['Tim Hortons'], lines)).toBeNull();
  });

  it('pregunta a Overpass solo por las coordenadas', async () => {
    const { merchantAt } = await import('../places');
    let body = '';
    const fake = (async (_url: string, init?: RequestInit) => {
      body = decodeURIComponent(String(init?.body));
      return new Response(JSON.stringify({ elements: [{ tags: { name: 'Costco', shop: 'wholesale' } }] }));
    }) as typeof fetch;
    expect(await merchantAt(45.48, -73.55, ['COSTCO WHOLESALE'], fake)).toBe('Costco');
    expect(body).toContain('around:80,45.480000,-73.550000');
    expect(body).not.toMatch(/costco/i);
  });
});

describe('comercio guardado tal como lo leyó el OCR', () => {
  it('«CoSTCO» guardado se propone como «Costco»; «IKEA» se respeta', () => {
    const cats = [cat('c1', 'Mercado')];
    const f = toReceiptFields({ merchant: 'COSTCO WHOLESALE', merchant_raw: 'COSTCO' }, cats, [
      { name: 'CoSTCO', normalized_name: 'costco', default_category_id: null },
    ]);
    expect(f.merchant).toBe('Costco');
    const g = toReceiptFields({ merchant: 'IKEA' }, cats, [{ name: 'IKEA', normalized_name: 'ikea', default_category_id: null }]);
    expect(g.merchant).toBe('IKEA');
  });
});
