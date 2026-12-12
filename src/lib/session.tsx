import NetInfo from '@react-native-community/netinfo';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { newId, store } from './db';
import { DEFAULT_CATEGORIES } from './defaults';
import { supabase } from './supabase';
import { fillMissingRates, syncAll } from './sync';

export type SyncState = 'idle' | 'syncing' | 'error' | 'offline' | 'local';

interface SessionCtx {
  ready: boolean;
  session: Session | null;
  /** true si la app funciona sin backend (no hay Supabase configurado). */
  localOnly: boolean;
  syncState: SyncState;
  lastSyncAt: Date | null;
  syncError: string | null;
  syncNow: () => Promise<void>;
  signOut: () => Promise<void>;
  setBaseCurrency: (c: string) => Promise<void>;
}

const Ctx = createContext<SessionCtx | null>(null);

export function useSession(): SessionCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSession fuera de SessionProvider');
  return c;
}

function seedCategoriesIfEmpty() {
  if (store.all('categories', true).length) return;
  for (const c of DEFAULT_CATEGORIES) store.insert('categories', { id: newId(), archived: false, ...c });
}

const SYNC_INTERVAL_MS = 5 * 60 * 1000;
const SYNC_DEBOUNCE_MS = 3000;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [syncState, setSyncState] = useState<SyncState>(supabase ? 'idle' : 'local');
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncing = useRef(false);
  const again = useRef(false);
  const online = useRef(true);
  const userId = session?.user.id ?? null;

  const syncNow = useCallback(async () => {
    if (!supabase) {
      // modo local: solo se completan los tipos de cambio pendientes
      if (online.current) await fillMissingRates(store).catch(() => undefined);
      return;
    }
    if (!store.settings.userId) return;
    if (syncing.current) {
      again.current = true;
      return;
    }
    if (!online.current) {
      setSyncState('offline');
      return;
    }
    syncing.current = true;
    setSyncState('syncing');
    try {
      do {
        again.current = false;
        await syncAll(supabase, store);
      } while (again.current);
      setSyncState('idle');
      setSyncError(null);
      setLastSyncAt(new Date());
    } catch (e) {
      setSyncState('error');
      setSyncError(e instanceof Error ? e.message : String(e));
    } finally {
      syncing.current = false;
    }
  }, []);

  // Carga inicial de datos locales y sesión.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await store.load();
      if (!supabase) {
        seedCategoriesIfEmpty();
        if (!cancelled) setReady(true);
        void syncNow();
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      setSession(data.session);
      setReady(true);
    })();
    const sub = supabase?.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
  }, [syncNow]);

  // Cambio de usuario: los datos locales pasan a la cuenta y se sincroniza.
  useEffect(() => {
    if (!ready || !supabase || !userId) return;
    (async () => {
      if (store.settings.userId && store.settings.userId !== userId) await store.reset();
      if (store.settings.userId !== userId || store.all('categories', true).some((c) => !c.owner_id))
        store.adoptLocalData(userId);
      const { data } = await supabase.from('profiles').select('base_currency').eq('id', userId).maybeSingle();
      if (data?.base_currency) store.setSettings({ baseCurrency: data.base_currency });
      await syncNow();
    })().catch((e) => setSyncError(String(e)));
  }, [ready, userId, syncNow]);

  // Disparadores de sincronización.
  useEffect(() => {
    if (supabase && !userId) return;
    const netSub = NetInfo.addEventListener((s) => {
      const was = online.current;
      online.current = s.isConnected !== false && s.isInternetReachable !== false;
      if (!online.current) {
        if (supabase) setSyncState('offline');
      } else if (!was) void syncNow();
    });
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncNow();
    });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = store.subscribe(() => {
      if (!supabase || !store.pendingCount() || syncing.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void syncNow(), SYNC_DEBOUNCE_MS);
    });
    const interval = setInterval(() => void syncNow(), SYNC_INTERVAL_MS);
    return () => {
      netSub();
      appSub.remove();
      unsub();
      if (timer) clearTimeout(timer);
      clearInterval(interval);
    };
  }, [userId, syncNow]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await syncNow().catch(() => undefined);
    await supabase.auth.signOut();
    await store.reset();
  }, [syncNow]);

  const setBaseCurrency = useCallback(
    async (c: string) => {
      store.setSettings({ baseCurrency: c });
      if (supabase && userId) await supabase.from('profiles').update({ base_currency: c, updated_at: new Date().toISOString() }).eq('id', userId);
    },
    [userId],
  );

  return (
    <Ctx.Provider
      value={{
        ready,
        session,
        localOnly: !supabase,
        syncState,
        lastSyncAt,
        syncError,
        syncNow,
        signOut,
        setBaseCurrency,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
