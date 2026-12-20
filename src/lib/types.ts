/** Campos comunes a todas las tablas sincronizables. */
export interface SyncRow {
  id: string;
  owner_id: string | null; // null mientras se usa la app sin cuenta
  group_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type CategoryKind = 'expense' | 'income';

export interface Category extends SyncRow {
  name: string;
  /** Ingresos (salario, regalos...) no cuentan como gasto en los balances. */
  kind?: CategoryKind;
  icon: string | null;
  color: string | null;
  sort_order: number;
  archived: boolean;
  /** Presupuesto mensual en la moneda principal; viaja cifrado dentro de la categoría. */
  budget?: number | null;
  /** Presupuesto anual en la moneda principal; viaja cifrado dentro de la categoría. */
  budget_year?: number | null;
  /**
   * Nombre en otros idiomas, si el usuario lo escribió. En español se usa `name`;
   * sin traducción, se usa el diccionario (categorías por defecto) o `name` tal cual.
   */
  names?: CategoryNames | null;
}

export type CategoryNames = Partial<Record<'en' | 'fr', string>>;

export interface Merchant extends SyncRow {
  name: string;
  normalized_name: string;
  default_category_id: string | null;
  /**
   * Lo aprendido de los recibos de este comercio: sus direcciones normalizadas
   * («addr:8425 rue notre dame h1l 3l1»), para reconocerlo por ellas aunque el
   * nombre no se lea. Viaja cifrado, sin migración.
   */
  receipt_aliases?: string[] | null;
}

/** Un lugar: país, región o ciudad. */
export interface Place {
  kind: 'country' | 'region' | 'city';
  name: string;
  city: string | null;
  region: string | null;
  country: string | null;
  country_code: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Solo en los lugares de un evento: días (YYYY-MM-DD) en que se está allí. Sin fechas, todo el evento. */
  from?: string | null;
  to?: string | null;
}

export interface TripEvent extends SyncRow {
  name: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  /** Moneda principal del viaje: se propone al añadir gastos y se usa para el total. */
  base_currency: string | null;
  note: string | null;
  icon?: string | null;
  /** Tipo de evento (negocio, turismo, fiesta…): sirve para reconocerlo y filtrar la lista. */
  kind?: EventKind | null;
  /** Foto cifrada en Supabase Storage. */
  photo_id?: string | null;
  /** Cómo encaja la foto en la tarjeta de la lista (por defecto, rellenar). */
  photo_fit?: PhotoFit | null;
  places?: Place[];
  /** Fase 3: límite de gasto del evento, en su moneda. */
  budget?: EventBudget | null;
  /** Sus gastos no cuentan en los totales globales (inicio, análisis, balances sin evento elegido). */
  exclude_from_global?: boolean | null;
  /** Además, sus gastos no aparecen en la lista de Gastos (siguen en el evento). */
  hide_from_list?: boolean | null;
}

/** Tipos de evento. El orden es el de los selectores. */
export const EVENT_KINDS = ['business', 'tourism', 'vacation', 'party', 'workshop', 'conference', 'family', 'sport'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Encaje de la foto: rellenar recortando, ajustar entera o estirar. */
export const PHOTO_FITS = ['cover', 'contain', 'stretch'] as const;
export type PhotoFit = (typeof PHOTO_FITS)[number];

/** Límite de un evento. Se reparte por igual entre sus días salvo los ajustados a mano. */
export interface EventBudget {
  total: number;
  /** Límites diarios puestos a mano: YYYY-MM-DD -> importe. */
  days?: Record<string, number>;
}

/** Cómo se reparte un gasto compartido. */
export type SplitMode = 'equal' | 'percent' | 'exact';

export interface Split {
  mode: SplitMode;
  /** equal: participantes (value 1); percent: porcentaje; exact: importe en la moneda del gasto. */
  shares: { user_id: string; value: number }[];
}

export interface GroupMember {
  user_id: string;
  display_name: string;
  role: 'owner' | 'member';
}

/** Grupo descifrado (se guarda en el dispositivo para verlo sin conexión). */
export interface GroupInfo {
  id: string;
  name: string;
  base_currency: string;
  created_by: string;
  members: GroupMember[];
}

export type ExpenseSource = 'manual' | 'receipt' | 'email' | 'bank' | 'import';

export interface Expense extends SyncRow {
  /** Nombre del gasto: lo principal al mostrarlo. */
  name?: string | null;
  paid_by: string | null;
  event_id: string | null;
  category_id: string | null;
  merchant_id: string | null;
  amount: number;
  currency: string;
  base_currency: string;
  fx_rate: number | null;
  amount_base: number | null;
  /** Importe en la moneda del evento asignado, si tiene una distinta. */
  event_currency?: string | null;
  event_fx_rate?: number | null;
  amount_event?: number | null;
  spent_at: string; // ISO con zona
  country_code: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Calle y número, y código postal, leídos del recibo (para un mapa de gastos). */
  address?: string | null;
  postal_code?: string | null;
  note: string | null;
  /** Etiquetas libres, sin # (p. ej. "deducible"), para filtrar y exportar. */
  tags?: string[] | null;
  source: ExpenseSource;
  /** Fase 2: reparto entre los miembros del grupo (group_id). Sin reparto, todo es de quien pagó. */
  split?: Split | null;
  /** Si existe, no es un gasto sino un pago de paid_by a este miembro para saldar deudas. */
  transfer_to?: string | null;
  /** Importe en la moneda del grupo, si es distinta. */
  group_currency?: string | null;
  group_fx_rate?: number | null;
  amount_group?: number | null;
  /** Copia de la categoría y del comercio: los demás miembros no ven tus categorías. */
  category_snapshot?: { name: string; names?: CategoryNames | null; icon: string | null; color: string | null } | null;
  merchant_name?: string | null;
  /** Repartir el importe a partes iguales en N días seguidos desde spent_at (p. ej. alojamiento). */
  spread_days?: number | null;
  /** No contar en el promedio diario (p. ej. vuelos o reservas grandes). */
  exclude_from_average?: boolean | null;
  /** Fase 4: recibo (foto o PDF) cifrado en Supabase Storage, con la clave del gasto. */
  receipt_id?: string | null;
  receipt_mime?: string | null;
  /** Fase 5: movimiento bancario al que corresponde ("cuenta:referencia"), para no importarlo dos veces. */
  bank_ref?: string | null;
  /**
   * Movimiento que el banco aún tiene pendiente (autorizado pero sin
   * contabilizar): el importe puede cambiar o anularse. Se confirma solo al
   * importar el extracto con el cargo definitivo.
   */
  pending?: boolean | null;
  /**
   * Borrado definitivo desde la papelera (o al caducar): el gasto sigue
   * borrado (deleted_at) pero ya no aparece en la papelera ni tiene recibo.
   */
  purged_at?: string | null;
  /** Gasto recurrente del que sale (alquiler, suscripciones...). */
  recurring_id?: string | null;
  /**
   * Solo en un reembolso (importe negativo): el gasto que devuelve. Entonces no
   * cuenta en su propia fecha, sino que se descuenta del original (ver refunds.ts).
   */
  refund_of?: string | null;
}

/** Banco o emisor de la tarjeta (fase 5). */
export type BankInstitution = 'rbc' | 'bnc' | 'mbna' | 'cibc' | 'desjardins' | 'scotiabank' | 'wealthsimple' | 'rbc_us' | 'other';

/** Cuenta bancaria o tarjeta de la que se importan extractos (fase 5). */
export interface BankAccount extends SyncRow {
  name: string;
  institution: BankInstitution;
  kind: 'bank' | 'credit';
  currency: string;
  /** Últimos dígitos, solo para reconocerla. */
  last4?: string | null;
  /** Movimientos descartados (pagos de tarjeta, traspasos...), para no volver a proponerlos. */
  ignored_refs?: string[];
  last_import_at?: string | null;
  /** Fecha del movimiento más reciente importado. */
  last_txn_date?: string | null;
}

/**
 * Regla de categorización (fase 5): si la descripción del banco contiene el
 * patrón, el movimiento recibe esa categoría y nombre, o se ignora.
 */
export interface BankRule extends SyncRow {
  /** Palabras normalizadas que debe contener la descripción, p. ej. "tim hortons". */
  pattern: string;
  action: 'categorize' | 'ignore';
  category_id: string | null;
  /** Nombre del gasto y del comercio (si no, se deriva de la descripción). */
  name?: string | null;
  /** Aprendida de una corrección (true) o creada a mano. */
  learned: boolean;
  hits: number;
}

/**
 * Plantilla de un gasto que se repite (café, metro, alquiler...): al usarla,
 * rellena el formulario de un gasto nuevo con estos datos. Es personal.
 */
export interface ExpenseTemplate extends SyncRow {
  /** Nombre del gasto que crea; también identifica la plantilla. */
  name: string;
  /** Importe con signo (negativo = reembolso); null si cambia cada vez. */
  amount: number | null;
  currency: string | null;
  category_id: string | null;
  merchant_name: string | null;
  note: string | null;
  /** Grupo con el que se comparte, quién paga y el reparto (group_id queda null: la plantilla es tuya). */
  share_group_id?: string | null;
  paid_by?: string | null;
  split?: Split | null;
  spread_days?: number | null;
  exclude_from_average?: boolean | null;
  /** Veces usada y última vez: las más usadas salen primero. */
  uses: number;
  last_used_at: string | null;
}

/** Aporte (o retirada, si es negativo) a un objetivo de ahorro, en su moneda. */
export interface SavingsContribution {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  note?: string | null;
}

/** Objetivo de ahorro con su meta y lo aportado hasta ahora. */
export interface SavingsGoal extends SyncRow {
  name: string;
  icon?: string | null;
  /** Importe a reunir, en currency. */
  target: number;
  currency: string;
  /** Fecha para la que se quiere reunirlo (opcional). */
  deadline?: string | null;
  contributions: SavingsContribution[];
  /** Archivado: conseguido o abandonado, ya no se muestra entre los activos. */
  archived?: boolean;
}

/** Cada cuánto se repite un gasto recurrente. */
export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly';

/** Datos que se copian en cada repetición de un gasto recurrente. */
export type RecurringTemplate = Pick<
  Expense,
  | 'name'
  | 'paid_by'
  | 'category_id'
  | 'merchant_id'
  | 'amount'
  | 'currency'
  | 'country_code'
  | 'country'
  | 'region'
  | 'city'
  | 'latitude'
  | 'longitude'
  | 'note'
  | 'split'
  | 'exclude_from_average'
  | 'category_snapshot'
  | 'merchant_name'
> & {
  /** Grupo en el que se comparte cada repetición (va cifrado: la regla en sí es personal). */
  group_id: string | null;
};

/**
 * Gasto recurrente: alquiler, suscripciones, cuotas... Cada periodo se crea
 * un gasto normal a partir de la plantilla. Es personal, como las reglas.
 */
export interface RecurringExpense extends SyncRow {
  frequency: RecurringFrequency;
  /** Cada cuántas semanas, meses o años (1 = cada semana/mes/año). */
  interval: number;
  /** Primera repetición (YYYY-MM-DD); las siguientes caen el mismo día de la semana o del mes. */
  start_date: string;
  /** Última fecha en la que puede caer una repetición (incluida). */
  end_date: string | null;
  /** Hora local (HH:MM) de los gastos creados. */
  time: string;
  /** Fecha de la última repetición ya creada. */
  last_date: string | null;
  paused: boolean;
  template: RecurringTemplate;
}

export interface Tables {
  categories: Category;
  merchants: Merchant;
  events: TripEvent;
  expenses: Expense;
  bank_accounts: BankAccount;
  bank_rules: BankRule;
  savings_goals: SavingsGoal;
  recurring: RecurringExpense;
  expense_templates: ExpenseTemplate;
}

export type TableName = keyof Tables;

/** Orden de subida: respeta las claves foráneas. */
export const TABLES: TableName[] = ['categories', 'merchants', 'events', 'expenses', 'bank_accounts', 'bank_rules', 'savings_goals', 'recurring', 'expense_templates'];

/**
 * Tablas añadidas después del esquema inicial: si el servidor aún no tiene la
 * migración, se sincroniza el resto y estas esperan en el dispositivo.
 */
export const OPTIONAL_TABLES: TableName[] = ['bank_accounts', 'bank_rules', 'savings_goals', 'recurring', 'expense_templates'];
