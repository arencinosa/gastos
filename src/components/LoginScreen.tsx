import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { Button, Card, Field, Muted, colors } from './ui';

export function LoginScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);

  const submit = async () => {
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    const creds = { email: email.trim(), password };
    const { data, error } =
      mode === 'signin' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    setBusy(false);
    if (error) setMsg({ text: traducir(error.message), error: true });
    else if (mode === 'signup' && !data.session)
      setMsg({ text: 'Te enviamos un correo para confirmar la cuenta. Después, inicia sesión.', error: false });
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 20, alignItems: 'center' }}
    >
      <View style={{ width: '100%', maxWidth: 420 }}>
        <Text style={{ fontSize: 30, fontWeight: '800', color: colors.text, marginBottom: 4 }}>Gastos</Text>
        <Muted style={{ marginBottom: 20 }}>Tus gastos del día a día y de tus viajes, en el móvil y en la web.</Muted>
        <Card>
          <Field
            label="Correo"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
          />
          <Field
            label="Contraseña"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            onSubmitEditing={submit}
          />
          {msg ? (
            <Text style={{ color: msg.error ? colors.danger : colors.ok, marginBottom: 12 }}>{msg.text}</Text>
          ) : null}
          <Button
            title={mode === 'signin' ? 'Entrar' : 'Crear cuenta'}
            onPress={submit}
            disabled={busy || !email || password.length < 6}
          />
          <View style={{ height: 8 }} />
          <Button
            kind="secondary"
            title={mode === 'signin' ? '¿No tienes cuenta? Crear una' : 'Ya tengo cuenta'}
            onPress={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
          />
        </Card>
      </View>
    </KeyboardAvoidingView>
  );
}

function traducir(m: string): string {
  if (/invalid login/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/already registered/i.test(m)) return 'Ese correo ya tiene cuenta.';
  if (/email not confirmed/i.test(m)) return 'Confirma tu correo antes de entrar.';
  if (/password/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres.';
  return m;
}
