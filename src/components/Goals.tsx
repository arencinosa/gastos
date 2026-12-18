import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Text } from './Text';
import { formatDay, formatMonth, formatShortDay, localDay } from '../lib/dates';
import { newId, store } from '../lib/db';
import { t } from '../lib/i18n';
import { amountInput, formatMoney, parseAmount, round2 } from '../lib/money';
import { contributionsNewestFirst, goalStatus, sortGoals, type GoalStatus, type GoalTone } from '../lib/savings';
import type { SavingsGoal } from '../lib/types';
import { CurrencyPicker } from './CurrencyPicker';
import { DateField } from './DateField';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, SectionTitle } from './ui';
import { fs } from '../lib/theme';
import { Glyph } from './Icon';
import { AutosaveNote } from './AutosaveNote';
import { useAutosave, type SaveResult } from '../lib/autosave';

export const GOAL_ICONS = ['🎯', '✈️', '🏠', '🚗', '🎓', '💍', '🛟', '🎁', '💻', '🏖️'];

const toneColor = (tone: GoalTone): string =>
  tone === 'reached' ? colors.ok : tone === 'behind' ? colors.warn : tone === 'overdue' ? colors.danger : colors.primary;

/** Barra de progreso de lo ahorrado frente a la meta. */
export function GoalProgress({ s, height = 10 }: { s: GoalStatus; height?: number }) {
  return (
    <View style={{ height, backgroundColor: colors.border, borderRadius: height / 2, overflow: 'hidden' }}>
      <View
        style={{ width: `${s.fraction * 100}%`, height, backgroundColor: toneColor(s.tone), borderRadius: height / 2 }}
      />
    </View>
  );
}

/** Frase con el estado del objetivo: ritmo, lo que hay que apartar o cuándo se alcanzará. */
export function goalStatusText(g: SavingsGoal, s: GoalStatus): string {
  const money = (n: number) => formatMoney(n, g.currency);
  if (s.reached) return t('¡Meta alcanzada!');
  if (g.deadline && s.daysLeft != null) {
    if (s.tone === 'overdue') return t('La fecha límite ya pasó; faltan {x}.', { x: money(s.remaining) });
    const pace =
      s.tone === 'on_track'
        ? t('Vas al ritmo.')
        : t('Vas por detrás: a estas alturas deberías llevar {x}.', { x: money(s.expected ?? 0) });
    return `${t('Aparta {x} al mes hasta el {day}.', { x: money(s.perMonth ?? 0), day: formatShortDay(g.deadline) })} ${pace}`;
  }
  if (s.projected) return t('A este ritmo, la alcanzarás en {month}.', { month: formatMonth(s.projected.slice(0, 7)) });
  return t('Añade tu primer aporte para empezar.');
}

/** Resumen de los objetivos activos, para Balances. */
export function GoalsSummary() {
  const today = localDay(new Date());
  const goals = sortGoals(store.all('savings_goals').filter((g) => !g.archived), today);
  return (
    <>
      <SectionTitle
        right={
          <Pressable onPress={() => router.push('/goals')} accessibilityRole="link">
            <Text style={{ color: colors.primary, fontWeight: '600' }}>{goals.length ? t('Ver todos ›') : t('Crear ›')}</Text>
          </Pressable>
        }
      >
        {t('Objetivos de ahorro')}
      </SectionTitle>
      <Card>
        {!goals.length ? (
          <Muted>{t('Ponte una meta (un viaje, un fondo de emergencia...) y ve apuntando lo que apartas para ver cuánto te falta.')}</Muted>
        ) : (
          goals.map((g) => {
            const s = goalStatus(g, today);
            return (
              <Pressable key={g.id} onPress={() => router.push('/goals')} style={{ marginBottom: 12 }}>
                <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Glyph emoji={g.icon ?? '🎯'} size={16} color={colors.primary} />
                    <Text style={{ flexShrink: 1, color: colors.text }} numberOfLines={1}>
                      {g.name}
                    </Text>
                  </View>
                  <Text style={{ color: colors.text, fontWeight: '600' }}>
                    {formatMoney(s.saved, g.currency)} / {formatMoney(g.target, g.currency)}
                  </Text>
                </Row>
                <GoalProgress s={s} height={8} />
                <Muted style={{ marginTop: 2, fontSize: fs.xs }}>{goalStatusText(g, s)}</Muted>
              </Pressable>
            );
          })
        )}
      </Card>
    </>
  );
}

/** Tarjeta de un objetivo con su progreso, aportes e historial. */
export function GoalCard({ g, onEdit }: { g: SavingsGoal; onEdit: () => void }) {
  const today = localDay(new Date());
  const s = goalStatus(g, today);
  const [adding, setAdding] = useState<'in' | 'out' | null>(null);
  const [history, setHistory] = useState(false);
  const money = (n: number) => formatMoney(n, g.currency);

  const removeContribution = (id: string) =>
    store.update('savings_goals', g.id, { contributions: g.contributions.filter((c) => c.id !== id) });

  return (
    <Card style={g.archived ? { opacity: 0.7 } : undefined}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Glyph emoji={g.icon ?? '🎯'} size={18} color={colors.primary} />
            <Text style={{ flexShrink: 1, fontSize: fs.lg, fontWeight: '600', color: colors.text }}>{g.name}</Text>
          </View>
          <Muted>
            {g.deadline ? t('Meta {x} para el {day}', { x: money(g.target), day: formatShortDay(g.deadline) }) : t('Meta {x}', { x: money(g.target) })}
          </Muted>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: fs.xl, fontWeight: '700', color: toneColor(s.tone) }}>{money(s.saved)}</Text>
          <Muted>{Math.round(s.fraction * 100)} %</Muted>
        </View>
      </Row>
      <View style={{ marginVertical: 8 }}>
        <GoalProgress s={s} />
      </View>
      <Text style={{ color: colors.text, marginBottom: 2 }}>{goalStatusText(g, s)}</Text>
      {!s.reached ? <Muted>{t('Faltan {x}.', { x: money(s.remaining) })}</Muted> : null}
      {s.thisMonth ? <Muted>{t('Este mes: {x}', { x: money(s.thisMonth) })}</Muted> : null}

      {adding ? (
        <ContributionForm g={g} withdraw={adding === 'out'} onDone={() => setAdding(null)} />
      ) : (
        <Row style={{ marginTop: 10, flexWrap: 'wrap' }}>
          {!g.archived ? <Button small title={t('Aportar')} onPress={() => setAdding('in')} /> : null}
          {!g.archived && s.saved > 0 ? <Button small kind="secondary" title={t('Retirar')} onPress={() => setAdding('out')} /> : null}
          <Button small kind="secondary" title={t('Editar')} onPress={onEdit} />
          {g.contributions.length ? (
            <Button
              small
              kind="secondary"
              title={history ? t('Ocultar aportes') : t('Aportes ({n})', { n: g.contributions.length })}
              onPress={() => setHistory(!history)}
            />
          ) : null}
        </Row>
      )}

      {history
        ? contributionsNewestFirst(g).map((c) => (
            <Row key={c.id} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text }}>{formatDay(c.date)}</Text>
                {c.note ? <Muted>{c.note}</Muted> : null}
              </View>
              <Text style={{ color: c.amount < 0 ? colors.danger : colors.text, fontWeight: '600' }}>
                {c.amount > 0 ? '+' : ''}
                {money(c.amount)}
              </Text>
              <Button small kind="secondary" icon="x" title="" accessibilityLabel={t('Quitar')} onPress={() => removeContribution(c.id)} />
            </Row>
          ))
        : null}
    </Card>
  );
}

function ContributionForm({ g, withdraw, onDone }: { g: SavingsGoal; withdraw: boolean; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(localDay(new Date()));
  const [note, setNote] = useState('');
  const n = parseAmount(amount);
  const valid = n != null && n > 0;

  const save = () => {
    if (!valid) return;
    const value = round2(withdraw ? -n : n);
    store.update('savings_goals', g.id, {
      contributions: [...g.contributions, { id: newId(), date, amount: value, note: note.trim() || null }],
    });
    onDone();
  };

  return (
    <View style={{ marginTop: 12 }}>
      <Field
        label={withdraw ? t('Importe retirado ({cur})', { cur: g.currency }) : t('Importe aportado ({cur})', { cur: g.currency })}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder={amountInput(100)}
        autoFocus
      />
      <DateField label={t('Fecha')} value={date} onChange={setDate} />
      <Field label={t('Nota (opcional)')} value={note} onChangeText={setNote} />
      <Row>
        <Button small title={withdraw ? t('Retirar') : t('Aportar')} onPress={save} disabled={!valid} />
        <Button small kind="secondary" title={t('Cancelar')} onPress={onDone} />
      </Row>
    </View>
  );
}

/** Crear o editar un objetivo. Cada cambio se guarda solo; uno nuevo se crea en cuanto tiene nombre y meta. */
export function GoalForm({ goal, onDone }: { goal?: SavingsGoal; onDone: () => void }) {
  const createdId = useRef<string | null>(null);
  const [original] = useState(() => (goal ? { ...goal } : null));
  const [created, setCreated] = useState<string | null>(null);
  const [name, setName] = useState(goal?.name ?? '');
  const [icon, setIcon] = useState(goal?.icon ?? GOAL_ICONS[0]);
  const [target, setTarget] = useState(goal ? amountInput(goal.target) : '');
  const [currency, setCurrency] = useState(goal?.currency ?? store.settings.baseCurrency);
  const [hasDeadline, setHasDeadline] = useState(!!goal?.deadline);
  const [deadline, setDeadline] = useState(
    goal?.deadline ?? localDay(new Date(new Date().getFullYear() + 1, new Date().getMonth(), 1)),
  );
  const [confirm, setConfirm] = useState(false);
  const amount = parseAmount(target);
  const valid = !!name.trim() && amount != null && amount > 0;

  const save = (): SaveResult => {
    const id = createdId.current ?? goal?.id;
    if (!valid) return id ? false : null;
    const fields = {
      name: name.trim(),
      icon,
      target: round2(amount),
      currency,
      deadline: hasDeadline ? deadline : null,
    };
    if (id) {
      if (!store.get('savings_goals', id) || store.get('savings_goals', id)?.deleted_at) return null;
      store.update('savings_goals', id, fields);
    } else {
      createdId.current = store.insert('savings_goals', { id: newId(), ...fields, contributions: [], archived: false }).id;
      setCreated(createdId.current);
    }
    return true;
  };
  const autosave = useAutosave(JSON.stringify([name, icon, target, currency, hasDeadline, deadline]), save);
  const exists = !!(created ?? goal);

  return (
    <Card>
      <Field label={t('Nombre')} value={name} onChangeText={setName} placeholder={t('Ej.: Viaje a Japón, Fondo de emergencia')} autoFocus={!goal} />
      <Label>{t('Ícono')}</Label>
      <ChipRow>
        {GOAL_ICONS.map((i) => (
          <Chip key={i} label="" emoji={i} selected={icon === i} onPress={() => setIcon(i)} />
        ))}
      </ChipRow>
      <Field label={t('Meta')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder={amountInput(1000)} />
      <Label>{t('Moneda')}</Label>
      <View style={{ marginBottom: 12 }}>
        <CurrencyPicker value={currency} onChange={(c) => c && setCurrency(c)} suggested={[store.settings.baseCurrency, goal?.currency]} />
      </View>
      <Row style={{ marginBottom: 8 }}>
        <Switch value={hasDeadline} onValueChange={setHasDeadline} />
        <Text style={{ flex: 1, color: colors.text }}>{t('Con fecha límite')}</Text>
      </Row>
      {hasDeadline ? <DateField label={t('Fecha límite')} value={deadline} onChange={setDeadline} min={localDay(new Date())} /> : null}
      {exists && !valid ? (
        <Text style={{ color: colors.danger, marginBottom: 8 }}>{t('Escribe un nombre y una meta mayor que cero.')}</Text>
      ) : null}
      <AutosaveNote status={autosave.status} waiting={!exists ? t('El objetivo se guarda solo en cuanto tenga nombre y meta.') : null} />
      <Row style={{ marginTop: 4, flexWrap: 'wrap' }}>
        <Button
          title={t('Listo')}
          onPress={async () => {
            if ((await autosave.flush()) !== 'invalid') onDone();
          }}
        />
        {autosave.changed && exists ? (
          <Button
            kind="secondary"
            icon="undo"
            title={original ? t('Deshacer cambios') : t('Descartar objetivo')}
            onPress={() => {
              autosave.cancel();
              if (original) store.update('savings_goals', original.id, original);
              else if (createdId.current) store.remove('savings_goals', createdId.current);
              onDone();
            }}
          />
        ) : null}
      </Row>
      {goal ? (
        <Row style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <Button
            small
            kind="secondary"
            title={goal.archived ? t('Reactivar') : t('Archivar')}
            onPress={() => {
              store.update('savings_goals', goal.id, { archived: !goal.archived });
              onDone();
            }}
          />
          {confirm ? (
            <>
              <Button
                small
                kind="danger"
                title={t('Borrar objetivo')}
                onPress={() => {
                  autosave.cancel();
                  store.remove('savings_goals', goal.id);
                  onDone();
                }}
              />
              <Button small kind="secondary" title={t('Cancelar')} onPress={() => setConfirm(false)} />
            </>
          ) : (
            <Button small kind="secondary" title={t('Borrar')} onPress={() => setConfirm(true)} />
          )}
        </Row>
      ) : null}
      {confirm ? <Muted style={{ marginTop: 6 }}>{t('Se borran también sus aportes. Tus gastos no cambian.')}</Muted> : null}
    </Card>
  );
}
