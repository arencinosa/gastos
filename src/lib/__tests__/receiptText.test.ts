import { describe, expect, it } from 'vitest';
import { cleanLine, findDate, findTime, parseMoney, parseReceiptText, repairAmounts } from '../receiptText';
import { prettyMerchant } from '../receipts';

const hints = { today: '2026-12-13', baseCurrency: 'CAD', countryCode: 'CA' };

// Lo que devolvió el OCR con una foto real (restaurante en Montreal, papel
// arrugado sobre fondo oscuro). El "$" se lee a veces como 8 o 5.
const RESTAURANT_OCR = [
  `ÿ ALLO!MONCOCO- CON |
| 5685 CHEMIN COTE DE NEIGES E
| MONTREAL, QC H3T 1Y8 E.
| 514 508 4111 1
4 Cashier: Coralie t =
| Transaction 1413018 . _
4 Subtotal 71,40 $ \\
TPS 5% 3578 ©
TVQ 9975% 1128 ©
Total Taxes 10,69 $ T
Total 82,098 |
Tip 10,71 $
À CREDIT CARD SALE 92808 |
A vISAG7A9 — Ê`,
  `| ALLÔ!MONCOCO-CDN |
o 5685 CHEMIN COTE DE NEIGES
4 MONTREAL, QC H3T 1Y8
514 508 4111 =
4 Cashier: Coralie - â
J Transaction 1413018 -
§ Subtotal 71,40 $ È
ÿ Trs 5% 3578 ©
TVQ 9.975% 7128 ©
Total Taxes 10,69$ |
Total 82,09$ |
Tip 10,71 $
CREDIT CARD SALE 92,80 $
VISA 6789 E`,
  `1 ALLO!MON COCO - CON To
5685 CHEMIN COTE DE NEIGES TT
MONTREAL, QC H3T 1Y8 E
En 1 514 508 4111 = 7
7 Cashier: Coralie È =
{Transaction 1413018 |
| Subtotal 71,40 $ \\
TVQ 9.975% 7128
Total Taxes 10,698 ©
Total 82,008 |
Tip 10,718 |
À CREDIT CARD SALE 92808 |
M vISAGT8O —`,
];

describe('lectura de recibos por texto', () => {
  it.each(RESTAURANT_OCR.map((t, i) => [i, t]))('foto real de restaurante con propina (lectura %i)', (_, text) => {
    const r = parseReceiptText(text, hints);
    expect(r).toMatchObject({
      is_receipt: true,
      total: 92.8,
      currency: 'CAD',
      date: null,
      category: 'Restaurantes',
      country_code: 'CA',
      city: 'Montreal',
    });
    expect(r.merchant).toMatch(/^ALL[OÔ]!/);
  });

  it('total más propina cuando no aparece lo cobrado', () => {
    const r = parseReceiptText('BISTRO X\nSous-total 40,00\nTotal 46,00\nPourboire 7,00\nMerci', hints);
    expect(r.total).toBe(53);
  });

  it('la propina ya incluida en el total no se suma dos veces', () => {
    const r = parseReceiptText('BISTRO X\nSubtotal 40.00\nTip 7.00\nTotal 47.00\nVISA 47.00', hints);
    expect(r.total).toBe(47);
  });

  it('el pago en efectivo con cambio no es el total', () => {
    const r = parseReceiptText('DEPANNEUR\nTotal 12.40\nCash 20.00\nChange 7.60', hints);
    expect(r.total).toBe(12.4);
  });

  it('limpia los bordes que deja el OCR', () => {
    expect(cleanLine('ÿ Subtotal 71,40 $ È')).toBe('Subtotal 71,40 $');
    expect(cleanLine('| MONTREAL, QC H3T 1Y8 E.')).toBe('MONTREAL, QC H3T 1Y8');
    expect(cleanLine('MONTREAL, QC')).toBe('MONTREAL, QC');
    expect(cleanLine('MERCI!')).toBe('MERCI!');
  });

  it('arregla importes con el "$" mal leído', () => {
    expect(repairAmounts(['Subtotal 71,40 $', 'TPS 5% 3578', 'Total 82,098', 'Tip 1071$', 'CREDIT CARD SALE 92805', 'VISA 6789'])).toEqual([
      'Subtotal 71,40 $',
      'TPS 5% 3,57 $',
      'Total 82,09 $',
      'Tip 10,71 $',
      'CREDIT CARD SALE 92,80 $',
      'VISA 6789',
    ]);
    // sin "$" detrás, los recibos normales no se tocan
    expect(repairAmounts(['TOTAL 10.06', 'VISA 6785'])).toEqual(['TOTAL 10.06', 'VISA 6785']);
  });

  it('nombre de comercio con siglas', () => {
    expect(prettyMerchant('ALLÔ! MON COCO - CDN')).toBe('Allô! Mon Coco - CDN');
    expect(prettyMerchant('ALLO!MON COCO - CDN')).toBe('Allo! Mon Coco - CDN');
  });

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

describe('moneda, fecha y dirección del recibo', () => {
  const ca = { today: '2026-12-15', baseCurrency: 'CAD', countryCode: 'CA' };

  it('un «€» suelto no gana a un recibo de Canadá', () => {
    const r = parseReceiptText('CAFE\n5685 CHEMIN COTE DE NEIGES\nMONTREAL, QC H3T 1Y8\nSubtotal 10,00 €\nTPS 0,50\nTotal 10,50 €', ca);
    expect(r.currency).toBe('CAD');
  });

  it('euros si el recibo es de España', () => {
    expect(parseReceiptText('SHOP\nCalle Mayor 12\n28013 Madrid\nNIF B12345678\nTotal 12,00 €', ca).currency).toBe('EUR');
  });

  it('sin nada que indique la moneda ni lugar conocido, no la decide el recibo', () => {
    expect(parseReceiptText('X\nTotal 9.99', { today: '2026-12-15', baseCurrency: 'CAD' }).currency).toBeNull();
  });

  it('con «$» junto a los importes y sin país, la moneda del usuario', () => {
    expect(parseReceiptText('X\nTotal 9,99 €\nVisa $9.99', ca).currency).toBe('CAD');
  });

  it('fechas con espacios, mes abreviado, año de dos cifras y sin año', () => {
    expect(findDate('Date 2026 / 12 / 13', '2026-12-15', true)).toBe('2026-12-13');
    expect(findDate('13-Dec-26 14:32', '2026-12-15', true)).toBe('2026-12-13');
    expect(findDate('DEC 13 26', '2026-12-15', false)).toBe('2026-12-13');
    expect(findDate('26/12/13', '2026-12-15', true)).toBe('2026-12-13');
    expect(findDate('13 déc. 2026', '2026-12-15', true)).toBe('2026-12-13');
    expect(findDate('Le 13 DEC à 14h32', '2026-12-15', true)).toBe('2026-12-13');
    expect(findDate('DEC 20', '2026-01-05', false)).toBe('2025-12-20');
  });

  it('calle y código postal', () => {
    const r = parseReceiptText('ALLO!MONCOCO\n| 5685 CHEMIN COTE DE NEIGES E\nMONTREAL, QC H3T1Y8\n514 508 4111\nTotal 11,50', ca);
    expect(r.address).toBe('5685 Chemin Cote De Neiges E');
    expect(r.postal_code).toBe('H3T 1Y8');
    expect(r.city).toBe('Montreal');
    const es = parseReceiptText('SHOP\nCalle Mayor 12\n28013 Madrid\nNIF B12345678\nTotal 12,00 €', ca);
    expect([es.address, es.postal_code, es.city]).toEqual(['Calle Mayor 12', '28013', 'Madrid']);
  });

  it('foto con ruido del OCR antes del nombre y «St» mal leído', () => {
    const r = parseReceiptText('Vof LT\nLa Cantina\n2022 Stanley Si\nMontreal QC H3A 1R6\n13/11/2026 13:23\nTotal 65,51', ca);
    expect(r.merchant).toBe('La Cantina');
    expect(r.address).toBe('2022 Stanley St');
    // un nombre corto de verdad sigue valiendo si no hay otro
    expect(parseReceiptText('IGA\nTotal 12,00', ca).merchant).toBe('IGA');
    // «Si» en medio de un nombre no se toca
    expect(parseReceiptText('X\n12 Rue Si Bon\nMontreal QC H3A 1R6\nTotal 1,00', ca).address).toBe('12 Rue Si Bon');
  });

  it('no toma un teléfono ni un número de transacción por la calle', () => {
    const r = parseReceiptText('CAFE\n514 508 4111\nTransaction 1413018\nTotal 5,00', ca);
    expect(r.address).toBeNull();
  });
  it('las condiciones de devolución del pie no hacen del recibo un reembolso', () => {
    const footers = [
      'Aucun retour ni échange sans reçu',
      'Retours acceptés dans les 30 jours',
      'Politique de remboursement au verso',
      'No se admiten devoluciones',
      'Plazo de devolución: 30 días',
      'Conserve su ticket para cambios y devoluciones',
      'Return policy: 30 days with receipt',
      'No refunds on sale items',
      'Refunds only with original receipt',
    ];
    for (const f of footers) {
      const r = parseReceiptText(`IGA\nPOMMES 3,50\nSous-total 3,50\nTotal 3,50\n${f}\nMerci!`, hints);
      expect(r.is_refund, f).toBe(false);
    }
  });

  it('reembolso: título, palabra con importe, total negativo o asunto del correo', () => {
    expect(parseReceiptText('BEST BUY\nREFUND\nTotal 49,99', hints).is_refund).toBe(true);
    expect(parseReceiptText('SIMONS\nRemboursement 25,00 $\nTotal 25,00', hints).is_refund).toBe(true);
    expect(parseReceiptText('WINNERS\nTOTAL -19.99\nVisa -19.99', hints).is_refund).toBe(true);
    expect(parseReceiptText('Total 30,00', { ...hints, subject: 'Your refund from Amazon' }).is_refund).toBe(true);
    expect(parseReceiptText('Total 30,00', { ...hints, subject: 'Your order' }).is_refund).toBe(false);
  });
});

describe('comercio por la cabecera: repetición y dirección', () => {
  const ESSO_HEAD = `RELEUE DE
TRANSACTION
TRANSACTION RECORD
ESSO COUCHE-TARD1265
****************
8425, RUE NOTRE-DAME EST
MONTREAL QC H1L 3L3
ESSO EXPRESS PAY
PUMP 1
TOTAL : CAD$ 10.11
What if buying gas fuelled your points?
Only Esso and Mobil gas earns you PC Optimum points.`;

  const CANTINA = `La Cantina
2022 Stanley St
Montreal, Quebec H3A 1R6
(514) 357-2173
1x Table d.hotes $25.99
SOUS-TOTAL $56.98
TPS $2.85
TVQ $5.68
TOTAL $65.51
Merci de votre visite`;

  it('ESSO: el nombre que se repite abajo, no el título', () => {
    expect(parseReceiptText(ESSO_HEAD, hints).merchant).toBe('ESSO COUCHE-TARD1265');
  });

  it('La Cantina: la primera línea, justo encima de la dirección', () => {
    expect(parseReceiptText(CANTINA, hints).merchant).toBe('La Cantina');
  });

  it('una palabra del nombre partida por el lector se vuelve a unir', () => {
    // texto que leyó el móvil en la página del escáner de la red
    expect(parseReceiptText(CANTINA.replace('La Cantina', 'La Cant ina'), hints).merchant).toBe('La Cantina');
    // partículas y nombres sin mayúsculas iniciales se dejan como están
    expect(parseReceiptText('Café de la Paix\n12 Rue Bon\nMontreal QC H3A 1R6\nTotal 5,00', hints).merchant).toBe('Café de la Paix');
    expect(parseReceiptText('Pho bac\n12 Rue Bon\nMontreal QC H3A 1R6\nTotal 5,00', hints).merchant).toBe('Pho bac');
  });

  it('un comercio guardado se reconoce aunque el lector parta una palabra', () => {
    const known = { ...hints, knownMerchants: [{ name: 'La Cantina' }] };
    expect(parseReceiptText('BONJOUR\nLA CANT INA\nTotal 5,00', known).merchant).toBe('La Cantina');
  });

  it('sin cadena conocida: gana la línea que se repite en el pie, aunque no sea la primera', () => {
    const r = parseReceiptText(
      'BONJOUR\nFROMAGERIE ATWATER\n134 Avenue Atwater\nMontreal QC H4C 2H6\nBrie 12,50\nTOTAL 12,50\nMerci! A bientot chez Fromagerie Atwater',
      hints,
    );
    expect(r.merchant).toBe('FROMAGERIE ATWATER');
  });

  it('el nombre de la sucursal («Anjou #1446») no pasa por el comercio', () => {
    const r = parseReceiptText('SUPER MARCHE TRAN\nAnjou #1446\n9401 Blvd des sciences\nAnjou, QC H1J 0A6\nTOTAL 20,00', hints);
    expect(r.merchant).toBe('SUPER MARCHE TRAN');
  });
});

// Costco: el total va en blanco sobre negro y el OCR no lo lee. En la foto
// torcida, el importe de los impuestos queda en la fila del total.
const COSTCO_TAIL = `COSTCO
WHOLESALE
Anjou #1446
9401 Blvd des sciences
Anjou, QC H1J 0A6
1391546 CHIPS BAGEL 11,49
0000401247 / 1391546 3,50-
SOUS-TOTAL 363,52
TAXE
**** TOTAL 4,64
XXXXXXXXXXXX0424
ACCT: MASTERCARD
AUTH #: 6333Z 2026/12/10 20:42:10`;

describe('total ilegible', () => {
  it('si el total sale menor que el subtotal, usa subtotal + impuestos (Costco)', () => {
    const r = parseReceiptText(COSTCO_TAIL.replace('TAXE\n**** TOTAL 4,64', 'TAXE 4,64\n**** TOTAL'), hints);
    expect(r.total).toBe(368.16);
    expect(r.doubts).toContain('total');
  });

  it('también cuando el importe de los impuestos acaba en la fila del total', () => {
    const r = parseReceiptText(COSTCO_TAIL, hints);
    expect(r.total).toBe(368.16);
    expect(r.doubts).toContain('total');
  });

  it('si el total se leyó en otra fila, cuadra y no se marca para revisar', () => {
    const r = parseReceiptText(COSTCO_TAIL.replace('XXXXXXXXXXXX0424', '368,16\nXXXXXXXXXXXX0424'), hints);
    expect(r.total).toBe(368.16);
    expect(r.doubts ?? []).not.toContain('total');
  });
});

// Gasolinera con letra de matriz de puntos: el 0 punteado sale como 9 y la V como U.
const ESSO = `RELEUE DE
TRANSACTION
TRANSACTION RECORD
ESSO COUCHE-TARD1265
****************
8425, RUE NOTRE-DAME EST
MONTREAL QC H1L 3L3
ESSO EXPRESS PAY
2026-12-10 08:15:32
TRANS #: 559686
PUMP 1
REG-E $ 19.11
6.095L AT $1.659/L
GST INCLUDED $ 0.44
PST INCLUDED $ 0.88
TOTAL : CAD$ 19.11
Type: PURCHASE
VISA
01/027 APPROVED`;

// Costco arrugado y algo torcido: cada importe cae en la fila de debajo.
const COSTCO_TORCIDO = `CoSTCO
WHOLESALE
Anjou #1446
9401 Blvd des sciences
1391546 CHIPS BAGEL 6,99
0000401247 / 1391546 11,49
SOUS-TOTAL 3,50-
TAXE 363,52
**** TOTAL 4,64
368,16
XXXXXXXXXXXX0424
ACCT: MASTERCARD
2026/12/10 20:42:10`;

describe('recibos de la prueba con el escáner', () => {
  it('gasolina: litros × precio corrige un 0 leído como 9', () => {
    const r = parseReceiptText(ESSO, hints);
    expect(r.total).toBe(10.11);
    expect(r.doubts ?? []).not.toContain('total');
  });

  it('gasolina: el comercio no es el título «Relevé de transaction»', () => {
    const r = parseReceiptText(ESSO, hints);
    expect(r.merchant).toMatch(/^ESSO\b/);
    expect(prettyMerchant(r.merchant!)).toMatch(/^Esso\b/);
    expect(prettyMerchant('ESSO COUCHE-TARD1265')).toBe('Esso Couche-Tard');
  });

  it('foto torcida: el total es la suma de subtotal e impuestos, no los impuestos', () => {
    const r = parseReceiptText(COSTCO_TORCIDO, hints);
    expect(r.total).toBe(368.16);
  });

  it('con pago en efectivo no se toma lo entregado por el total', () => {
    const r = parseReceiptText('CAFE\nSOUS-TOTAL 13,05\nTAXES 1,95\nTOTAL 15,00\nCASH 20,00\nCHANGE 5,00', hints);
    expect(r.total).toBe(15);
  });

  it('el rótulo «CoSTCO» queda como «Costco»', () => {
    expect(prettyMerchant('CoSTCO')).toBe('Costco');
    expect(prettyMerchant('McDonald’s')).toBe('McDonald’s');
  });
});

describe('país y código postal de Canadá', () => {
  const costco = (cityLine: string) => `COSTCO\nWHOLESALE\nAnjou #1446\n9401 Blvd des sciences\n${cityLine}\nSOUS-TOTAL 363,52\n**** TOTAL 368,16`;

  it('lee el código postal aunque el OCR cambie el 0 por una O', () => {
    const r = parseReceiptText(costco('Anjou, QC H1J OA6'), { today: '2026-12-13', baseCurrency: 'EUR' });
    expect(r.postal_code).toBe('H1J 0A6');
    expect(r.country_code).toBe('CA');
    expect(r.city).toBe('Anjou');
  });

  it('con «Ciudad, QC» sabe que es Canadá aunque el código postal no se lea', () => {
    const r = parseReceiptText(costco('Anjou, QC HiJ 0Ab'), { today: '2026-12-13', baseCurrency: 'EUR' });
    expect(r.country_code).toBe('CA');
    expect(parseReceiptText(costco('Anjou, QC'), { today: '2026-12-13', baseCurrency: 'EUR' }).country_code).toBe('CA');
  });

  it('no toma por provincia un «ON» cualquiera', () => {
    expect(parseReceiptText('SALMON ON SALE\nTOTAL 12,00', { today: '2026-12-13', baseCurrency: 'EUR' }).country_code).toBeNull();
  });
});


// Texto real que leyó el móvil (ML Kit) en la hoja de tres recibos escaneada con la 8022e.
const COSTCO_REAL = `CoSTCO\nEWHOLESALE\nAnjou #1446\n9401 Blvd des sciences\nAnjou, QC H1J OA6\nDT Membrre 111865292182\n********* Bas du panier **%********\n77053 TOMATES  8,99\n1973050 PANE ROMA  6,99\n35521 PETIT MELON  7.99\n30669 BANANES  1,99\n2043259 DAVID BISCUI  19,99\n289731 KS BASMATI  19,99\n***** Compte bas du panier 6 ******%\n822550 FROOT LOOPS  9,99\n2158349 MADEGOOD B  14.99 F\n1845733 SAES HYTREND  13.99 FP\n367154 THON RIOMARE  14,99\n367154 THON RIOMARE  14,99\n1219086 ORIGL TORTIL  5,99\n129572 OEUFS 2.5-DZ  9,19\n129572 OEUFS 2.5 DZ  9,19\n129$72 0EUFS 2.5 DZ  9,19\n2534 CERISES  19,99\n692731 KS HOEV ORG  17,99\n309240 CAFE ILLY  9,49\n1636160 AIL  9,99\n31097 LONGE PORC  20,73\n0000405296 / 31097  6,00-\n3084 OIGNONS 10L  7.99\n88426 CONCOMBRES  3,99\n0000405748 / 88426  1,00-\n311860 THINADDÍCTIV  12,99\n1459115 HONEYCRISP  14.99\n47825 RAISINS VERT  12,99\n8863898 VILLAGGIO RU  9,49\n57554 BLĘUETS  12,99\n5720 FRAISESERRE  13.99\n1540490 GOYAVE  7,49\n112404 BỊOSAK  11.99 FP\n1342746 ORANGES  6.99\n1391546 CHIPS BAGEL  11,49\n0000401247 / 1391546  3,50-\nSOUS-TOTAL  363,52\nTAXE  4,64\n**** TOTAL  K68,16\nXXXXXXXXXXXX0424\nACCT: MASTERCARD\nREFERENCE #: 0010015490 H\nAUTH #: 6333Z  2026/12/10 20:42:10\nInvoice Number: 008549\nPurchase - Mastercard\nA0000000041010`;
const ESSO_REAL = `RELEUE DE\nTRANSACTION\nTRANSACTION RECORD\nESSO CoUCHE-TARD1265\n***%**** * ** ** *\n8425, RUE NOTRE-DAME E\nMONTREAL QC H1L 3L3\nESSO EXPRESS PAY\n2926-12-19 98:15:32\nTRANS #:  559686\nStation#  98329982\nGST #:  R199853829\nPST #:  1992873075\nPUNP 1\nREG-E  $ 10.11\n6.995L AT $1.659/L\nGST INCLUDED $ 9.44\nPST INCLUDED $ 9.88\nTOTAL :CAD$ 19.11\nType: PURCHASE\nUISA\n************6789\nREFERENCE #:\n****3175 001 991402 9H\nINUOICE NO: 251525\nAUTH: 997249\nUisa CREDIT\nAB900909931 919\nFF / DT 23\n91/927 APPROUED\nTHANK YOU\nLoyalty: NO\nWhat if buy.ng gas\nfuelled your points?\nOnlų Esso and Mobil\ngas earns you PC\nOptinum points.\nPC Optinun\nInquiries:\n1-866-727-6468\nImperial Inquiries:\n1-890-567-3776\nReconciliation ID:\n9963641`;
const CANTINA_REAL = `La Cantina\n2022 Stanley St\nMontreal, Quebec H3A 1R6\n(514) 357-2173\n2026-11-13 13:23:11\n#158990-4\nTable #5\n1x Table d.hotes  $25.99  FP\n1x .- SOupe Aztec  $3.00  FP\n1x .- tacos dores  $0.00 FP\npoulet\n1x .- ChurrOS choCO L  $0.00 FP\n1x .- took dessert  $0.00  FP\n1x Table d.hotes  $25.99 FP\n1x .- Soupe Aztec  $0.00 FP\n1x - tacos dores  $0.00 FP\npoulet\n1x .- Churros choco L  $O.00 FP\nlx .- took dessert  $0.00 FP\n1x Jarrito Mango  $5.00  FP\nSOUS-TOTAL  $56.98\nTPS  $2.85\nTVQ  $5.68\nTOTAL  $65.51\nTPS 731795084RTO001\nTVQ 1225870591TQ0001\nMerci de votre visite\net au plaisir de vous servir\nTABLE #5CLIENT #2\n2026-11-13 13:21:555ofia\nBONNE JOURNEE\nTPS  $2.85\nTVQ  $5.68\nTOTAL  $65.51\nFACTURE RÉVISÉE\nRemp lace 1 facture`;

describe('texto real de la hoja de tres recibos', () => {
  it('ESSO: el 0 punteado leído como 9; litros × precio da el total de verdad', () => {
    const r = parseReceiptText(ESSO_REAL, hints);
    expect(r.total).toBe(10.11);
    expect(r.doubts ?? []).not.toContain('total');
  });

  it('ESSO: el año «2926» se arregla, pero la fecha queda para revisar', () => {
    const r = parseReceiptText(ESSO_REAL, { ...hints, today: '2026-12-19' });
    expect(r.date?.slice(0, 4)).toBe('2026');
    expect(r.doubts).toContain('date');
  });

  it('ESSO: comercio', () => {
    expect(prettyMerchant(parseReceiptText(ESSO_REAL, hints).merchant!)).toBe('Esso Couche-Tard');
  });

  it('Costco: total 368,16 aunque el negativo lea «K68,16», y comercio Costco', () => {
    const r = parseReceiptText(COSTCO_REAL, hints);
    expect(r.total).toBe(368.16);
    expect(prettyMerchant(r.merchant!)).toBe('Costco');
  });

  it('La Cantina: total y comercio', () => {
    const r = parseReceiptText(CANTINA_REAL, hints);
    expect(r.total).toBe(65.51);
    expect(r.merchant).toBe('La Cantina');
  });

  it('un 9 de verdad no se cambia si no hay litros × precio que lo confirme', () => {
    expect(parseReceiptText('GAS BAR\n123 rue X\nPUMP 1\n40.00L AT $1.659/L\nTOTAL $19.11', hints).total).toBe(19.11);
  });
});
