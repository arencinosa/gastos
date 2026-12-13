import type { KV } from '../store';
import type { Category, Expense, Merchant, TripEvent } from '../types';

export class MemoryKV implements KV {
  data = new Map<string, string>();
  async getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  async setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  async removeItem(k: string) {
    this.data.delete(k);
  }
}

const meta = { owner_id: 'u1', group_id: null, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null };

export const cat = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  ...meta, id, name, icon: null, color: null, sort_order: 0, archived: false, ...extra,
});
export const mer = (id: string, name: string, normalized_name: string): Merchant => ({
  ...meta, id, name, normalized_name, default_category_id: null,
});
export const ev = (id: string, name: string, start_date: string, end_date: string): TripEvent => ({
  ...meta, id, name, start_date, end_date, base_currency: null, note: null,
});
export const exp = (id: string, extra: Partial<Expense> = {}): Expense => ({
  ...meta, id, paid_by: 'u1', event_id: null, category_id: null, merchant_id: null,
  amount: 10, currency: 'CAD', base_currency: 'CAD', fx_rate: 1, amount_base: 10,
  spent_at: '2026-03-10T15:00:00.000Z', country_code: 'CA', country: 'Canadá', region: null,
  city: 'Montreal', latitude: null, longitude: null, note: null, source: 'manual', ...extra,
});
