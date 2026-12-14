import type { SupabaseClient } from '@supabase/supabase-js';
import { openJson, sealJson } from './crypto';
import type { LangPref } from './i18n';
import type { ListField } from './listFields';
import type { LocalStore } from './store';
import { t } from './i18n';

/** Preferencias que se sincronizan entre dispositivos (cifradas). */
export interface SyncedPrefs {
  listFields?: ListField[];
  language?: LangPref;
  /** Clave de API de Anthropic para leer recibos: viaja cifrada con la clave de la cuenta. */
  anthropicKey?: string | null;
  receiptModel?: string | null;
  receiptEngine?: 'device' | 'claude' | null;
}

export function setSyncedPrefs(store: LocalStore, patch: SyncedPrefs, now = new Date()): void {
  store.setSettings({ ...patch, prefsUpdatedAt: now.toISOString(), prefsDirty: true });
}

/** Sube o baja las preferencias: gana la última modificación. */
export async function syncPrefs(sb: SupabaseClient, store: LocalStore, userId: string, key: Uint8Array): Promise<void> {
  const { data, error } = await sb.from('profiles').select('prefs, prefs_updated_at').eq('id', userId).maybeSingle();
  if (error) throw new Error(t('Error al leer preferencias: {e}', { e: error.message }));
  const remoteAt = (data?.prefs_updated_at as string | null) ?? null;
  const localAt = store.settings.prefsUpdatedAt ?? null;
  const aad = `prefs:${userId}`;
  if (store.settings.prefsDirty && localAt && (!remoteAt || Date.parse(localAt) >= Date.parse(remoteAt))) {
    const { listFields, language, anthropicKey, receiptModel, receiptEngine } = store.settings;
    const prefs: SyncedPrefs = { listFields, language, anthropicKey, receiptModel, receiptEngine };
    const { error: upErr } = await sb
      .from('profiles')
      .update({ prefs: sealJson(key, prefs, aad), prefs_updated_at: localAt })
      .eq('id', userId);
    if (upErr) throw new Error(t('Error al guardar preferencias: {e}', { e: upErr.message }));
    store.setSettings({ prefsDirty: false });
  } else if (data?.prefs && remoteAt && (!localAt || Date.parse(remoteAt) > Date.parse(localAt))) {
    try {
      const prefs = openJson<SyncedPrefs>(key, data.prefs as string, aad);
      store.setSettings({ ...prefs, prefsUpdatedAt: remoteAt, prefsDirty: false });
    } catch {
      // preferencias ilegibles: se conservan las locales
    }
  }
}
