import type { LangPref } from './i18n';
import type { ListField } from './listFields';
import type { ListSort } from './listSort';
import type { TotalBudget } from './budget';
import type { ThemePref } from './theme';
import { mergeRow } from './merge';
import { KvRows, PREFIX, type KV, type RowPersistence, type TableChange } from './rowStore';
import { TABLES, type GroupInfo, type SyncRow, type TableName, type Tables } from './types';

export type { KV } from './rowStore';

export interface Settings {
  baseCurrency: string;
  /**
   * Moneda del último gasto guardado, para proponerla en el siguiente. Se
   * olvida al cambiar la moneda principal y en una cuenta nueva, para que
   * un gasto nuevo salga en la moneda principal.
   */
  lastCurrency?: string;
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
  autoLocation: true,
  cursors: {},
  userId: null,
  fxCache: {},
};

type TableState<K extends TableName> = Map<string, Tables[K]>;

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
  /** Filas cambiadas por tabla desde el último guardado. */
  private changed = new Map<TableName, Set<string>>();
  private settingsChanged = false;
  /** Guardado en curso: los guardados van de uno en uno y en orden. */
  private writing: Promise<void> = Promise.resolve();
  private rows: RowPersistence;
  loaded = false;

  /** `rows` es dónde se guardan las filas (SQLite en el móvil); por defecto, `kv` con una clave por tabla. */
  constructor(private kv: KV, private now: () => Date = () => new Date(), rows?: RowPersistence) {
    this.rows = rows ?? new KvRows(kv);
  }

  async load(): Promise<void> {
    const [tables, s] = await Promise.all([this.rows.load(), this.kv.getItem(PREFIX + 'settings')]);
    for (const t of TABLES) {
      const d = tables[t];
      if (d) {
        this.tables[t] = new Map(d.rows.map((r) => [r.id, r])) as never;
        this.dirty[t] = new Set(d.dirty);
      }
    }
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

  /** Vuelve a pintar todo sin cambiar datos (p. ej. al llegar nombres de lugares traducidos). */
  refresh(): void {
    this.emit();
  }

  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }

  /** Apunta para el próximo guardado las filas `ids` de `t` (o los ajustes). */
  private schedulePersist(t: TableName | 'settings', ids: Iterable<string> = []) {
    if (t === 'settings') this.settingsChanged = true;
    else {
      const set = this.changed.get(t) ?? new Set<string>();
      for (const id of ids) set.add(id);
      this.changed.set(t, set);
    }
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => void this.flush(), 300);
  }

  /** Escribe en disco los cambios pendientes (solo las filas que cambiaron). */
  flush(): Promise<void> {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    const changes: TableChange[] = [...this.changed].map(([t, ids]) => {
      const put: TableChange['put'] = [];
      const del: string[] = [];
      for (const id of ids) {
        const row = this.tables[t].get(id);
        if (row) put.push({ row, dirty: this.dirty[t].has(id) });
        else del.push(id);
      }
      return { table: t, put, del, whole: () => ({ rows: [...this.tables[t].values()], dirty: [...this.dirty[t]] }) };
    });
    this.changed.clear();
    const settings = this.settingsChanged ? JSON.stringify(this.settings) : null;
    this.settingsChanged = false;
    this.writing = this.writing
      .catch(() => undefined)
      .then(async () => {
        try {
          if (changes.length) await this.rows.save(changes);
          if (settings) await this.kv.setItem(PREFIX + 'settings', settings);
        } catch (e) {
          // Se vuelve a intentar en el próximo guardado.
          for (const c of changes) this.schedulePersist(c.table, [...c.put.map((p) => p.row.id), ...c.del]);
          if (settings) this.schedulePersist('settings');
          throw e;
        }
      });
    return this.writing;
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
    this.schedulePersist(t, [full.id]);
    this.emit();
    return full;
  }

  update<K extends TableName>(t: K, id: string, patch: Partial<Tables[K]>): Tables[K] | undefined {
    const cur = this.tables[t].get(id);
    if (!cur) return undefined;
    const next = { ...cur, ...patch, id, updated_at: this.now().toISOString() } as Tables[K];
    this.tables[t].set(id, next as never);
    this.dirty[t].add(id);
    this.schedulePersist(t, [id]);
    this.emit();
    return next;
  }

  /** Borrado lógico: se sincroniza como una edición más. */
  remove(t: TableName, id: string): void {
    this.update(t, id, { deleted_at: this.now().toISOString() } as never);
  }

  setSettings(patch: Partial<Settings>): void {
    const next = { ...this.settings, ...patch };
    // con otra moneda principal, la última usada ya no sirve de propuesta
    if (patch.baseCurrency && patch.baseCurrency !== this.settings.baseCurrency && !('lastCurrency' in patch))
      delete next.lastCurrency;
    this.settings = next;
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
    this.schedulePersist(t, rows.map((r) => r.id));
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
    this.schedulePersist(t, rows.map((r) => r.id));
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
          this.schedulePersist(t, [r.id]);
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
          this.schedulePersist(t, [r.id]);
        }
      }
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
      for (const r of [...this.tables[t].values()]) {
        if (r.group_id && !keep.has(r.group_id)) {
          this.tables[t].delete(r.id);
          this.dirty[t].delete(r.id);
          this.schedulePersist(t, [r.id]);
          n++;
        }
      }
    }
    if (n) this.emit();
    return n;
  }

  group(id: string | null | undefined): GroupInfo | undefined {
    return id ? this.settings.groups?.find((g) => g.id === id) : undefined;
  }

  /**
   * Vuelve a poner como pendientes de subir unas filas guardadas al cerrar sesión sin conexión (ver pendingStash).
   * Si el dispositivo ya tiene una versión más reciente de alguna, se queda esa.
   */
  restorePending<K extends TableName>(t: K, rows: Tables[K][]): number {
    const ids: string[] = [];
    for (const r of rows) {
      const cur = this.tables[t].get(r.id);
      if (cur && cur.updated_at > r.updated_at) continue;
      this.tables[t].set(r.id, r as never);
      this.dirty[t].add(r.id);
      ids.push(r.id);
    }
    if (ids.length) {
      this.schedulePersist(t, ids);
      this.emit();
    }
    return ids.length;
  }

  /** Borra todos los datos locales (al cerrar sesión). */
  async reset(): Promise<void> {
    for (const t of TABLES) {
      this.tables[t] = new Map() as never;
      this.dirty[t] = new Set();
    }
    // se conservan las preferencias del dispositivo: la pantalla de inicio de sesión sigue en el idioma elegido
    const { baseCurrency, language, theme, navLabels, autoLocation } = this.settings;
    this.settings = { ...DEFAULT_SETTINGS, baseCurrency, language, theme, navLabels, autoLocation };
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    this.changed.clear();
    this.settingsChanged = false;
    const settings = JSON.stringify(this.settings);
    this.writing = this.writing
      .catch(() => undefined)
      .then(async () => {
        await this.rows.clear();
        await this.kv.setItem(PREFIX + 'settings', settings);
      });
    this.emit();
    await this.writing;
  }
}
