import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, Share, Text, View } from 'react-native';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen, SectionTitle } from '../../components/ui';
import { formatDay, localDay } from '../../lib/dates';
import { newId, store, useStoreVersion } from '../../lib/db';
import { createInvite, removeMember, revokeInvites, updateGroup } from '../../lib/groups';
import { formatMoney, plural } from '../../lib/money';
import { useSession } from '../../lib/session';
import { groupBalance, memberName, settleUp, type Transfer } from '../../lib/splits';
import { supabase } from '../../lib/supabase';
import { fillMissingRates } from '../../lib/sync';
import type { GroupInfo } from '../../lib/types';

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
  useStoreVersion();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { syncNow } = useSession();
  const group = store.group(id);
  const me = store.settings.userId;
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  if (!group)
    return (
      <Screen>
        <Muted>Este grupo no está disponible. Si te acaban de invitar, sincroniza desde Ajustes.</Muted>
      </Screen>
    );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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

  const markPaid = (t: Transfer) => {
    const base = store.settings.baseCurrency;
    store.insert('expenses', {
      id: newId(),
      group_id: group.id,
      name: 'Pago para saldar deudas',
      paid_by: t.from,
      transfer_to: t.to,
      event_id: null,
      category_id: null,
      merchant_id: null,
      amount: t.amount,
      currency: cur,
      base_currency: base,
      fx_rate: cur === base ? 1 : null,
      amount_base: cur === base ? t.amount : null,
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
  };

  const share = (code: string) => {
    const link = inviteLink(code);
    const message =
      `Te invito al grupo «${group.name}» en Gastos.\n\n` +
      `En la app, ve a Grupos › Unirme y pega este código:\n${code}\n\n` +
      (link ? `O abre este enlace en el navegador: ${link}\n\n` : '') +
      'La invitación caduca en 14 días.';
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: object) => Promise<void> }) : null;
      if (nav?.share) void nav.share({ text: message }).catch(() => undefined);
      else void nav?.clipboard?.writeText(message).catch(() => undefined);
    } else void Share.share({ message });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: `👥 ${group.name}` }} />
      <Card>
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{formatMoney(balance.total, cur)}</Text>
        <Muted>
          {plural(balance.count, 'gasto', 'gastos')} compartidos · {plural(group.members.length, 'miembro', 'miembros')} · {cur}
        </Muted>
        {balance.unconverted ? (
          <Text style={{ color: colors.warn, marginTop: 4 }}>
            {plural(balance.unconverted, 'gasto', 'gastos')} aún sin convertir a {cur}: se calcularán al sincronizar.
          </Text>
        ) : null}
        <Row style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <Button small title="+ Gasto" onPress={() => router.push(`/expense/new?group=${group.id}`)} />
          <Button small kind="secondary" title="Editar" onPress={() => setEditing(!editing)} />
        </Row>
      </Card>

      {editing ? <EditGroup group={group} onDone={() => setEditing(false)} onSaved={syncNow} /> : null}

      <Card>
        <SectionTitle>Saldos</SectionTitle>
        {memberIds.map((uid) => {
          const v = balance.net.get(uid) ?? 0;
          return (
            <Row key={uid} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
              <Text style={{ color: colors.text, flex: 1 }}>{name(uid)}</Text>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontWeight: '700', color: v > 0 ? colors.ok : v < 0 ? colors.danger : colors.muted }}>
                  {v > 0 ? `le deben ${formatMoney(v, cur)}` : v < 0 ? `debe ${formatMoney(-v, cur)}` : 'al día'}
                </Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>
                  pagó {formatMoney(balance.paid.get(uid) ?? 0, cur)} · su parte {formatMoney(balance.owed.get(uid) ?? 0, cur)}
                </Text>
              </View>
            </Row>
          );
        })}
      </Card>

      <Card>
        <SectionTitle>Para saldar</SectionTitle>
        {!transfers.length ? <Muted>Nadie debe nada. 🎉</Muted> : null}
        {transfers.map((t) => (
          <View key={`${t.from}-${t.to}`} style={{ paddingVertical: 6 }}>
            <Text style={{ color: colors.text, fontSize: 15 }}>
              {name(t.from)} → {name(t.to)}: <Text style={{ fontWeight: '700' }}>{formatMoney(t.amount, cur)}</Text>
            </Text>
            <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
              <Button small kind="secondary" title="Marcar como pagado" onPress={() => markPaid(t)} />
            </View>
          </View>
        ))}
        {transfers.length > 1 ? (
          <Muted style={{ marginTop: 6 }}>Es el mínimo de transferencias para que todos queden a cero.</Muted>
        ) : null}
        {payments.length ? (
          <>
            <Label>Pagos registrados</Label>
            {payments.map((p) => (
              <Row key={p.id} style={{ paddingVertical: 4 }}>
                <Text style={{ flex: 1, color: colors.text }}>
                  {formatDay(localDay(p.spent_at))} · {name(p.paid_by)} → {name(p.transfer_to)}
                </Text>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{formatMoney(p.amount, p.currency)}</Text>
                <Pressable
                  hitSlop={8}
                  onPress={() => (confirm === p.id ? (store.remove('expenses', p.id), setConfirm(null)) : setConfirm(p.id))}
                >
                  <Text style={{ color: colors.danger }}>{confirm === p.id ? 'Borrar' : '✕'}</Text>
                </Pressable>
              </Row>
            ))}
          </>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Miembros</SectionTitle>
        {group.members.map((m) => (
          <Row key={m.user_id} style={{ paddingVertical: 4 }}>
            <Text style={{ flex: 1, color: colors.text }}>
              {m.user_id === me ? `Tú (${m.display_name})` : m.display_name}
              {m.role === 'owner' ? ' · creador' : ''}
            </Text>
            {isOwner && m.user_id !== me ? (
              <Button
                small
                kind="secondary"
                title={confirm === `rm:${m.user_id}` ? 'Confirmar' : 'Quitar'}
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
            <Label>Código de invitación</Label>
            <Text selectable style={{ fontSize: 17, fontWeight: '700', color: colors.text, letterSpacing: 1, marginBottom: 8 }}>
              {invite}
            </Text>
            <Muted style={{ marginBottom: 8 }}>
              Quien lo tenga puede entrar en el grupo durante 14 días. Envíalo solo a quien quieras invitar.
            </Muted>
            <Row style={{ flexWrap: 'wrap' }}>
              <Button small title="Compartir invitación" onPress={() => share(invite)} />
              <Button
                small
                kind="secondary"
                title="Anular invitaciones"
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
            title={busy ? 'Creando invitación…' : 'Invitar a alguien'}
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
        <Muted style={{ marginTop: 8 }}>
          Por correo, WhatsApp o lo que prefieras: la persona necesita una cuenta en la app para unirse.
        </Muted>
      </Card>

      {events.length ? (
        <Card>
          <SectionTitle>Eventos del grupo</SectionTitle>
          <ChipRow>
            {events.map((ev) => (
              <Chip key={ev.id} label={`${ev.icon ?? '🧳'} ${ev.name}`} onPress={() => router.push(`/event/${ev.id}`)} />
            ))}
          </ChipRow>
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Gastos del grupo</SectionTitle>
        {expenses.slice(0, 100).map((e) => (
          <ExpenseRow key={e.id} e={e} />
        ))}
        {!expenses.length ? <Muted>Aún no hay gastos compartidos.</Muted> : null}
      </Card>

      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
      <Button
        kind="danger"
        title={confirm === 'leave' ? 'Confirmar: salir del grupo' : 'Salir del grupo'}
        disabled={busy}
        onPress={() =>
          confirm === 'leave'
            ? void run(async () => {
                await removeMember(supabase!, group.id, me!);
                await syncNow();
                router.back();
              })
            : setConfirm('leave')
        }
      />
      {confirm === 'leave' ? (
        <Muted style={{ marginTop: 8 }}>
          {(balance.net.get(me ?? '') ?? 0) !== 0
            ? 'Aún tienes saldo pendiente en este grupo. '
            : ''}
          Al salir dejarás de ver los gastos y eventos del grupo en tus dispositivos.
        </Muted>
      ) : null}
    </Screen>
  );
}

function EditGroup({ group, onDone, onSaved }: { group: GroupInfo; onDone: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(group.name);
  const [currency, setCurrency] = useState<string | null>(group.base_currency);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <Field label="Nombre" value={name} onChangeText={setName} />
      <Label>Moneda del grupo</Label>
      <CurrencyPicker value={currency} onChange={setCurrency} suggested={[group.base_currency, 'CAD', 'USD', 'EUR']} />
      <Muted style={{ marginVertical: 8 }}>Los saldos se recalculan en la nueva moneda.</Muted>
      {error ? <Text style={{ color: colors.danger, marginBottom: 8 }}>{error}</Text> : null}
      <Row>
        <Button
          small
          title={busy ? 'Guardando…' : 'Guardar'}
          disabled={busy || !name.trim()}
          onPress={async () => {
            setBusy(true);
            try {
              await updateGroup(supabase!, group, { name, base_currency: currency ?? group.base_currency });
              await onSaved();
              void fillMissingRates(store).catch(() => undefined);
              onDone();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button small kind="secondary" title="Cancelar" onPress={onDone} />
      </Row>
    </Card>
  );
}
