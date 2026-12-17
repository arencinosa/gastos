import { useMemo, useState } from 'react';
import { Switch, View } from 'react-native';
import { Text } from './Text';
import { discoverForEvent, eventWindow } from '../lib/assign';
import { formatRange } from '../lib/dates';
import { store } from '../lib/db';
import { t } from '../lib/i18n';
import { plural } from '../lib/money';
import type { TripEvent } from '../lib/types';
import { assignMessage, assignToEvent } from './AssignSheet';
import { ExpenseRow } from './ExpenseRow';
import { Sheet } from './Sheet';
import { Button, Chip, ChipRow, colors, Muted, Row } from './ui';

const RANGES: { key: string; label: string; before: number; after: number }[] = [
  { key: 'event', label: 'Fechas del evento', before: 0, after: 0 },
  { key: 'week', label: 'Una semana antes y después', before: 7, after: 7 },
  { key: 'month', label: 'Desde un mes antes', before: 30, after: 7 },
];

/**
 * Gastos registrados en las fechas de un evento que aún no están en él, para
 * elegir cuáles le pertenecen. Se proponen marcados los que no tienen evento
 * y caen dentro de sus fechas.
 */
export function DiscoverSheet({ ev, visible, onClose, onDone }: { ev: TripEvent; visible: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [rangeKey, setRangeKey] = useState('event');
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [alsoGroup, setAlsoGroup] = useState(true);
  const [busy, setBusy] = useState(false);
  const r = RANGES.find((x) => x.key === rangeKey) ?? RANGES[0];
  const range = eventWindow(ev, r.before, r.after);
  const version = store.getVersion();
  const candidates = useMemo(
    () => (visible ? discoverForEvent(ev, store.all('expenses'), (id) => store.get('events', id), range) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible, ev.id, ev.start_date, ev.end_date, range.from, range.to, version],
  );
  // sin cambios del usuario, quedan marcados los propuestos
  const selected = picked ?? new Set(candidates.filter((c) => c.suggested).map((c) => c.e.id));
  const chosen = candidates.filter((c) => selected.has(c.e.id)).map((c) => c.e);
  const group = store.group(ev.group_id);
  const needsGroup = !!group && chosen.some((e) => e.group_id !== group.id);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const close = () => {
    setPicked(null);
    setRangeKey('event');
    onClose();
  };
  const add = async () => {
    if (busy || !chosen.length) return;
    setBusy(true);
    try {
      const res = await assignToEvent(chosen, ev, needsGroup && alsoGroup ? group! : null);
      setPicked(null);
      onDone(assignMessage(res, ev.name));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title={t('Gastos de estas fechas')}
      onClose={close}
      header={
        <View style={{ paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <ChipRow>
            {RANGES.map((x) => (
              <Chip
                key={x.key}
                label={t(x.label)}
                selected={rangeKey === x.key}
                onPress={() => {
                  setRangeKey(x.key);
                  setPicked(null);
                }}
              />
            ))}
          </ChipRow>
          <Muted style={{ marginBottom: 8 }}>
            {formatRange(range.from, range.to)} · {t('{n} fuera del evento', { n: plural(candidates.length, 'gasto', 'gastos') })}
          </Muted>
          {needsGroup ? (
            <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ color: colors.text, flex: 1 }}>{t('Repartir también en el grupo «{name}»', { name: group!.name })}</Text>
              <Switch value={alsoGroup} onValueChange={setAlsoGroup} />
            </Row>
          ) : null}
          <Button
            title={busy ? t('Guardando…') : t('Añadir {n} al evento', { n: plural(chosen.length, 'gasto', 'gastos') })}
            disabled={busy || !chosen.length}
            onPress={() => void add()}
          />
        </View>
      }
    >
      {candidates.length ? (
        <Muted style={{ marginBottom: 4 }}>{t('Marca los que pertenecen al evento. Los que ya están en otro evento lo indican y se cambiarán de evento.')}</Muted>
      ) : (
        <Muted>{t('No hay más gastos en estas fechas.')}</Muted>
      )}
      {candidates.map((c) => (
        <ExpenseRow key={c.e.id} e={c.e} showDate selected={selected.has(c.e.id)} onPress={() => toggle(c.e.id)} />
      ))}
    </Sheet>
  );
}
