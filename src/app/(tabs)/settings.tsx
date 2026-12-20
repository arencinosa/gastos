import { SignOutButton } from '../../components/SignOutButton';
import { router } from 'expo-router';
import { SelectField } from '../../components/SelectField';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import Constants from 'expo-constants';
import { Text } from '../../components/Text';
import { NotifyPermissionPrompt } from '../../components/Budget';
import { showInAppAlert } from '../../lib/budgetWatch';
import { notify, notifyPermission, requestNotifyPermission } from '../../lib/notify';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen } from '../../components/ui';
import { expensesToCsv } from '../../lib/csv';
import { localDay, localTime } from '../../lib/dates';
import { store, useScreenStoreVersion } from '../../lib/db';
import { shareTextFile } from '../../lib/exportFile';
import { effectiveListFields, LIST_FIELD_LABELS, LIST_FIELDS_VERSION, listFieldOrder, moveField, toggleField, type ListField } from '../../lib/listFields';
import { setSyncedPrefs } from '../../lib/prefs';
import { alertLevels, ALERT_LEVELS, MAX_ALERT_LEVEL } from '../../lib/budget';
import { setDisplayName } from '../../lib/groups';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { LANGUAGES, t } from '../../lib/i18n';
import { THEMES } from '../../lib/theme';
import { lockDelay, LOCK_DELAYS } from '../../lib/appLock';
import { authenticate, biometricName, biometricSupport, type BiometricSupport } from '../../lib/biometric';
import { markUnlocked } from '../../components/LockScreen';
import { bioLoginAvailable, bioLoginEmail, forgetBioLogin } from '../../lib/bioLogin';
import { trashItems } from '../../lib/trash';
import { Icon, LIST_FIELD_ICONS } from '../../components/Icon';
import { AutosaveNote } from '../../components/AutosaveNote';
import { useAutosave, type SaveResult } from '../../lib/autosave';
import { userError } from '../../lib/userError';

export default function SettingsScreen() {
  useScreenStoreVersion();
  const { session, localOnly, syncState, lastSyncAt, syncError, syncNow, setBaseCurrency } = useSession();
  const base = store.settings.baseCurrency;
  const pending = store.pendingCount();
  const fields = effectiveListFields(store.settings.listFields, store.settings.listFieldsVersion);
  const setFields = (listFields: ListField[]) => setSyncedPrefs(store, { listFields, listFieldsVersion: LIST_FIELDS_VERSION });

  const exportAll = () => {
    const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
    void shareTextFile(`gastos-${localDay(new Date())}.csv`, expensesToCsv(store.all('expenses'), lookups, { userId: store.settings.userId, groups: store.settings.groups ?? [] }));
  };

  return (
    <Screen>
      <Card>
        <Label>{t('Cuenta')}</Label>
        {localOnly ? (
          <Muted>{t('Modo local: los datos se guardan solo en este dispositivo. Configura Supabase para tener cuenta y sincronizar entre el móvil y la web.')}</Muted>
        ) : (
          <>
            <Text style={{ color: colors.text, marginBottom: 4 }}>{session?.user.email}</Text>
            <Muted>
              {syncState === 'syncing'
                ? t('Sincronizando…')
                : syncState === 'offline'
                  ? t('Sin conexión')
                  : syncState === 'error'
                    ? t('Error al sincronizar: {e}', { e: syncError ?? '' })
                    : lastSyncAt
                      ? t('Sincronizado a las {time}', { time: localTime(lastSyncAt) })
                      : t('Pendiente de sincronizar')}
              {pending ? ` · ${pending === 1 ? t('1 cambio pendiente') : t('{n} cambios pendientes', { n: pending })}` : ''}
            </Muted>
            <DisplayName userId={session?.user.id ?? null} />
            <Row style={{ marginTop: 12 }}>
              <Button small kind="secondary" title={t('Sincronizar ahora')} onPress={() => void syncNow()} />
            </Row>
            <View style={{ marginTop: 8, alignSelf: 'flex-start' }}>
              <SignOutButton small />
            </View>
          </>
        )}
      </Card>

      <Card>
        <SelectField
          label={t('Idioma')}
          value={store.settings.language ?? 'auto'}
          options={LANGUAGES.map((l) => ({ value: l.key, label: l.key === 'auto' ? t(l.label) : l.label }))}
          onChange={(v) => v && setSyncedPrefs(store, { language: v })}
        />
        <Muted>{t('«Automático» usa el idioma del dispositivo. Se aplica en todos tus dispositivos.')}</Muted>
      </Card>

      <Card>
        <SelectField
          label={t('Apariencia')}
          value={store.settings.theme ?? 'system'}
          options={THEMES.map((th) => ({ value: th.key, label: t(th.label) }))}
          onChange={(v) => v && store.setSettings({ theme: v })}
        />
        <Muted>{t('«Automático» sigue el modo claro u oscuro del dispositivo o del navegador. Se aplica solo en este dispositivo.')}</Muted>
      </Card>

      <AppLockCard />
      <BioLoginCard />

      <Card>
        <Label>{t('Moneda principal')}</Label>
        <Muted style={{ marginBottom: 8 }}>{t('Los balances se muestran en esta moneda. Los gastos ya registrados conservan la conversión con la que se guardaron.')}</Muted>
        <CurrencyPicker value={base} onChange={(c) => c && void setBaseCurrency(c)} suggested={[base, 'CAD', 'USD', 'EUR']} />
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Label>{t('Ubicación automática')}</Label>
            <Muted>{t('Rellena país y ciudad al registrar un gasto.')}</Muted>
          </View>
          <Switch
            value={store.settings.autoLocation}
            onValueChange={(autoLocation) => store.setSettings({ autoLocation })}
          />
        </Row>
      </Card>

      {store.settings.groups?.length ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Label>{t('Avisos de gastos de grupo')}</Label>
              <Muted>{t('Notifica cuando otro miembro añade un gasto en uno de tus grupos.')}</Muted>
            </View>
            <Switch
              value={store.settings.groupAlerts !== false}
              onValueChange={(on) => {
                store.setSettings({ groupAlerts: on });
                if (on) void requestNotifyPermission();
              }}
            />
          </Row>
          {store.settings.groupAlerts !== false && store.settings.budgetAlerts === false ? <NotifyPermissionPrompt compact /> : null}
        </Card>
      ) : null}

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Label>{t('Avisos de límites')}</Label>
            <Muted>{t('Notifica al llegar a cada umbral del límite de un evento o de un día y de los presupuestos mensuales y anuales. Se calcula en este dispositivo.')}</Muted>
          </View>
          <Switch
            value={store.settings.budgetAlerts !== false}
            onValueChange={(on) => {
              store.setSettings({ budgetAlerts: on });
              if (on) void requestNotifyPermission();
            }}
          />
        </Row>
        {store.settings.budgetAlerts !== false ? (
          <>
            <NotifyPermissionPrompt compact />
            <AlertLevelsEditor />
            <View style={{ marginTop: 8 }}>
              <Button
                small
                kind="secondary"
                title={t('Probar aviso')}
                onPress={async () => {
                  await requestNotifyPermission();
                  const perm = await notifyPermission();
                  const title = t('Aviso de prueba');
                  const sent = await notify(title, t('Así te llegarán los avisos de límites en este dispositivo.'), { key: `test:${Date.now()}` });
                  // siempre se confirma dentro de la app, con lo que pasó
                  showInAppAlert({
                    title,
                    body: sent
                      ? t('Notificación enviada. Si no la ves, revisa que el sistema permita las notificaciones de esta app o del navegador (y el modo «No molestar»).')
                      : perm === 'denied'
                        ? t('Las notificaciones están bloqueadas: los avisos se mostrarán así, dentro de la app. Para recibirlas fuera, permítelas en los ajustes del navegador o del sistema.')
                        : perm === 'unsupported'
                          ? t('Este navegador no admite notificaciones: los avisos se mostrarán así, dentro de la app.')
                          : t('No se pudo mostrar la notificación: los avisos se mostrarán así, dentro de la app.'),
                  });
                }}
              />
            </View>
          </>
        ) : null}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Label>{t('Informe mensual')}</Label>
            <Muted>{t('Al empezar cada mes, un resumen del anterior: cuánto gastaste, en qué y cómo se compara con el mes previo. Se calcula en este dispositivo.')}</Muted>
          </View>
          <Switch
            value={store.settings.monthlyReport !== false}
            onValueChange={(on) => {
              store.setSettings({ monthlyReport: on });
              if (on) void requestNotifyPermission();
            }}
          />
        </Row>
        {!localOnly && store.settings.monthlyReport !== false ? (
          <Row style={{ justifyContent: 'space-between', marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text }}>{t('Enviarlo también por correo')}</Text>
              <Muted>
                {t('A {email}, una vez al mes. El servidor recibe solo el resumen en texto para enviarlo y no lo guarda.', {
                  email: session?.user.email ?? '',
                })}
              </Muted>
            </View>
            <Switch
              value={store.settings.monthlyReportEmail !== false}
              onValueChange={(on) => store.setSettings({ monthlyReportEmail: on })}
            />
          </Row>
        ) : null}
        <View style={{ marginTop: 8 }}>
          <Button small kind="secondary" title={t('Ver todos los informes')} onPress={() => router.push('/reports')} />
        </View>
      </Card>

      <Card>
        <Label>{t('Lista de gastos')}</Label>
        <Muted style={{ marginBottom: 8 }}>{t('Qué se muestra bajo el nombre de cada gasto, y en qué orden. Los datos del grupo solo aparecen en los gastos compartidos. Se aplica en todos tus dispositivos.')}</Muted>
        {listFieldOrder(fields).map(({ field, on }, i) => (
          <Row key={field} style={{ paddingVertical: 4 }}>
            <Switch value={on} onValueChange={() => setFields(toggleField(fields, field))} />
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {LIST_FIELD_ICONS[field] ? <Icon name={LIST_FIELD_ICONS[field]} size={16} color={on ? colors.text : colors.muted} /> : null}
              <Text style={{ flexShrink: 1, color: on ? colors.text : colors.muted }}>{t(LIST_FIELD_LABELS[field])}</Text>
            </View>
            {on ? (
              <>
                <Button small kind="secondary" icon="arrowUp" title="" accessibilityLabel={t('Subir')} disabled={i === 0} onPress={() => setFields(moveField(fields, field, -1))} />
                <Button
                  small
                  kind="secondary"
                  icon="arrowDown"
                  title=""
                  accessibilityLabel={t('Bajar')}
                  disabled={i === fields.length - 1}
                  onPress={() => setFields(moveField(fields, field, 1))}
                />
              </>
            ) : null}
          </Row>
        ))}
      </Card>

      <Card>
        <Label>{t('Datos')}</Label>
        <Button kind="secondary" title={t('Editar categorías')} onPress={() => router.push('/categories')} />
        <View style={{ height: 8 }} />
        <Button kind="secondary" title={t('Plantillas de gastos')} onPress={() => router.push('/templates')} />
        <View style={{ height: 8 }} />
        <Button kind="secondary" title={t('Gastos recurrentes: alquiler, suscripciones…')} onPress={() => router.push('/recurring')} />
        <View style={{ height: 8 }} />
        <Button kind="secondary" title={t('Bancos y tarjetas: importar extractos')} onPress={() => router.push('/bank')} />
        <View style={{ height: 8 }} />
        <Button kind="secondary" title={t('Objetivos de ahorro')} onPress={() => router.push('/goals')} />
        <View style={{ height: 8 }} />
        <Button kind="secondary" title={t('Exportar todos los gastos a CSV')} onPress={exportAll} />
        <View style={{ height: 8 }} />
        <Button kind="secondary" title={trashTitle()} onPress={() => router.push('/trash')} />
        <Muted style={{ marginTop: 8 }}>{t('Para exportar solo un viaje, ábrelo en Eventos y pulsa «Exportar CSV».')}</Muted>
      </Card>

      <Card>
        <Label>{t('Acerca de')}</Label>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text }}>{t('Versión')}</Text>
          <Text selectable style={{ color: colors.text, fontVariant: ['tabular-nums'] }}>
            {appVersion()}
          </Text>
        </Row>
        <Muted style={{ marginTop: 4 }}>{t('Fecha y hora (UTC) en que se publicó esta versión de la app y commit del que sale.')}</Muted>
      </Card>
    </Screen>
  );
}

/**
 * Versión de la app (`2026.12.19.2354.f64a938`, de app.config.js). En Android e iOS sale del manifiesto del APK o de
 * la actualización que corre; en la web, de la variable que se mete al exportar, porque la configuración que Metro
 * mete en el código puede venir de su caché.
 */
function appVersion(): string {
  const v = Platform.OS === 'web' ? process.env.EXPO_PUBLIC_APP_VERSION : Constants.expoConfig?.version;
  return v || Constants.expoConfig?.version || '—';
}

/** Botón de la papelera, con cuántos gastos hay en ella. */
function trashTitle(): string {
  const n = trashItems(store).length;
  return n ? t('Papelera ({n})', { n }) : t('Papelera');
}

/** Nombre con el que te ven los demás miembros de tus grupos. Se guarda solo al dejar de escribir. */
function DisplayName({ userId }: { userId: string | null }) {
  const current = store.settings.displayName ?? '';
  const [name, setName] = useState(current);
  const [original] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<SaveResult> => {
    if (!supabase || !userId) return null;
    if (name.trim() === (store.settings.displayName ?? '')) return true;
    try {
      await setDisplayName(supabase, userId, name);
      store.setSettings({ displayName: name.trim() || null });
      setError(null);
      return true;
    } catch (e) {
      setError(userError(e));
      return false;
    }
  };
  const autosave = useAutosave(name.trim(), save, { delay: 1000 });
  if (!supabase || !userId) return null;
  return (
    <View style={{ marginTop: 12 }}>
      <Field
        label={t('Tu nombre en los grupos')}
        value={name}
        onChangeText={setName}
        placeholder={t('Cómo te ven los demás miembros')}
      />
      {error ? <Text style={{ color: colors.danger, marginBottom: 8 }}>{error}</Text> : null}
      {autosave.status !== 'idle' ? <AutosaveNote status={autosave.status} /> : null}
      {autosave.changed && name.trim() !== original ? (
        <View style={{ marginBottom: 8, alignSelf: 'flex-start' }}>
          <Button small kind="secondary" icon="undo" title={t('Deshacer cambios')} onPress={() => setName(original)} />
        </View>
      ) : null}
      <Muted>{t('Este nombre no se cifra: lo ve el servidor, igual que tu correo.')}</Muted>
    </View>
  );
}

/** Umbrales de los avisos de límites: se quitan tocándolos y se añaden escribiendo el %. */
function AlertLevelsEditor() {
  const levels = alertLevels(store.settings.budgetAlertLevels);
  const [draft, setDraft] = useState('');
  const save = (list: number[]) => setSyncedPrefs(store, { budgetAlertLevels: alertLevels(list) });
  const value = Number(draft.replace(',', '.'));
  const valid = draft.trim() !== '' && Number.isFinite(value) && value >= 1 && value <= MAX_ALERT_LEVEL && !levels.includes(Math.round(value));
  const add = () => {
    if (!valid) return;
    save([...levels, value]);
    setDraft('');
  };
  const isDefault = levels.join() === ALERT_LEVELS.join();
  return (
    <View style={{ marginTop: 12 }}>
      <Label>{t('Avisar al llegar al')}</Label>
      <ChipRow>
        {levels.map((l) => (
          <Chip
            key={l}
            selected
            label={levels.length > 1 ? `${l} % ✕` : `${l} %`}
            onPress={levels.length > 1 ? () => save(levels.filter((x) => x !== l)) : undefined}
          />
        ))}
      </ChipRow>
      <Muted style={{ marginTop: 4 }}>
        {t('Toca uno para quitarlo. Puedes poner los que quieras, también por encima del 100 % (p. ej. 120). Se aplica en todos tus dispositivos.')}
      </Muted>
      <Row style={{ marginTop: 8, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={add}
            keyboardType="number-pad"
            placeholder={t('Otro umbral, en %')}
            accessibilityLabel={t('Otro umbral, en %')}
          />
        </View>
        <Button small title={t('Añadir')} disabled={!valid} onPress={add} />
      </Row>
      {!isDefault ? <Button small kind="secondary" title={t('Volver a 80 % y 100 %')} onPress={() => save([...ALERT_LEVELS])} /> : null}
    </View>
  );
}

/** Bloqueo con huella, rostro o código al abrir la app (solo Android e iOS). */
function AppLockCard() {
  const [support, setSupport] = useState<BiometricSupport | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') void biometricSupport().then(setSupport);
  }, []);
  // en la web no hay; hasta saber qué ofrece el dispositivo, no se muestra
  if (!support) return null;
  const on = store.settings.appLock === true;
  if (!support.available && !on)
    return (
      <Card>
        <Label>{t('Bloqueo de la app')}</Label>
        <Muted>{t('Para proteger la app con la huella o el rostro, configura primero un bloqueo de pantalla en el dispositivo.')}</Muted>
      </Card>
    );
  const name = biometricName(support.kind);
  const delay = lockDelay(store.settings.appLockDelay);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Label>{t('Bloqueo de la app')}</Label>
          <Muted>{t('Pide {x} al abrir la app. Si no te reconoce, puedes usar el PIN o código del dispositivo. Se aplica solo en este dispositivo.', { x: name })}</Muted>
        </View>
        <Switch
          value={on}
          onValueChange={async (next) => {
            setMsg(null);
            if (!next) return store.setSettings({ appLock: false });
            // se comprueba antes de activarlo, para no quedarse fuera
            const r = await authenticate();
            if (r === 'ok') {
              markUnlocked();
              store.setSettings({ appLock: true });
            } else if (r === 'failed') setMsg(t('No se reconoció. Inténtalo de nuevo.'));
            else if (r === 'unavailable') setMsg(t('Para proteger la app con la huella o el rostro, configura primero un bloqueo de pantalla en el dispositivo.'));
          }}
        />
      </Row>
      {on ? (
        <View style={{ marginTop: 12 }}>
          <SelectField
            label={t('Volver a pedirlo al regresar a la app')}
            value={String(delay)}
            options={LOCK_DELAYS.map((d) => ({ value: String(d.seconds), label: t(d.label) }))}
            onChange={(v) => v != null && store.setSettings({ appLockDelay: Number(v) })}
          />
        </View>
      ) : null}
      {msg ? <Muted style={{ marginTop: 8 }}>{msg}</Muted> : null}
    </Card>
  );
}

/** Entrar con huella o Face ID tras cerrar sesión, sin escribir la contraseña (solo con cuenta, en Android e iOS). */
function BioLoginCard() {
  const { session, localOnly, enableBioLogin } = useSession();
  const email = session?.user.email ?? null;
  const [state, setState] = useState<{ name: string; on: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const read = async (): Promise<{ name: string; on: boolean } | null> => {
    if (Platform.OS === 'web' || localOnly || !email || !(await bioLoginAvailable())) return null;
    const [support, saved] = await Promise.all([biometricSupport(), bioLoginEmail()]);
    return { name: biometricName(support.kind), on: saved?.toLowerCase() === email.toLowerCase() };
  };
  const refresh = () => read().then(setState);
  useEffect(() => {
    void refresh();
  }, [email]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!state) return null;
  const confirm = async () => {
    setBusy(true);
    const err = await enableBioLogin(password);
    setBusy(false);
    setMsg(err);
    if (!err) {
      setAsking(false);
      setPassword('');
      await refresh();
    }
  };
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Label>{t('Entrar con {x}', { x: state.name })}</Label>
          <Muted>
            {t('Tras cerrar sesión, vuelves a entrar con {x} sin escribir el correo ni la contraseña. Se guarda en este dispositivo, protegido por el sistema.', { x: state.name })}
          </Muted>
        </View>
        <Switch
          value={state.on || asking}
          onValueChange={async (next) => {
            setMsg(null);
            if (next) return setAsking(true);
            setAsking(false);
            await forgetBioLogin();
            await refresh();
          }}
        />
      </Row>
      {asking && !state.on ? (
        <View style={{ marginTop: 12 }}>
          <Field label={t('Confirma tu contraseña')} value={password} onChangeText={setPassword} secureTextEntry onSubmitEditing={() => void confirm()} />
          <Button small title={busy ? t('Comprobando…') : t('Activar')} disabled={busy || !password} onPress={() => void confirm()} />
        </View>
      ) : null}
      {msg ? <Muted style={{ marginTop: 8 }}>{msg}</Muted> : null}
    </Card>
  );
}
