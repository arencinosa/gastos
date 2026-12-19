/**
 * Importación de extractos (fase 5): propone qué hacer con cada movimiento
 * (conciliarlo con un gasto ya registrado, crear un gasto nuevo o ignorarlo)
 * y aplica lo que el usuario confirma, aprendiendo reglas de sus correcciones.
 */
import { categorize, cleanDescription, looksLikeTransfer as looksLikeTransferText, patternFor, type CategorySource } from './bankRules';
import type { BankTxn } from './bankFormats';
import { localDay } from './dates';
import { duplicateReason, type DupItem, type DuplicateReason } from './duplicates';
import { suggestEvent } from './events';
import { normalizeMerchant } from './merchants';
import { round2 } from './money';
import { obviousOriginal } from './refunds';
import type { LocalStore } from './store';
import type { BankAccount, BankRule, Category, Expense } from './types';

export type ProposalAction = 'match' | 'new' | 'ignore';

/** Algo que se parece a un movimiento nuevo: un gasto ya guardado u otro movimiento del mismo archivo. */
export interface Similar {
  reason: DuplicateReason;
  expenseId?: string;
  /** Clave de otro movimiento del archivo. */
  key?: string;
}

export interface Proposal {
  txn: BankTxn;
  /** "idCuenta:referencia", lo que se guarda en el gasto o en la lista de ignorados. */
  key: string;
  action: ProposalAction;
  /** Ya importado o descartado en una importación anterior: no se vuelve a tocar. */
  done: boolean;
  /** Gasto con el que se concilia (acción "match"). */
  expenseId: string | null;
  matchScore: number;
  categoryId: string | null;
  categorySource: CategorySource;
  name: string;
  eventId: string | null;
  /** Lo propuesto al principio, para saber qué corrigió el usuario. */
  suggested: { action: ProposalAction; categoryId: string | null };
  /** Posibles duplicados (solo de los movimientos que se crearían como gasto nuevo). */
  similar: Similar[];
  /** Ignorado por ser un duplicado: no enseña ninguna regla. */
  asDuplicate?: boolean;
}

export const refKey = (account: BankAccount, txn: BankTxn) => `${account.id}:${txn.ref}`;

/** Importe del gasto en la moneda de la cuenta, y si es exacto o convertido. */
function amountIn(e: Expense, currency: string): { value: number; exact: boolean } | null {
  if (e.currency === currency) return { value: e.amount, exact: true };
  if (e.base_currency === currency && e.amount_base != null) return { value: e.amount_base, exact: false };
  if (e.group_currency === currency && e.amount_group != null) return { value: e.amount_group, exact: false };
  if (e.event_currency === currency && e.amount_event != null) return { value: e.amount_event, exact: false };
  return null;
}

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);

function words(s: string): Set<string> {
  return new Set(cleanDescription(s).split(' ').filter((w) => w.length >= 3));
}

/**
 * Parecido entre un movimiento y un gasto: importe, días entre el gasto y el
 * cargo en el banco (que suele llegar de 0 a 3 días después) y si el nombre
 * del comercio aparece en la descripción. Devuelve 0 si no pueden ser el mismo.
 */
export function matchScore(txn: BankTxn, e: Expense, currency: string, merchantName: string | null): number {
  const target = Math.abs(txn.amount);
  const refund = txn.amount > 0;
  if (refund !== e.amount < 0) return 0;
  const got = amountIn(e, currency);
  if (!got) return 0;
  const value = Math.abs(got.value);
  const diff = Math.abs(target - value);
  const bankWords = words(txn.description);
  const named = [merchantName, e.name].some((n) => n && [...words(n)].some((w) => bankWords.has(w)));
  let score: number;
  if (diff <= 0.011) score = got.exact ? 70 : 60;
  else if (!got.exact && diff / target <= 0.03) score = 50; // convertido con el tipo del día
  else if (got.exact && named && target > value && (target - value) / value <= 0.25) score = 45; // propina añadida
  else return 0;
  const days = dayNumber(txn.date) - dayNumber(localDay(e.spent_at));
  if (days < -2 || days > 7) return 0;
  score -= days >= 0 ? days * 3 : -days * 8;
  if (named) score += 25;
  return score;
}

/** Puntuación mínima para proponer la conciliación. */
export const MATCH_THRESHOLD = 45;

export interface ImportContext {
  store: LocalStore;
  account: BankAccount;
  userId: string | null;
}

/** Propuestas para los movimientos de un extracto. */
export function buildProposals(ctx: ImportContext, txns: BankTxn[]): Proposal[] {
  const { store, account } = ctx;
  const rules = store.all('bank_rules');
  const merchants = store.all('merchants');
  const categories = store.all('categories');
  const events = store.all('events').filter((e) => !e.group_id);
  const expenses = store.all('expenses');
  const imported = new Set(expenses.map((e) => e.bank_ref).filter(Boolean));
  const ignored = new Set((account.ignored_refs ?? []).map((r) => `${account.id}:${r}`));
  const mine = expenses.filter(
    (e) => (!e.transfer_to && !e.bank_ref) || awaitingPosting(e, account),
  ).filter((e) => !e.group_id || !ctx.userId || e.paid_by === ctx.userId || !e.paid_by);

  const proposals: Proposal[] = txns.map((txn) => {
    const key = refKey(account, txn);
    const done = imported.has(key) || ignored.has(key);
    const c = categorize(txn.description, { rules, merchants, categories }, txn.bankCategory);
    const category = categories.find((x) => x.id === c.categoryId);
    let action: ProposalAction = 'new';
    if (c.ignore) action = 'ignore';
    else if (!c.rule && (looksLikeTransferTxn(txn, account) || (txn.amount > 0 && account.kind === 'bank' && category?.kind !== 'income')))
      action = 'ignore';
    if (txn.amount === 0) action = 'ignore';
    const ev = suggestEvent(events, txn.date);
    return {
      txn,
      key,
      action,
      done,
      expenseId: null,
      matchScore: 0,
      categoryId: c.categoryId,
      categorySource: c.source,
      name: c.name,
      eventId: ev?.id ?? null,
      suggested: { action, categoryId: c.categoryId },
      similar: [],
    };
  });

  // Conciliación: los pares de mayor puntuación primero, cada gasto y cada movimiento una sola vez.
  const pairs: { p: Proposal; e: Expense; score: number }[] = [];
  for (const p of proposals) {
    if (p.done || p.action === 'ignore') continue;
    for (const e of mine) {
      // un pendiente solo se cambia por el cargo definitivo, no por otro pendiente
      if (e.bank_ref && p.txn.pending) continue;
      const m = store.get('merchants', e.merchant_id);
      const score = matchScore(p.txn, e, account.currency, m?.name ?? e.merchant_name ?? null);
      if (score >= MATCH_THRESHOLD) pairs.push({ p, e, score });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const used = new Set<string>();
  for (const { p, e, score } of pairs) {
    if (p.expenseId || used.has(e.id)) continue;
    used.add(e.id);
    p.action = 'match';
    p.expenseId = e.id;
    p.matchScore = score;
    p.suggested = { ...p.suggested, action: 'match' };
  }

  markDuplicates(ctx, proposals, used);
  return proposals;
}

/** Un movimiento, en la forma que compara la búsqueda de duplicados (gasto = importe positivo). */
function txnDupItem(p: Proposal, currency: string): DupItem {
  return {
    amount: -p.txn.amount,
    currency,
    spent_at: noonOf(p.txn.date),
    timeKnown: false,
    merchant: p.name || cleanDescription(p.txn.description),
    text: p.txn.description,
  };
}

/**
 * Avisa de los movimientos nuevos que parecen duplicados: de un gasto ya
 * guardado que no se concilió (el mismo vuelo anotado a mano en otra moneda,
 * el mismo cargo importado desde otra cuenta) o de otro movimiento del mismo
 * archivo (un cargo repetido). En el archivo se marca solo el segundo.
 */
function markDuplicates(ctx: ImportContext, proposals: Proposal[], used: Set<string>): void {
  const { store, account } = ctx;
  const existing = store
    .all('expenses')
    .filter((e) => !e.transfer_to && !used.has(e.id) && (!e.group_id || !ctx.userId || e.paid_by === ctx.userId || !e.paid_by))
    .map((e) => {
      const got = amountIn(e, account.currency);
      const item: DupItem = {
        id: e.id,
        amount: got ? got.value : e.amount,
        currency: got ? account.currency : e.currency,
        spent_at: e.spent_at,
        timeKnown: e.source !== 'bank',
        merchant: store.get('merchants', e.merchant_id)?.name ?? e.merchant_name ?? null,
        text: [e.name, e.note].filter(Boolean).join(' '),
      };
      return { e, item };
    });
  const seen: { p: Proposal; item: DupItem }[] = [];
  for (const p of proposals) {
    if (p.done || p.action !== 'new' || p.txn.amount === 0) continue;
    const item = txnDupItem(p, account.currency);
    for (const x of existing) {
      if (x.e.bank_ref === p.key) continue;
      const reason = duplicateReason(item, x.item);
      if (reason) p.similar.push({ reason, expenseId: x.e.id });
    }
    for (const o of seen) {
      const reason = duplicateReason(item, o.item);
      if (reason) p.similar.push({ reason, key: o.p.key });
    }
    seen.push({ p, item });
  }
}

/**
 * Gasto importado de esta cuenta cuando el banco aún lo tenía pendiente: el
 * cargo definitivo llega luego con otra referencia y se concilia con él.
 */
export function awaitingPosting(e: Expense, account: BankAccount): boolean {
  return !!e.pending && !e.transfer_to && !!e.bank_ref?.startsWith(`${account.id}:`);
}

function looksLikeTransferTxn(txn: BankTxn, account: BankAccount): boolean {
  // en una tarjeta, todo abono que no sea un reembolso es un pago de la tarjeta
  return looksLikeTransferText(txn.description) || (account.kind === 'credit' && txn.amount > 0 && /payment|paiement|pago/i.test(txn.description));
}

/** Otro gasto que se podría conciliar con el movimiento (para elegir a mano). */
export function matchCandidates(ctx: ImportContext, txn: BankTxn, taken: Set<string>): Expense[] {
  const { store, account } = ctx;
  return store
    .all('expenses')
    .filter((e) => ((!e.transfer_to && !e.bank_ref) || awaitingPosting(e, account)) && !taken.has(e.id))
    .map((e) => ({ e, s: matchScore(txn, e, account.currency, store.get('merchants', e.merchant_id)?.name ?? e.merchant_name ?? null) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.e);
}

export interface ImportSummary {
  created: number;
  matched: number;
  ignored: number;
  learned: number;
  /** De los ignorados, los que eran duplicados. */
  duplicates: number;
  /** Movimientos que llegaron pendientes (importados o conciliados). */
  pending: number;
  /** Gastos pendientes que el banco ya contabilizó. */
  settled: number;
}

/** Mediodía local del día del movimiento (el banco no da la hora). */
function noonOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0).toISOString();
}

/** Busca o crea el comercio y recuerda su categoría. */
export function merchantFor(store: LocalStore, name: string, categoryId: string | null, newId: () => string): string | null {
  const key = normalizeMerchant(name);
  if (!key) return null;
  const found = store.all('merchants').find((m) => m.normalized_name === key && !m.group_id);
  if (found) {
    if (categoryId && found.default_category_id !== categoryId) store.update('merchants', found.id, { default_category_id: categoryId });
    return found.id;
  }
  return store.insert('merchants', { id: newId(), name, normalized_name: key, default_category_id: categoryId }).id;
}

/**
 * Guarda o actualiza la regla del movimiento cuando el usuario corrigió la
 * propuesta (otra categoría, o ignorar lo que se iba a importar y al revés),
 * o cuando un gasto registrado a mano enseña la categoría de ese comercio.
 */
function learn(store: LocalStore, p: Proposal, categoryId: string | null, ignore: boolean, newId: () => string): boolean {
  const pattern = patternFor(p.txn.description);
  if (!pattern) return false;
  const rules = store.all('bank_rules');
  const same = rules.find((r) => r.pattern === pattern);
  const action: BankRule['action'] = ignore ? 'ignore' : 'categorize';
  if (same) {
    if (same.action === action && same.category_id === categoryId) return false;
    store.update('bank_rules', same.id, { action, category_id: ignore ? null : categoryId, learned: true });
    return true;
  }
  store.insert('bank_rules', { id: newId(), pattern, action, category_id: ignore ? null : categoryId, name: null, learned: true, hits: 0 });
  return true;
}

export function applyImport(
  ctx: ImportContext,
  proposals: Proposal[],
  opts: { newId: () => string; baseCurrency: string; now?: Date },
): ImportSummary {
  const { store, account } = ctx;
  const sum: ImportSummary = { created: 0, matched: 0, ignored: 0, learned: 0, duplicates: 0, pending: 0, settled: 0 };
  const ignoredRefs = new Set(account.ignored_refs ?? []);
  const categories = new Map<string, Category>(store.all('categories').map((c) => [c.id, c]));
  const hits = new Map<string, number>();
  let lastDate = account.last_txn_date ?? null;

  /** Importe del gasto según el movimiento: salida = gasto; entrada = ingreso o reembolso. */
  const amountOf = (p: Proposal, categoryId: string | null) => {
    const magnitude = round2(Math.abs(p.txn.amount));
    return p.txn.amount < 0 || (categoryId && categories.get(categoryId)?.kind === 'income') ? magnitude : -magnitude;
  };
  /** El banco contabilizó un pendiente: deja de serlo y toma el importe definitivo (propina, gasolina...). */
  const settle = (e: Expense, p: Proposal) => {
    const patch: Partial<Expense> = { bank_ref: p.key, pending: null };
    if (e.source === 'bank') {
      const amount = amountOf(p, e.category_id);
      if (amount !== e.amount) {
        patch.amount = amount;
        if (e.currency === e.base_currency) patch.amount_base = amount;
        else if (e.fx_rate != null) patch.amount_base = round2(amount * e.fx_rate);
      }
    }
    // la referencia del pendiente ya no se importa si vuelve a aparecer
    const old = e.bank_ref?.startsWith(`${account.id}:`) ? e.bank_ref.slice(account.id.length + 1) : null;
    if (old && old !== p.txn.ref) ignoredRefs.add(old);
    store.update('expenses', e.id, patch);
    sum.settled++;
  };

  for (const p of proposals) {
    if (p.done) {
      // el mismo movimiento, que antes estaba pendiente y ahora ya no
      const e = p.txn.pending ? undefined : store.all('expenses').find((x) => x.bank_ref === p.key && x.pending);
      if (e) settle(e, p);
      continue;
    }
    if (p.txn.pending) sum.pending++;
    if (!lastDate || p.txn.date > lastDate) lastDate = p.txn.date;
    const rule = categorizeRule(store, p);
    if (rule) hits.set(rule.id, (hits.get(rule.id) ?? 0) + 1);

    if (p.action === 'ignore') {
      ignoredRefs.add(p.txn.ref);
      sum.ignored++;
      if (p.asDuplicate) sum.duplicates++;
      else if (p.suggested.action !== 'ignore' && learn(store, p, null, true, opts.newId)) sum.learned++;
      continue;
    }

    if (p.action === 'match' && p.expenseId) {
      const e = store.get('expenses', p.expenseId);
      if (!e) continue;
      if (e.pending && !p.txn.pending) settle(e, p);
      // un gasto anotado a mano que el banco aún tiene pendiente
      else store.update('expenses', e.id, p.txn.pending ? { bank_ref: p.key, pending: true } : { bank_ref: p.key });
      sum.matched++;
      // el gasto registrado a mano enseña la categoría de este comercio
      if (e.category_id && !rule && learn(store, p, e.category_id, false, opts.newId)) sum.learned++;
      continue;
    }

    const amount = amountOf(p, p.categoryId);
    const same = account.currency === opts.baseCurrency;
    const name = p.name.trim() || p.txn.description;
    // un reembolso por el importe exacto de una compra del mismo comercio se vincula a ella
    const refundOf =
      amount < 0
        ? obviousOriginal(
            { amount, currency: account.currency, spent_at: noonOf(p.txn.date), name },
            store.all('expenses'),
            (e) => store.get('merchants', e.merchant_id)?.name ?? e.merchant_name ?? null,
          )
        : null;
    store.insert('expenses', {
      id: opts.newId(),
      name,
      paid_by: ctx.userId,
      event_id: p.eventId,
      category_id: p.categoryId,
      merchant_id: merchantFor(store, name, p.categoryId, opts.newId),
      amount,
      currency: account.currency,
      base_currency: opts.baseCurrency,
      fx_rate: same ? 1 : null,
      amount_base: same ? amount : null,
      spent_at: noonOf(p.txn.date),
      country_code: null,
      country: null,
      region: null,
      city: null,
      latitude: null,
      longitude: null,
      note: p.txn.description !== name ? p.txn.description : null,
      source: 'bank',
      bank_ref: p.key,
      ...(p.txn.pending ? { pending: true } : {}),
      ...(refundOf ? { refund_of: refundOf.id } : {}),
    });
    sum.created++;
    const corrected = p.suggested.action === 'ignore' || p.suggested.categoryId !== p.categoryId;
    if (corrected && p.categoryId && learn(store, p, p.categoryId, false, opts.newId)) sum.learned++;
  }

  for (const [id, n] of hits) {
    const r = store.get('bank_rules', id);
    if (r) store.update('bank_rules', id, { hits: (r.hits ?? 0) + n });
  }
  store.update('bank_accounts', account.id, {
    ignored_refs: [...ignoredRefs],
    last_import_at: (opts.now ?? new Date()).toISOString(),
    last_txn_date: lastDate,
  });
  return sum;
}

function categorizeRule(store: LocalStore, p: Proposal): BankRule | null {
  if (p.categorySource !== 'rule') return null;
  const pattern = patternFor(p.txn.description);
  const all = store.all('bank_rules');
  // la regla que se usó al proponer (la más específica que coincide)
  return categorize(p.txn.description, { rules: all, merchants: [], categories: [] }).rule ?? all.find((r) => r.pattern === pattern) ?? null;
}
