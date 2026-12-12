import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

// Proyecto de Supabase por defecto. La clave "publishable" es pública por diseño
// (la seguridad la dan las políticas RLS); se puede sobrescribir con .env.
// EXPO_PUBLIC_SUPABASE_URL=off desactiva el backend (modo local).
const DEFAULT_URL = 'https://zdyvzfdsyybpsflzovch.supabase.co';
const DEFAULT_KEY = 'sb_publishable_JZ55cBTg7ZTCbsF0CKgmLA_jO7wfwii';

const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const url = envUrl === 'off' ? undefined : envUrl || DEFAULT_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_KEY;

/** null cuando la app se usa sin backend (modo local). */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: AsyncStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: Platform.OS === 'web',
        },
      })
    : null;

export const hasBackend = supabase != null;
