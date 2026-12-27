import * as Linking from 'expo-linking';
import NetInfo from '@react-native-community/netinfo';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import {
  authPasswordFrom,
  createUserKeys,
  dataKeyFrom,
  deriveMaster as deriveMasterWith,
  KDF_PARAMS,
  kekFrom,
  rewrapForKek,
  unwrapWithKek,
  unwrapWithRecovery,
  type UserKeysRecord,
} from './crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { newId, store } from './db';
import { restorePending, stashPending, unsyncedIn } from './pendingStash';
import { seedCategoriesIfEmpty as seed, upgradeCategories } from './categories';
import { refreshGroups } from './groups';
import { activeKey, groupKey, setActiveKey } from './keyring';
import { deleteAccountKey, loadAccountKey, saveAccountKey } from './keystore';
import { parseAuthLink, type LinkNotice } from './authLink';
import { linkErrorFromUrl, recoveryFromUrl, supabase } from './supabase';
import { clearLocalPhotos, deletePhoto, flushPendingUploads, localPhotos } from './photos';
import { expireTrash } from './trash';
import { syncPrefs } from './prefs';
import { generateRecurring } from './recurring';
import { fillMissingRates, syncAll, type KeyFor } from './sync';
import { notifyGroupExpenses } from './groupWatch';
import { t } from './i18n';
import { readBioLogin, saveBioLogin, forgetBioLogin } from './bioLogin';
import type { BioAfterPassword } from './bioChoice';
import { fastScrypt } from './kdf';
import { signOutDevice } from './signOutDevice';
import { openRealtime } from './realtime';
import { userError } from './userError';

/** scrypt de la contraseña, en la WebView en el móvil (ver kdf.ts). */
const deriveMaster = (email: string, password: string) => deriveMasterWith(email, password, KDF_PARAMS, fastScrypt);

/** Dónde vuelve el enlace de un correo: a esta web o, en el móvil, a la app. Tiene que estar permitida en Supabase (README). */
const emailRedirect = () => (Platform.OS === 'web' ? window.location.origin : Linking.createURL('/'));

export type SyncState = 'idle' | 'syncing' | 'error' | 'offline' | 'local';
/** Estado de la clave de cifrado de la cuenta en este dispositivo. */
export type KeyState = 'none' | 'loading' | 'locked' | 'ready';

interface SessionCtx {
  ready: boolean;
  session: Session | null;
  /** true si la app funciona sin backend (no hay Supabase configurado). */
  localOnly: boolean;
  keyState: KeyState;
  /** Código de recuperación recién creado, para mostrarlo una sola vez. */
  recoveryCode: string | null;
  dismissRecoveryCode: () => void;
  /** El usuario llegó desde el enlace de "olvidé mi contraseña". */
  passwordRecovery: boolean;
  /** Resultado del último enlace del correo, para la pantalla de entrada. */
  linkNotice: LinkNotice | null;
  dismissLinkNotice: () => void;
  syncState: SyncState;
  lastSyncAt: Date | null;
  syncError: string | null;
  /** remember: guardar el acceso para entrar con huella la próxima vez. */
  /** `bio`: qué hacer con el acceso con huella si se entra bien (por defecto, dejarlo como está). */
  signIn: (email: string, password: string, mode: 'signin' | 'signup', bio?: BioAfterPassword) => Promise<{ error?: string; info?: string }>;
  /** Entrar con la huella guardada; null si se canceló. */
  signInWithBiometrics: () => Promise<{ error?: string } | null>;
  unlock: (password: string) => Promise<string | null>;
  /** Descifrar con la huella guardada (misma cuenta); null si fue bien o se canceló. */
  unlockWithBiometrics: () => Promise<string | null>;
  /** Activa el acceso con huella comprobando antes la contraseña. */
  enableBioLogin: (password: string) => Promise<string | null>;
  requestPasswordReset: (email: string) => Promise<string | null>;
  /** Pide otro correo para confirmar una cuenta recién creada (el enlace caduca). */
  resendConfirmation: (email: string) => Promise<string | null>;
  completeRecovery: (code: string, newPassword: string) => Promise<string | null>;
  syncNow: () => Promise<void>;
  /**
   * Cierra sesión y borra los datos del dispositivo. Primero sincroniza: si quedan cambios sin subir, no cierra y
   * devuelve cuántos. Con `pending: 'keep'` cierra y los guarda cifrados para cuando la misma persona vuelva a entrar
   * (hace falta la cuenta desbloqueada); con `pending: 'discard'` cierra y se pierden.
   */
  signOut: (opts?: { pending?: 'keep' | 'discard' }) => Promise<SignOutResult>;
  setBaseCurrency: (c: string) => Promise<void>;
}

/** `canKeep`: se pueden guardar para la próxima vez (la cuenta está desbloqueada). */
export type SignOutResult = { ok: true } | { pending: number; canKeep: boolean } | { error: string };

const Ctx = createContext<SessionCtx | null>(null);

export function useSession(): SessionCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSession fuera de SessionProvider');
  return c;
}

const seedCategoriesIfEmpty = () => seed(store, newId);

const SYNC_INTERVAL_MS = 2 * 60 * 1000;
const SYNC_DEBOUNCE_MS = 3000;

function translateAuthError(m: string): string {
  if (/invalid login/i.test(m)) return t('Correo o contraseña incorrectos.');
  if (/already registered/i.test(m)) return t('Ese correo ya tiene cuenta.');
  if (/email not confirmed/i.test(m)) return t('Confirma tu correo antes de entrar.');
  // «For security purposes…»: espera mínima entre dos correos a la misma dirección
  if (/rate limit|for security purposes/i.test(m)) return t('Demasiados intentos. Espera unos minutos.');
  return userError(m);
}

async function fetchKeys(userId: string): Promise<UserKeysRecord | null> {
  const { data, error } = await supabase!.from('user_keys').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as UserKeysRecord | null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  // Estado de la clave, ligado al usuario al que pertenece.
  const [keyInfo, setKeyInfo] = useState<{ userId: string; state: KeyState; key: Uint8Array | null } | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(recoveryFromUrl);
  // con sesión no se ve: si se llega a la pantalla de entrada desde un enlace, el enlace no sirvió
  const [linkNotice, setLinkNotice] = useState<LinkNotice | null>(linkErrorFromUrl || recoveryFromUrl ? 'invalid' : null);
  const [syncState, setSyncState] = useState<SyncState>(supabase ? 'idle' : 'local');
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncing = useRef(false);
  const again = useRef(false);
  /** Sincronización en curso, para poder esperarla (p. ej. antes de cerrar sesión). */
  const syncRun = useRef<Promise<void> | null>(null);
  /** Cerrando sesión: no se empiezan más sincronizaciones. */
  const signingOut = useRef(false);
  const online = useRef(true);
  const keyFor = useRef<KeyFor>(() => null);
  /** KEK derivada durante el inicio de sesión, a la espera de la sesión. */
  const pendingKek = useRef<Uint8Array | null>(null);
  const newAccount = useRef(false);
  const userId = session?.user.id ?? null;
  const current = keyInfo && keyInfo.userId === userId ? keyInfo : null;
  const accountKey = current?.key ?? null;
  const keyState: KeyState = !userId ? 'none' : (current?.state ?? 'loading');

  const runSync = useCallback(async () => {
    if (!supabase) {
      // modo local: se crean los gastos recurrentes y se completan los tipos de cambio pendientes
      generateRecurring(store);
      if (online.current) await fillMissingRates(store).catch(() => undefined);
      return;
    }
    if (!store.settings.userId) return;
    if (!online.current) {
      setSyncState('offline');
      return;
    }
    syncing.current = true;
    setSyncState('syncing');
    try {
      do {
        again.current = false;
        const me = activeKey();
        // los grupos recién unidos descargan su historial: de esos no se avisa
        const knownGroups = store.settings.groupKeyIds ?? [];
        if (me) await refreshGroups(supabase, store, { userId: me.userId, dataKey: me.key });
        const { newExpenses } = await syncAll(supabase, store, keyFor.current);
        void notifyGroupExpenses(newExpenses, knownGroups).catch(() => undefined);
        // gastos recurrentes que ya tocan: tras descargar, para no rehacer los que otro dispositivo ya creó
        if (generateRecurring(store)) again.current = true;
        const k = keyFor.current({ group_id: null });
        if (k) await syncPrefs(supabase, store, store.settings.userId, k);
        await flushPendingUploads().catch(() => undefined);
        // lo que lleva más de 30 días en la papelera se borra para siempre, con su recibo
        await expireTrash(store, deletePhoto).catch(() => undefined);
      } while (again.current);
      setSyncState('idle');
      setSyncError(null);
      setLastSyncAt(new Date());
    } catch (e) {
      setSyncState('error');
      setSyncError(userError(e));
    } finally {
      syncing.current = false;
    }
  }, []);

  const syncNow = useCallback((): Promise<void> => {
    // mientras se cierra sesión no se empieza otra: escribiría datos tras borrarlos
    if (signingOut.current) return Promise.resolve();
    // si ya hay una en curso, se repite al terminar y se espera a las dos
    if (syncing.current) {
      again.current = true;
      return syncRun.current ?? Promise.resolve();
    }
    const run = runSync();
    syncRun.current = run;
    return run.finally(() => {
      if (syncRun.current === run) syncRun.current = null;
    });
  }, [runSync]);

  // Carga inicial de datos locales y sesión.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Los datos locales y la sesión guardada se leen a la vez.
      const [, auth] = await Promise.all([store.load(), supabase?.auth.getSession()]);
      if (!supabase || !auth) {
        seedCategoriesIfEmpty();
        upgradeCategories(store, newId);
        if (!cancelled) setReady(true);
        void syncNow();
        return;
      }
      const { data } = auth;
      if (cancelled) return;
      setSession(data.session);
      setReady(true);
    })();
    const sub = supabase?.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
    });
    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
  }, [syncNow]);

  // En el móvil, los enlaces del correo abren la app (en la web los lee Supabase al crear el cliente).
  useEffect(() => {
    if (Platform.OS === 'web' || !supabase) return;
    const auth = supabase.auth;
    const open = async (url: string | null) => {
      const link = parseAuthLink(url);
      if (!link) return;
      if (link.error) return setLinkNotice('invalid');
      // la cuenta ya quedó confirmada en el servidor: basta con entrar (la contraseña hace falta para la clave)
      if (link.type !== 'recovery') return setLinkNotice('confirmed');
      setLinkNotice('opening');
      try {
        const [{ data: current }, { data: linked, error }] = await Promise.all([auth.getSession(), auth.getUser(link.accessToken!)]);
        if (error) throw error;
        // con otra cuenta abierta no se cambia de cuenta por abrir un enlace
        if (current.session && current.session.user.id !== linked.user.id) return setLinkNotice(null);
        const { error: failed } = await auth.setSession({ access_token: link.accessToken!, refresh_token: link.refreshToken ?? '' });
        if (failed) throw failed;
        setPasswordRecovery(true);
        setLinkNotice(null);
      } catch {
        setLinkNotice('invalid');
      }
    };
    void Linking.getInitialURL().then(open);
    const sub = Linking.addEventListener('url', (e) => void open(e.url));
    return () => sub.remove();
  }, []);

  const activateKey = useCallback(async (uid: string, mk: Uint8Array) => {
    await saveAccountKey(uid, mk);
    setKeyInfo({ userId: uid, state: 'ready', key: mk });
  }, []);

  /** Descifra la clave de la cuenta con la KEK, o la crea si la cuenta es nueva. */
  const loadOrCreateKeys = useCallback(
    async (uid: string, kek: Uint8Array) => {
      const rec = await fetchKeys(uid);
      if (!rec) {
        const created = createUserKeys(uid, kek);
        const { error } = await supabase!.from('user_keys').insert(created.record);
        if (error) throw new Error(error.message);
        newAccount.current = true;
        setRecoveryCode(created.recoveryCode);
        await activateKey(uid, created.mk);
        return;
      }
      let mk: Uint8Array;
      try {
        mk = unwrapWithKek(rec, kek);
      } catch {
        throw new Error(t('La contraseña no descifra tus datos. Si la cambiaste, usa tu código de recuperación.'));
      }
      await activateKey(uid, mk);
    },
    [activateKey],
  );

  // Al tener sesión: buscar la clave de la cuenta en el dispositivo o derivarla.
  useEffect(() => {
    if (!ready || !supabase || !userId) return;
    let cancelled = false;
    (async () => {
      const stored = await loadAccountKey(userId);
      if (cancelled) return;
      if (stored) setKeyInfo({ userId, state: 'ready', key: stored });
      else if (pendingKek.current) {
        const kek = pendingKek.current;
        pendingKek.current = null;
        await loadOrCreateKeys(userId, kek);
      } else setKeyInfo({ userId, state: 'locked', key: null });
    })().catch((e) => {
      if (cancelled) return;
      setSyncError(userError(e));
      setKeyInfo({ userId, state: 'locked', key: null });
    });
    return () => {
      cancelled = true;
    };
  }, [ready, userId, loadOrCreateKeys]);

  // Con la clave lista: los datos locales pasan a la cuenta y se sincroniza.
  useEffect(() => {
    if (!supabase || !userId || !accountKey) return;
    const dataKey = dataKeyFrom(accountKey);
    // Filas personales con la clave de la cuenta; las compartidas, con la del grupo.
    keyFor.current = (row) => (row.group_id ? groupKey(row.group_id) : dataKey);
    setActiveKey(userId, dataKey);
    (async () => {
      if (store.settings.userId && store.settings.userId !== userId) {
        await store.reset();
        await clearLocalPhotos();
      }
      if (store.settings.userId !== userId || store.all('categories', true).some((c) => !c.owner_id))
        store.adoptLocalData(userId);
      if (newAccount.current) {
        newAccount.current = false;
        seedCategoriesIfEmpty();
        // una cuenta nueva empieza en su moneda principal, no en la última usada en este dispositivo
        store.setSettings({ lastCurrency: undefined });
      }
      // cambios que quedaron sin subir al cerrar sesión: vuelven como pendientes y se suben ahora
      await restorePending(store, AsyncStorage, userId, dataKey, localPhotos).catch(() => 0);
      const { data } = await supabase.from('profiles').select('base_currency, display_name').eq('id', userId).maybeSingle();
      if (data?.base_currency) store.setSettings({ baseCurrency: data.base_currency });
      if (data) store.setSettings({ displayName: data.display_name ?? null });
      await syncNow();
      // tras descargar las categorías de la cuenta, se actualiza el juego por defecto
      if (store.settings.userId === userId && store.all('categories').length && upgradeCategories(store, newId))
        await syncNow();
    })().catch((e) => setSyncError(userError(e)));
    return () => {
      keyFor.current = () => null;
      setActiveKey(null, null);
    };
  }, [userId, accountKey, syncNow]);

  // Disparadores de sincronización.
  useEffect(() => {
    if (supabase && (!userId || !accountKey)) return;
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
      if (!supabase || (!store.pendingCount() && !store.settings.prefsDirty && !store.settings.pendingUploads?.length) || syncing.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void syncNow(), SYNC_DEBOUNCE_MS);
    });
    const interval = setInterval(() => void syncNow(), SYNC_INTERVAL_MS);
    // Avisos en tiempo real de cambios hechos en otros dispositivos.
    let rtTimer: ReturnType<typeof setTimeout> | null = null;
    const poke = () => {
      if (rtTimer) clearTimeout(rtTimer);
      rtTimer = setTimeout(() => void syncNow(), 800);
    };
    const channel = supabase && userId ? openRealtime(supabase, userId, poke) : null;
    return () => {
      if (rtTimer) clearTimeout(rtTimer);
      if (channel) void supabase?.removeChannel(channel);
      netSub();
      appSub.remove();
      unsub();
      if (timer) clearTimeout(timer);
      clearInterval(interval);
    };
  }, [userId, accountKey, syncNow]);

  const signInMaster = useCallback(async (email: string, master: Uint8Array, mode: 'signin' | 'signup') => {
    if (!supabase) return {};
    pendingKek.current = kekFrom(master);
    const creds = { email: email.trim(), password: authPasswordFrom(master) };
    const { data, error } =
      mode === 'signin' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp({ ...creds, options: { emailRedirectTo: emailRedirect() } });
    if (error) {
      pendingKek.current = null;
      return { error: translateAuthError(error.message), rejected: /invalid login credentials/i.test(error.message) };
    }
    if (mode === 'signup' && !data.session)
      return { info: t('Te enviamos un correo para confirmar la cuenta. Después, inicia sesión.') };
    return {};
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, mode: 'signin' | 'signup', bio: BioAfterPassword = 'keep') => {
      if (!supabase) return {};
      const master = await deriveMaster(email, password);
      const { rejected: _r, ...r } = await signInMaster(email, master, mode);
      if (!r.error && bio === 'save') await saveBioLogin(email, master).catch(() => undefined);
      if (!r.error && bio === 'forget') await forgetBioLogin();
      return r;
    },
    [signInMaster],
  );

  const signInWithBiometrics = useCallback(async () => {
    const saved = await readBioLogin();
    if (saved === 'cancel') return null;
    if (saved === 'invalid')
      return { error: t('El acceso con huella ya no sirve en este dispositivo. Entra con tu contraseña para volver a activarlo.') };
    if (saved === 'error') return { error: t('No se pudo usar la huella. Inténtalo otra vez o entra con tu contraseña.') };
    const r = await signInMaster(saved.email, saved.master, 'signin');
    if (r.rejected) {
      // la contraseña cambió desde que se guardó
      await forgetBioLogin();
      return { error: t('Tu contraseña cambió. Entra con la nueva para volver a activar la huella.') };
    }
    return r.error ? { error: r.error } : {};
  }, [signInMaster]);

  const unlock = useCallback(
    async (password: string) => {
      if (!supabase || !session?.user.email) return t('No hay sesión.');
      try {
        const master = await deriveMaster(session.user.email, password);
        await loadOrCreateKeys(session.user.id, kekFrom(master));
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    },
    [session, loadOrCreateKeys],
  );

  const unlockWithBiometrics = useCallback(async () => {
    if (!supabase || !session?.user.email) return t('No hay sesión.');
    const saved = await readBioLogin();
    if (saved === 'cancel') return null;
    if (saved === 'error') return t('No se pudo usar la huella. Inténtalo otra vez o entra con tu contraseña.');
    if (saved === 'invalid' || saved.email.toLowerCase() !== session.user.email.toLowerCase())
      return t('El acceso con huella ya no sirve en este dispositivo. Entra con tu contraseña para volver a activarlo.');
    try {
      await loadOrCreateKeys(session.user.id, kekFrom(saved.master));
      return null;
    } catch {
      await forgetBioLogin();
      return t('Tu contraseña cambió. Entra con la nueva para volver a activar la huella.');
    }
  }, [session, loadOrCreateKeys]);

  const enableBioLogin = useCallback(
    async (password: string) => {
      if (!supabase || !session?.user.email) return t('No hay sesión.');
      try {
        const master = await deriveMaster(session.user.email, password);
        const rec = await fetchKeys(session.user.id);
        if (!rec) return t('No hay sesión.');
        try {
          unwrapWithKek(rec, kekFrom(master));
        } catch {
          return t('La contraseña no es correcta.');
        }
        await saveBioLogin(session.user.email, master);
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    },
    [session],
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) return null;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: emailRedirect() });
    return error ? translateAuthError(error.message) : null;
  }, []);

  const resendConfirmation = useCallback(async (email: string) => {
    if (!supabase) return null;
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: emailRedirect() } });
    return error ? translateAuthError(error.message) : null;
  }, []);

  /** Nueva contraseña con el código de recuperación (tras el enlace del correo). */
  const completeRecovery = useCallback(
    async (code: string, newPassword: string) => {
      if (!supabase || !session?.user.email) return t('Abre de nuevo el enlace del correo.');
      try {
        const uid = session.user.id;
        const rec = await fetchKeys(uid);
        const master = await deriveMaster(session.user.email, newPassword);
        if (!rec) {
          // la cuenta nunca llegó a entrar: no hay datos que conservar, basta la contraseña nueva
          const { error } = await supabase.auth.updateUser({ password: authPasswordFrom(master) });
          if (error) return translateAuthError(error.message);
          await loadOrCreateKeys(uid, kekFrom(master));
          setPasswordRecovery(false);
          return null;
        }
        if (!code.trim()) return t('Escribe tu código de recuperación.');
        let mk: Uint8Array;
        try {
          mk = unwrapWithRecovery(rec, code);
        } catch {
          return t('El código de recuperación no es correcto.');
        }
        const { error: kErr } = await supabase
          .from('user_keys')
          .update({ wrapped_master_key: rewrapForKek(uid, mk, kekFrom(master)), updated_at: new Date().toISOString() })
          .eq('user_id', uid);
        if (kErr) return kErr.message;
        // Si no se puede cambiar la contraseña, la clave vuelve a la de la contraseña de antes: si no, ninguna de las
        // dos descifraría los datos hasta usar otra vez el código de recuperación.
        const restore = () =>
          supabase!.from('user_keys').update({ wrapped_master_key: rec.wrapped_master_key, updated_at: new Date().toISOString() }).eq('user_id', uid);
        let error: { message: string } | null;
        try {
          ({ error } = await supabase.auth.updateUser({ password: authPasswordFrom(master) }));
        } catch (e) {
          error = { message: e instanceof Error ? e.message : String(e) };
        }
        if (error) {
          await restore();
          return translateAuthError(error.message);
        }
        await activateKey(uid, mk);
        setPasswordRecovery(false);
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    },
    [session, activateKey, loadOrCreateKeys],
  );

  const signOut = useCallback(
    async ({ pending: mode }: { pending?: 'keep' | 'discard' } = {}): Promise<SignOutResult> => {
      if (!supabase) return { ok: true };
      if (!mode) {
        // antes de borrar el dispositivo se sube lo pendiente; si no se puede, no se cierra sin avisar
        await syncNow().catch(() => undefined);
        const pending = unsyncedIn(store);
        if (pending) return { pending, canKeep: !!activeKey() };
      }
      signingOut.current = true;
      try {
        // una sincronización en curso escribiría filas después de borrarlas
        await syncRun.current?.catch(() => undefined);
        if (mode === 'keep') {
          const me = activeKey();
          if (!me) return { error: t('Desbloquea la cuenta para guardar los cambios pendientes.') };
          try {
            await stashPending(store, AsyncStorage, me.userId, me.key, localPhotos);
          } catch (e) {
            return { error: t('No se pudieron guardar los cambios pendientes: {e}', { e: String(e) }) };
          }
        }
        // solo en este dispositivo: sin conexión también se puede cerrar sesión
        const { error } = await signOutDevice(supabase.auth);
        if (error) return { error: t('No se pudo cerrar sesión: {e}', { e: translateAuthError(error) }) };
        if (userId) await deleteAccountKey(userId);
        setKeyInfo(null);
        await store.reset();
        // las copias descifradas de fotos y recibos no se quedan en el dispositivo
        await clearLocalPhotos();
        return { ok: true };
      } finally {
        signingOut.current = false;
      }
    },
    [syncNow, userId],
  );

  const setBaseCurrency = useCallback(
    async (c: string) => {
      store.setSettings({ baseCurrency: c });
      if (supabase && userId)
        await supabase.from('profiles').update({ base_currency: c, updated_at: new Date().toISOString() }).eq('id', userId);
    },
    [userId],
  );

  return (
    <Ctx.Provider
      value={{
        ready,
        session,
        localOnly: !supabase,
        keyState,
        recoveryCode,
        dismissRecoveryCode: () => setRecoveryCode(null),
        passwordRecovery,
        linkNotice,
        dismissLinkNotice: () => setLinkNotice(null),
        syncState,
        lastSyncAt,
        syncError,
        signIn,
        signInWithBiometrics,
        unlock,
        unlockWithBiometrics,
        enableBioLogin,
        requestPasswordReset,
        resendConfirmation,
        completeRecovery,
        syncNow,
        signOut,
        setBaseCurrency,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
