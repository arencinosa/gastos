import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { ExpenseRow } from '../../components/ExpenseRow';
import { BarRow, Button, Card, colors, Field, Muted, Row, Screen, SectionTitle } from '../../components/ui';
import { computeBalance } from '../../lib/balances';
import { expensesToCsv } from '../../lib/csv';
import { addDays, formatRange, isValidDay, localDay } from '../../lib/dates';
import { newId, store, useStoreVersion } from '../../lib/db';
import { shareTextFile } from '../../lib/exportFile';
import { formatMoney, plural } from '../../lib/money';

export default function EventScreen() {
  useStoreVersion();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const ev = isNew ? undefined : store.get('events', id);
  const [editing, setEditing] = useState(isNew);
  const today = localDay(new Date());
  const [name, setName] = useState(ev?.name ?? '');
  const [start, setStart] = useState(ev?.start_date ?? today);
  const [end, setEnd] = useState(ev?.end_date ?? addDays(today, 7));
  const [note, setNote] = useState(ev?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  if (!isNew && !ev)
    return (
      <Screen>
        <Muted>Este evento ya no existe.</Muted>
      </Screen>
    );

  const save = () => {
    if (!name.trim()) return setError('Ponle un nombre al evento.');
    if (!isValidDay(start) || !isValidDay(end)) return setError('Las fechas deben tener el formato AAAA-MM-DD.');
    if (end < start) return setError('La fecha de fin no puede ser anterior a la de inicio.');
    const data = { name: name.trim(), start_date: start, end_date: end, note: note.trim() || null };
    if (ev) {
      store.update('events', ev.id, data);
      setEditing(false);
    } else {
      const created = store.insert('events', { id: newId(), base_currency: null, ...data });
      router.replace(`/event/${created.id}`);
    }
  };

  if (editing || !ev)
    return (
      <Screen>
        <Stack.Screen options={{ title: ev ? 'Editar evento' : 'Nuevo evento' }} />
        <Card>
          <Field label="Nombre" value={name} onChangeText={setName} placeholder="Ej. Viaje a Cuba" autoFocus={isNew} />
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="Empieza" value={start} onChangeText={setStart} placeholder="AAAA-MM-DD" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Termina" value={end} onChangeText={setEnd} placeholder="AAAA-MM-DD" />
            </View>
          </Row>
          <Field label="Nota" value={note} onChangeText={setNote} placeholder="Opcional" />
          <Muted style={{ marginBottom: 12 }}>
            Las fechas sirven para sugerir el evento al registrar un gasto. Puedes asignarle también gastos de antes
            (reservas) o de después (pagos pendientes).
          </Muted>
          {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
          <Button title="Guardar" onPress={save} />
          {ev ? (
            <View style={{ marginTop: 8 }}>
              <Button kind="secondary" title="Cancelar" onPress={() => setEditing(false)} />
            </View>
          ) : null}
        </Card>
        {ev ? (
          <Button
            kind="danger"
            title="Eliminar evento"
            onPress={() => {
              // los gastos se conservan, solo pierden la asignación
              for (const e of store.all('expenses').filter((x) => x.event_id === ev.id))
                store.update('expenses', e.id, { event_id: null });
              store.remove('events', ev.id);
              router.back();
            }}
          />
        ) : null}
      </Screen>
    );

  const base = store.settings.baseCurrency;
  const expenses = store.all('expenses').filter((e) => e.event_id === ev.id);
  const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
  const phases = computeBalance(expenses, 'event_phase', lookups);
  const byCat = computeBalance(expenses, 'category', lookups);
  const byCity = computeBalance(expenses, 'city', lookups);
  const days = Math.round((Date.parse(ev.end_date) - Date.parse(ev.start_date)) / 86400000) + 1;
  const during = phases.rows.find((r) => r.key === '1')?.total ?? 0;

  return (
    <Screen>
      <Stack.Screen options={{ title: ev.name }} />
      <Card>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>{formatMoney(phases.total, base)}</Text>
        <Muted>
          {formatRange(ev.start_date, ev.end_date)} · {days} días · {plural(expenses.length, 'gasto', 'gastos')} · media durante el viaje{' '}
          {formatMoney(during / days, base)}/día
        </Muted>
        {phases.unconverted ? (
          <Text style={{ color: colors.warn, marginTop: 4 }}>
            {plural(phases.unconverted, 'gasto', 'gastos')} aún sin convertir a {base}.
          </Text>
        ) : null}
        {ev.note ? <Text style={{ marginTop: 6, color: colors.text }}>{ev.note}</Text> : null}
        <Row style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <Button small title="+ Gasto" onPress={() => router.push(`/expense/new?event=${ev.id}`)} />
          <Button small kind="secondary" title="Editar" onPress={() => setEditing(true)} />
          <Button
            small
            kind="secondary"
            title="Exportar CSV"
            onPress={() =>
              void shareTextFile(
                `gastos-${ev.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.csv`,
                expensesToCsv(expenses, lookups),
              )
            }
          />
        </Row>
      </Card>

      {phases.rows.length ? (
        <Card>
          <SectionTitle>Antes, durante y después</SectionTitle>
          {phases.rows.map((r) => (
            <BarRow
              key={r.key}
              label={r.label}
              value={formatMoney(r.total, base)}
              fraction={phases.total ? r.total / Math.max(...phases.rows.map((x) => x.total)) : 0}
              sub={plural(r.count, 'gasto', 'gastos')}
            />
          ))}
        </Card>
      ) : null}

      {byCat.rows.length ? (
        <Card>
          <SectionTitle>Por categoría</SectionTitle>
          {byCat.rows.map((r) => (
            <BarRow
              key={r.key}
              label={`${r.icon ?? ''} ${r.label}`.trim()}
              value={formatMoney(r.total, base)}
              color={r.color}
              fraction={r.total / (byCat.rows[0]?.total || 1)}
            />
          ))}
        </Card>
      ) : null}

      {byCity.rows.length > 1 ? (
        <Card>
          <SectionTitle>Por ciudad</SectionTitle>
          {byCity.rows.map((r) => (
            <BarRow key={r.key} label={r.label} value={formatMoney(r.total, base)} fraction={r.total / (byCity.rows[0]?.total || 1)} />
          ))}
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Gastos</SectionTitle>
        {expenses
          .sort((a, b) => b.spent_at.localeCompare(a.spent_at))
          .map((e) => (
            <ExpenseRow key={e.id} e={e} showEvent={false} />
          ))}
        {!expenses.length ? <Muted>Aún no hay gastos en este evento.</Muted> : null}
      </Card>
    </Screen>
  );
}
