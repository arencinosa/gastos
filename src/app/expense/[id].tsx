import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen, styles } from '../../components/ui';
import { addDays, combineLocal, formatRange, isValidDay, isValidTime, localDay, localTime } from '../../lib/dates';
import { newId, store, useStoreVersion } from '../../lib/db';
import { suggestEvent } from '../../lib/events';
import { fetchRate, fxKey } from '../../lib/fx';
import { currentPlace, type Place } from '../../lib/location';
import { normalizeMerchant } from '../../lib/merchants';
import { COMMON_CURRENCIES, formatMoney, parseAmount, toBase } from '../../lib/money';
import type { Expense } from '../../lib/types';

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export default function ExpenseForm() {
  useStoreVersion();
  const params = useLocalSearchParams<{ id: string; event?: string }>();
  const isNew = params.id === 'new';
  const existing = isNew ? undefined : store.get('expenses', params.id);
  const base = existing?.base_currency ?? store.settings.baseCurrency;

  const now = new Date();
  const [amount, setAmount] = useState(existing ? String(existing.amount).replace('.', ',') : '');
  const [isRefund, setIsRefund] = useState(existing ? existing.amount < 0 : false);
  const [currency, setCurrency] = useState(existing?.currency ?? store.settings.lastCurrency ?? base);
  const [otherCurrency, setOtherCurrency] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.category_id ?? null);
  const [merchant, setMerchant] = useState(store.get('merchants', existing?.merchant_id)?.name ?? '');
  const [merchantFocused, setMerchantFocused] = useState(false);
  const [day, setDay] = useState(existing ? localDay(existing.spent_at) : localDay(now));
  const [time, setTime] = useState(existing ? localTime(existing.spent_at) : localTime(now));
  const [chosenEventId, setEventId] = useState<string | null>(existing ? existing.event_id : (params.event ?? null));
  const [eventTouched, setEventTouched] = useState(!isNew || !!params.event);
  const [note, setNote] = useState(existing?.note ?? '');
  const [place, setPlace] = useState<Partial<Place>>(
    existing
      ? {
          city: existing.city,
          country: existing.country,
          country_code: existing.country_code,
          region: existing.region,
          latitude: existing.latitude ?? undefined,
          longitude: existing.longitude ?? undefined,
        }
      : {},
  );
  const autoLocate = isNew && store.settings.autoLocation;
  const [locStatus, setLocStatus] = useState<'idle' | 'loading' | 'done' | 'failed'>(autoLocate ? 'loading' : 'idle');
  // Tipo de cambio escrito a mano (o el guardado en un gasto existente).
  const [manualRate, setManualRate] = useState<string | null>(
    existing && existing.fx_rate != null && existing.currency !== existing.base_currency ? String(existing.fx_rate) : null,
  );
  const [failedRates, setFailedRates] = useState<Record<string, true>>({});
  const [error, setError] = useState<string | null>(null);
  const changeDay = (d: string) => {
    setDay(d);
    setManualRate(null);
  };

  const categories = store
    .all('categories')
    .filter((c) => !c.archived || c.id === categoryId)
    .sort((a, b) => a.sort_order - b.sort_order);
  const events = store.all('events').sort((a, b) => b.start_date.localeCompare(a.start_date));
  const suggested = isValidDay(day) ? suggestEvent(events, day) : null;

  // Ubicación automática al crear un gasto.
  useEffect(() => {
    if (!autoLocate) return;
    currentPlace().then((p) => {
      if (p) {
        setPlace(p);
        setLocStatus('done');
      } else setLocStatus('failed');
    });
  }, [autoLocate]);

  // Evento sugerido por fecha, mientras el usuario no elija otro.
  const eventId = eventTouched ? chosenEventId : (suggested?.id ?? null);

  // Tipo de cambio de la fecha del gasto (caché local o Frankfurter).
  const rateKey = currency !== base && isValidDay(day) ? fxKey(day, currency, base) : null;
  const cachedRate = rateKey ? store.settings.fxCache[rateKey] : undefined;
  const rateLoading = !!rateKey && manualRate == null && cachedRate == null && !failedRates[rateKey];
  const rateText = currency === base ? '1' : (manualRate ?? (cachedRate != null ? String(cachedRate) : ''));
  useEffect(() => {
    if (!rateLoading || !rateKey) return;
    let cancelled = false;
    withTimeout(fetchRate(day, currency, base), 5000)
      .then((r) => {
        if (!cancelled) store.setSettings({ fxCache: { ...store.settings.fxCache, [rateKey]: r } });
      })
      .catch(() => {
        if (!cancelled) setFailedRates((f) => ({ ...f, [rateKey]: true }));
      });
    return () => {
      cancelled = true;
    };
  }, [rateLoading, rateKey, day, currency, base]);

  const merchantSuggestions = useMemo(() => {
    const term = normalizeMerchant(merchant);
    if (!merchantFocused || !term) return [];
    return store
      .all('merchants')
      .filter((m) => m.normalized_name.includes(term) && m.name !== merchant)
      .slice(0, 5);
  }, [merchant, merchantFocused]);

  const pickMerchant = (name: string) => {
    setMerchant(name);
    setMerchantFocused(false);
    const m = store.all('merchants').find((x) => x.normalized_name === normalizeMerchant(name));
    if (m?.default_category_id && !categoryId) setCategoryId(m.default_category_id);
  };

  const parsedAmount = parseAmount(amount);
  const rate = rateText ? Number(rateText.replace(',', '.')) : null;
  const signed = parsedAmount != null ? (isRefund ? -Math.abs(parsedAmount) : Math.abs(parsedAmount)) : null;
  const baseAmount = signed != null ? toBase(signed, currency, base, rate && rate > 0 ? rate : null) : null;

  const save = () => {
    if (signed == null || signed === 0) return setError('Escribe un importe válido.');
    if (!/^[A-Z]{3}$/.test(currency)) return setError('La moneda debe ser un código de 3 letras, como CAD o USD.');
    if (!isValidDay(day)) return setError('La fecha debe tener el formato AAAA-MM-DD.');
    if (!isValidTime(time)) return setError('La hora debe tener el formato HH:MM.');

    let merchantId: string | null = null;
    const mName = merchant.trim();
    if (mName) {
      const norm = normalizeMerchant(mName) || mName.toLowerCase();
      const found = store.all('merchants').find((m) => m.normalized_name === norm);
      if (found) {
        merchantId = found.id;
        if (categoryId && found.default_category_id !== categoryId)
          store.update('merchants', found.id, { default_category_id: categoryId });
      } else {
        merchantId = store.insert('merchants', {
          id: newId(),
          name: mName,
          normalized_name: norm,
          default_category_id: categoryId,
        }).id;
      }
    }

    const validRate = currency === base ? 1 : rate && rate > 0 ? rate : null;
    const data: Omit<Expense, 'id' | 'owner_id' | 'group_id' | 'created_at' | 'updated_at' | 'deleted_at'> = {
      paid_by: existing?.paid_by ?? store.settings.userId,
      event_id: eventId,
      category_id: categoryId,
      merchant_id: merchantId,
      amount: signed,
      currency,
      base_currency: base,
      fx_rate: validRate,
      amount_base: toBase(signed, currency, base, validRate),
      spent_at: combineLocal(day, time),
      country_code: place.country_code ?? null,
      country: place.country?.trim() || null,
      region: place.region ?? null,
      city: place.city?.trim() || null,
      latitude: place.latitude ?? null,
      longitude: place.longitude ?? null,
      note: note.trim() || null,
      source: existing?.source ?? 'manual',
    };
    if (existing) store.update('expenses', existing.id, data);
    else store.insert('expenses', { id: newId(), ...data });
    store.setSettings({ lastCurrency: currency });
    router.back();
  };

  const remove = () => {
    if (!existing) return;
    store.remove('expenses', existing.id);
    router.back();
  };

  if (!isNew && !existing)
    return (
      <Screen>
        <Muted>Este gasto ya no existe.</Muted>
      </Screen>
    );

  const currencies = Array.from(new Set([base, ...COMMON_CURRENCIES.slice(0, 2), currency]));

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Nuevo gasto' : 'Editar gasto' }} />
      <Card>
        <Label>Importe</Label>
        <TextInput
          value={amount}
          onChangeText={(t) => {
            setAmount(t);
            setError(null);
          }}
          placeholder="0,00"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          inputMode="decimal"
          autoFocus={isNew}
          style={[styles.input, { fontSize: 32, fontWeight: '700', paddingVertical: 12 }]}
        />
        <View style={{ height: 10 }} />
        <ChipRow>
          {currencies.map((c) => (
            <Chip key={c} label={c} selected={currency === c} onPress={() => {
                setCurrency(c);
                setManualRate(null);
              }} />
          ))}
          <TextInput
            value={otherCurrency}
            onChangeText={(t) => {
              const up = t.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
              setOtherCurrency(up);
              if (up.length === 3) {
                setCurrency(up);
                setManualRate(null);
              }
            }}
            placeholder="Otra"
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
            style={[styles.input, { paddingVertical: 6, width: 70, fontSize: 14 }]}
          />
        </ChipRow>
        <Row>
          <Switch value={isRefund} onValueChange={setIsRefund} />
          <Text style={{ color: colors.text }}>Es un reembolso o devolución</Text>
        </Row>
        {currency !== base ? (
          <View style={{ marginTop: 12 }}>
            <Row>
              <Text style={{ color: colors.text }}>1 {currency} =</Text>
              <TextInput
                value={rateText}
                onChangeText={setManualRate}
                placeholder={rateLoading ? 'buscando…' : 'tipo de cambio'}
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                inputMode="decimal"
                style={[styles.input, { paddingVertical: 6, width: 120, fontSize: 14 }]}
              />
              <Text style={{ color: colors.text }}>{base}</Text>
            </Row>
            <Muted style={{ marginTop: 4 }}>
              {baseAmount != null
                ? `≈ ${formatMoney(baseAmount, base)} (tipo de cambio del ${day})`
                : 'Sin tipo de cambio: se calculará al recuperar la conexión.'}
            </Muted>
          </View>
        ) : null}
      </Card>

      <Card>
        <Label>Categoría</Label>
        <ChipRow>
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={`${c.icon ?? ''} ${c.name}`.trim()}
              color={c.color}
              selected={categoryId === c.id}
              onPress={() => setCategoryId(categoryId === c.id ? null : c.id)}
            />
          ))}
        </ChipRow>
        <Field
          label="Comercio"
          value={merchant}
          onChangeText={setMerchant}
          onFocus={() => setMerchantFocused(true)}
          onBlur={() => setTimeout(() => setMerchantFocused(false), 200)}
          placeholder="Ej. Metro, IGA, Uber"
        />
        {merchantSuggestions.length ? (
          <View style={{ marginTop: -6, marginBottom: 12 }}>
            {merchantSuggestions.map((m) => (
              <Pressable key={m.id} onPress={() => pickMerchant(m.name)} style={{ paddingVertical: 8 }}>
                <Text style={{ color: colors.primary }}>{m.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Field label="Nota" value={note} onChangeText={setNote} placeholder="Opcional" />
      </Card>

      <Card>
        <Label>Fecha y hora</Label>
        <Row style={{ marginBottom: 8 }}>
          <TextInput
            value={day}
            onChangeText={changeDay}
            placeholder="AAAA-MM-DD"
            placeholderTextColor={colors.muted}
            style={[styles.input, { flex: 1 }]}
          />
          <TextInput
            value={time}
            onChangeText={setTime}
            placeholder="HH:MM"
            placeholderTextColor={colors.muted}
            style={[styles.input, { width: 90 }]}
          />
        </Row>
        <ChipRow>
          <Chip label="Hoy" selected={day === localDay(new Date())} onPress={() => changeDay(localDay(new Date()))} />
          <Chip
            label="Ayer"
            selected={day === addDays(localDay(new Date()), -1)}
            onPress={() => changeDay(addDays(localDay(new Date()), -1))}
          />
          <Chip label="− 1 día" onPress={() => isValidDay(day) && changeDay(addDays(day, -1))} />
          <Chip label="+ 1 día" onPress={() => isValidDay(day) && changeDay(addDays(day, 1))} />
        </ChipRow>
      </Card>

      <Card>
        <Label>Evento</Label>
        {suggested && eventId !== suggested.id ? (
          <Pressable
            onPress={() => {
              setEventTouched(true);
              setEventId(suggested.id);
            }}
          >
            <Text style={{ color: colors.primary, marginBottom: 8 }}>
              ¿Es del viaje «{suggested.name}»? Toca para asignarlo.
            </Text>
          </Pressable>
        ) : null}
        <ChipRow>
          <Chip
            label="Ninguno"
            selected={!eventId}
            onPress={() => {
              setEventTouched(true);
              setEventId(null);
            }}
          />
          {events.slice(0, 12).map((ev) => (
            <Chip
              key={ev.id}
              label={ev.name}
              selected={eventId === ev.id}
              onPress={() => {
                setEventTouched(true);
                setEventId(ev.id);
              }}
            />
          ))}
        </ChipRow>
        {eventId ? (
          <Muted>
            {(() => {
              const ev = store.get('events', eventId);
              if (!ev) return '';
              const where = day < ev.start_date ? 'antes del viaje (reserva)' : day > ev.end_date ? 'después del viaje (pago posterior)' : 'durante el viaje';
              return `${formatRange(ev.start_date, ev.end_date)} · este gasto cuenta como ${where}`;
            })()}
          </Muted>
        ) : null}
      </Card>

      <Card>
        <Label>Lugar</Label>
        {locStatus === 'loading' ? <Muted style={{ marginBottom: 8 }}>Obteniendo ubicación…</Muted> : null}
        {locStatus === 'failed' ? (
          <Muted style={{ marginBottom: 8 }}>No se pudo obtener la ubicación. Puedes escribirla.</Muted>
        ) : null}
        <Row>
          <View style={{ flex: 1 }}>
            <Field
              placeholder="Ciudad"
              value={place.city ?? ''}
              onChangeText={(t) => setPlace({ ...place, city: t })}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              placeholder="País"
              value={place.country ?? ''}
              onChangeText={(t) => setPlace({ ...place, country: t, country_code: null })}
            />
          </View>
        </Row>
        {!isNew || !store.settings.autoLocation ? (
          <Button
            small
            kind="secondary"
            title="Usar mi ubicación actual"
            onPress={() => {
              setLocStatus('loading');
              currentPlace().then((p) => {
                if (p) {
                  setPlace(p);
                  setLocStatus('done');
                } else setLocStatus('failed');
              });
            }}
          />
        ) : null}
      </Card>

      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
      <Button title="Guardar" onPress={save} disabled={signed == null} />
      {existing ? (
        <View style={{ marginTop: 12 }}>
          <Button kind="danger" title="Eliminar gasto" onPress={remove} />
        </View>
      ) : null}
    </Screen>
  );
}
