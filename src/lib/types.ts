/** Campos comunes a todas las tablas sincronizables. */
export interface SyncRow {
  id: string;
  owner_id: string | null; // null mientras se usa la app sin cuenta
  group_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Category extends SyncRow {
  name: string;
  icon: string | null;
  color: string | null;
  sort_order: number;
  archived: boolean;
}

export interface Merchant extends SyncRow {
  name: string;
  normalized_name: string;
  default_category_id: string | null;
}

export interface TripEvent extends SyncRow {
  name: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  base_currency: string | null;
  note: string | null;
}

export type ExpenseSource = 'manual' | 'receipt' | 'email' | 'bank' | 'import';

export interface Expense extends SyncRow {
  paid_by: string | null;
  event_id: string | null;
  category_id: string | null;
  merchant_id: string | null;
  amount: number;
  currency: string;
  base_currency: string;
  fx_rate: number | null;
  amount_base: number | null;
  spent_at: string; // ISO con zona
  country_code: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  note: string | null;
  source: ExpenseSource;
}

export interface Tables {
  categories: Category;
  merchants: Merchant;
  events: TripEvent;
  expenses: Expense;
}

export type TableName = keyof Tables;

/** Orden de subida: respeta las claves foráneas. */
export const TABLES: TableName[] = ['categories', 'merchants', 'events', 'expenses'];
