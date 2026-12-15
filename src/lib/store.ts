import type { LangPref } from './i18n';
import type { ListField } from './listFields';
import type { ListSort } from './listSort';
import type { TotalBudget } from './budget';
import type { ThemePref } from './theme';
import { mergeRow } from './merge';
import { TABLES, type GroupInfo, type SyncRow, type TableName, type Tables } from './types';

/** Almacenamiento clave-valor (AsyncStorage en la app, memoria en tests). */
export interface KV {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface Settings {
  baseCurrency: string;
  lastCurrency: string;
  autoLocation: boolean;
  /** Menú de navegación con nombres (true) o solo con íconos; propio de cada dispositivo. */
  navLabels?: boolean;
  /** Cursor de descarga por tabla (synced_at del servidor). */
  cursors: Partial<Record<TableName, string>>;
  /** Usuario al que pertenecen los datos locales. */
  userId: string | null;
  /** Caché de tipos de cambio: "YYYY-MM-DD:USD:CAD" -> tasa. */
  fxCache: Record<string, number>;
  /** Versión del juego de categorías por defecto aplicada. */
  categoriesVersion?: number;
  /** Datos visibles en la lista de gastos, en orden. */
  listFields?: ListField[];
  /** Versión de listFields (ver LIST_FIELDS_VERSION). */
  listFieldsVersion?: number;
  /** Cómo se ordena y agrupa la lista de gastos. */
  listSort?: ListSort;
  /** Análisis de la página de gastos plegado; propio de cada dispositivo. */
  analysisHidden?: boolean;
  /** Última modificación de las preferencias sincronizadas, y si falta subirla. */
  prefsUpdatedAt?: string;
  prefsDirty?: boolean;
  /** Grupos del usuario, descifrados (fase 2). */
  groups?: GroupInfo[];
  /** Grupos cuya clave ya tenía el dispositivo en la última sincronización. */
  groupKeyIds?: string[];
  /** Nombre con el que te ven los demás miembros de tus grupos. */
  displayName?: string | null;
  /** Idioma de la interfaz: el del dispositivo o uno elegido. */
  language?: LangPref;
  /** Pedir huella, rostro o código del dispositivo al abrir la app; propio de cada dispositivo. */
  appLock?: boolean;
  /** Segundos fuera de la app tras los que se vuelve a pedir (ver LOCK_DELAYS). */
  appLockDelay?: number;
  /** Tema: el del sistema (por defecto), claro u oscuro; propio de cada dispositivo. */
  theme?: ThemePref;
  /** Avisar cuando otro miembro añade un gasto en un grupo (por defecto sí). */
  groupAlerts?: boolean;
  /** Fase 3: avisar al acercarse o pasar los límites (por defecto sí). */
  budgetAlerts?: boolean;
  /** Umbrales de los avisos de límites, en % (por defecto 80 y 100); se sincroniza. */
  budgetAlertLevels?: number[];
  /** Presupuesto total de todos los gastos, mensual y anual, en la moneda principal; se sincroniza. */
  totalBudget?: TotalBudget;
  /** Avisos de límites ya mostrados (clave -> fecha), para no repetirlos. */
  budgetAlertsShown?: Record<string, string>;
  /**
   * Usuario cuyos avisos ya mostrados se bajaron del servidor. Hasta entonces
   * no se avisa, para no repetir tras iniciar sesión los que ya se vieron.
   */
  alertsReadyFor?: string | null;
  /** Informe mensual automático al empezar cada mes (por defecto sí); propio de cada dispositivo. */
  monthlyReport?: boolean;
  /** Enviar también el informe mensual al correo de la cuenta (por defecto sí, con cuenta). */
  monthlyReportEmail?: boolean;
  /** Último mes cuyo informe ya se envió por correo desde este dispositivo (o desde otro). */
  monthlyReportEmailed?: string;
  /** Último mes (YYYY-MM) cuyo informe ya se ofreció; se une entre dispositivos. */
  monthlyReportShown?: string;
  /** Fotos y recibos guardados sin conexión, pendientes de subir. */
  pendingUploads?: { id: string; groupId: string | null }[];
}

const DEFAULT_SETTINGS: Settings = {
  baseCurrency: 'CAD',
  lastCurrency: 'CAD',
  autoLocation: true,
  cursors: {},
  userId: null,
  fxCache: {},
};

type TableState<K extends TableName> = Map<string, Tables[K]>;

const PREFIX = 'gastos:v1:';

/**
 * Base de datos local: toda la app lee y escribe aquí, con o sin conexión.
 * Las filas modificadas quedan marcadas como pendientes ("dirty") hasta
 * que la sincronización las sube a Supabase.
 */
export class LocalStore {
  private tables = Object.fromEntries(TABLES.map((t) => [t, new Map()])) as { [K in TableName]: TableState<K> };
  private dirty = Object.fromEntries(TABLES.map((t) => [t, new Set<string>()])) as Record<TableName, Set<string>>;
  settings: Settings = { ...DEFAULT_SETTINGS };
  private listeners = new Set<() => void>();
  private version = 0;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private changedTables = new Set<TableName | 'settings'>();
  loaded = false;

  constructor(private kv: KV, private now: () => Date = () => new Date()) {}

  async load(): Promise<void> {
    for (const t of TABLES) {
      const raw = await this.kv.getItem(PREFIX + t);
      if (raw) {
        const parsed = JSON.parse(raw) as { rows: SyncRow[]; dirty: string[] };
        this.tables[t] = new Map(parsed.rows.map((r) => [r.id, r])) as never;
        this.dirty[t] = new Set(parsed.dirty);
      }
    }
    const s = await this.kv.getItem(PREFIX + 'settings');
    if (s) this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(s) };
    this.loaded = true;
    this.emit();
  }

  // --- suscripción (para useSyncExternalStore) -----------------------------
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = (): number => this.version;

  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }

  private schedulePersist(t: TableName | 'settings') {
    this.changedTables.add(t);
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => void this.flush(), 300);
  }

  /** Escribe en disco los cambios pendientes. */
  async flush(): Promise<void> {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    const changed = [...this.changedTables];
    this.changedTables.clear();
    for (const t of changed) {
      if (t === 'settings') await this.kv.setItem(PREFIX + 'settings', JSON.stringify(this.settings));
      else
        await this.kv.setItem(
          PREFIX + t,
          JSON.stringify({ rows: [...this.tables[t].values()], dirty: [...this.dirty[t]] }),
        );
    }
  }

  // --- lectura ---------------------------------------------------------------
  all<K extends TableName>(t: K, includeDeleted = false): Tables[K][] {
    const rows = [...this.tables[t].values()] as Tables[K][];
    return includeDeleted ? rows : rows.filter((r) => !r.deleted_at);
  }

  get<K extends TableName>(t: K, id: string | null | undefined): Tables[K] | undefined {
    return id ? (this.tables[t].get(id) as Tables[K] | undefined) : undefined;
  }

  map<K extends TableName>(t: K): Map<string, Tables[K]> {
    return this.tables[t] as Map<string, Tables[K]>;
  }

  // --- escritura local ---------------------------------------------------------
  insert<K extends TableName>(t: K, row: Omit<Tables[K], keyof SyncRow> & Partial<SyncRow> & { id: string }): Tables[K] {
    const ts = this.now().toISOString();
    const full = {
      owner_id: this.settings.userId,
      group_id: null,
      created_at: ts,
      updated_at: ts,
      deleted_at: null,
      ...row,
    } as unknown as Tables[K];
    if (!full.owner_id) full.owner_id = this.settings.userId;
    this.tables[t].set(full.id, full as never);
    this.dirty[t].add(full.id);
    this.schedulePersist(t);
    this.emit();
    return full;
  }

  update<K extends TableName>(t: K, id: string, patch: Partial<Tables[K]>): Tables[K] | undefined {
    const cur = this.tables[t].get(id);
    if (!cur) return undefined;
    const next = { ...cur, ...patch, id, updated_at: this.now().toISOString() } as Tables[K];
    this.tables[t].set(id, next as never);
    this.dirty[t].add(id);
    this.schedulePersist(t);
    this.emit();
    return next;
  }

  /** Borrado lógico: se sincroniza como una edición más. */
  remove(t: TableName, id: string): void {
    this.update(t, id, { deleted_at: this.now().toISOString() } as never);
  }

  setSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    this.schedulePersist('settings');
    this.emit();
  }

  // --- sincronización ---------------------------------------------------------
  pending<K extends TableName>(t: K): Tables[K][] {
    return [...this.dirty[t]].map((id) => this.tables[t].get(id)).filter(Boolean) as Tables[K][];
  }

  pendingCount(): number {
    return TABLES.reduce((n, t) => n + this.dirty[t].size, 0);
  }

  /** Marca como subidas las filas, salvo que se hayan vuelto a editar entretanto. */
  markPushed(t: TableName, rows: SyncRow[]): void {
    for (const r of rows) {
      const cur = this.tables[t].get(r.id);
      if (cur && cur.updated_at === r.updated_at) this.dirty[t].delete(r.id);
    }
    this.schedulePersist(t);
    this.emit();
  }

  applyRemote<K extends TableName>(t: K, rows: Tables[K][]): void {
    if (!rows.length) return;
    for (const remote of rows) {
      const local = this.tables[t].get(remote.id) as Tables[K] | undefined;
      const { row, dirty } = mergeRow(local, this.dirty[t].has(remote.id), remote);
      this.tables[t].set(remote.id, row as never);
      if (dirty) this.dirty[t].add(remote.id);
      else this.dirty[t].delete(remote.id);
    }
    this.schedulePersist(t);
    this.emit();
  }

  /**
   * Al iniciar sesión, los datos creados sin cuenta pasan a ser del usuario.
   * Las categorías y comercios con el mismo nombre que uno ya existente en la
   * cuenta se funden con él para no duplicarlos.
   */
  adoptLocalData(userId: string): void {
    const remap = (t: 'categories' | 'merchants', keyOf: (r: never) => string) => {
      const owned = new Map<string, string>();
      for (const r of this.all(t)) if (r.owner_id === userId) owned.set(keyOf(r as never), r.id);
      const ids = new Map<string, string>();
      for (const r of this.all(t)) {
        if (r.owner_id) continue;
        const existing = owned.get(keyOf(r as never));
        if (existing) {
          ids.set(r.id, existing);
          this.tables[t].delete(r.id);
          this.dirty[t].delete(r.id);
        }
      }
      return ids;
    };
    const catIds = remap('categories', (r: { name: string }) => r.name.trim().toLowerCase());
    const merIds = remap('merchants', (r: { normalized_name: string }) => r.normalized_name);
    for (const t of TABLES) {
      for (const r of [...this.tables[t].values()]) {
        if (r.owner_id && r.owner_id !== userId) continue;
        const patch: Record<string, unknown> = {};
        if (!r.owner_id) patch.owner_id = userId;
        const anyRow = r as unknown as Record<string, string | null>;
        if (t === 'expenses' && anyRow.category_id && catIds.has(anyRow.category_id))
          patch.category_id = catIds.get(anyRow.category_id);
        if (t === 'expenses' && anyRow.merchant_id && merIds.has(anyRow.merchant_id))
          patch.merchant_id = merIds.get(anyRow.merchant_id);
        if (t === 'expenses' && !anyRow.paid_by) patch.paid_by = userId;
        if (t === 'merchants' && anyRow.default_category_id && catIds.has(anyRow.default_category_id))
          patch.default_category_id = catIds.get(anyRow.default_category_id);
        if ((t === 'bank_rules' || t === 'expense_templates') && anyRow.category_id && catIds.has(anyRow.category_id))
          patch.category_id = catIds.get(anyRow.category_id);
        if (t === 'recurring') {
          const tpl = (r as unknown as { template: Record<string, string | null> }).template;
          const fixed = { ...tpl };
          if (!tpl.paid_by) fixed.paid_by = userId;
          if (tpl.category_id && catIds.has(tpl.category_id)) fixed.category_id = catIds.get(tpl.category_id)!;
          if (tpl.merchant_id && merIds.has(tpl.merchant_id)) fixed.merchant_id = merIds.get(tpl.merchant_id)!;
          if (Object.keys(fixed).some((k) => fixed[k] !== tpl[k])) patch.template = fixed;
        }
        if (Object.keys(patch).length) {
          this.tables[t].set(r.id, { ...r, ...patch } as never);
          this.dirty[t].add(r.id);
        }
      }
      this.schedulePersist(t);
    }
    this.setSettings({ userId });
  }

  /**
   * Quita del dispositivo, sin sincronizar, las filas de grupos a los que el
   * usuario ya no pertenece.
   */
  purgeGroups(keep: Set<string>): number {
    let n = 0;
    for (const t of TABLES) {
      let changed = false;
      for (const r of [...this.tables[t].values()]) {
        if (r.group_id && !keep.has(r.group_id)) {
          this.tables[t].delete(r.id);
          this.dirty[t].delete(r.id);
          changed = true;
          n++;
        }
      }
      if (changed) this.schedulePersist(t);
    }
    if (n) this.emit();
    return n;
  }

  group(id: string | null | undefined): GroupInfo | undefined {
    return id ? this.settings.groups?.find((g) => g.id === id) : undefined;
  }

  /** Borra todos los datos locales (al cerrar sesión). */
  async reset(): Promise<void> {
    for (const t of TABLES) {
      this.tables[t] = new Map() as never;
      this.dirty[t] = new Set();
      await this.kv.removeItem(PREFIX + t);
    }
    this.settings = { ...DEFAULT_SETTINGS, baseCurrency: this.settings.baseCurrency };
    await this.kv.setItem(PREFIX + 'settings', JSON.stringify(this.settings));
    this.emit();
  }
}
