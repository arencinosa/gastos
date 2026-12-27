import { SignOutButton } from './SignOutButton';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, Switch, View } from 'react-native';
import { Text } from './Text';
import { useSession } from '../lib/session';
import { Button, Card, Chip, Field, Muted, Row, colors } from './ui';
import { Icon } from './Icon';
import { LANGUAGES, lang, t } from '../lib/i18n';
import { store } from '../lib/db';
import { bioLoginAvailable, bioLoginEmail } from '../lib/bioLogin';
import { bioAfterPassword } from '../lib/bioChoice';
import { biometricName, biometricSupport, type BiometricKind } from '../lib/biometric';
import { warmKdf } from '../lib/kdf';
import { fs } from '../lib/theme';

/** Qué ofrece el dispositivo para entrar con huella: si se puede, cómo se llama y con qué correo hay acceso guardado. */
function useBioLogin() {
  const [state, setState] = useState<{ available: boolean; kind: BiometricKind; email: string | null } | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void (async () => {
      const [available, support, email] = await Promise.all([bioLoginAvailable(), biometricSupport(), bioLoginEmail()]);
      setState({ available, kind: support.kind, email: available ? email : null });
    })();
  }, [version]);
  return { bio: state, refreshBio: () => setVersion((v) => v + 1) };
}

/**
 * Idioma de las pantallas de antes de entrar. Se guarda solo en este
 * dispositivo (sin marcar las preferencias para subir): al entrar, manda el
 * idioma de la cuenta (Ajustes), si la cuenta tiene uno.
 */
function LanguagePicker() {
  const current = lang();
  return (
    <Row style={{ marginTop: 16, justifyContent: 'center', flexWrap: 'wrap' }}>
      <View accessibilityLabel={t('Idioma')}>
        <Icon name="globe" size={16} color={colors.muted} />
      </View>
      {LANGUAGES.filter((l) => l.key !== 'auto').map((l) => (
        <Chip key={l.key} label={l.label} selected={current === l.key} onPress={() => store.setSettings({ language: l.key })} />
      ))}
    </Row>
  );
}

function Shell({
  title,
  subtitle,
  languages,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Muestra el selector de idioma debajo (pantallas sin sesión). */
  languages?: boolean;
  children: ReactNode;
}) {
  // se prepara ya el cálculo de la clave para que al pulsar Entrar sea inmediato
  useEffect(() => warmKdf(), []);
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 20, alignItems: 'center' }}
    >
      <View style={{ width: '100%', maxWidth: 440 }}>
        <Row style={{ gap: 12, marginBottom: 8 }}>
          <Image source={require('../../assets/icon.png')} style={{ width: 48, height: 48, borderRadius: 11 }} accessibilityLabel="Gastos" />
          <Text style={{ flex: 1, fontSize: fs.title, fontWeight: '800', color: colors.text }}>{title}</Text>
        </Row>
        {subtitle ? <Muted style={{ marginBottom: 20 }}>{subtitle}</Muted> : null}
        <Card>{children}</Card>
        {languages ? <LanguagePicker /> : null}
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
  const { signIn, signInWithBiometrics, requestPasswordReset, resendConfirmation, linkNotice, dismissLinkNotice } = useSession();
  const { bio, refreshBio } = useBioLogin();
  const [remember, setRemember] = useState(false);
  // con acceso con huella guardado, se muestra solo el botón; el formulario, si se pide
  const [usePassword, setUsePassword] = useState(false);
  // la huella falló aquí: al entrar con la contraseña se vuelve a guardar
  const [bioBroken, setBioBroken] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot' | 'resend'>('signin');
  // solo piden el correo, para enviar un enlace
  const emailOnly = mode === 'forgot' || mode === 'resend';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  // al abrir un enlace del correo se vuelve a «Entrar», con lo que ya estuviera escrito
  const [seenNotice, setSeenNotice] = useState(linkNotice);
  if (linkNotice !== seenNotice) {
    setSeenNotice(linkNotice);
    if (linkNotice) {
      setMsg(null);
      setMode('signin');
    }
  }
  const shown =
    linkNotice === 'invalid'
      ? { text: t('Este enlace ya se usó o caducó. Prueba a entrar: puede que tu cuenta ya esté confirmada. Si no, pide otro enlace.'), error: true }
      : linkNotice === 'confirmed'
        ? { text: t('Cuenta confirmada. Entra con tu correo y tu contraseña.'), error: false }
        : linkNotice === 'opening'
          ? { text: t('Abriendo el enlace…'), error: false }
          : msg;
  const clearMsg = () => {
    setMsg(null);
    dismissLinkNotice();
  };
  // un aviso solo vale para el intento que lo produjo
  const switchMode = (m: typeof mode) => {
    clearMsg();
    setMode(m);
  };
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    if (shown?.error) clearMsg();
  };

  const submit = async () => {
    clearMsg();
    if (mode === 'forgot') {
      setBusy(true);
      const err = await requestPasswordReset(email);
      setBusy(false);
      setMsg(err ? { text: err, error: true } : { text: t('Te enviamos un enlace para crear una contraseña nueva.'), error: false });
      return;
    }
    if (mode === 'resend') {
      setBusy(true);
      const err = await resendConfirmation(email);
      setBusy(false);
      // el servidor no dice si la cuenta existe o ya estaba confirmada
      setMsg(
        err
          ? { text: err, error: true }
          : { text: t('Si la cuenta está sin confirmar, te llegará un enlace nuevo. Ábrelo pronto y después inicia sesión.'), error: false },
      );
      return;
    }
    if (mode === 'signup' && password !== password2) return setMsg({ text: t('Las contraseñas no coinciden.'), error: true });
    setBusy(true);
    const bioAction =
      mode === 'signin'
        ? bioAfterPassword({ available: !!bio?.available, savedEmail: bio?.email ?? null, email, remember, broken: bioBroken })
        : 'keep';
    const r = await signIn(email, password, mode, bioAction);
    setBusy(false);
    if (r.error) setMsg({ text: r.error, error: true });
    else if (r.info) setMsg({ text: r.info, error: false });
  };

  const switchToPassword = () => {
    clearMsg();
    setEmail(bio?.email ?? '');
    // entrar con la contraseña no quita la huella: el interruptor sale ya activado
    setRemember(true);
    setUsePassword(true);
  };

  const backToBio = () => {
    clearMsg();
    setUsePassword(false);
  };

  const bioSignIn = async () => {
    clearMsg();
    setBusy(true);
    const r = await signInWithBiometrics();
    setBusy(false);
    if (r?.error) {
      setMsg({ text: r.error, error: true });
      setBioBroken(true);
      refreshBio();
    }
  };

  const minLen = mode === 'signup' ? 10 : 1;
  const bioName = bio ? biometricName(bio.kind) : '';
  return (
    <Shell title="Gastos" subtitle={PRIVACY()} languages>
      {mode === 'signin' && bio?.email && !usePassword ? (
        <>
          <Muted style={{ marginBottom: 12 }}>{t('Cuenta: {email}', { email: bio.email })}</Muted>
          <Message msg={shown} />
          <Button title={busy ? t('Entrando…') : t('Entrar con {x}', { x: bioName })} onPress={() => void bioSignIn()} disabled={busy} />
          <View style={{ height: 8 }} />
          <Button kind="secondary" title={t('Usar contraseña u otra cuenta')} onPress={() => switchToPassword()} />
        </>
      ) : (
        <>
          <Field
            label={t('Correo')}
            value={email}
            onChangeText={edit(setEmail)}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
          />
          {!emailOnly ? (
            <Field
              label={t('Contraseña')}
              value={password}
              onChangeText={edit(setPassword)}
              secureTextEntry
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              onSubmitEditing={mode === 'signin' ? submit : undefined}
            />
          ) : null}
          {mode === 'signin' && bio?.available ? (
            <Row style={{ marginBottom: 12 }}>
              <Switch value={remember} onValueChange={setRemember} />
              <Text style={{ flex: 1, color: colors.text }}>{t('Entrar con {x} la próxima vez', { x: bioName })}</Text>
            </Row>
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
          {mode === 'resend' ? (
            <Muted style={{ marginBottom: 12 }}>{t('Si el enlace para confirmar tu cuenta caducó o no te llegó, te enviaremos otro. Solo sirve el más reciente.')}</Muted>
          ) : null}
          <Message msg={shown} />
          {busy && !emailOnly ? <Muted style={{ marginBottom: 8 }}>{t('Protegiendo tu clave…')}</Muted> : null}
          <Button
            title={emailOnly ? (busy ? t('Enviando…') : t('Enviar enlace')) : mode === 'signin' ? t('Entrar') : t('Crear cuenta')}
            onPress={submit}
            disabled={busy || !email || (!emailOnly && password.length < minLen)}
          />
          <View style={{ height: 8 }} />
          <Button
            kind="secondary"
            title={mode === 'signin' ? t('¿No tienes cuenta? Crear una') : emailOnly ? t('Volver') : t('Ya tengo cuenta')}
            onPress={() => {
              switchMode(mode === 'signin' ? 'signup' : 'signin');
            }}
          />
          {mode === 'signin' ? (
            <>
              <View style={{ height: 8 }} />
              <Button kind="secondary" title={t('Olvidé mi contraseña')} onPress={() => switchMode('forgot')} />
              <View style={{ height: 8 }} />
              <Button kind="secondary" title={t('Reenviar correo de confirmación')} onPress={() => switchMode('resend')} />
            </>
          ) : null}
          {mode === 'signin' && bio?.email && usePassword ? (
            <>
              <View style={{ height: 8 }} />
              <Button kind="secondary" title={t('Entrar con {x}', { x: bioName })} onPress={() => backToBio()} />
            </>
          ) : null}
        </>
      )}
    </Shell>
  );
}

/** Hay sesión pero este dispositivo no tiene la clave: se pide la contraseña. */
export function UnlockScreen() {
  const { unlock, unlockWithBiometrics, session, keyState, syncError } = useSession();
  const { bio, refreshBio } = useBioLogin();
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
  const bioGo = async () => {
    setBusy(true);
    const err = await unlockWithBiometrics();
    setBusy(false);
    setError(err);
    if (err) refreshBio();
  };
  const canBio = !!bio?.email && bio.email.toLowerCase() === session?.user.email?.toLowerCase();
  return (
    <Shell title={t('Desbloquear')} subtitle={t('Escribe tu contraseña para descifrar tus datos en este dispositivo ({email}).', { email: session?.user.email ?? '' })}>
      {canBio ? (
        <View style={{ marginBottom: 16 }}>
          <Button title={t('Desbloquear con {x}', { x: biometricName(bio?.kind ?? 'fingerprint') })} onPress={() => void bioGo()} disabled={busy} />
        </View>
      ) : null}
      <Field label={t('Contraseña')} value={password} onChangeText={setPassword} secureTextEntry onSubmitEditing={go} />
      <Message msg={error || syncError ? { text: (error ?? syncError)!, error: true } : null} />
      <Button title={busy ? t('Descifrando…') : t('Desbloquear')} onPress={go} disabled={busy || !password} />
      <View style={{ height: 8 }} />
      <SignOutButton />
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
          fontSize: fs.xl,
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
    <Shell languages title={t('Contraseña nueva')} subtitle={t('Con tu código de recuperación, tus datos cifrados pasan a abrirse con la nueva contraseña.')}>
      <Field label={t('Código de recuperación')} value={code} onChangeText={setCode} autoCapitalize="characters" placeholder={t('XXXX-XXXX-…')} />
      <Muted style={{ marginTop: -6, marginBottom: 12 }}>{t('Si nunca llegaste a entrar en la cuenta, déjalo vacío.')}</Muted>
      <Field label={t('Contraseña nueva')} value={password} onChangeText={setPassword} secureTextEntry />
      <Field label={t('Repite la contraseña')} value={password2} onChangeText={setPassword2} secureTextEntry />
      <Message msg={error ? { text: error, error: true } : null} />
      <Button title={busy ? t('Guardando…') : t('Guardar')} onPress={go} disabled={busy || password.length < 10} />
    </Shell>
  );
}
