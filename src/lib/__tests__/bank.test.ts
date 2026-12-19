import { describe, expect, it } from 'vitest';
import { invertSigns, parseBankDate, parseMoney, parseStatement } from '../bankFormats';
import { applyImport, buildProposals, matchScore } from '../bankImport';
import { categorize, cleanDescription, looksLikeTransfer, patternFor, prettyName } from '../bankRules';
import { buildSections } from '../listSort';
import { LocalStore } from '../store';
import type { BankAccount } from '../types';
import { cat, exp, mer, MemoryKV } from './helpers';

describe('importes y fechas de los bancos', () => {
  it('importes en inglés, francés y entre paréntesis', () => {
    expect(parseMoney('1,234.56')).toBe(1234.56);
    expect(parseMoney('-12.34')).toBe(-12.34);
    expect(parseMoney('(45.00)')).toBe(-45);
    expect(parseMoney('1 234,56 $')).toBe(1234.56);
    expect(parseMoney('$-5.00')).toBe(-5);
    expect(parseMoney('12,5')).toBe(12.5);
    expect(parseMoney('12.34-')).toBe(-12.34);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
  });

  it('fechas en los formatos habituales', () => {
    expect(parseBankDate('2026-03-05')).toBe('2026-03-05');
    expect(parseBankDate('2026/03/05')).toBe('2026-03-05');
    expect(parseBankDate('3/5/2026')).toBe('2026-03-05');
    expect(parseBankDate('3/5/2026', 'dmy')).toBe('2026-05-03');
    expect(parseBankDate('20260305')).toBe('2026-03-05');
    expect(parseBankDate('Mar 05, 2026')).toBe('2026-03-05');
    expect(parseBankDate('05 janv. 2026')).toBe('2026-01-05');
    expect(parseBankDate('2026-02-30')).toBeNull();
    expect(parseBankDate('Tim Hortons')).toBeNull();
  });
});

describe('formatos de extracto', () => {
  it('OFX (SGML) con FITID, moneda y cuenta', () => {
    const ofx = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD
<BANKACCTFROM><BANKID>003<ACCTID>01234-5551234<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260310120000[-5:EST]<TRNAMT>-4.35<FITID>90001<NAME>TIM HORTONS #1234<MEMO>MONTREAL QC</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260315<TRNAMT>2100.00<FITID>90002<NAME>PAYROLL ACME &amp; CO</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const s = parseStatement(ofx);
    expect(s.format).toBe('ofx');
    expect(s.currency).toBe('CAD');
    expect(s.last4).toBe('1234');
    expect(s.txns).toEqual([
      { ref: '90001', date: '2026-03-10', amount: -4.35, description: 'TIM HORTONS #1234 MONTREAL QC' },
      { ref: '90002', date: '2026-03-15', amount: 2100, description: 'PAYROLL ACME & CO' },
    ]);
  });

  it('OFX en XML (QFX)', () => {
    const qfx = `<?xml version="1.0"?><OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>USD</CURDEF>
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260401</DTPOSTED><TRNAMT>-20.00</TRNAMT><FITID>A1</FITID><NAME>STARBUCKS</NAME></STMTTRN></BANKTRANLIST>
</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;
    const s = parseStatement(qfx);
    expect(s.currency).toBe('USD');
    expect(s.txns).toEqual([{ ref: 'A1', date: '2026-04-01', amount: -20, description: 'STARBUCKS' }]);
  });

  it('RBC: cabecera con CAD$ y USD$, dos descripciones', () => {
    const csv = `"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"
Chequing,01234-5551234,3/10/2026,,"IDP PURCHASE - 1234","IGA EXTRA #8123",-58.20,
Chequing,01234-5551234,3/15/2026,,"PAYROLL DEPOSIT","ACME",2100.00,
`;
    const s = parseStatement(csv);
    expect(s.format).toBe('csv');
    expect(s.currency).toBe('CAD');
    expect(s.last4).toBe('1234');
    expect(s.txns.map((x) => [x.date, x.amount, x.description])).toEqual([
      ['2026-03-10', -58.2, 'IDP PURCHASE - 1234 IGA EXTRA #8123'],
      ['2026-03-15', 2100, 'PAYROLL DEPOSIT ACME'],
    ]);
  });

  it('CIBC sin cabecera: fecha, descripción, débito, crédito y tarjeta', () => {
    const csv = `2026-03-10,"UBER CANADA/UBERTRIP TORONTO ON",18.45,,4500********1234
2026-03-12,"PAYMENT THANK YOU/PAIEMENT MERCI",,500.00,4500********1234
`;
    const s = parseStatement(csv, { credit: true });
    expect(s.txns.map((x) => [x.date, x.amount])).toEqual([
      ['2026-03-10', -18.45],
      ['2026-03-12', 500],
    ]);
    expect(s.signGuessed).toBe(false);
  });

  it('BNC con punto y coma, débito y crédito en francés', () => {
    const csv = `Date;Description;Catégorie;Débit;Crédit;Solde
2026-03-10;ACHAT SAQ 23045;Alcool;45,99;;1 000,00
2026-03-11;DEPOT PAIE;Revenu;;1 500,00;2 454,01
`;
    const s = parseStatement(csv);
    expect(s.txns.map((x) => [x.amount, x.description])).toEqual([
      [-45.99, 'ACHAT SAQ 23045'],
      [1500, 'DEPOT PAIE'],
    ]);
  });

  it('MBNA: importe único, compras positivas en tarjeta → se invierten', () => {
    const csv = `Posted Date,Payee,Address,Amount
03/10/2026,"AMZN Mktp CA*2K4","WWW.AMAZON.CA",34.99
03/11/2026,"NETFLIX.COM","",16.99
03/20/2026,"PAYMENT - THANK YOU","",-51.98
`;
    const s = parseStatement(csv, { credit: true });
    expect(s.signGuessed).toBe(true);
    expect(s.txns.map((x) => x.amount)).toEqual([-34.99, -16.99, 51.98]);
    expect(invertSigns(s).txns.map((x) => x.amount)).toEqual([34.99, 16.99, -51.98]);
  });

  it('Desjardins sin cabecera: columnas de retiro y depósito contiguas', () => {
    const csv = `"815","30000","EOP","2026/03/10","00012","Paiement direct - METRO PLUS",,"87.12",,"0.00",,,,"1912.88"
"815","30000","EOP","2026/03/11","00013","Depot - PAIE",,,"1500.00","0.00",,,,"3412.88"
`;
    const s = parseStatement(csv);
    expect(s.txns.map((x) => [x.date, x.amount, x.description])).toEqual([
      ['2026-03-10', -87.12, 'Paiement direct - METRO PLUS'],
      ['2026-03-11', 1500, 'Depot - PAIE'],
    ]);
  });

  it('Scotiabank: tipo de movimiento con importe positivo', () => {
    const csv = `Filter,Date,Description,Sub-description,Status,Type of Transaction,Amount
All,2026-03-10,Point of sale purchase,COUCHE-TARD #123,posted,Debit,12.50
All,2026-03-11,Deposit,PAYROLL,posted,Credit,800.00
`;
    const s = parseStatement(csv);
    expect(s.txns.map((x) => [x.amount, x.description])).toEqual([
      [-12.5, 'Point of sale purchase COUCHE-TARD #123'],
      [800, 'Deposit PAYROLL'],
    ]);
  });

  it('Wealthsimple: cabeceras con guion bajo, tipo, estado, moneda y categoría del banco', () => {
    const csv = `transaction_date,account_name,transaction_type,status,merchant,amount,currency,notes,category,tags
2026-12-11,Wealthsimple credit card,Purchase,Completed,Piri-Piri Longue-Pointe,-77.73,CAD,,Restaurants,
2026-12-10,Wealthsimple credit card,Purchase,Completed,Esso Couche-Tard1265,-10.11,CAD,,"Gas, parking, and tolls",
2026-12-09,Wealthsimple credit card,Refund,Completed,Ryanair     000000Yuc8Tb0,167.93,CAD,,Flights,
2026-12-09,Wealthsimple credit card,Purchase,Declined,Garage Auto St Leonard,-68.99,CAD,,Maintenance,
`;
    const s = parseStatement(csv, { credit: true });
    expect(s.currency).toBe('CAD');
    expect(s.signGuessed).toBe(false);
    expect(s.txns.map((x) => [x.date, x.amount, x.description, x.bankCategory])).toEqual([
      ['2026-12-11', -77.73, 'Piri-Piri Longue-Pointe', 'Restaurants'],
      ['2026-12-10', -10.11, 'Esso Couche-Tard1265', 'Gas, parking, and tolls'],
      ['2026-12-09', 167.93, 'Ryanair 000000Yuc8Tb0', 'Flights'],
    ]);
    const categories = [cat('res', 'Restaurantes'), cat('tra', 'Transporte'), cat('vue', 'Vuelos')];
    const ctx = { rules: [], merchants: [], categories };
    expect(s.txns.map((x) => categorize(x.description, ctx, x.bankCategory).categoryId)).toEqual(['res', 'tra', 'vue']);
    expect(prettyName('Esso Couche-Tard1265')).toBe('Esso Couche Tard');
    expect(prettyName('Ryanair     000000Yuc8Tb0')).toBe('Ryanair');
  });

  it('movimientos pendientes: columna de estado, fecha de contabilización vacía y OFX <STMTTRNP>', () => {
    const ws = `transaction_date,account_name,transaction_type,status,merchant,amount,currency
2026-12-11,Wealthsimple credit card,Purchase,Pending,Piri-Piri Longue-Pointe,-77.73,CAD
2026-12-10,Wealthsimple credit card,Purchase,Completed,Esso Couche-Tard1265,-10.11,CAD
2026-12-09,Wealthsimple credit card,Purchase,Authorized,Metro,-20.00,CAD
`;
    expect(parseStatement(ws, { credit: true }).txns.map((x) => !!x.pending)).toEqual([true, false, true]);

    const posted = `Transaction Date,Posted Date,Description,Amount
2026-03-12,,TIM HORTONS #1234,-4.35
2026-03-10,2026-03-11,IGA EXTRA,-52.10
`;
    expect(parseStatement(posted).txns.map((x) => [x.date, !!x.pending])).toEqual([
      ['2026-03-12', true],
      ['2026-03-10', false],
    ]);

    const ofx = `<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CURDEF>CAD
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260310<TRNAMT>-12.00<FITID>A1<NAME>SAQ</STMTTRN></BANKTRANLIST>
<BANKTRANLISTP><STMTTRNP><TRNTYPE>DEBIT<DTTRAN>20260312<TRNAMT>-30.00<NAME>UBER EATS</STMTTRNP></BANKTRANLISTP>
</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;
    const o = parseStatement(ofx).txns;
    expect(o.map((x) => [x.date, x.amount, x.description, !!x.pending])).toEqual([
      ['2026-03-10', -12, 'SAQ', false],
      ['2026-03-12', -30, 'UBER EATS', true],
    ]);
  });

  it('fechas día/mes detectadas por el contenido y huellas estables', () => {
    const csv = `Date,Description,Amount
25/03/2026,CAFE X,-3.00
25/03/2026,CAFE X,-3.00
`;
    const a = parseStatement(csv);
    const b = parseStatement(csv);
    expect(a.txns[0].date).toBe('2026-03-25');
    expect(a.txns[0].ref).not.toBe(a.txns[1].ref); // dos cafés iguales el mismo día
    expect(a.txns.map((x) => x.ref)).toEqual(b.txns.map((x) => x.ref));
  });

  it('archivo sin movimientos', () => {
    expect(() => parseStatement('hola\nmundo')).toThrow();
  });
});

describe('reglas y descripciones', () => {
  it('limpia la descripción y propone un patrón', () => {
    expect(cleanDescription('IDP PURCHASE - 1234 IGA EXTRA #8123 MONTREAL QC')).toBe('iga extra montreal');
    expect(patternFor('TIM HORTONS #1234 MONTREAL QC')).toBe('tim hortons');
    expect(patternFor('SAQ 23045')).toBe('saq');
    expect(patternFor('MISC PAYMENT PATREON MEMBERSHIP')).toBe('patreon membership');
    expect(prettyName('TIM HORTONS #1234 MONTREAL QC')).toBe('Tim Hortons Montreal');
    expect(prettyName('SAQ 23045')).toBe('SAQ');
    expect(prettyName('MISC PAYMENT PATREON MEMBERSHIP')).toBe('Patreon Membership');
    expect(prettyName('PAYROLL DEPOSIT ACME INC')).toBe('Acme Inc');
  });

  it('reconoce pagos de tarjeta y traspasos', () => {
    expect(looksLikeTransfer('PAYMENT THANK YOU/PAIEMENT MERCI')).toBe(true);
    expect(looksLikeTransfer('Virement Interac à Ana')).toBe(true);
    expect(looksLikeTransfer('MBNA MASTERCARD PAYMENT')).toBe(true);
    expect(looksLikeTransfer('TIM HORTONS')).toBe(false);
  });

  it('regla del usuario > comercio aprendido > pista por palabra clave', () => {
    const categories = [cat('caf', 'Cafés'), cat('mer', 'Mercado'), cat('otr', 'Otros gastos')];
    const m = { ...mer('m1', 'Iga Extra', 'iga extra'), default_category_id: 'otr' };
    const ctx = { rules: [], merchants: [m], categories };
    expect(categorize('TIM HORTONS #1', ctx)).toMatchObject({ categoryId: 'caf', source: 'hint' });
    expect(categorize('IGA EXTRA #8123', ctx)).toMatchObject({ categoryId: 'otr', source: 'merchant' });
    const rule = {
      ...exp('r1'), pattern: 'iga', action: 'categorize' as const, category_id: 'mer', name: 'IGA', learned: true, hits: 0,
    };
    expect(categorize('IGA EXTRA #8123', { ...ctx, rules: [rule] })).toMatchObject({ categoryId: 'mer', source: 'rule', name: 'IGA' });
  });
});

function setup() {
  const store = new LocalStore(new MemoryKV(), () => new Date('2026-03-20T12:00:00Z'));
  store.settings.userId = 'u1';
  for (const c of [cat('caf', 'Cafés'), cat('res', 'Restaurantes'), cat('sal', 'Salario', { kind: 'income' }), cat('sho', 'Shopping')])
    store.insert('categories', c);
  const account = store.insert('bank_accounts', {
    id: 'acc', name: 'RBC', institution: 'rbc', kind: 'bank', currency: 'CAD', ignored_refs: [],
  }) as BankAccount;
  let n = 0;
  const newId = () => `id${++n}`;
  return { store, account, newId };
}

describe('conciliación', () => {
  it('puntúa importe, fecha y comercio', () => {
    const e = exp('e1', { name: 'Cena', amount: 42.5, spent_at: '2026-03-10T23:00:00.000Z' });
    const txn = { ref: 'x', date: '2026-03-11', amount: -42.5, description: 'LE PETIT RESTO' };
    expect(matchScore(txn, e, 'CAD', null)).toBeGreaterThanOrEqual(60);
    expect(matchScore({ ...txn, amount: -40 }, e, 'CAD', null)).toBe(0);
    expect(matchScore({ ...txn, date: '2026-03-25' }, e, 'CAD', null)).toBe(0);
    // propina añadida en el terminal: vale si el comercio coincide
    expect(matchScore({ ...txn, amount: -50 }, e, 'CAD', 'Le Petit Resto')).toBeGreaterThan(0);
    // gasto en USD con conversión a la moneda principal (CAD)
    const usd = exp('e2', { amount: 30, currency: 'USD', amount_base: 41.2, base_currency: 'CAD' });
    expect(matchScore({ ...txn, date: '2026-03-10', amount: -41.9 }, usd, 'CAD', null)).toBeGreaterThan(0);
  });

  it('concilia, crea, ignora y no repite al volver a importar', () => {
    const { store, account, newId } = setup();
    store.insert('expenses', exp('cena', { name: 'Cena con Ana', amount: 42.5, category_id: 'res', spent_at: '2026-03-10T23:00:00.000Z' }));
    const txns = [
      { ref: '1', date: '2026-03-11', amount: -42.5, description: 'LE PETIT RESTO MONTREAL QC' },
      { ref: '2', date: '2026-03-12', amount: -4.35, description: 'TIM HORTONS #1234' },
      { ref: '3', date: '2026-03-13', amount: -500, description: 'MBNA MASTERCARD PAYMENT' },
      { ref: '4', date: '2026-03-15', amount: 2100, description: 'PAYROLL ACME' },
    ];
    const ctx = { store, account, userId: 'u1' };
    const p = buildProposals(ctx, txns);
    expect(p.map((x) => x.action)).toEqual(['match', 'new', 'ignore', 'new']);
    expect(p[0].expenseId).toBe('cena');
    expect(p[1].categoryId).toBe('caf');
    expect(p[3].categoryId).toBe('sal');

    const sum = applyImport(ctx, p, { newId, baseCurrency: 'CAD' });
    expect(sum).toMatchObject({ created: 2, matched: 1, ignored: 1 });
    expect(store.get('expenses', 'cena')?.bank_ref).toBe('acc:1');
    const created = store.all('expenses').filter((e) => e.source === 'bank');
    expect(created.map((e) => [e.name, e.amount, e.category_id, e.amount_base])).toEqual([
      ['Tim Hortons', 4.35, 'caf', 4.35],
      ['Acme', 2100, 'sal', 2100],
    ]);
    // el gasto registrado a mano enseña la categoría del restaurante
    expect(store.all('bank_rules').map((r) => [r.pattern, r.category_id])).toEqual([['le petit resto', 'res']]);

    const again = buildProposals({ ...ctx, account: store.get('bank_accounts', 'acc')! }, txns);
    expect(again.every((x) => x.done)).toBe(true);
  });

  it('aprende de las correcciones: otra categoría o ignorar', () => {
    const { store, account, newId } = setup();
    const ctx = { store, account, userId: 'u1' };
    const p = buildProposals(ctx, [
      { ref: '1', date: '2026-03-12', amount: -60, description: 'BEST BUY #77' },
      { ref: '2', date: '2026-03-12', amount: -9.99, description: 'PATREON MEMBERSHIP' },
    ]);
    expect(p[0].categoryId).toBe('sho');
    p[0].categoryId = 'res';
    p[1].action = 'ignore';
    const sum = applyImport(ctx, p, { newId, baseCurrency: 'CAD' });
    expect(sum.learned).toBe(2);
    const next = buildProposals({ ...ctx, account: store.get('bank_accounts', 'acc')! }, [
      { ref: '5', date: '2026-04-01', amount: -80, description: 'BEST BUY #12 LAVAL QC' },
      { ref: '6', date: '2026-04-02', amount: -9.99, description: 'PATREON MEMBERSHIP' },
    ]);
    expect(next.map((x) => [x.action, x.categoryId, x.categorySource])).toEqual([
      ['new', 'res', 'rule'],
      ['ignore', null, 'rule'],
    ]);
    applyImport({ ...ctx, account: store.get('bank_accounts', 'acc')! }, next, { newId, baseCurrency: 'CAD' });
    expect(store.all('bank_rules').find((r) => r.pattern === 'best buy')?.hits).toBe(1);
  });

  it('reembolso en tarjeta: importe negativo; moneda distinta: conversión pendiente', () => {
    const { store, newId } = setup();
    const card = store.insert('bank_accounts', {
      id: 'visa', name: 'RBC US', institution: 'rbc_us', kind: 'credit', currency: 'USD', ignored_refs: [],
    }) as BankAccount;
    const ctx = { store, account: card, userId: 'u1' };
    const p = buildProposals(ctx, [{ ref: 'r', date: '2026-03-12', amount: 25, description: 'AMAZON.COM REFUND' }]);
    expect(p[0].action).toBe('new');
    applyImport(ctx, p, { newId, baseCurrency: 'CAD' });
    const e = store.all('expenses').find((x) => x.bank_ref === 'visa:r')!;
    expect([e.amount, e.currency, e.amount_base, e.fx_rate]).toEqual([-25, 'USD', null, null]);
  });

  it('un reembolso por el importe exacto de una compra del mismo comercio se vincula a ella', () => {
    const { store, newId } = setup();
    const card = store.insert('bank_accounts', {
      id: 'visa', name: 'Visa', institution: 'rbc', kind: 'credit', currency: 'CAD', ignored_refs: [],
    }) as BankAccount;
    const ctx = { store, account: card, userId: 'u1' };
    applyImport(ctx, buildProposals(ctx, [{ ref: 'c', date: '2026-03-02', amount: -60, description: 'BEST BUY #77' }]), { newId, baseCurrency: 'CAD' });
    const acc = store.get('bank_accounts', 'visa')!;
    const p = buildProposals({ ...ctx, account: acc }, [{ ref: 'r', date: '2026-03-20', amount: 60, description: 'BEST BUY #77 REFUND' }]);
    applyImport({ ...ctx, account: acc }, p, { newId, baseCurrency: 'CAD' });
    const buy = store.all('expenses').find((x) => x.bank_ref === 'visa:c')!;
    const back = store.all('expenses').find((x) => x.bank_ref === 'visa:r')!;
    expect([back.amount, back.refund_of]).toEqual([-60, buy.id]);
  });
});

describe('movimientos pendientes', () => {
  it('se importan como pendientes y se confirman con el cargo definitivo (otra referencia)', () => {
    const { store, account, newId } = setup();
    const ctx = { store, account, userId: 'u1' };
    const first = buildProposals(ctx, [{ ref: 'p1', date: '2026-03-12', amount: -42.5, description: 'LE PETIT RESTO', pending: true }]);
    const s1 = applyImport(ctx, first, { newId, baseCurrency: 'CAD' });
    expect(s1).toMatchObject({ created: 1, pending: 1 });
    const e = store.all('expenses').find((x) => x.bank_ref === 'acc:p1')!;
    expect(e.pending).toBe(true);

    // llega contabilizado con propina y otra referencia: se concilia con el pendiente
    const acc = store.get('bank_accounts', 'acc')!;
    const second = buildProposals({ ...ctx, account: acc }, [
      { ref: 'F9', date: '2026-03-13', amount: -50, description: 'LE PETIT RESTO MONTREAL' },
    ]);
    expect(second[0]).toMatchObject({ action: 'match', expenseId: e.id });
    const s2 = applyImport({ ...ctx, account: acc }, second, { newId, baseCurrency: 'CAD' });
    expect(s2).toMatchObject({ matched: 1, settled: 1, created: 0 });
    expect(store.get('expenses', e.id)).toMatchObject({ pending: null, bank_ref: 'acc:F9', amount: 50, amount_base: 50 });
    // el pendiente ya no vuelve a proponerse
    const third = buildProposals({ ...ctx, account: store.get('bank_accounts', 'acc')! }, [
      { ref: 'p1', date: '2026-03-12', amount: -42.5, description: 'LE PETIT RESTO', pending: true },
    ]);
    expect(third[0].done).toBe(true);
  });

  it('mismo movimiento con la misma referencia: deja de estar pendiente', () => {
    const { store, account, newId } = setup();
    const ctx = { store, account, userId: 'u1' };
    applyImport(ctx, buildProposals(ctx, [{ ref: 'h1', date: '2026-03-12', amount: -4.35, description: 'TIM HORTONS', pending: true }]), {
      newId,
      baseCurrency: 'CAD',
    });
    const acc = store.get('bank_accounts', 'acc')!;
    const again = buildProposals({ ...ctx, account: acc }, [{ ref: 'h1', date: '2026-03-12', amount: -4.35, description: 'TIM HORTONS' }]);
    expect(again[0].done).toBe(true);
    const sum = applyImport({ ...ctx, account: acc }, again, { newId, baseCurrency: 'CAD' });
    expect(sum.settled).toBe(1);
    expect(store.all('expenses').filter((x) => x.pending)).toEqual([]);
  });

  it('un pendiente que coincide con un gasto anotado a mano lo marca como pendiente', () => {
    const { store, account, newId } = setup();
    store.insert('expenses', exp('cena', { name: 'Cena', amount: 42.5, spent_at: '2026-03-10T23:00:00.000Z' }));
    const ctx = { store, account, userId: 'u1' };
    const p = buildProposals(ctx, [{ ref: 'p1', date: '2026-03-11', amount: -42.5, description: 'LE PETIT RESTO', pending: true }]);
    expect(p[0]).toMatchObject({ action: 'match', expenseId: 'cena' });
    applyImport(ctx, p, { newId, baseCurrency: 'CAD' });
    expect(store.get('expenses', 'cena')).toMatchObject({ pending: true, bank_ref: 'acc:p1', amount: 42.5 });
    // al contabilizarse, el gasto a mano conserva su importe
    const acc = store.get('bank_accounts', 'acc')!;
    const next = buildProposals({ ...ctx, account: acc }, [{ ref: 'F1', date: '2026-03-12', amount: -42.5, description: 'LE PETIT RESTO' }]);
    expect(next[0]).toMatchObject({ action: 'match', expenseId: 'cena' });
    applyImport({ ...ctx, account: acc }, next, { newId, baseCurrency: 'CAD' });
    expect(store.get('expenses', 'cena')).toMatchObject({ pending: null, bank_ref: 'acc:F1' });
  });

  it('las secciones cuentan aparte lo pendiente', () => {
    const lookups = {
      group: () => undefined,
      event: () => undefined,
      category: () => undefined,
      mine: (e: { amount: number }) => e.amount,
      labels: { personal: 'P', noEvent: 'E', noCategory: 'C', byAmount: 'I' },
    };
    const s = buildSections(
      [exp('a', { amount: 10 }), exp('b', { amount: 5.25, pending: true })],
      'date',
      lookups,
    );
    expect(s.map((x) => [x.total, x.pending])).toEqual([[15.25, 5.25]]);
  });
});

describe('sincronización sin la migración de la fase 5', () => {
  it('solo las tablas nuevas toleran que el servidor no las tenga', async () => {
    const { isMissingTable } = await import('../sync');
    expect(isMissingTable('bank_rules', { code: 'PGRST205', message: "Could not find the table 'public.bank_rules'" })).toBe(true);
    expect(isMissingTable('bank_accounts', { code: '42P01', message: 'relation does not exist' })).toBe(true);
    expect(isMissingTable('expenses', { code: '42P01', message: 'relation does not exist' })).toBe(false);
    expect(isMissingTable('bank_rules', { code: '42501', message: 'permission denied' })).toBe(false);
  });
});
