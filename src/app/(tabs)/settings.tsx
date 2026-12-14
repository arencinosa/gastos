import { router } from 'expo-router';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { useState } from 'react';
import { Linking, Switch, Text, View } from 'react-native';
import { NotifyPermissionPrompt } from '../../components/Budget';
import { showInAppAlert } from '../../lib/budgetWatch';
import { notify, notifyPermission, requestNotifyPermission } from '../../lib/notify';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen } from '../../components/ui';
import { DEFAULT_RECEIPT_MODEL, RECEIPT_MODELS } from '../../lib/claude';
import { expensesToCsv } from '../../lib/csv';
import { localDay, localTime } from '../../lib/dates';
import { store, useStoreVersion } from '../../lib/db';
import { shareTextFile } from '../../lib/exportFile';
import { DEFAULT_LIST_FIELDS, LIST_FIELD_LABELS, listFieldOrder, moveField, toggleField, type ListField } from '../../lib/listFields';
import { setSyncedPrefs } from '../../lib/prefs';
import { setDisplayName } from '../../lib/groups';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { LANGUAGES, t } from '../../lib/i18n';

export default function SettingsScreen() {
  useStoreVersion();
  const { session, localOnly, syncState, lastSyncAt, syncError, syncNow, signOut, setBaseCurrency } = useSession();
  const base = store.settings.baseCurrency;
  const pending = store.pendingCount();
  const fields = store.settings.listFields ?? DEFAULT_LIST_FIELDS;
  const setFields = (listFields: ListField[]) => setSyncedPrefs(store, { listFields });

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
              {pending ? ` · ${t('{n} cambios pendientes', { n: pending })}` : ''}
            </Muted>
            <DisplayName userId={session?.user.id ?? null} />
            <Row style={{ marginTop: 12 }}>
              <Button small kind="secondary" title={t('Sincronizar ahora')} onPress={() => void syncNow()} />
              <Button small kind="secondary" title={t('Cerrar sesión')} onPress={() => void signOut()} />
            </Row>
          </>
        )}
      </Card>

      <Card>
        <Label>{t('Idioma')}</Label>
        <ChipRow>
          {LANGUAGES.map((l) => (
            <Chip
              key={l.key}
              label={l.key === 'auto' ? t(l.label) : l.label}
              selected={(store.settings.language ?? 'auto') === l.key}
              onPress={() => setSyncedPrefs(store, { language: l.key })}
            />
          ))}
        </ChipRow>
        <Muted>{t('«Automático» usa el idioma del dispositivo. Se aplica en todos tus dispositivos.')}</Muted>
      </Card>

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

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Label>{t('Avisos de límites')}</Label>
            <Muted>{t('Notifica al llegar al 80 % y al 100 % del límite de un evento o de un día. Se calcula en este dispositivo.')}</Muted>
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

      <ReceiptSettings />

      <Card>
        <Label>{t('Lista de gastos')}</Label>
        <Muted style={{ marginBottom: 8 }}>{t('Qué se muestra bajo el nombre de cada gasto, y en qué orden. Se aplica en todos tus dispositivos.')}</Muted>
        {listFieldOrder(fields).map(({ field, on }, i) => (
          <Row key={field} style={{ paddingVertical: 4 }}>
            <Switch value={on} onValueChange={() => setFields(toggleField(fields, field))} />
            <Text style={{ flex: 1, color: on ? colors.text : colors.muted }}>{t(LIST_FIELD_LABELS[field])}</Text>
            {on ? (
              <>
                <Button small kind="secondary" title="↑" disabled={i === 0} onPress={() => setFields(moveField(fields, field, -1))} />
                <Button
                  small
                  kind="secondary"
                  title="↓"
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
        <Button kind="secondary" title={t('Exportar todos los gastos a CSV')} onPress={exportAll} />
        <Muted style={{ marginTop: 8 }}>{t('Para exportar solo un viaje, ábrelo en Eventos y pulsa «Exportar CSV».')}</Muted>
      </Card>
    </Screen>
  );
}

/** Nombre con el que te ven los demás miembros de tus grupos. */
function DisplayName({ userId }: { userId: string | null }) {
  const current = store.settings.displayName ?? '';
  const [name, setName] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  if (!supabase || !userId) return null;
  const value = name ?? current;
  return (
    <View style={{ marginTop: 12 }}>
      <Field
        label={t('Tu nombre en los grupos')}
        value={value}
        onChangeText={(t) => {
          setName(t);
          setStatus(null);
        }}
        placeholder={t('Cómo te ven los demás miembros')}
      />
      {name != null && name.trim() !== current ? (
        <Button
          small
          kind="secondary"
          title={t('Guardar nombre')}
          onPress={async () => {
            try {
              await setDisplayName(supabase!, userId, name);
              store.setSettings({ displayName: name.trim() || null });
              setName(null);
              setStatus(t('Guardado.'));
            } catch (e) {
              setStatus(e instanceof Error ? e.message : String(e));
            }
          }}
        />
      ) : null}
      {status ? <Muted>{status}</Muted> : null}
      <Muted>{t('Este nombre no se cifra: lo ve el servidor, igual que tu correo.')}</Muted>
    </View>
  );
}

/** Fase 4: cómo se leen los recibos (en el dispositivo o con Claude). */
function ReceiptSettings() {
  const saved = store.settings.anthropicKey ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const engine = store.settings.receiptEngine ?? 'device';
  const model = store.settings.receiptModel ?? DEFAULT_RECEIPT_MODEL;
  const value = draft ?? (saved ? '•'.repeat(12) + saved.slice(-4) : '');
  const trimmed = draft?.trim() ?? '';
  return (
    <Card>
      <Label>{t('Lectura de recibos')}</Label>
      <ChipRow>
        <Chip label={t('En el dispositivo')} selected={engine === 'device'} onPress={() => setSyncedPrefs(store, { receiptEngine: 'device' })} />
        <Chip label={t('Con Claude')} selected={engine === 'claude'} onPress={() => setSyncedPrefs(store, { receiptEngine: 'claude' })} />
      </ChipRow>
      {engine === 'device' ? (
        <Muted>
          {t(
            'Gratis y privado: el texto del recibo se lee en este dispositivo (OCR) y la app saca el total, la fecha y el comercio. La primera vez descarga el lector, unos 6 MB. Con fotos torcidas o arrugadas puede fallar: revisa los datos antes de guardar.',
          )}
        </Muted>
      ) : (
        <>
          <Muted style={{ marginBottom: 8 }}>
            {t(
              'Más preciso, también con fotos difíciles, y sugiere nombre y categoría. Usa tu propia clave de API de Anthropic (cada recibo cuesta 1 o 2 céntimos con Opus). El recibo va directo de este dispositivo a Anthropic: el servidor de la app nunca lo ve. La clave se guarda cifrada y se sincroniza con tus otros dispositivos.',
            )}
          </Muted>
          <Field
            label={t('Clave de API de Anthropic')}
            value={value}
            onFocus={() => {
              if (draft == null) setDraft('');
            }}
            onChangeText={setDraft}
            placeholder="sk-ant-…"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry={draft != null && draft.length > 0}
          />
          {draft != null ? (
            <Row>
              <Button
                small
                title={t('Guardar clave')}
                disabled={!trimmed || !trimmed.startsWith('sk-ant-')}
                onPress={() => {
                  setSyncedPrefs(store, { anthropicKey: trimmed });
                  setDraft(null);
                }}
              />
              <Button small kind="secondary" title={t('Cancelar')} onPress={() => setDraft(null)} />
            </Row>
          ) : saved ? (
            <Row>
              <Button small kind="secondary" title={t('Quitar clave')} onPress={() => setSyncedPrefs(store, { anthropicKey: null })} />
            </Row>
          ) : null}
          {draft && !trimmed.startsWith('sk-ant-') ? <Muted>{t('La clave empieza por «sk-ant-».')}</Muted> : null}
          <Text
            style={{ color: colors.primary, marginTop: 8 }}
            onPress={() => void Linking.openURL('https://console.anthropic.com/settings/keys')}
          >
            {t('Crear una clave en console.anthropic.com')}
          </Text>
          <View style={{ height: 12 }} />
          <Label>{t('Modelo')}</Label>
          <ChipRow>
            {RECEIPT_MODELS.map((m) => (
              <Chip
                key={m.id}
                label={`${m.label} · ${t(m.hint)}`}
                selected={model === m.id}
                onPress={() => setSyncedPrefs(store, { receiptModel: m.id })}
              />
            ))}
          </ChipRow>
        </>
      )}
    </Card>
  );
}
