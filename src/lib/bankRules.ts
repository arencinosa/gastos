/**
 * Categorización de movimientos bancarios: reglas del usuario (aprendidas de
 * sus correcciones o creadas a mano), la categoría aprendida por comercio y,
 * por último, unas pistas por palabra clave para los comercios más comunes
 * en Canadá.
 */
import { normalizeMerchant } from './merchants';
import type { BankRule, Category, Merchant } from './types';

/** Prefijos que los bancos añaden a la descripción y que no identifican al comercio. */
const NOISE = [
  /\b(pos|idp|visa|mc|interac|debit|debit card|carte de debit|paiement direct|pd)\s+(purchase|achat|retail|debit|payment|paiement)\b/g,
  /\b(purchase|achat|retail purchase|retrait|withdrawal|preauthorized|pre-authorized|pre authorized|preauth|pap|recurring|contactless|sans contact|apple pay|google pay|tap)\b/g,
  /\b(point of sale|point de vente|card transaction|transaction carte)\b/g,
  /\b(fpos|opos|ppos|pmt|pymt|ach)\b/g,
];

/** Códigos de provincia y estado al final de la descripción ("MONTREAL QC"). */
const REGIONS = /\s(qc|on|bc|ab|mb|sk|ns|nb|nl|pe|yt|nt|nu|ca|can|us|usa|ny|fl|wa|ma|tx|il|vt|me|nh|nj|pa)$/;

/**
 * Descripción limpia y normalizada: sin prefijos del banco, números de
 * tienda, referencias ni códigos de provincia.
 */
export function cleanDescription(description: string): string {
  let s = description
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[_*/\\]+/g, ' ');
  for (const re of NOISE) s = s.replace(re, ' ');
  s = normalizeMerchant(s)
    .replace(/\b([a-z]{3,})\d+\b/g, '$1') // "tard1265" → "tard"
    .replace(/\b[a-z]*\d[a-z\d]*\b/g, ' ') // referencias como "c12345" o "4521ab"
    .replace(/\s+/g, ' ')
    .trim();
  for (let i = 0; i < 2; i++) s = s.replace(REGIONS, '').trim();
  return s;
}

/** ¿Contiene la descripción todas las palabras del patrón, en orden y como palabras completas? */
export function matchesPattern(description: string, pattern: string): boolean {
  const p = pattern.trim();
  if (!p) return false;
  const hay = ` ${cleanDescription(description)} `;
  return hay.includes(` ${normalizeMerchant(p)} `);
}

/** Regla que se aplica: la de patrón más largo (la más específica). */
export function findRule(rules: BankRule[], description: string): BankRule | null {
  let best: BankRule | null = null;
  for (const r of rules) {
    if (r.deleted_at || !matchesPattern(description, r.pattern)) continue;
    if (!best || r.pattern.length > best.pattern.length) best = r;
  }
  return best;
}

/** "TIM HORTONS #1234 MONTREAL QC" → "Tim Hortons". */
/** Palabras genéricas del banco que no sirven como nombre del gasto. */
const GENERIC = new Set([
  'misc', 'payment', 'paiement', 'pmt', 'bill', 'deposit', 'depot', 'payroll', 'paie', 'transfer', 'virement',
  'online', 'banking', 'en', 'ligne', 'direct', 'mobile', 'branch', 'electronic', 'funds', 'eft', 'from', 'to', 'de', 'a',
]);

/** Palabras de la descripción sin las genéricas del principio ("misc payment", "payroll deposit"...). */
function significantWords(description: string): string[] {
  const all = cleanDescription(description).split(' ').filter(Boolean);
  let start = 0;
  while (start < all.length - 1 && GENERIC.has(all[start])) start++;
  return all.slice(start);
}

/** Palabras de la descripción que identifican al comercio, para crear una regla. */
export function patternFor(description: string): string {
  const words = significantWords(description).filter((w) => w.length >= 2 || /^[a-z]&?[a-z]?$/.test(w));
  return words.slice(0, words.length > 2 && words[0].length <= 2 ? 3 : 2).join(' ') || cleanDescription(description);
}

export function prettyName(description: string): string {
  const words = significantWords(description);
  if (!words.length) return description.trim();
  const keep = words.slice(0, Math.min(words.length, 4));
  return keep
    .map((w) => (w.length <= 3 && /^(saq|saaq|stm|ttc|iga|rbc|bnc|cibc|mbna|bmo|td|ups|cvs|hbc|lcbo|esso|bp|ikea|uber|amzn)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

/**
 * Movimientos que no son un gasto: pagos de la tarjeta, traspasos entre
 * cuentas propias, retiradas de efectivo. Se proponen como "ignorar" para
 * no contar dos veces lo mismo.
 */
export function looksLikeTransfer(description: string): boolean {
  const s = description.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return /payment.*thank|thank you.*payment|paiement.*merci|merci.*paiement|pymt rcvd|payment received|paiement recu|credit card payment|paiement carte de credit|online banking payment|paiement bancaire en ligne|online transfer|transfer (to|from)|virement (a|de|entre|par internet)|^transfer\b|^virement\b|between accounts|entre comptes|e-?transfer|virement interac|autodeposit|depot automatique|atm|guichet|retrait au gab|cash withdrawal|abm withdrawal|mb-transfer|bill payment.*(visa|mastercard|mbna|amex)|(visa|mastercard|mbna|amex).*(payment|paiement)/.test(
    s,
  );
}

/** Pistas para comercios frecuentes: palabra clave → nombre de categoría por defecto. */
const HINTS: [RegExp, string][] = [
  [/\b(tim hortons|starbucks|second cup|cafe|coffee|caffe|presse cafe|van houtte|brulerie)\b/, 'Cafés'],
  [/\b(mcdonald|subway|a&w|harvey|burger|pizza|resto|restaurant|sushi|poutine|st hubert|boston pizza|doordash|uber eats|ubereats|skip the dishes|skipthedishes|dominos|kfc|wendy)\b/, 'Restaurantes'],
  [/\b(bar|pub|microbrasserie)\b/, 'Bares'],
  [/\b(saq|lcbo|bar|pub|brasserie|microbrasserie|beer store)\b/, 'Bebidas'],
  [/\b(iga|metro|provigo|maxi|super c|loblaws|sobeys|safeway|no frills|food basics|costco|walmart supercenter|marche|epicerie|grocery|adonis|avril|whole foods|instacart|freshco)\b/, 'Mercado'],
  [/\b(amazon|amzn|walmart|canadian tire|ikea|best buy|winners|simons|la baie|hbc|sephora|uniqlo|zara|h&m|dollarama|staples|bureau en gros|indigo|apple store|shein|temu|etsy)\b/, 'Shopping'],
  // Más concretas que «Transporte»: si la cuenta no las tiene, sigue a la de abajo.
  [/\b(taxi|uber|lyft)\b/, 'Taxis'],
  [/\b(esso|shell|petro canada|petro-canada|ultramar|irving|gas|essence|fuel)\b/, 'Gasolina'],
  [/\b(parking|stationnement|impark|indigo parc)\b/, 'Estacionamiento'],
  [/\b(peage|toll|407 etr|autoroute 30|a30 express)\b/, 'Peajes'],
  [/\b(pharmaprix|jean coutu|uniprix|familiprix|pharmacie|pharmacy|shoppers drug)\b/, 'Medicamentos'],
  [/\b(uber|lyft|taxi|stm|ttc|opus|presto|via rail|amtrak|bixi|communauto|esso|shell|petro canada|petro-canada|ultramar|irving|couche tard|parking|stationnement|saaq|gas)\b/, 'Transporte'],
  [/\b(air canada|westjet|porter|air transat|flair|swoop|united|delta|american airlines|expedia flights|airline)\b/, 'Vuelos'],
  [/\b(airbnb|hotel|marriott|hilton|hyatt|booking com|expedia|motel|auberge|hostel)\b/, 'Alojamiento'],
  [/\b(netflix|spotify|disney|crave|cineplex|cinema|apple com bill|youtube premium|prime video|steam|playstation|xbox|ticketmaster|evenko)\b/, 'Entretenimiento'],
  [/\b(laundromat|buanderie|lavoir|dry clean|nettoyeur)\b/, 'Lavandería'],
  [/\b(annual fee|frais annuels|service charge|frais de service|monthly fee|frais mensuels|interest charge|frais d'interet|interets|nsf|overdraft)\b/, 'Cargos e impuestos'],
  [/\b(foreign (transaction|exchange) fee|frais de change|fx fee|conversion fee)\b/, 'Tasa de cambio'],
  [/\b(payroll|paie|salaire|salary|depot de paie|pay deposit)\b/, 'Salario'],
];

/** Categorías que dan algunos bancos (Wealthsimple, BNC...) → nombre de categoría por defecto. */
const BANK_CATEGORIES: [RegExp, string][] = [
  [/restaurant|dining|fast food|food|restauration|repas/, 'Restaurantes'],
  [/coffee|cafe/, 'Cafés'],
  [/\bbars?\b|\bpubs?\b|nightlife/, 'Bares'],
  [/alcohol|bars?\b|alcool/, 'Bebidas'],
  [/grocer|supermarket|epicerie|alimentation|mercado/, 'Mercado'],
  [/flight|airline|vol|avion/, 'Vuelos'],
  [/hotel|lodging|accommodation|hebergement/, 'Alojamiento'],
  [/utilit|electric|hydro|internet|phone|telecom/, 'Servicios'],
  [/taxi|rideshare/, 'Taxis'],
  [/gas|fuel|essence|carburant/, 'Gasolina'],
  [/parking|stationnement/, 'Estacionamiento'],
  [/toll|peage/, 'Peajes'],
  [/pharmac|drug/, 'Medicamentos'],
  [/medical|health|hospital|sante/, 'Salud'],
  [/clothing|apparel|vetements/, 'Ropa'],
  [/\bauto\b|automotive|car (repair|maintenance)|vehicule/, 'Vehículo'],
  [/gas|fuel|parking|toll|transport|transit|taxi|rideshare|essence|stationnement|carburant/, 'Transporte'],
  [/entertainment|streaming|divertissement|loisir/, 'Entretenimiento'],
  [/travel|voyage/, 'Turismo'],
  [/shopping|retail|clothing|electronics|magasinage|vetements/, 'Shopping'],
  [/fee|interest|frais|interet|tax/, 'Cargos e impuestos'],
  [/salary|payroll|paie|salaire/, 'Salario'],
];

/** Categoría a partir de la que propone el banco en el propio extracto. */
export function bankCategoryHint(bankCategory: string | null | undefined, categories: Category[]): Category | null {
  if (!bankCategory) return null;
  const s = bankCategory.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const live = categories.filter((x) => !x.deleted_at && !x.archived);
  const same = live.find((c) => c.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === s);
  if (same) return same;
  for (const [re, name] of BANK_CATEGORIES) {
    if (!re.test(s)) continue;
    const c = live.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (c) return c;
  }
  return null;
}

export function hintCategory(description: string, categories: Category[]): Category | null {
  const s = ` ${cleanDescription(description)} `;
  for (const [re, name] of HINTS) {
    if (!re.test(s)) continue;
    const c = categories.find((x) => !x.deleted_at && !x.archived && x.name.toLowerCase() === name.toLowerCase());
    if (c) return c;
  }
  return null;
}

export type CategorySource = 'rule' | 'merchant' | 'hint' | null;

export interface Categorized {
  categoryId: string | null;
  name: string;
  source: CategorySource;
  ignore: boolean;
  rule: BankRule | null;
}

/** Categoría, nombre y acción propuestos para un movimiento. */
export function categorize(
  description: string,
  ctx: { rules: BankRule[]; merchants: Merchant[]; categories: Category[] },
  bankCategory?: string | null,
): Categorized {
  const rule = findRule(ctx.rules, description);
  const name = rule?.name || prettyName(description);
  if (rule) return { categoryId: rule.category_id, name, source: 'rule', ignore: rule.action === 'ignore', rule };
  const key = normalizeMerchant(name);
  const merchant = ctx.merchants.find((m) => !m.deleted_at && m.normalized_name === key && m.default_category_id);
  if (merchant) return { categoryId: merchant.default_category_id, name: merchant.name, source: 'merchant', ignore: false, rule: null };
  const hint = bankCategoryHint(bankCategory, ctx.categories) ?? hintCategory(description, ctx.categories);
  return { categoryId: hint?.id ?? null, name, source: hint ? 'hint' : null, ignore: false, rule: null };
}
