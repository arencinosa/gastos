import type { SupabaseClient } from '@supabase/supabase-js';
import { openJson, sealJson } from './crypto';
import type { LangPref } from './i18n';
import type { ListField } from './listFields';
import type { ListSort } from './listSort';
import type { LocalStore } from './store';
import { t } from './i18n';
import { mergeSent, pruneSent, type TotalBudget } from './budget';
import { localDay } from './dates';
import { laterMonth } from './monthlyReport';

/** Preferencias que se sincronizan entre dispositivos (cifradas). */
export interface SyncedPrefs {
  listFields?: ListField[];
  listFieldsVersion?: number;
  listSort?: ListSort;
  language?: LangPref;
  /** Umbrales de los avisos de límites, en %. */
  budgetAlertLevels?: number[];
  /** Presupuesto total de todos los gastos (mensual y anual). */
  totalBudget?: TotalBudget;
  /** Avisos de límites ya mostrados (clave -> fecha), unidos entre dispositivos. */
  alertsShown?: Record<string, string>;
  /** Último mes cuyo informe mensual ya se ofreció: gana el más reciente. */
  reportShown?: string;
}

export function setSyncedPrefs(store: LocalStore, patch: SyncedPrefs, now = new Date()): void {
  store.setSettings({ ...patch, prefsUpdatedAt: now.toISOString(), prefsDirty: true });
}

/**
 * Sube o baja las preferencias: gana la última modificación. Los avisos de
 * límites ya mostrados (y el último informe mensual ofrecido) van en el mismo
 * bloque cifrado, pero se unen (no gana uno u otro), para que un aviso visto
 * en un dispositivo, o antes de cerrar sesión, no se repita.
 */
export async function syncPrefs(sb: SupabaseClient, store: LocalStore, userId: string, key: Uint8Array, now = new Date()): Promise<void> {
  const { data, error } = await sb.from('profiles').select('prefs, prefs_updated_at').eq('id', userId).maybeSingle();
  if (error) throw new Error(t('Error al leer preferencias: {e}', { e: error.message }));
  const remoteAt = (data?.prefs_updated_at as string | null) ?? null;
  const localAt = store.settings.prefsUpdatedAt ?? null;
  const aad = `prefs:${userId}`;
  let remote: SyncedPrefs | null = null;
  let unreadable = false;
  if (data?.prefs)
    try {
      remote = openJson<SyncedPrefs>(key, data.prefs as string, aad);
    } catch {
      // preferencias ilegibles: se conservan las locales y no se pisan
      unreadable = true;
    }
  const today = localDay(now);
  const remoteShown = remote?.alertsShown ?? {};
  const shown = mergeSent(store.settings.budgetAlertsShown ?? {}, remoteShown, today);
  const reportShown = laterMonth(store.settings.monthlyReportShown, remote?.reportShown);

  const localWins = !!(store.settings.prefsDirty && localAt && (!remoteAt || Date.parse(localAt) >= Date.parse(remoteAt)));
  const remoteWins = !localWins && !!remote && !!remoteAt && (!localAt || Date.parse(remoteAt) > Date.parse(localAt));
  if (remoteWins) {
    const { alertsShown: _ignored, reportShown: _ignored2, ...rest } = remote!;
    store.setSettings({ ...rest, prefsUpdatedAt: remoteAt!, prefsDirty: false });
  }
  const shownChanged = !sameKeys(shown, pruneSent(remoteShown, today)) || (reportShown ?? null) !== (remote?.reportShown ?? null);
  if (localWins || (shownChanged && !unreadable)) {
    const { listFields, listFieldsVersion, listSort, language, budgetAlertLevels, totalBudget } = store.settings;
    const prefs: SyncedPrefs = { listFields, listFieldsVersion, listSort, language, budgetAlertLevels, totalBudget, alertsShown: shown, reportShown };
    const at = localWins ? localAt : (store.settings.prefsUpdatedAt ?? remoteAt);
    const { error: upErr } = await sb
      .from('profiles')
      .update({ prefs: sealJson(key, prefs, aad), prefs_updated_at: at })
      .eq('id', userId);
    if (upErr) throw new Error(t('Error al guardar preferencias: {e}', { e: upErr.message }));
    if (localWins) store.setSettings({ prefsDirty: false });
  }
  // se une con lo actual: mientras se subía pudo mostrarse otro aviso
  store.setSettings({
    budgetAlertsShown: mergeSent(store.settings.budgetAlertsShown ?? {}, shown, today),
    monthlyReportShown: laterMonth(store.settings.monthlyReportShown, reportShown),
    alertsReadyFor: userId,
  });
}

function sameKeys(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] === a[k]);
}
