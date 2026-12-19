import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { Text } from '../../components/Text';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { Analysis } from '../../components/Analysis';
import { ExpenseSections } from '../../components/ExpenseSections';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen, SectionTitle } from '../../components/ui';
import { goBack } from '../../lib/nav';
import { formatDay, localDay } from '../../lib/dates';
import { newId, store, useScreenStoreVersion } from '../../lib/db';
import { createInvite, removeMember, revokeInvites, updateGroup } from '../../lib/groups';
import { formatMoney, plural } from '../../lib/money';
import { useSession } from '../../lib/session';
import { groupAmount, groupBalance, memberName, settleUp, type Transfer } from '../../lib/splits';
import { supabase } from '../../lib/supabase';
import { fillMissingRates } from '../../lib/sync';
import type { GroupInfo } from '../../lib/types';
import { t } from '../../lib/i18n';
import { HintText, showUndo } from '../../components/Hint';
import { AutosaveNote } from '../../components/AutosaveNote';
import { useAutosave, type SaveResult } from '../../lib/autosave';
import { restoreExpense, trashExpense } from '../../lib/trash';
import { fs } from '../../lib/theme';
import { Icon, InlineIcon } from '../../components/Icon';
import { userError } from '../../lib/userError';

/**
 * Enlace de invitación a la versión web (el código va tras "#" y no llega al servidor).
 * Desde el móvil solo se incluye si se configuró EXPO_PUBLIC_WEB_URL: un enlace
 * gastos:// no se abre desde la mayoría de apps de mensajería.
 */
function inviteLink(code: string): string | null {
  const web =
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : process.env.EXPO_PUBLIC_WEB_URL;
  return web ? `${web.replace(/\/+$/, '')}/join#${code}` : null;
}

export default function GroupScreen() {
  useScreenStoreVersion();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { syncNow } = useSession();
  const group = store.group(id);
  const me = store.settings.userId;
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // una confirmación pendiente («Confirmar: salir del grupo») no sobrevive a salir de la pantalla
  useFocusEffect(useCallback(() => () => setConfirm(null), []));
  const [copied, setCopied] = useState(false);

  // «Copiado» se queda un momento en el botón y luego vuelve a «Copiar código»
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  if (!group)
    return (
      <Screen>
        <Muted>{t('Este grupo no está disponible. Si te acaban de invitar, sincroniza desde Ajustes.')}</Muted>
      </Screen>
    );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };

  const cur = group.base_currency;
  const all = store.all('expenses').filter((e) => e.group_id === group.id);
  const balance = groupBalance(all, group);
  const transfers = settleUp(balance.net);
  const payments = all.filter((e) => e.transfer_to).sort((a, b) => b.spent_at.localeCompare(a.spent_at));
  const expenses = all.filter((e) => !e.transfer_to).sort((a, b) => b.spent_at.localeCompare(a.spent_at));
  const events = store.all('events').filter((e) => e.group_id === group.id);
  const isOwner = group.members.find((m) => m.user_id === me)?.role === 'owner';
  const name = (uid: string | null | undefined) => memberName(group, uid, me);
  const memberIds = [...new Set([...group.members.map((m) => m.user_id), ...balance.net.keys()])];

  const markPaid = (tr: Transfer) => {
    const base = store.settings.baseCurrency;
    const id = newId();
    store.insert('expenses', {
      id,
      group_id: group.id,
      name: t('Pago para saldar deudas'),
      paid_by: tr.from,
      transfer_to: tr.to,
      event_id: null,
      category_id: null,
      merchant_id: null,
      amount: tr.amount,
      currency: cur,
      base_currency: base,
      fx_rate: cur === base ? 1 : null,
      amount_base: cur === base ? tr.amount : null,
      spent_at: new Date().toISOString(),
      country_code: null,
      country: null,
      region: null,
      city: null,
      latitude: null,
      longitude: null,
      note: null,
      source: 'manual',
    });
    void fillMissingRates(store).catch(() => undefined);
    setConfirm(null);
    showUndo(t('Pago registrado'), () => trashExpense(store, id));
  };

  const share = (code: string) => {
    const link = inviteLink(code);
    const message =
      t('Te invito al grupo «{name}» en Gastos.', { name: group.name }) +
      '\n\n' +
      t('En la app, ve a Grupos › Unirme y pega este código:') +
      `\n${code}\n\n` +
      (link ? `${t('O abre este enlace en el navegador:')} ${link}\n\n` : '') +
      t('La invitación caduca en 14 días.');
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: object) => Promise<void> }) : null;
      if (nav?.share) void nav.share({ text: message }).catch(() => undefined);
      else void nav?.clipboard?.writeText(message).catch(() => undefined);
    } else void Share.share({ message });
  };

  const copyCode = (code: string) =>
    void Clipboard.setStringAsync(code)
      .then(() => setCopied(true))
      .catch(() => setError(t('No se pudo copiar el código.')));

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <Card>
        <Text style={{ fontSize: fs.xxl, fontWeight: '800', color: colors.text }}>{formatMoney(balance.total, cur)}</Text>
        <Muted>
          {t('{n} compartidos', { n: plural(balance.count, 'gasto', 'gastos') })} · {plural(group.members.length, 'miembro', 'miembros')} · {cur}
        </Muted>
        {balance.unconverted ? (
          <Text style={{ color: colors.warn, marginTop: 4 }}>
            {t('{n} aún sin convertir a {cur}: se calcularán al sincronizar.', { n: plural(balance.unconverted, 'gasto', 'gastos'), cur })}</Text>
        ) : null}
        <Row style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <Button small title={t('+ Gasto')} onPress={() => router.push(`/expense/new?group=${group.id}`)} />
          <Button small kind="secondary" title={t('Editar')} onPress={() => setEditing(!editing)} />
        </Row>
      </Card>

      {editing ? <EditGroup group={group} onDone={() => setEditing(false)} onSaved={syncNow} /> : null}

      <Card>
        <SectionTitle>{t('Saldos')}</SectionTitle>
        {memberIds.map((uid) => {
          const v = balance.net.get(uid) ?? 0;
          return (
            <Row key={uid} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
              <Text style={{ color: colors.text, flex: 1 }}>{name(uid)}</Text>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontWeight: '700', color: v > 0 ? colors.ok : v < 0 ? colors.danger : colors.muted }}>
                  {v > 0 ? t('le deben {x}', { x: formatMoney(v, cur) }) : v < 0 ? t('debe {x}', { x: formatMoney(-v, cur) }) : t('al día')}
                </Text>
                <Text style={{ fontSize: fs.xs, color: colors.muted }}><HintText hint={t('Pagó en total {x}', { x: formatMoney(balance.paid.get(uid) ?? 0, cur) })}>
                    <InlineIcon name="card" size={12} />
                    {` ${formatMoney(balance.paid.get(uid) ?? 0, cur)}`}
                  </HintText>
                  {' · '}
                  <HintText hint={t('Su parte de los gastos: {x}', { x: formatMoney(balance.owed.get(uid) ?? 0, cur) })}>
                    <InlineIcon name="user" size={12} />
                    {` ${formatMoney(balance.owed.get(uid) ?? 0, cur)}`}
                  </HintText>
                </Text>
              </View>
            </Row>
          );
        })}
      </Card>

      <Card>
        <SectionTitle>{t('Para saldar')}</SectionTitle>
        {!transfers.length ? <Muted>{t('Nadie debe nada.')}</Muted> : null}
        {transfers.map((tr) => (
          <View key={`${tr.from}-${tr.to}`} style={{ paddingVertical: 6 }}>
            <Text style={{ color: colors.text, fontSize: fs.md }}>
              {name(tr.from)} → {name(tr.to)}: <Text style={{ fontWeight: '700' }}>{formatMoney(tr.amount, cur)}</Text>
            </Text>
            <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
              {/* registrar un pago cambia los saldos de todos: se confirma con un segundo toque */}
              <Button
                small
                kind="secondary"
                title={
                  confirm === `pay:${tr.from}:${tr.to}`
                    ? t('Confirmar: {a} pagó {x} a {b}', { a: name(tr.from), x: formatMoney(tr.amount, cur), b: name(tr.to) })
                    : t('Marcar como pagado')
                }
                onPress={() => (confirm === `pay:${tr.from}:${tr.to}` ? markPaid(tr) : setConfirm(`pay:${tr.from}:${tr.to}`))}
              />
            </View>
          </View>
        ))}
        {transfers.length > 1 ? (
          <Muted style={{ marginTop: 6 }}>{t('Es el mínimo de transferencias para que todos queden a cero.')}</Muted>
        ) : null}
        {payments.length ? (
          <>
            <Label>{t('Pagos registrados')}</Label>
            {payments.map((p) => (
              <Row key={p.id} style={{ paddingVertical: 4 }}>
                <Text style={{ flex: 1, color: colors.text }}>
                  {formatDay(localDay(p.spent_at))} · {name(p.paid_by)} → {name(p.transfer_to)}
                </Text>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{formatMoney(p.amount, p.currency)}</Text>
                <Pressable
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={confirm === p.id ? t('Confirmar: borrar el pago') : t('Borrar el pago')}
                  onPress={() => {
                    if (confirm !== p.id) return setConfirm(p.id);
                    trashExpense(store, p.id);
                    setConfirm(null);
                    showUndo(t('Pago movido a la papelera'), () => restoreExpense(store, p.id));
                  }}
                >
                  {confirm === p.id ? <Text style={{ color: colors.danger }}>{t('Borrar')}</Text> : <Icon name="x" size={18} color={colors.danger} />}
                </Pressable>
              </Row>
            ))}
          </>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>{t('Miembros')}</SectionTitle>
        {group.members.map((m) => (
          <Row key={m.user_id} style={{ paddingVertical: 4 }}>
            <Text style={{ flex: 1, color: colors.text }}>
              {m.user_id === me ? t('Tú ({name})', { name: m.display_name }) : m.display_name}
              {m.role === 'owner' ? ` · ${t('creador')}` : ''}
            </Text>
            {isOwner && m.user_id !== me ? (
              <Button
                small
                kind="secondary"
                title={confirm === `rm:${m.user_id}` ? t('Confirmar') : t('Quitar')}
                disabled={busy}
                onPress={() =>
                  confirm === `rm:${m.user_id}`
                    ? void run(async () => {
                        await removeMember(supabase!, group.id, m.user_id);
                        setConfirm(null);
                        await syncNow();
                      })
                    : setConfirm(`rm:${m.user_id}`)
                }
              />
            ) : null}
          </Row>
        ))}
        <View style={{ height: 8 }} />
        {invite ? (
          <View>
            <Label>{t('Código de invitación')}</Label>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: colors.bg,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: 10,
                paddingVertical: 10,
                paddingLeft: 14,
                paddingRight: 8,
                marginBottom: 8,
              }}
            >
              <Text
                selectable
                style={{
                  flex: 1,
                  fontSize: fs.lg,
                  fontWeight: '700',
                  color: colors.text,
                  letterSpacing: 1,
                  fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
                }}
              >
                {invite}
              </Text>
              {copied ? <Text style={{ fontSize: fs.sm, color: colors.ok }}>{t('Copiado')}</Text> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copied ? t('Copiado') : t('Copiar código')}
                onPress={() => copyCode(invite)}
                hitSlop={6}
                style={({ pressed }) => ({
                  padding: 7,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Icon name={copied ? 'check' : 'copy'} size={18} color={copied ? colors.ok : colors.muted} />
              </Pressable>
            </View>
            <Muted style={{ marginBottom: 8 }}>{t('Quien lo tenga puede entrar en el grupo durante 14 días. Envíalo solo a quien quieras invitar.')}</Muted>
            <Row style={{ flexWrap: 'wrap' }}>
              <Button small title={t('Compartir invitación')} onPress={() => share(invite)} />
              <Button
                small
                kind="secondary"
                title={t('Anular invitaciones')}
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    await revokeInvites(supabase!, group.id);
                    setInvite(null);
                  })
                }
              />
            </Row>
          </View>
        ) : (
          <Button
            title={busy ? t('Creando invitación…') : t('Invitar a alguien')}
            disabled={busy}
            onPress={() =>
              void run(async () => {
                const code = await createInvite(supabase!, group.id);
                setInvite(code);
                share(code);
              })
            }
          />
        )}
        <Muted style={{ marginTop: 8 }}>{t('Por correo, WhatsApp o lo que prefieras: la persona necesita una cuenta en la app para unirse.')}</Muted>
      </Card>

      {events.length ? (
        <Card>
          <SectionTitle>{t('Eventos del grupo')}</SectionTitle>
          <ChipRow>
            {events.map((ev) => (
              <Chip key={ev.id} label={ev.name} emoji={ev.icon ?? '🧳'} onPress={() => router.push(`/event/${ev.id}`)} />
            ))}
          </ChipRow>
        </Card>
      ) : null}

      {expenses.length ? (
        <Card>
          {/* el mismo análisis que en Gastos y Eventos, con todos los gastos del grupo en su moneda */}
          <Analysis
            expenses={expenses}
            lookups={{ categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') }}
            currency={cur}
            valueOf={(e) => groupAmount(e, cur)}
            options={[
              { dim: 'category', label: t('Categoría') },
              { dim: 'event', label: t('Evento') },
              { dim: 'month', label: t('Mes') },
              { dim: 'merchant', label: t('Comercio') },
              { dim: 'country', label: t('País') },
            ]}
            onOpen={(dim, key, label) => router.push({ pathname: '/breakdown', params: { dim, key, label, scope: group.id } })}
          />
        </Card>
      ) : null}

      <Card>
        <SectionTitle>{t('Gastos del grupo')}</SectionTitle>
        <ExpenseSections
          expenses={expenses}
          sorts={['date', 'event', 'category', 'amount']}
          value={(e) => groupAmount(e, cur) ?? 0}
          currency={cur}
          hide={['group']}
          limit={100}
        />
        {!expenses.length ? <Muted>{t('Aún no hay gastos compartidos.')}</Muted> : null}
      </Card>

      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
      <Button
        kind="danger"
        title={confirm === 'leave' ? t('Confirmar: salir del grupo') : t('Salir del grupo')}
        disabled={busy}
        onPress={() =>
          confirm === 'leave'
            ? void run(async () => {
                await removeMember(supabase!, group.id, me!);
                await syncNow();
                goBack('/groups');
              })
            : setConfirm('leave')
        }
      />
      {confirm === 'leave' ? (
        <Muted style={{ marginTop: 8 }}>
          {(balance.net.get(me ?? '') ?? 0) !== 0
            ? `${t('Aún tienes saldo pendiente en este grupo.')} `
            : ''}
          {t('Al salir dejarás de ver los gastos y eventos del grupo en tus dispositivos.')}
          {group.members.length <= 1 ? ` ${t('Eres el único miembro: el grupo se borrará y sus invitaciones dejarán de valer.')}` : ''}</Muted>
      ) : null}
    </Screen>
  );
}

/** Nombre y moneda del grupo: se guardan solos (en el servidor) un momento después de cada cambio. */
function EditGroup({ group, onDone, onSaved }: { group: GroupInfo; onDone: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(group.name);
  const [currency, setCurrency] = useState<string | null>(group.base_currency);
  // el nombre y la moneda al abrir, para deshacer los cambios
  const [original] = useState(() => ({ name: group.name, currency: group.base_currency }));
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<SaveResult> => {
    if (!name.trim()) {
      setError(t('Ponle un nombre al grupo.'));
      return false;
    }
    try {
      await updateGroup(supabase!, group, { name, base_currency: currency ?? group.base_currency });
      await onSaved();
      void fillMissingRates(store).catch(() => undefined);
      setError(null);
      return true;
    } catch (e) {
      setError(userError(e));
      return false;
    }
  };
  const autosave = useAutosave(JSON.stringify([name, currency]), save, { delay: 1000 });
  return (
    <Card>
      <Field label={t('Nombre')} value={name} onChangeText={setName} />
      <Label>{t('Moneda del grupo')}</Label>
      <CurrencyPicker value={currency} onChange={setCurrency} suggested={[group.base_currency, 'CAD', 'USD', 'EUR']} />
      <Muted style={{ marginVertical: 8 }}>{t('Los saldos se recalculan en la nueva moneda.')}</Muted>
      {error ? <Text style={{ color: colors.danger, marginBottom: 8 }}>{error}</Text> : null}
      <AutosaveNote status={autosave.status} />
      <Row>
        <Button
          small
          title={t('Listo')}
          onPress={async () => {
            if ((await autosave.flush()) !== 'invalid') onDone();
          }}
        />
        {autosave.changed ? (
          <Button
            small
            kind="secondary"
            icon="undo"
            title={t('Deshacer cambios')}
            onPress={() => {
              // se vuelve a lo de antes, y se guarda solo
              setName(original.name);
              setCurrency(original.currency);
              setError(null);
            }}
          />
        ) : null}
      </Row>
    </Card>
  );
}
