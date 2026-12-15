/**
 * Lectura de extractos bancarios descargados: OFX/QFX (el formato "Quicken" o
 * "Money" que ofrecen casi todos los bancos canadienses) y CSV de RBC, BNC,
 * MBNA, CIBC, Desjardins y Scotiabank, con o sin cabecera.
 *
 * Todo es lógica pura: recibe el texto del archivo y devuelve los movimientos
 * con el importe con signo (negativo = sale dinero de la cuenta o se carga a
 * la tarjeta).
 */
import { t } from './i18n';

export interface BankTxn {
  /** Identificador estable del movimiento: FITID del OFX o huella de la fila del CSV. */
  ref: string;
  /** Día del movimiento, YYYY-MM-DD. */
  date: string;
  /** Negativo = gasto o cargo; positivo = ingreso, abono o pago de la tarjeta. */
  amount: number;
  description: string;
  /** Categoría que da el propio banco (Wealthsimple, BNC...), como pista. */
  bankCategory?: string | null;
  /** El banco aún no lo ha contabilizado (autorizado, en espera): puede cambiar o anularse. */
  pending?: boolean;
}

export interface BankStatement {
  format: 'ofx' | 'csv';
  /** Moneda indicada por el archivo (OFX) o por la columna de importe (CSV de RBC). */
  currency: string | null;
  /** Últimos dígitos de la cuenta, si el archivo los trae. */
  last4: string | null;
  txns: BankTxn[];
  /**
   * El CSV tenía una sola columna de importe y su signo se dedujo: la
   * pantalla de revisión permite invertirlo.
   */
  signGuessed: boolean;
}

export function parseStatement(text: string, opts: { credit?: boolean } = {}): BankStatement {
  const clean = text.replace(/^﻿/, '');
  if (/<OFX>|OFXHEADER|<STMTTRN>/i.test(clean)) return parseOfx(clean);
  return parseBankCsv(clean, opts);
}

// --- OFX / QFX -----------------------------------------------------------------

function ofxTag(block: string, tag: string): string | null {
  // SGML (sin cierre) o XML (<TAG>valor</TAG>)
  const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'));
  return m ? decodeEntities(m[1].trim()) : null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'");
}

export function parseOfx(text: string): BankStatement {
  const currency = ofxTag(text, 'CURDEF')?.toUpperCase() ?? null;
  const acct = ofxTag(text, 'ACCTID');
  const txns: BankTxn[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const seen = new Map<string, number>();
  for (const raw of blocks) {
    const block = raw.split(/<\/STMTTRN>/i)[0];
    const date = ofxDate(ofxTag(block, 'DTPOSTED') ?? ofxTag(block, 'DTUSER'));
    const amount = parseMoney(ofxTag(block, 'TRNAMT') ?? '');
    if (!date || amount == null) continue;
    const name = ofxTag(block, 'NAME') ?? '';
    const memo = ofxTag(block, 'MEMO') ?? '';
    const description = joinDescription(name, memo) || ofxTag(block, 'TRNTYPE') || '';
    let ref = ofxTag(block, 'FITID');
    if (!ref) ref = fingerprint(date, amount, description, seen);
    txns.push(pendingText(description) ? { ref, date, amount, description, pending: true } : { ref, date, amount, description });
  }
  // OFX 2: movimientos pendientes (<STMTTRNP>), sin FITID ni fecha de contabilización
  for (const raw of text.split(/<STMTTRNP>/i).slice(1)) {
    const block = raw.split(/<\/STMTTRNP>/i)[0];
    const date = ofxDate(ofxTag(block, 'DTTRAN') ?? ofxTag(block, 'DTUSER'));
    const amount = parseMoney(ofxTag(block, 'TRNAMT') ?? '');
    if (!date || amount == null) continue;
    const description = joinDescription(ofxTag(block, 'NAME') ?? '', ofxTag(block, 'MEMO') ?? '') || ofxTag(block, 'TRNTYPE') || '';
    txns.push({ ref: `p${fingerprint(date, amount, description, seen)}`, date, amount, description, pending: true });
  }
  return { format: 'ofx', currency, last4: acct ? last4Of(acct) : null, txns, signGuessed: false };
}

function ofxDate(v: string | null): string | null {
  const m = v?.match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function joinDescription(a: string, b: string): string {
  const x = a.replace(/\s+/g, ' ').trim();
  const y = b.replace(/\s+/g, ' ').trim();
  if (!y || x.toLowerCase().includes(y.toLowerCase())) return x;
  if (!x || y.toLowerCase().includes(x.toLowerCase())) return y;
  return `${x} ${y}`;
}

function last4Of(s: string): string | null {
  const digits = s.replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

/** Huella de una fila sin identificador: fecha, importe, descripción y repetición en el archivo. */
function fingerprint(date: string, amount: number, description: string, seen: Map<string, number>): string {
  const base = `${date}|${amount.toFixed(2)}|${description.toLowerCase().replace(/\s+/g, ' ').trim()}`;
  const n = (seen.get(base) ?? 0) + 1;
  seen.set(base, n);
  return `h${hash(base)}-${n}`;
}

function hash(s: string): string {
  // FNV-1a de 32 bits: basta para distinguir filas de un mismo banco
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Estado de un movimiento que el banco aún no ha contabilizado. */
const PENDING_STATUS = /pend|en attente|attente|en cours|autoris|authori[sz]|on hold|hold|processing|en traitement|retenu|not posted|non comptabilis|sin contabilizar|en proceso|en transito/;

/** Descripciones que anuncian que el movimiento está pendiente («PENDING - TIM HORTONS»). */
function pendingText(description: string): boolean {
  return /^\s*\(?(pending|en attente|pendiente)\b|\((pending|en attente|pendiente)\)/i.test(description);
}

// --- importes y fechas -----------------------------------------------------------

/** "1,234.56", "-12.34", "(12.34)", "1 234,56 $", "$-5.00" → número. */
export function parseMoney(input: string): number | null {
  let s = input.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (/-\s*$/.test(s)) neg = true; // "12.34-"
  s = s.replace(/[A-Za-z$€£\s  ]/g, '');
  if (s.startsWith('-')) {
    neg = !neg;
    s = s.slice(1);
  } else if (s.startsWith('+')) s = s.slice(1);
  s = s.replace(/-$/, '');
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? '.' : ',';
    s = s.replace(dec === '.' ? /,/g : /\./g, '').replace(',', '.');
  } else if (lastComma >= 0) {
    // "12,34" es decimal; "1,234" son miles
    s = /,\d{1,2}$/.test(s) && (s.match(/,/g) ?? []).length === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

const MONTHS: Record<string, number> = {
  jan: 1, janv: 1, janvier: 1, ene: 1, enero: 1,
  feb: 2, fev: 2, fevr: 2, fevrier: 2, febrero: 2,
  mar: 3, mars: 3, marzo: 3,
  apr: 4, avr: 4, avril: 4, abr: 4, abril: 4,
  may: 5, mai: 5, mayo: 5,
  jun: 6, juin: 6, junio: 6,
  jul: 7, juil: 7, juillet: 7, julio: 7,
  aug: 8, aou: 8, aout: 8, ago: 8, agosto: 8,
  sep: 9, sept: 9, septembre: 9, septiembre: 9,
  oct: 10, octobre: 10, octubre: 10,
  nov: 11, novembre: 11, noviembre: 11,
  dec: 12, decembre: 12, dic: 12, diciembre: 12,
};

type DayOrder = 'mdy' | 'dmy';

const pad = (n: number) => String(n).padStart(2, '0');

function validDay(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Fecha de una celda en cualquiera de los formatos habituales de los bancos. */
export function parseBankDate(input: string, order: DayOrder = 'mdy'): string | null {
  const s = input.trim().replace(/^"|"$/g, '');
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) return validDay(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return validDay(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T].*)?$/);
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return order === 'mdy' ? validDay(y, +m[1], +m[2]) : validDay(y, +m[2], +m[1]);
  }
  const words = s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .split(/[\s-/]+/)
    .filter(Boolean);
  if (words.length === 3) {
    // "Jan 05 2026", "05 janv 2026", "5-Jan-26"
    const [a, b, c] = words;
    const y = +c < 100 ? 2000 + +c : +c;
    if (MONTHS[a] && /^\d+$/.test(b)) return validDay(y, MONTHS[a], +b);
    if (MONTHS[b] && /^\d+$/.test(a)) return validDay(y, MONTHS[b], +a);
  }
  return null;
}

const anyDate = (s: string) => parseBankDate(s, 'mdy') ?? parseBankDate(s, 'dmy');

/** Decide si "03/04/2026" es 4 de marzo (mdy) o 3 de abril (dmy) mirando todas las fechas. */
function detectOrder(values: string[]): DayOrder {
  let mdy = false;
  let dmy = false;
  for (const v of values) {
    const m = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) dmy = true;
    if (+m[2] > 12) mdy = true;
  }
  return dmy && !mdy ? 'dmy' : 'mdy';
}

// --- CSV --------------------------------------------------------------------------

export function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ''));
}

function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let best = ',';
  let bestScore = 0;
  for (const d of [',', ';', '\t', '|']) {
    const counts = sample.map((l) => splitCsv(l, d)[0]?.length ?? 0);
    const score = Math.min(...counts);
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ') // "transaction_date" (Wealthsimple)
    .replace(/\s+/g, ' ')
    .trim();

type Role = 'date' | 'posted' | 'desc' | 'amount' | 'debit' | 'credit' | 'type' | 'ref' | 'account' | 'currency' | 'status' | 'category';

/** Qué representa cada columna según su cabecera (en inglés, francés o español). */
function headerRole(h: string): Role | null {
  const s = norm(h);
  if (!s) return null;
  if (/^(posted|posting) date|date (d'inscription|de comptabilisation|de report)|fecha de (registro|contabilizacion)/.test(s)) return 'posted';
  if (/(^|\b)(transaction )?date|^date|fecha|^jour/.test(s) && !/balance|solde/.test(s)) return 'date';
  if (/^(currency|devise|moneda)$/.test(s)) return 'currency';
  if (/^(status|statut|estado)$/.test(s)) return 'status';
  if (/^(category|categorie|categoria)$/.test(s)) return 'category';
  if (/^type|transaction type|type of transaction|type d'operation|tipo/.test(s)) return 'type';
  if (/debit|withdraw|retrait|paid out|money out|cargo|^sortie/.test(s)) return 'debit';
  if (/credit|deposit|depot|paid in|money in|abono|^entree/.test(s) && !/card|carte/.test(s)) return 'credit';
  if (/^(amount|montant|importe|monto)|^(cad|usd)\$?$|^\$?(cad|usd)$|transaction amount/.test(s)) return 'amount';
  if (/descr|payee|merchant|libelle|detail|memo|beneficiaire|commerce|concepto|^name$|^nom$|narrative/.test(s)) return 'desc';
  if (/reference|^ref|fitid|transaction id|numero de transaction/.test(s)) return 'ref';
  if (/account|compte|card number|numero de carte|cuenta/.test(s)) return 'account';
  return null;
}

interface Layout {
  date: number;
  /** Fecha de contabilización, cuando hay también fecha de la operación: vacía = pendiente. */
  posted?: number | null;
  desc: number[];
  amount: number | null;
  debit: number | null;
  credit: number | null;
  type: number | null;
  ref: number | null;
  account: number[];
  currencyCol: number | null;
  status: number | null;
  category: number | null;
  /** Moneda de la columna de importe ("CAD$" en RBC). */
  currency: string | null;
}

function layoutFromHeader(header: string[], body: string[][], accountCurrency: string | null): Layout | null {
  const roles = header.map(headerRole);
  const idx = (r: Role) => roles.indexOf(r);
  const all = (r: Role) => roles.flatMap((x, i) => (x === r ? [i] : []));
  const date = idx('date') >= 0 ? idx('date') : idx('posted');
  if (date < 0) return null;
  // RBC trae "CAD$" y "USD$": la de la cuenta o la que tenga valores
  const amounts = all('amount');
  let amount: number | null = null;
  let currency: string | null = null;
  if (amounts.length) {
    const filled = (i: number) => body.filter((r) => (r[i] ?? '').trim() !== '').length;
    const byCur = amounts.find((i) => accountCurrency && norm(header[i]).includes(accountCurrency.toLowerCase()) && filled(i));
    amount = byCur ?? amounts.reduce((a, b) => (filled(b) > filled(a) ? b : a));
    const m = norm(header[amount]).match(/\b(cad|usd)\b|^(cad|usd)\$?$/);
    currency = m ? (m[1] ?? m[2]).toUpperCase() : null;
  }
  const debit = idx('debit') >= 0 ? idx('debit') : null;
  const credit = idx('credit') >= 0 ? idx('credit') : null;
  if (amount == null && debit == null && credit == null) return null;
  const desc = all('desc');
  return {
    date,
    posted: idx('date') >= 0 && idx('posted') >= 0 ? idx('posted') : null,
    desc: desc.length ? desc : guessDescColumns(body, [date]),
    amount: debit != null && credit != null ? null : amount ?? debit ?? credit,
    debit: debit != null && credit != null ? debit : null,
    credit: debit != null && credit != null ? credit : null,
    type: idx('type') >= 0 ? idx('type') : null,
    ref: idx('ref') >= 0 ? idx('ref') : null,
    account: all('account'),
    currencyCol: idx('currency') >= 0 ? idx('currency') : null,
    status: idx('status') >= 0 ? idx('status') : null,
    category: idx('category') >= 0 ? idx('category') : null,
    currency,
  };
}

const isNumberCell = (s: string) => s.trim() !== '' && /\d/.test(s) && parseMoney(s) != null && !/^\d{4}[-/]\d/.test(s.trim());

function guessDescColumns(rows: string[][], skip: number[]): number[] {
  const width = Math.max(...rows.map((r) => r.length));
  let best = -1;
  let bestLen = 0;
  for (let i = 0; i < width; i++) {
    if (skip.includes(i)) continue;
    const texts = rows.map((r) => r[i] ?? '').filter((x) => x && !isNumberCell(x) && !anyDate(x));
    if (texts.length < rows.length / 2) continue;
    const avg = texts.reduce((n, x) => n + x.length, 0) / texts.length;
    if (avg > bestLen) {
      best = i;
      bestLen = avg;
    }
  }
  return best >= 0 ? [best] : [];
}

/**
 * Sin cabecera (CIBC, Desjardins, Scotiabank antiguo): la fecha es la primera
 * columna con fechas, la descripción la de texto más largo, y el importe una
 * columna numérica o un par débito/crédito (columnas contiguas en las que cada
 * fila rellena solo una).
 */
function layoutWithoutHeader(rows: string[][]): Layout | null {
  const width = Math.max(...rows.map((r) => r.length));
  const share = (i: number, f: (s: string) => boolean) => rows.filter((r) => f(r[i] ?? '')).length / rows.length;
  let date = -1;
  for (let i = 0; i < width; i++) if (share(i, (s) => !!anyDate(s)) > 0.8) {
    date = i;
    break;
  }
  if (date < 0) return null;
  const desc = guessDescColumns(rows, [date]);
  const numeric: number[] = [];
  for (let i = 0; i < width; i++) {
    if (i === date || desc.includes(i)) continue;
    const vals = rows.map((r) => (r[i] ?? '').trim()).filter(Boolean);
    if (vals.length && vals.every(isNumberCell) && vals.some((v) => /[.,]\d{2}$/.test(v))) numeric.push(i);
  }
  const after = numeric.filter((i) => i > (desc[0] ?? date));
  for (let k = 0; k + 1 < after.length; k++) {
    const [a, b] = [after[k], after[k + 1]];
    if (b !== a + 1) continue;
    const exclusive = rows.every((r) => !((r[a] ?? '').trim() && (r[b] ?? '').trim()));
    const used = rows.filter((r) => (r[a] ?? '').trim() || (r[b] ?? '').trim()).length / rows.length;
    if (exclusive && used > 0.9) return { date, desc, amount: null, debit: a, credit: b, type: null, ref: null, account: [], currencyCol: null, status: null, category: null, currency: null };
  }
  const amount = after[0] ?? numeric[0];
  if (amount == null) return null;
  return { date, desc, amount, debit: null, credit: null, type: null, ref: null, account: [], currencyCol: null, status: null, category: null, currency: null };
}

export function parseBankCsv(text: string, opts: { credit?: boolean; currency?: string | null } = {}): BankStatement {
  const rows = splitCsv(text, detectDelimiter(text));
  if (!rows.length) throw new Error(t('El archivo está vacío.'));
  // La cabecera es la primera fila sin fecha que nombra alguna columna conocida
  // (algunos bancos ponen antes unas líneas con el nombre de la cuenta).
  let headerAt = -1;
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    const r = rows[i];
    if (r.some(anyDate)) break;
    if (r.map(headerRole).filter(Boolean).length >= 2) {
      headerAt = i;
      break;
    }
  }
  const body = rows.slice(headerAt + 1).filter((r) => r.some(anyDate));
  if (!body.length) throw new Error(t('No se encontraron movimientos con fecha en el archivo.'));
  const layout = headerAt >= 0 ? layoutFromHeader(rows[headerAt], body, opts.currency ?? null) : layoutWithoutHeader(body);
  if (!layout) throw new Error(t('No se reconocieron las columnas de fecha e importe del archivo.'));

  const order = detectOrder(body.map((r) => r[layout.date] ?? ''));
  const seen = new Map<string, number>();
  const txns: BankTxn[] = [];
  let last4: string | null = null;
  let fileCurrency = layout.currency;
  for (const r of body) {
    // movimientos rechazados o anulados no son gastos
    if (layout.status != null && /declin|rejet|refus|cancel|annul|fail|echou/.test(norm(r[layout.status] ?? ''))) continue;
    if (layout.currencyCol != null && !fileCurrency) {
      const c = (r[layout.currencyCol] ?? '').trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(c)) fileCurrency = c;
    }
    const date = parseBankDate(r[layout.date] ?? '', order);
    if (!date) continue;
    let amount: number | null;
    if (layout.debit != null && layout.credit != null) {
      const d = parseMoney(r[layout.debit] ?? '');
      const c = parseMoney(r[layout.credit] ?? '');
      if (d == null && c == null) continue;
      amount = (c != null ? Math.abs(c) : 0) - (d != null ? Math.abs(d) : 0);
    } else {
      amount = parseMoney(r[layout.amount!] ?? '');
      if (amount == null) continue;
      if (layout.type != null) {
        const ty = norm(r[layout.type] ?? '');
        if (/debit|retrait|withdraw|purchase|achat|cargo|compra/.test(ty)) amount = -Math.abs(amount);
        else if (/credit|depot|deposit|payment|paiement|abono|refund|rembourse|reembolso/.test(ty)) amount = Math.abs(amount);
      }
    }
    const description = layout.desc
      .map((i) => r[i] ?? '')
      .reduce((a, b) => joinDescription(a, b), '')
      .replace(/\s+/g, ' ')
      .trim();
    const given = layout.ref != null ? (r[layout.ref] ?? '').trim() : '';
    const ref = given ? `r${given}` : fingerprint(date, amount, description, seen);
    for (const i of layout.account) last4 ??= last4Of(r[i] ?? '');
    const bankCategory = layout.category != null ? (r[layout.category] ?? '').trim() || null : null;
    const status = layout.status != null ? norm(r[layout.status] ?? '') : '';
    const pending =
      PENDING_STATUS.test(status) ||
      (layout.posted != null && !(r[layout.posted] ?? '').trim()) ||
      pendingText(description);
    const txn: BankTxn = { ref, date, amount, description };
    if (bankCategory) txn.bankCategory = bankCategory;
    if (pending) txn.pending = true;
    txns.push(txn);
  }
  if (!txns.length) throw new Error(t('No se encontraron movimientos con fecha en el archivo.'));

  // Con una sola columna de importe, el signo depende del banco. En una
  // tarjeta casi todo son compras: si la mayoría es positiva, se invierte.
  const single = layout.debit == null && layout.type == null;
  if (single && opts.credit) {
    const positive = txns.filter((x) => x.amount > 0).length;
    if (positive > txns.length * 0.6) for (const x of txns) x.amount = -x.amount;
  }
  return { format: 'csv', currency: fileCurrency, last4, txns, signGuessed: single };
}

/** Invierte el signo de todos los movimientos (si el banco usa el criterio contrario). */
export function invertSigns(s: BankStatement): BankStatement {
  return { ...s, txns: s.txns.map((x) => ({ ...x, amount: x.amount === 0 ? 0 : -x.amount })) };
}
