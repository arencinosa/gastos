import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { fetchWithTimeout } from './fetchTimeout';

// Proyecto de Supabase por defecto. La clave "publishable" es pública por diseño
// (la seguridad la dan las políticas RLS); se puede sobrescribir con .env.
// EXPO_PUBLIC_SUPABASE_URL=off desactiva el backend (modo local).
const DEFAULT_URL = 'https://zdyvzfdsyybpsflzovch.supabase.co';
const DEFAULT_KEY = 'sb_publishable_JZ55cBTg7ZTCbsF0CKgmLA_jO7wfwii';

const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const url = envUrl === 'off' ? undefined : envUrl || DEFAULT_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_KEY;

// Enlaces del correo (web): Supabase los lee y borra de la URL al crear el
// cliente y avisa de la recuperación con un evento que puede llegar antes de
// que la app escuche. Por eso se miran aquí, antes de crear el cliente.
const hashParams = new URLSearchParams(
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '',
);
/** La app se abrió desde el enlace de «Olvidé mi contraseña». */
export const recoveryFromUrl = hashParams.get('type') === 'recovery' && hashParams.has('access_token');
/** Error que trae el enlace del correo (p. ej. caducado), en texto de Supabase. */
export const linkErrorFromUrl = hashParams.get('error_description') || hashParams.get('error') || null;

/** null cuando la app se usa sin backend (modo local). */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        // sin límite, una red que no responde deja la sincronización colgada para siempre
        global: { fetch: fetchWithTimeout(45_000) },
        auth: {
          storage: AsyncStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: Platform.OS === 'web',
        },
      })
    : null;

export const hasBackend = supabase != null;
