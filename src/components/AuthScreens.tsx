import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { useSession } from '../lib/session';
import { Button, Card, Field, Muted, colors } from './ui';
import { t } from '../lib/i18n';
import { linkErrorFromUrl, recoveryFromUrl } from '../lib/supabase';

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 20, alignItems: 'center' }}
    >
      <View style={{ width: '100%', maxWidth: 440 }}>
        <Text style={{ fontSize: 30, fontWeight: '800', color: colors.text, marginBottom: 4 }}>{title}</Text>
        {subtitle ? <Muted style={{ marginBottom: 20 }}>{subtitle}</Muted> : null}
        <Card>{children}</Card>
      </View>
    </KeyboardAvoidingView>
  );
}

function Message({ msg }: { msg: { text: string; error: boolean } | null }) {
  if (!msg) return null;
  return <Text style={{ color: msg.error ? colors.danger : colors.ok, marginBottom: 12 }}>{msg.text}</Text>;
}

const PRIVACY = () =>
  t('Tus gastos se cifran en tu dispositivo antes de subirse. Nadie más puede leerlos, ni siquiera quien administra el servidor.');

export function LoginScreen() {
  const { signIn, requestPasswordReset } = useSession();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(() =>
    // si se llega aquí desde un enlace del correo, el enlace no sirvió
    linkErrorFromUrl || recoveryFromUrl
      ? {
          text: [t('El enlace del correo no es válido o caducó. Pide uno nuevo.'), linkErrorFromUrl ? `(${linkErrorFromUrl})` : '']
            .join(' ')
            .trim(),
          error: true,
        }
      : null,
  );
  // un aviso solo vale para el intento que lo produjo
  const switchMode = (m: typeof mode) => {
    setMsg(null);
    setMode(m);
  };
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    if (msg?.error) setMsg(null);
  };

  const submit = async () => {
    setMsg(null);
    if (mode === 'forgot') {
      setBusy(true);
      const err = await requestPasswordReset(email);
      setBusy(false);
      setMsg(err ? { text: err, error: true } : { text: t('Te enviamos un enlace para crear una contraseña nueva.'), error: false });
      return;
    }
    if (mode === 'signup' && password !== password2) return setMsg({ text: t('Las contraseñas no coinciden.'), error: true });
    setBusy(true);
    const r = await signIn(email, password, mode);
    setBusy(false);
    if (r.error) setMsg({ text: r.error, error: true });
    else if (r.info) setMsg({ text: r.info, error: false });
  };

  const minLen = mode === 'signup' ? 10 : 1;
  return (
    <Shell title="Gastos" subtitle={PRIVACY()}>
      <Field
        label={t('Correo')}
        value={email}
        onChangeText={edit(setEmail)}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      {mode !== 'forgot' ? (
        <Field
          label={t('Contraseña')}
          value={password}
          onChangeText={edit(setPassword)}
          secureTextEntry
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          onSubmitEditing={mode === 'signin' ? submit : undefined}
        />
      ) : null}
      {mode === 'signup' ? (
        <>
          <Field label={t('Repite la contraseña')} value={password2} onChangeText={edit(setPassword2)} secureTextEntry />
          <Muted style={{ marginBottom: 12 }}>{t('Al menos 10 caracteres. Tu contraseña es la llave de tus datos: si la olvidas, solo podrás recuperarlos con el código de recuperación que verás a continuación.')}</Muted>
        </>
      ) : null}
      {mode === 'forgot' ? (
        <Muted style={{ marginBottom: 12 }}>{t('Te enviaremos un enlace. Para conservar tus datos necesitarás tu código de recuperación.')}</Muted>
      ) : null}
      <Message msg={msg} />
      {busy && mode !== 'forgot' ? <Muted style={{ marginBottom: 8 }}>{t('Protegiendo tu clave…')}</Muted> : null}
      <Button
        title={mode === 'signin' ? t('Entrar') : mode === 'signup' ? t('Crear cuenta') : t('Enviar enlace')}
        onPress={submit}
        disabled={busy || !email || (mode !== 'forgot' && password.length < minLen)}
      />
      <View style={{ height: 8 }} />
      <Button
        kind="secondary"
        title={mode === 'signin' ? t('¿No tienes cuenta? Crear una') : mode === 'forgot' ? t('Volver') : t('Ya tengo cuenta')}
        onPress={() => {
          switchMode(mode === 'signin' ? 'signup' : 'signin');
        }}
      />
      {mode === 'signin' ? (
        <>
          <View style={{ height: 8 }} />
          <Button kind="secondary" title={t('Olvidé mi contraseña')} onPress={() => switchMode('forgot')} />
        </>
      ) : null}
    </Shell>
  );
}

/** Hay sesión pero este dispositivo no tiene la clave: se pide la contraseña. */
export function UnlockScreen() {
  const { unlock, signOut, session, keyState, syncError } = useSession();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (keyState === 'loading')
    return (
      <Shell title="Gastos">
        <Muted>{t('Preparando tus datos cifrados…')}</Muted>
      </Shell>
    );
  const go = async () => {
    setBusy(true);
    setError(await unlock(password));
    setBusy(false);
  };
  return (
    <Shell title={t('Desbloquear')} subtitle={t('Escribe tu contraseña para descifrar tus datos en este dispositivo ({email}).', { email: session?.user.email ?? '' })}>
      <Field label={t('Contraseña')} value={password} onChangeText={setPassword} secureTextEntry onSubmitEditing={go} />
      <Message msg={error || syncError ? { text: (error ?? syncError)!, error: true } : null} />
      <Button title={busy ? t('Descifrando…') : t('Desbloquear')} onPress={go} disabled={busy || !password} />
      <View style={{ height: 8 }} />
      <Button kind="secondary" title={t('Cerrar sesión')} onPress={() => void signOut()} />
    </Shell>
  );
}

export function RecoveryCodeScreen() {
  const { recoveryCode, dismissRecoveryCode } = useSession();
  const [confirmed, setConfirmed] = useState('');
  const ok = confirmed.trim().toUpperCase() === recoveryCode?.slice(-4);
  return (
    <Shell
      title={t('Tu código de recuperación')}
      subtitle={t('Guárdalo en un lugar seguro (gestor de contraseñas o papel). Es la única forma de recuperar tus datos si olvidas la contraseña: nosotros no podemos hacerlo.')}
    >
      <Text
        selectable
        style={{
          fontSize: 20,
          fontWeight: '700',
          letterSpacing: 1,
          color: colors.text,
          textAlign: 'center',
          marginBottom: 16,
          fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
        }}
      >
        {recoveryCode}
      </Text>
      <Field
        label={t('Para confirmar, escribe los 4 últimos caracteres')}
        value={confirmed}
        onChangeText={setConfirmed}
        autoCapitalize="characters"
      />
      <Button title={t('Lo he guardado')} onPress={dismissRecoveryCode} disabled={!ok} />
    </Shell>
  );
}

export function ResetPasswordScreen() {
  const { completeRecovery } = useSession();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    if (password !== password2) return setError(t('Las contraseñas no coinciden.'));
    setBusy(true);
    setError(await completeRecovery(code, password));
    setBusy(false);
  };
  return (
    <Shell title={t('Contraseña nueva')} subtitle={t('Con tu código de recuperación, tus datos cifrados pasan a abrirse con la nueva contraseña.')}>
      <Field label={t('Código de recuperación')} value={code} onChangeText={setCode} autoCapitalize="characters" placeholder={t('XXXX-XXXX-…')} />
      <Muted style={{ marginTop: -6, marginBottom: 12 }}>{t('Si nunca llegaste a entrar en la cuenta, déjalo vacío.')}</Muted>
      <Field label={t('Contraseña nueva')} value={password} onChangeText={setPassword} secureTextEntry />
      <Field label={t('Repite la contraseña')} value={password2} onChangeText={setPassword2} secureTextEntry />
      <Message msg={error ? { text: error, error: true } : null} />
      <Button title={busy ? t('Guardando…') : t('Guardar')} onPress={go} disabled={busy || password.length < 10} />
    </Shell>
  );
}
