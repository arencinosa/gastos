import { router } from 'expo-router';
import { SelectField } from '../components/SelectField';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { Text, TextInput } from '../components/Text';
import { DateField } from '../components/DateField';
import { Button, Card, colors, Field, Label, Muted, Row, Screen, styles } from '../components/ui';
import { addDays, formatDay, localDay } from '../lib/dates';
import { store, useScreenStoreVersion } from '../lib/db';
import { categoryName, t } from '../lib/i18n';
import { amountInput, formatMoney, parseAmount } from '../lib/money';
import { frequencyLabel, nextDate, RECURRENCE_OPTIONS } from '../lib/recurring';
import type { RecurringExpense } from '../lib/types';
import { Glyph } from '../components/Icon';
import { AutosaveNote } from '../components/AutosaveNote';
import { useAutosave, type SaveResult } from '../lib/autosave';

/** Gastos recurrentes: alquiler, suscripciones, cuotas... */
export default function RecurringScreen() {
  useScreenStoreVersion();
  const items = store
    .all('recurring')
    .sort((a, b) => Number(a.paused) - Number(b.paused) || (nextDate(a) ?? '9999').localeCompare(nextDate(b) ?? '9999'));
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        {t('Cada periodo se anota solo un gasto con los datos de la plantilla. Para crear uno, al añadir o editar un gasto elige cada cuánto se repite. Los gastos ya creados no cambian al editar o terminar la serie.')}
      </Muted>
      <Button title={t('Nuevo gasto recurrente')} onPress={() => router.push('/expense/new')} />
      <View style={{ height: 12 }} />
      {!items.length ? <Muted>{t('Aún no tienes gastos recurrentes.')}</Muted> : null}
      {items.map((r) =>
        editing === r.id ? (
          <RecurringForm key={r.id} r={r} onDone={() => setEditing(null)} />
        ) : (
          <RecurringRow key={r.id} r={r} onEdit={() => setEditing(r.id)} />
        ),
      )}
    </Screen>
  );
}

function RecurringRow({ r, onEdit }: { r: RecurringExpense; onEdit: () => void }) {
  const tpl = r.template;
  const cat = store.get('categories', tpl.category_id) ?? tpl.category_snapshot ?? undefined;
  const group = store.group(tpl.group_id);
  const next = nextDate(r);
  const title = tpl.name || store.get('merchants', tpl.merchant_id)?.name || tpl.merchant_name || (cat ? categoryName(cat) : t('Gasto'));
  const status = r.paused
    ? t('En pausa')
    : next
      ? t('Próximo: {day}', { day: formatDay(next) })
      : t('Terminado');
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Glyph emoji={cat?.icon} fallback="repeat" size={16} color={cat?.color ?? colors.muted} />
            <Text style={{ flexShrink: 1, color: colors.text, fontWeight: '600' }}>{title}</Text>
          </View>
          <Muted>
            {formatMoney(tpl.amount, tpl.currency)} · {frequencyLabel(r.frequency, r.interval)}
            {group ? ` · ${t('Grupo «{name}»', { name: group.name })}` : ''}
          </Muted>
          <Muted>
            {status}
            {r.end_date && next && !r.paused ? ` · ${t('hasta el {day}', { day: formatDay(r.end_date) })}` : ''}
          </Muted>
          {tpl.group_id && !group ? <Muted style={{ color: colors.warn }}>{t('El grupo aún no está en este dispositivo: se anotará al sincronizar.')}</Muted> : null}
        </View>
        <Button small kind="secondary" title={t('Editar')} onPress={onEdit} />
      </Row>
    </Card>
  );
}

function RecurringForm({ r, onDone }: { r: RecurringExpense; onDone: () => void }) {
  // cómo estaba la serie al abrir el formulario, para deshacer los cambios
  const [original] = useState(() => ({ ...r }));
  const [name, setName] = useState(r.template.name ?? '');
  const [amount, setAmount] = useState(amountInput(Math.abs(r.template.amount)));
  const [freq, setFreq] = useState({ frequency: r.frequency, interval: r.interval });
  const [hasEnd, setHasEnd] = useState(!!r.end_date);
  const [end, setEnd] = useState(r.end_date ?? localDay(new Date()));
  const [paused, setPaused] = useState(r.paused);
  const parsed = parseAmount(amount);
  const changesSchedule = freq.frequency !== r.frequency || freq.interval !== r.interval;

  const save = (): SaveResult => {
    if (parsed == null || parsed === 0) return false;
    if (!store.get('recurring', r.id) || store.get('recurring', r.id)?.deleted_at) return null;
    const old = r.template.amount;
    const signed = old < 0 ? -Math.abs(parsed) : Math.abs(parsed);
    // reparto por importes exactos: se escala al nuevo importe
    let split = r.template.split;
    if (split?.mode === 'exact' && old && signed !== old && split.shares.length) {
      const shares = split.shares.map((s) => ({ ...s, value: Math.round(((s.value * signed) / old) * 100) / 100 }));
      // el redondeo se ajusta en el último, para que la suma sea el importe
      const rest = shares.slice(0, -1).reduce((n, s) => n + s.value, 0);
      shares[shares.length - 1].value = Math.round((signed - rest) * 100) / 100;
      split = { ...split, shares };
    }
    const patch: Partial<RecurringExpense> = {
      template: { ...r.template, name: name.trim() || null, amount: signed, split },
      end_date: hasEnd ? end : null,
      paused,
    };
    // al reanudar no se anota lo que tocaba durante la pausa
    const yesterday = addDays(localDay(new Date()), -1);
    if (r.paused && !paused && (!r.last_date || r.last_date < yesterday)) patch.last_date = yesterday;
    if (changesSchedule) {
      // la nueva frecuencia empieza en la próxima repetición que tocaba
      const from = nextDate({ ...r, end_date: null }) ?? localDay(new Date());
      Object.assign(patch, { frequency: freq.frequency, interval: freq.interval, start_date: from, last_date: null });
    }
    store.update('recurring', r.id, patch);
    return true;
  };
  // cada cambio se guarda solo
  const autosave = useAutosave(JSON.stringify([name, amount, freq, hasEnd, end, paused]), save);

  return (
    <Card>
      <Field label={t('Nombre')} value={name} onChangeText={setName} />
      <Label>{t('Importe')}</Label>
      <Row>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          inputMode="decimal"
          style={[styles.input, { flex: 1, minWidth: 0 }]}
        />
        <Text style={{ color: colors.text }}>{r.template.currency}</Text>
      </Row>
      <View style={{ height: 12 }} />
      <SelectField
        label={t('Repetir')}
        value={`${freq.frequency}${freq.interval}`}
        options={RECURRENCE_OPTIONS.map((o) => ({ value: `${o.frequency}${o.interval}`, label: frequencyLabel(o.frequency, o.interval) }))}
        onChange={(v) => {
          const o = RECURRENCE_OPTIONS.find((x) => `${x.frequency}${x.interval}` === v);
          if (o) setFreq(o);
        }}
      />
      {changesSchedule ? (
        <Muted>
          {t('La nueva frecuencia empieza el {day}.', { day: formatDay(nextDate({ ...r, end_date: null }) ?? localDay(new Date())) })}
        </Muted>
      ) : null}
      <Row style={{ marginTop: 12 }}>
        <Switch value={hasEnd} onValueChange={setHasEnd} />
        <Text style={{ color: colors.text, flex: 1 }} onPress={() => setHasEnd(!hasEnd)}>{t('Termina en una fecha')}</Text>
      </Row>
      {hasEnd ? (
        <View style={{ marginTop: 8 }}>
          <DateField value={end} onChange={setEnd} />
        </View>
      ) : null}
      <Row style={{ marginTop: 12, marginBottom: 12 }}>
        <Switch value={paused} onValueChange={setPaused} />
        <Text style={{ color: colors.text, flex: 1 }} onPress={() => setPaused(!paused)}>
          {t('En pausa (no se anota nada hasta reanudarlo)')}
        </Text>
      </Row>
      <Muted style={{ marginBottom: 12 }}>
        {t('Para cambiar la categoría, el lugar o el reparto, edita uno de sus gastos y marca «Aplicar los cambios también a las próximas repeticiones».')}
      </Muted>
      {parsed == null || parsed === 0 ? (
        <Text style={{ color: colors.danger, marginBottom: 8 }}>{t('Escribe un importe válido.')}</Text>
      ) : null}
      <AutosaveNote status={autosave.status} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Button
          title={t('Listo')}
          onPress={async () => {
            if ((await autosave.flush()) !== 'invalid') onDone();
          }}
        />
        {autosave.changed ? (
          <Button
            kind="secondary"
            icon="undo"
            title={t('Deshacer cambios')}
            onPress={() => {
              store.update('recurring', original.id, original);
              setName(original.template.name ?? '');
              setAmount(amountInput(Math.abs(original.template.amount)));
              setFreq({ frequency: original.frequency, interval: original.interval });
              setHasEnd(!!original.end_date);
              setEnd(original.end_date ?? localDay(new Date()));
              setPaused(original.paused);
              autosave.reset();
            }}
          />
        ) : null}
        <Button
          kind="danger"
          title={t('Terminar serie')}
          onPress={() => {
            autosave.cancel();
            store.remove('recurring', r.id);
            onDone();
          }}
        />
      </Row>
    </Card>
  );
}
