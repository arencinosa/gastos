import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { budgetId, levelTone, pacePerDay, type BudgetStatus, type CategoryBudgetStatus, type DayBudget } from '../lib/budget';
import { eventBudgetStatus, monthCategoryBudgets, openAlert, yearCategoryBudgets, setInAppAlertListener, type InAppAlert } from '../lib/budgetWatch';
import { formatDay, formatMonth, localDay, localMonth } from '../lib/dates';
import { store } from '../lib/db';
import { eventCurrency, eventStatus } from '../lib/events';
import { categoryName, t } from '../lib/i18n';
import { formatMoney, parseAmount, plural, round2 } from '../lib/money';
import { notifyPermission, requestNotifyPermission, type NotifyPermission } from '../lib/notify';
import type { EventBudget, TripEvent } from '../lib/types';
import { Sheet } from './Sheet';
import { Button, colors, Field, Muted, Row, SectionTitle } from './ui';
import { fs, radius } from '../lib/theme';
import { Icon, InlineIcon } from './Icon';
import { AutosaveNote } from './AutosaveNote';
import { useAutosave, type SaveResult } from '../lib/autosave';

export const toneColor = (spent: number, limit: number): string => {
  const t = levelTone(spent, limit);
  return t === 'over' ? colors.danger : t === 'warn' ? colors.warn : colors.ok;
};

/** Barra de progreso de lo gastado frente al límite. */
export function Progress({ spent, limit, height = 10 }: { spent: number; limit: number; height?: number }) {
  const f = limit > 0 ? Math.min(1, Math.max(0, spent / limit)) : spent > 0 ? 1 : 0;
  return (
    <View style={{ height, backgroundColor: colors.border, borderRadius: height / 2, overflow: 'hidden' }}>
      <View style={{ width: `${f * 100}%`, height, backgroundColor: toneColor(spent, limit), borderRadius: height / 2 }} />
    </View>
  );
}

const amountText = (n: number | undefined) => (n == null ? '' : String(n).replace('.', ','));

/** Pide el límite total del evento. Se guarda solo al escribirlo. */
export function LimitSheet({ ev, visible, onClose }: { ev: TripEvent; visible: boolean; onClose: () => void }) {
  const cur = eventCurrency(ev, store.settings.baseCurrency);
  const [text, setText] = useState(amountText(ev.budget?.total));
  // el límite al abrir, para deshacer los cambios
  const [original] = useState(() => ev.budget ?? null);
  const [error, setError] = useState<string | null>(null);
  const save = (budget: EventBudget | null) => {
    const current = store.get('events', ev.id);
    store.update('events', ev.id, { budget });
    if (budget && !current?.budget) void requestNotifyPermission();
  };
  const autosave = useAutosave(text, (): SaveResult => {
    if (!text.trim()) return null;
    const n = parseAmount(text);
    if (n == null || n <= 0) {
      setError(t('Escribe un importe mayor que cero.'));
      return false;
    }
    save({ ...(store.get('events', ev.id)?.budget ?? {}), total: n });
    return true;
  });
  const done = async () => {
    if ((await autosave.flush()) !== 'invalid') onClose();
  };
  return (
    <Sheet visible={visible} title={t('Límite del evento')} onClose={() => void done()}>
      <Field
        label={t('Límite total ({c})', { c: cur })}
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(null);
        }}
        keyboardType="decimal-pad"
        placeholder={t('Ej. 3000')}
        autoFocus
      />
      <Muted style={{ marginBottom: 12 }}>
        {t('Cuenta todo lo del evento, también reservas y pagos posteriores. Lo que queda tras las reservas y los gastos excluidos del promedio se reparte por igual entre los días; luego puedes ajustar cada día.')}
      </Muted>
      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
      <AutosaveNote status={autosave.status} />
      <Button title={t('Listo')} onPress={() => void done()} />
      {autosave.changed ? (
        <>
          <View style={{ height: 8 }} />
          <Button
            kind="secondary"
            icon="undo"
            title={t('Deshacer cambios')}
            onPress={() => {
              autosave.cancel();
              store.update('events', ev.id, { budget: original });
              onClose();
            }}
          />
        </>
      ) : null}
      {ev.budget ? (
        <>
          <View style={{ height: 8 }} />
          <Button
            kind="secondary"
            title={t('Quitar límite')}
            onPress={() => {
              autosave.cancel();
              save(null);
              onClose();
            }}
          />
        </>
      ) : null}
    </Sheet>
  );
}

/** Ajusta a mano el límite de un día, o lo devuelve al reparto automático. */
function DayLimitSheet({ ev, day, onClose }: { ev: TripEvent; day: DayBudget | null; onClose: () => void }) {
  if (!day) return null;
  // uno nuevo por día, para que el guardado automático empiece desde el límite de ese día
  return <DayLimitEditor key={day.day} ev={ev} day={day} onClose={onClose} />;
}

function DayLimitEditor({ ev, day, onClose }: { ev: TripEvent; day: DayBudget; onClose: () => void }) {
  const cur = eventCurrency(ev, store.settings.baseCurrency);
  const [text, setText] = useState(amountText(day.limit));
  const [error, setError] = useState<string | null>(null);
  // los límites al abrir, para deshacer los cambios
  const [original] = useState(() => store.get('events', ev.id)?.budget ?? null);
  const others = () => Object.fromEntries(Object.entries(store.get('events', ev.id)?.budget?.days ?? {}).filter(([d]) => d !== day.day));
  const setDays = (days: Record<string, number>) => {
    const budget = store.get('events', ev.id)?.budget;
    if (budget) store.update('events', ev.id, { budget: { total: budget.total, days } });
  };
  const autosave = useAutosave(text, (): SaveResult => {
    if (!text.trim()) return null;
    const n = parseAmount(text);
    if (n == null || n < 0) {
      setError(t('Escribe un importe (0 o más).'));
      return false;
    }
    setDays({ ...others(), [day.day]: n });
    return true;
  });
  const done = async () => {
    if ((await autosave.flush()) !== 'invalid') onClose();
  };
  const manual = day.manual || autosave.status === 'saved';
  return (
    <Sheet visible title={t('Límite del {d}', { d: formatDay(day.day) })} onClose={() => void done()}>
      <Field
        label={t('Límite del día ({c})', { c: cur })}
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(null);
        }}
        keyboardType="decimal-pad"
        autoFocus
      />
      <Muted style={{ marginBottom: 12 }}>
        {t('Los días que no ajustes se reparten lo que quede, a partes iguales. Gastado ese día: {x}.', { x: formatMoney(day.spent, cur) })}
      </Muted>
      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
      <AutosaveNote status={autosave.status} />
      <Button title={t('Listo')} onPress={() => void done()} />
      {autosave.changed ? (
        <>
          <View style={{ height: 8 }} />
          <Button
            kind="secondary"
            icon="undo"
            title={t('Deshacer cambios')}
            onPress={() => {
              autosave.cancel();
              store.update('events', ev.id, { budget: original });
              onClose();
            }}
          />
        </>
      ) : null}
      {manual ? (
        <>
          <View style={{ height: 8 }} />
          <Button
            kind="secondary"
            title={t('Volver al reparto automático')}
            onPress={() => {
              autosave.cancel();
              setDays(others());
              onClose();
            }}
          />
        </>
      ) : null}
    </Sheet>
  );
}

/** Resumen del límite del evento, en su pantalla. */
export function BudgetCard({ ev, s, onEdit }: { ev: TripEvent; s: BudgetStatus; onEdit: () => void }) {
  const cur = eventCurrency(ev, store.settings.baseCurrency);
  const fmt = (n: number) => formatMoney(n, cur);
  const today = localDay(new Date());
  const pace = eventStatus(ev, today) === 'active' ? pacePerDay(s, today) : null;
  const auto = s.days.filter((d) => !d.manual);
  const pct = s.limit > 0 ? Math.round((s.spent / s.limit) * 100) : 0;
  return (
    <View>
      <SectionTitle right={<Button small kind="secondary" title={t('Cambiar')} onPress={onEdit} />}>{t('Límite')}</SectionTitle>
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={{ color: colors.text, fontSize: fs.md }}>
          <Text style={{ fontWeight: '800' }}>{fmt(s.spent)}</Text> {t('de {x}', { x: fmt(s.limit) })}
        </Text>
        <Text style={{ color: toneColor(s.spent, s.limit), fontWeight: '700' }}>{t('{p} %', { p: pct })}</Text>
      </Row>
      <Progress spent={s.spent} limit={s.limit} />
      <Text style={{ color: s.remaining < 0 ? colors.danger : colors.text, marginTop: 6, fontWeight: '600' }}>
        {s.remaining < 0 ? t('{x} por encima del límite', { x: fmt(-s.remaining) }) : t('Quedan {x}', { x: fmt(s.remaining) })}
      </Text>
      {pace != null ? (
        <Text style={{ color: colors.text, marginTop: 4 }}>
          {t('Para no pasarte: {x} por día el resto del viaje.', { x: fmt(pace) })}
        </Text>
      ) : null}
      <Muted style={{ marginTop: 6 }}>
        {s.reserved
          ? t('{x} son reservas, pagos fuera de las fechas o gastos excluidos del promedio; quedan {y} para el día a día.', { x: fmt(s.reserved), y: fmt(Math.max(0, s.pool)) }) + ' '
          : ''}
        {auto.length
          ? (auto.length === s.days.length
              ? t('Cada día: {x}', { x: fmt(auto[0].limit) })
              : t('Días sin ajustar ({n}): {x}', { n: auto.length, x: fmt(auto[0].limit) })) +
            (auto.some((d) => d.limit !== auto[0].limit) ? ' ' + t('aprox.') : '') +
            '.'
          : t('Todos los días están ajustados a mano.')}
      </Muted>
      {s.overAllocated ? (
        <Text style={{ color: colors.warn, marginTop: 4 }}>
          {t('Los días ajustados a mano suman más de lo disponible para el día a día ({x}).', { x: fmt(s.pool) })}
        </Text>
      ) : null}
      {s.unconverted ? (
        <Text style={{ color: colors.warn, marginTop: 4 }}>
          {t('{n} aún sin convertir a {c} no cuentan todavía.', { n: plural(s.unconverted, 'gasto', 'gastos'), c: cur })}
        </Text>
      ) : null}
      {store.settings.budgetAlerts !== false ? <NotifyPermissionPrompt /> : null}
    </View>
  );
}

/**
 * Lista de días con su límite. En modo ajuste, tocar un día abre su límite;
 * si no, abre el desglose del día.
 */
export function DayBudgetList({ ev, s, onOpen }: { ev: TripEvent; s: BudgetStatus; onOpen: (day: string) => void }) {
  const cur = eventCurrency(ev, store.settings.baseCurrency);
  const fmt = (n: number) => formatMoney(n, cur);
  const today = localDay(new Date());
  const [adjusting, setAdjusting] = useState(false);
  const [editing, setEditing] = useState<DayBudget | null>(null);
  return (
    <View>
      <SectionTitle
        right={<Button small kind={adjusting ? 'primary' : 'secondary'} title={adjusting ? t('Listo') : t('Ajustar límites')} onPress={() => setAdjusting(!adjusting)} />}
      >
        {t('Por día')}
      </SectionTitle>
      {adjusting ? <Muted style={{ marginBottom: 8 }}>{t('Toca un día para cambiar su límite.')}</Muted> : null}
      {s.days.map((d) => {
        const over = round2(d.spent - d.limit);
        return (
          <Pressable
            key={d.day}
            onPress={() => (adjusting ? setEditing(d) : d.spent ? onOpen(d.day) : setEditing(d))}
            style={({ pressed }) => ({ marginBottom: 12, opacity: pressed ? 0.6 : d.day > today && !d.spent ? 0.75 : 1 })}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, gap: 8 }}>
              <Text style={{ flex: 1, color: colors.text, fontSize: fs.md, fontWeight: d.day === today ? '700' : '400' }} numberOfLines={1}>
                {formatDay(d.day)}
                {d.day === today ? ` · ${t('hoy')}` : ''}
              </Text>
              <Text style={{ color: colors.text, fontSize: fs.md }}>
                <Text style={{ fontWeight: '600' }}>{fmt(d.spent)}</Text>
                <Text style={{ color: colors.muted }}>
                  {' '}
                  / {fmt(d.limit)}
                  {d.manual ? (
                    <>
                      {' '}
                      <InlineIcon name="pencil" size={12} />
                    </>
                  ) : null}
                  {adjusting ? '  ›' : d.spent ? '  ›' : ''}
                </Text>
              </Text>
            </View>
            <Progress spent={d.spent} limit={d.limit} height={8} />
            {over > 0 ? <Text style={{ color: colors.danger, fontSize: fs.xs, marginTop: 2 }}>{t('{x} por encima', { x: fmt(over) })}</Text> : null}
          </Pressable>
        );
      })}
      <Muted>
        <InlineIcon name="pencil" size={12} />
        {` ${t('Límite ajustado a mano. Lo excluido del promedio no cuenta en el límite del día.')}`}
      </Muted>
      <DayLimitSheet ev={ev} day={editing} onClose={() => setEditing(null)} />
    </View>
  );
}

/** Aviso en Inicio para los eventos en curso con límite. */
export function BudgetBanner() {
  const today = localDay(new Date());
  const items = store
    .all('events')
    .filter((ev) => ev.budget && eventStatus(ev, today) === 'active')
    .map((ev) => ({ ev, s: eventBudgetStatus(ev) }))
    .filter((x): x is { ev: TripEvent; s: BudgetStatus } => !!x.s);
  if (!items.length) return null;
  return (
    <View style={{ marginBottom: 8 }}>
      {items.map(({ ev, s }) => {
        const cur = eventCurrency(ev, store.settings.baseCurrency);
        const fmt = (n: number) => formatMoney(n, cur);
        const day = s.days.find((d) => d.day === today);
        return (
          <Pressable
            key={ev.id}
            onPress={() => router.push(`/event/${ev.id}`)}
            style={({ pressed }) => ({
              backgroundColor: colors.card,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 12,
              marginBottom: 8,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                {ev.icon ? (
                  <>
                    <InlineIcon emoji={ev.icon} size={14} />{' '}
                  </>
                ) : null}
                {ev.name}
              </Text>
              <Text style={{ color: colors.muted }}>›</Text>
            </Row>
            {day ? (
              <View style={{ marginBottom: 6 }}>
                <Row style={{ justifyContent: 'space-between', marginBottom: 3 }}>
                  <Text style={{ color: colors.muted, fontSize: fs.sm }}>{t('Hoy')}</Text>
                  <Text style={{ color: toneColor(day.spent, day.limit), fontSize: fs.sm, fontWeight: '600' }}>
                    {fmt(day.spent)} / {fmt(day.limit)}
                  </Text>
                </Row>
                <Progress spent={day.spent} limit={day.limit} height={6} />
              </View>
            ) : null}
            <Row style={{ justifyContent: 'space-between', marginBottom: 3 }}>
              <Text style={{ color: colors.muted, fontSize: fs.sm }}>{t('Viaje')}</Text>
              <Text style={{ color: toneColor(s.spent, s.limit), fontSize: fs.sm, fontWeight: '600' }}>
                {fmt(s.spent)} / {fmt(s.limit)}
              </Text>
            </Row>
            <Progress spent={s.spent} limit={s.limit} height={6} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Presupuestos del mes y del año en curso (total y por categoría), en Inicio. */
export function CategoryBudgetBanner() {
  const month = monthCategoryBudgets();
  const year = yearCategoryBudgets();
  if (!month.length && !year.length) return null;
  const now = localMonth(new Date());
  return (
    <>
      {month.length ? <PeriodBudgetCard title={t('Presupuestos de {m}', { m: formatMonth(now) })} list={month} /> : null}
      {year.length ? <PeriodBudgetCard title={t('Presupuestos de {m}', { m: now.slice(0, 4) })} list={year} /> : null}
    </>
  );
}

function PeriodBudgetCard({ title, list }: { title: string; list: CategoryBudgetStatus[] }) {
  const fmt = (n: number) => formatMoney(n, store.settings.baseCurrency);
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 12,
        marginBottom: 8,
      }}
    >
      <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
          {title}
        </Text>
        <Pressable onPress={() => router.push('/categories')} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: colors.primary, fontSize: fs.sm }}>{t('Editar')}</Text>
        </Pressable>
      </Row>
      {list.map((s) => (
        <Pressable
          key={budgetId(s)}
          onPress={() => openAlert({ categoryId: s.category?.id, period: s.period })}
          style={({ pressed }) => ({ marginTop: 6, opacity: pressed ? 0.7 : 1 })}
        >
          <Row style={{ justifyContent: 'space-between', marginBottom: 3 }}>
            <Text style={{ color: s.category ? colors.muted : colors.text, fontWeight: s.category ? '400' : '600', fontSize: fs.sm, flex: 1 }} numberOfLines={1}>
              {s.category ? (
                <>
                  {s.category.icon ? (
                    <>
                      <InlineIcon emoji={s.category.icon} size={13} color={s.category.color ?? undefined} />{' '}
                    </>
                  ) : null}
                  {categoryName(s.category)}
                </>
              ) : (
                t('Todos los gastos')
              )}
            </Text>
            <Text style={{ color: toneColor(s.spent, s.limit), fontSize: fs.sm, fontWeight: '600' }}>
              {fmt(s.spent)} / {fmt(s.limit)}
            </Text>
          </Row>
          <Progress spent={s.spent} limit={s.limit} height={6} />
        </Pressable>
      ))}
    </View>
  );
}

/** Muestra los avisos de límites dentro de la app, arriba, hasta tocarlos o a los 10 s. */
export function AlertHost() {
  const [items, setItems] = useState<(InAppAlert & { id: number })[]>([]);
  useEffect(() => {
    let n = 0;
    setInAppAlertListener((a) => {
      const id = ++n;
      setItems((xs) => [...xs, { ...a, id }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 10000);
    });
    return () => setInAppAlertListener(null);
  }, []);
  if (!items.length) return null;
  return (
    <View style={{ position: 'absolute', top: 48, left: 12, right: 12, alignItems: 'center', gap: 8 }} pointerEvents="box-none">
      {items.map((a) => (
        <Pressable
          key={a.id}
          accessibilityRole="alert"
          onPress={() => {
            setItems((xs) => xs.filter((x) => x.id !== a.id));
            a.onPress?.();
          }}
          style={{
            width: '100%',
            maxWidth: 480,
            backgroundColor: colors.toast,
            borderWidth: 1,
            borderColor: colors.toastBorder,
            borderRadius: radius.md,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="bell" size={16} color="#fff" />
            <Text style={{ flexShrink: 1, color: '#fff', fontWeight: '700', fontSize: fs.md }}>{a.title}</Text>
          </View>
          <Text style={{ color: '#fff', fontSize: fs.md, marginTop: 2 }}>{a.body}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Botón para activar las notificaciones si aún no hay permiso. Tiene que
 * pedirse con un toque: los navegadores ignoran la petición si no.
 */
export function NotifyPermissionPrompt({ compact }: { compact?: boolean }) {
  const [perm, setPerm] = useState<NotifyPermission | null>(null);
  useEffect(() => {
    void notifyPermission().then(setPerm);
  }, []);
  if (!perm || perm === 'granted') return null;
  if (perm === 'unsupported')
    return <Muted style={{ marginTop: 6 }}>{t('Este navegador no admite notificaciones: los avisos se muestran dentro de la app.')}</Muted>;
  if (perm === 'denied')
    return (
      <Text style={{ color: colors.warn, marginTop: 6 }}>
        {t('Las notificaciones están bloqueadas para esta app. Actívalas en los ajustes del sistema o del navegador; mientras tanto, los avisos se muestran dentro de la app.')}
      </Text>
    );
  return (
    <View style={{ marginTop: 8 }}>
      {compact ? null : <Muted style={{ marginBottom: 6 }}>{t('Este dispositivo aún no tiene permiso para notificar.')}</Muted>}
      <Button
        small
        kind="secondary"
        icon="bell"
        title={t('Activar notificaciones')}
        onPress={async () => {
          await requestNotifyPermission();
          setPerm(await notifyPermission());
        }}
      />
    </View>
  );
}
