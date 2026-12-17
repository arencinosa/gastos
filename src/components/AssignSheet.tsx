import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Text } from './Text';
import { eventPatch, groupBlock, groupPatch } from '../lib/assign';
import { formatRange } from '../lib/dates';
import { newId, store } from '../lib/db';
import { t } from '../lib/i18n';
import { plural } from '../lib/money';
import { deletePhoto, photoBase64, savePhoto } from '../lib/photos';
import { fillMissingRates } from '../lib/sync';
import type { Expense, GroupInfo, TripEvent } from '../lib/types';
import { Glyph, Icon, type IconName } from './Icon';
import { Sheet } from './Sheet';
import { Button, colors, Muted, Row } from './ui';
import { fs } from '../lib/theme';

export interface AssignResult {
  changed: number;
  /** Gastos que no se pudieron mover de grupo (de otro miembro, pagos...). */
  skipped: number;
  /** Gastos modificados. */
  ids: Set<string>;
}

/** Resumen corto del resultado, para mostrar tras la acción. */
export function assignMessage(r: AssignResult, target: string): string {
  const parts: string[] = [];
  if (r.changed) parts.push(t('{n} en «{name}»', { n: plural(r.changed, 'gasto', 'gastos'), name: target }));
  else if (!r.skipped) parts.push(t('Nada que cambiar: ya estaban en «{name}»', { name: target }));
  if (r.skipped) parts.push(t('{n} sin mover: solo quien creó un gasto puede cambiar su grupo', { n: plural(r.skipped, 'gasto', 'gastos') }));
  return parts.join('. ') + '.';
}

/** Pasa los gastos a un evento (o los saca de su evento con null). */
export async function assignToEvent(expenses: Expense[], ev: TripEvent | null, alsoGroup: GroupInfo | null): Promise<AssignResult> {
  const ids = new Set<string>();
  let skipped = 0;
  for (const e of expenses) {
    const patch = eventPatch(e, ev);
    if (patch) {
      store.update('expenses', e.id, patch);
      ids.add(e.id);
    }
  }
  if (alsoGroup) {
    const r = await assignToGroup(expenses.map((e) => store.get('expenses', e.id) ?? e), alsoGroup, false);
    skipped = r.skipped;
    for (const id of r.ids) ids.add(id);
  }
  void fillMissingRates(store).catch(() => undefined);
  return { changed: ids.size, skipped, ids };
}

/** Comparte los gastos en un grupo (o los deja como solo tuyos con null). */
export async function assignToGroup(expenses: Expense[], group: GroupInfo | null, fill = true): Promise<AssignResult> {
  const me = store.settings.userId;
  const ids = new Set<string>();
  let skipped = 0;
  const lookup = {
    category: (id: string | null) => store.get('categories', id),
    merchant: (id: string | null) => store.get('merchants', id)?.name ?? null,
  };
  for (const e of expenses) {
    const patch = groupPatch(e, group, me, lookup);
    if (!patch) continue;
    if (groupBlock(e, me)) {
      skipped++;
      continue;
    }
    // el recibo se cifra con la clave del gasto: al cambiar de grupo se vuelve a cifrar
    if (e.receipt_id && e.owner_id) {
      try {
        const b64 = await photoBase64(e.receipt_id, e.owner_id, e.group_id);
        if (b64) {
          const id = newId();
          await savePhoto(id, b64, group?.id ?? null);
          void deletePhoto(e.receipt_id, e.owner_id, e.group_id).catch(() => undefined);
          patch.receipt_id = id;
        }
      } catch {
        skipped++;
        continue;
      }
    }
    store.update('expenses', e.id, patch);
    ids.add(e.id);
  }
  if (fill) void fillMissingRates(store).catch(() => undefined);
  return { changed: ids.size, skipped, ids };
}

function Option({
  label,
  sub,
  onPress,
  emoji,
  icon,
}: {
  label: string;
  sub?: string;
  onPress: () => void;
  emoji?: string | null;
  icon?: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon ? <Icon name={icon} size={18} color={colors.muted} /> : emoji ? <Glyph emoji={emoji} size={18} color={colors.muted} /> : null}
        <Text style={{ fontSize: fs.lg, color: colors.text, flexShrink: 1 }}>{label}</Text>
      </View>
      {sub ? <Text style={{ fontSize: fs.xs, color: colors.muted, marginTop: 2 }}>{sub}</Text> : null}
    </Pressable>
  );
}

/** Hoja para elegir el evento o el grupo al que pasar los gastos seleccionados. */
export function AssignSheet({
  mode,
  expenses,
  onClose,
  onDone,
}: {
  mode: 'event' | 'group' | null;
  expenses: Expense[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [pendingEvent, setPendingEvent] = useState<TripEvent | null>(null);
  const [alsoGroup, setAlsoGroup] = useState(true);
  const [busy, setBusy] = useState(false);
  const n = plural(expenses.length, 'gasto', 'gastos');
  const close = () => {
    setPendingEvent(null);
    onClose();
  };
  const run = async (fn: () => Promise<AssignResult>, target: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      onDone(assignMessage(r, target));
    } finally {
      setBusy(false);
      setPendingEvent(null);
    }
  };
  const pickEvent = (ev: TripEvent | null) => {
    // evento compartido: se pregunta si repartir también los gastos en su grupo
    if (ev && store.group(ev.group_id) && expenses.some((e) => e.group_id !== ev.group_id)) {
      setAlsoGroup(true);
      setPendingEvent(ev);
      return;
    }
    void run(() => assignToEvent(expenses, ev, null), ev ? ev.name : t('Sin evento'));
  };

  const events = store.all('events').sort((a, b) => b.start_date.localeCompare(a.start_date));
  const groups = store.settings.groups ?? [];
  const pendingGroup = pendingEvent ? store.group(pendingEvent.group_id) : undefined;

  return (
    <Sheet
      visible={mode != null}
      title={mode === 'group' ? t('Compartir {n} en…', { n }) : t('Añadir {n} a…', { n })}
      onClose={close}
    >
      {busy ? <Muted style={{ marginBottom: 8 }}>{t('Guardando…')}</Muted> : null}
      {mode === 'event' && pendingEvent && pendingGroup ? (
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Glyph emoji={pendingEvent.icon ?? '🧳'} size={18} color={colors.muted} />
            <Text style={{ fontSize: fs.lg, color: colors.text, flexShrink: 1 }}>{pendingEvent.name}</Text>
          </View>
          <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={{ color: colors.text, flex: 1 }}>{t('Repartir también en el grupo «{name}»', { name: pendingGroup.name })}</Text>
            <Switch value={alsoGroup} onValueChange={setAlsoGroup} />
          </Row>
          <Muted style={{ marginBottom: 12 }}>
            {t('Se reparten a partes iguales entre todos los miembros. Puedes cambiar el reparto de cada gasto después.')}
          </Muted>
          <Button
            title={t('Añadir')}
            disabled={busy}
            onPress={() => void run(() => assignToEvent(expenses, pendingEvent, alsoGroup ? pendingGroup : null), pendingEvent.name)}
          />
          <View style={{ height: 8 }} />
          <Button kind="secondary" title={t('Volver')} onPress={() => setPendingEvent(null)} />
        </View>
      ) : mode === 'event' ? (
        <View>
          {events.map((ev) => (
            <Option
              key={ev.id}
              label={ev.name} emoji={ev.icon ?? '🧳'}
              sub={[formatRange(ev.start_date, ev.end_date), store.group(ev.group_id) ? t('Grupo «{name}»', { name: store.group(ev.group_id)!.name }) : null]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => pickEvent(ev)}
            />
          ))}
          {!events.length ? <Muted style={{ marginBottom: 8 }}>{t('Aún no tienes eventos. Créalos en la pestaña Eventos.')}</Muted> : null}
          <Option label={t('Quitar del evento')} onPress={() => pickEvent(null)} />
        </View>
      ) : mode === 'group' ? (
        <View>
          {groups.map((g) => (
            <Option
              key={g.id}
              label={g.name} icon="users"
              sub={plural(g.members.length, 'miembro', 'miembros')}
              onPress={() => void run(() => assignToGroup(expenses, g), g.name)}
            />
          ))}
          <Option label={t('Solo mío')} sub={t('Deja de compartirlos')} onPress={() => void run(() => assignToGroup(expenses, null), t('Solo mío'))} />
          <Muted style={{ marginTop: 12 }}>
            {t('Se reparten a partes iguales entre todos los miembros. Puedes cambiar el reparto de cada gasto después.')}
          </Muted>
        </View>
      ) : null}
    </Sheet>
  );
}
