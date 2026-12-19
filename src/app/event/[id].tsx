import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Pressable, Switch, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { DateField } from '../../components/DateField';
import { DiscoverSheet } from '../../components/DiscoverSheet';
import { EventPhoto } from '../../components/EventPhoto';
import { EventThumb, THUMB } from '../../components/EventThumb';
import { SelectField } from '../../components/SelectField';
import { ExpenseSections } from '../../components/ExpenseSections';
import { PlacePicker } from '../../components/PlacePicker';
import { BarRow, Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen, SectionTitle, styles } from '../../components/ui';
import { goBack } from '../../lib/nav';
import { cityGroups, computeBalance, dailyAverage } from '../../lib/balances';
import { daysBetween } from '../../lib/spread';
import { Analysis, StatTile } from '../../components/Analysis';
import { BudgetCard, DayBudgetList, LimitSheet } from '../../components/Budget';
import { eventBudgetStatus } from '../../lib/budgetWatch';
import { requestNotifyPermission } from '../../lib/notify';
import { currencyForCountry, currencyLabel } from '../../lib/currencies';
import { expensesToCsv } from '../../lib/csv';
import { addDays, formatDay, formatRange, formatShortRange, isValidDay, localDay } from '../../lib/dates';
import { newId, store, useScreenStoreVersion } from '../../lib/db';
import { EMOJI_SUGGESTIONS } from '../../lib/defaults';
import { durationSummary, EVENT_KIND_LABEL, PHOTO_FIT_LABEL, photoFit, eventAmount, eventKind, eventKindLabel, eventStatus, eventCurrency, placeKey, placeLabel, placesFromExpenses, samePlace } from '../../lib/events';
import { Sheet } from '../../components/Sheet';
import { AutosaveNote } from '../../components/AutosaveNote';
import { useAutosave, type SaveResult } from '../../lib/autosave';
import { shareTextFile } from '../../lib/exportFile';
import { formatMoney, parseAmount, plural, round2 } from '../../lib/money';
import { shareFraction } from '../../lib/splits';
import { photoBase64, pickPhoto, savePhoto } from '../../lib/photos';
import { usePhotoCleanup } from '../../lib/photoCleanup';
import { flagFor } from '../../lib/places';
import { fillMissingRates } from '../../lib/sync';
import { EVENT_KINDS, PHOTO_FITS, type EventKind, type PhotoFit, type Place, type TripEvent } from '../../lib/types';
import { t } from '../../lib/i18n';
import { fs, radius } from '../../lib/theme';
import { CategoryBadge, EVENT_KIND_ICONS, iconForEmoji, InlineIcon } from '../../components/Icon';
import { userError } from '../../lib/userError';

const PHOTO_FIT_HINT: Record<PhotoFit, string> = {
  cover: 'Llena el recuadro y recorta lo que sobra.',
  contain: 'Se ve la foto entera; puede quedar un margen.',
  stretch: 'Llena el recuadro deformando la foto.',
};

/** Sugerencias de ícono, sin repetir las que se dibujan con el mismo icono de línea. */
const SUGGESTIONS = EMOJI_SUGGESTIONS.filter(
  (e, i) => !iconForEmoji(e) || EMOJI_SUGGESTIONS.findIndex((o) => iconForEmoji(o) === iconForEmoji(e)) === i,
);

/** Fechas propias de un lugar del evento («3–7 may»), o '' si es todo el evento. */
function placeDates(p: Place, ev: Pick<TripEvent, 'start_date' | 'end_date'>): string {
  if (!p.from && !p.to) return '';
  return formatShortRange(p.from || ev.start_date, p.to || ev.end_date);
}

/** Orden de los lugares: primero los de todo el evento y luego por fecha de llegada. */
function sortPlaces(places: Place[]): Place[] {
  return [...places].sort((a, b) => (a.from ?? '').localeCompare(b.from ?? '') || (a.to ?? '').localeCompare(b.to ?? ''));
}

/** Lugares del evento: cada uno con sus fechas, que se tocan para cambiarlas. */
function PlaceList({ places, start, end, onEdit }: { places: Place[]; start: string; end: string; onEdit: (i: number) => void }) {
  if (!places.length) return null;
  return (
    <View style={{ marginBottom: 8 }}>
      {places.map((p, i) => (
        <Pressable
          key={`${placeKey(p)}:${i}`}
          onPress={() => onEdit(i)}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}
        >
          <Text style={{ fontSize: fs.lg }}>{flagFor(p.country_code, p.country)}</Text>
          <Text style={{ flex: 1, color: colors.text, fontSize: fs.md }}>{placeLabel(p)}</Text>
          <Muted>{placeDates(p, { start_date: start, end_date: end }) || t('Todo el evento')}</Muted>
        </Pressable>
      ))}
    </View>
  );
}

/** Fechas en que se está en un lugar del evento, para sugerir el lugar de los gastos. */
function PlaceDatesSheet({
  place,
  start,
  end,
  onChange,
  onRemove,
  onClose,
}: {
  place: Place | null;
  start: string;
  end: string;
  onChange: (p: Place) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  if (!place) return null;
  const dated = !!(place.from || place.to);
  const from = place.from || start;
  const to = place.to || end;
  return (
    <Sheet visible title={`${flagFor(place.country_code, place.country)} ${placeLabel(place)}`} onClose={onClose}>
      <ChipRow>
        <Chip label={t('Todo el evento')} selected={!dated} onPress={() => onChange({ ...place, from: null, to: null })} />
        <Chip label={t('Solo unos días')} selected={dated} onPress={() => onChange({ ...place, from, to })} />
      </ChipRow>
      {dated ? (
        <Row style={{ alignItems: 'flex-start', marginTop: 8 }}>
          <DateField
            label={t('Llegada')}
            value={from}
            min={start}
            max={end}
            onChange={(v) => onChange({ ...place, from: v, to: to < v ? v : to })}
          />
          <DateField label={t('Salida')} value={to} min={from} max={end} onChange={(v) => onChange({ ...place, from, to: v })} />
        </Row>
      ) : null}
      <Muted style={{ marginTop: 8, marginBottom: 16 }}>
        {t('Los gastos del evento en estas fechas toman este lugar si no tienen otro. Si dos lugares coinciden, manda el de fechas más cortas.')}
      </Muted>
      <Row>
        <Button kind="secondary" title={t('Quitar lugar')} onPress={onRemove} />
        <Button title={t('Listo')} onPress={onClose} />
      </Row>
    </Sheet>
  );
}

/**
 * Lugares del evento con sus fechas: añadir, tocar uno para cambiar sus fechas o
 * quitarlo, y los que aparecen en sus gastos para añadirlos con un toque. Se usa
 * en el formulario y en la propia pantalla del evento, donde se guarda al momento.
 */
function EventPlaces({
  places,
  start,
  end,
  extra,
  extraLabel,
  onChange,
  onAdded,
}: {
  places: Place[];
  start: string;
  end: string;
  extra: Place[];
  extraLabel: string;
  onChange: (places: Place[]) => void;
  onAdded?: (p: Place) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const add = (p: Place) => {
    // el mismo lugar puede repetirse con otras fechas (ida y vuelta), pero no dos veces para todo el evento
    if (places.some((x) => samePlace(x, p) && !x.from && !x.to)) return;
    onChange([...places, { ...p, from: null, to: null }]);
    onAdded?.(p);
  };
  return (
    <>
      <PlaceList places={places} start={start} end={end} onEdit={setEditing} />
      <Button small kind="secondary" title={t('+ Añadir país, región o ciudad')} onPress={() => setPickerOpen(true)} />
      {places.length ? (
        <Muted style={{ marginTop: 8 }}>{t('Toca un lugar para indicar en qué fechas estás allí: así se propone como lugar de los gastos de esos días.')}</Muted>
      ) : null}
      {extra.length ? (
        <View style={{ marginTop: 12 }}>
          <Muted style={{ marginBottom: 6 }}>{extraLabel}</Muted>
          <ChipRow>
            {extra.map((p) => (
              <Chip key={placeKey(p)} label={`+ ${flagFor(p.country_code, p.country)} ${placeLabel(p)}`} onPress={() => add(p)} />
            ))}
          </ChipRow>
        </View>
      ) : null}
      <PlacePicker visible={pickerOpen} onClose={() => setPickerOpen(false)} onPick={add} title={t('Añadir lugar')} />
      <PlaceDatesSheet
        place={editing != null ? (places[editing] ?? null) : null}
        start={start}
        end={end}
        onChange={(p) => onChange(places.map((x, i) => (i === editing ? p : x)))}
        onRemove={() => {
          onChange(places.filter((_, i) => i !== editing));
          setEditing(null);
        }}
        onClose={() => {
          const sorted = sortPlaces(places);
          if (sorted.some((p, i) => p !== places[i])) onChange(sorted);
          setEditing(null);
        }}
      />
    </>
  );
}

/** Formulario del evento: cada cambio se guarda solo; un evento nuevo se crea en cuanto tiene nombre. */
function EventForm({
  ev,
  onDone,
  onRemove,
  onReverted,
}: {
  ev?: TripEvent;
  onDone: (id: string | null) => void;
  onRemove?: () => void;
  /** Se deshicieron los cambios: hay que volver a abrir el formulario con el evento como estaba. */
  onReverted: () => void;
}) {
  const createdId = useRef<string | null>(null);
  const photos = usePhotoCleanup();
  // cómo estaba el evento al abrir el formulario, para deshacer los cambios
  const [original] = useState(() => (ev ? { ...ev } : null));
  const [created, setCreated] = useState<string | null>(null);
  const today = localDay(new Date());
  const [name, setName] = useState(ev?.name ?? '');
  const [icon, setIcon] = useState(ev?.icon ?? '');
  const [kind, setKind] = useState<EventKind | null>(ev ? eventKind(ev) : null);
  const [start, setStart] = useState(ev?.start_date ?? today);
  const [end, setEnd] = useState(ev?.end_date ?? addDays(today, 7));
  const [currency, setCurrency] = useState<string | null>(ev?.base_currency ?? null);
  const [currencyTouched, setCurrencyTouched] = useState(!!ev);
  const [places, setPlaces] = useState<Place[]>(ev?.places ?? []);
  const [note, setNote] = useState(ev?.note ?? '');
  const [outsideGlobal, setOutsideGlobal] = useState(!!ev?.exclude_from_global);
  const [hideFromList, setHideFromList] = useState(!!ev?.hide_from_list);
  const [limit, setLimit] = useState(ev?.budget?.total != null ? String(ev.budget.total).replace('.', ',') : '');
  const [photo, setPhoto] = useState<{ id: string | null; b64: string | null }>({ id: ev?.photo_id ?? null, b64: null });
  const [fit, setFit] = useState<PhotoFit>(ev ? photoFit(ev) : 'cover');
  const [error, setError] = useState<string | null>(null);
  // foto ya cifrada y subida en un guardado anterior (para no subirla dos veces)
  const uploaded = useRef<{ from: string; id: string; group: string | null } | null>(null);
  const groups = store.settings.groups ?? [];
  const [groupId, setGroupId] = useState<string | null>(ev?.group_id ?? null);
  const base = store.settings.baseCurrency;
  const duration = isValidDay(start) && isValidDay(end) && end >= start ? durationSummary(start, end) : '';

  const onPlaceAdded = (p: Place) => {
    // la moneda del primer país se propone como moneda del evento
    if (!currencyTouched && !currency) {
      const c = currencyForCountry(p.country_code);
      if (c && c !== base) setCurrency(c);
    }
  };

  const save = async (): Promise<SaveResult> => {
    const id = createdId.current ?? ev?.id;
    const ev2 = id ? store.get('events', id) : undefined;
    if (id && (!ev2 || ev2.deleted_at)) return null;
    const fail = (msg: string): false => {
      setError(msg);
      return false;
    };
    // un evento nuevo sin nombre todavía no se crea
    if (!ev2 && !name.trim()) return null;
    if (!name.trim()) return fail(t('Ponle un nombre al evento.'));
    if (!isValidDay(start) || !isValidDay(end)) return fail(t('Elige las fechas.'));
    if (end < start) return fail(t('La fecha de fin no puede ser anterior a la de inicio.'));
    const limitValue = limit.trim() ? parseAmount(limit) : null;
    if (limit.trim() && (limitValue == null || limitValue <= 0)) return fail(t('El límite debe ser un importe mayor que cero.'));
    if (ev2?.group_id && groupId !== ev2.group_id && ev2.owner_id && ev2.owner_id !== store.settings.userId)
      return fail(t('Solo quien creó el evento puede cambiar con quién se comparte.'));
    return saveEvent(ev2, limitValue, fail);
  };

  const saveEvent = async (ev: TripEvent | undefined, limitValue: number | null, fail: (msg: string) => false): Promise<SaveResult> => {
    let photoId = photo.id;
    const oldGroup = ev?.group_id ?? null;
    try {
      if (photo.b64 && uploaded.current?.from === photo.b64 && uploaded.current.group === groupId) {
        photoId = uploaded.current.id;
      } else if (photo.b64) {
        photoId = newId();
        await savePhoto(photoId, photo.b64, groupId);
        uploaded.current = { from: photo.b64, id: photoId, group: groupId };
        const me = ev?.owner_id ?? store.settings.userId;
        if (me) photos.add({ id: photoId, owner: me, group: groupId });
        if (ev?.photo_id && ev.owner_id) photos.drop({ id: ev.photo_id, owner: ev.owner_id, group: oldGroup });
      } else if (!photo.id && ev?.photo_id && ev.owner_id) {
        photos.drop({ id: ev.photo_id, owner: ev.owner_id, group: oldGroup });
      } else if (photo.id && ev?.owner_id && groupId !== oldGroup) {
        // al compartir (o dejar de compartir) el evento, la foto se cifra con la nueva clave
        const b64 = await photoBase64(photo.id, ev.owner_id, oldGroup);
        if (b64) {
          photoId = newId();
          await savePhoto(photoId, b64, groupId);
          photos.add({ id: photoId, owner: ev.owner_id, group: groupId });
          photos.drop({ id: photo.id, owner: ev.owner_id, group: oldGroup });
        }
      }
    } catch (e) {
      return fail(userError(e));
    }
    const data = {
      name: name.trim(),
      icon: icon.trim() || null,
      kind,
      start_date: start,
      end_date: end,
      base_currency: currency,
      places,
      photo_id: photoId,
      photo_fit: photoId && fit !== 'cover' ? fit : null,
      note: note.trim() || null,
      budget: limitValue ? { ...(ev?.budget ?? {}), total: limitValue } : null,
      exclude_from_global: outsideGlobal || null,
      hide_from_list: (outsideGlobal && hideFromList) || null,
    };
    if (limitValue && !ev?.budget) void requestNotifyPermission();
    let id: string;
    if (ev) {
      store.update('events', ev.id, { ...data, group_id: groupId });
      id = ev.id;
    } else id = store.insert('events', { id: newId(), ...data, group_id: groupId }).id;
    createdId.current = id;
    setCreated(id);
    // la foto ya está guardada con el evento
    if (photo.b64) setPhoto({ id: photoId, b64: null });
    void fillMissingRates(store).catch(() => undefined);
    setError(null);
    return true;
  };

  const autosave = useAutosave(
    JSON.stringify([name, icon, kind, start, end, currency, places, note, outsideGlobal, hideFromList, limit, photo.id, !!photo.b64, fit, groupId]),
    save,
  );
  const exists = !!(created ?? ev);

  /** Vuelve a como estaba al abrir el formulario; un evento creado aquí se descarta. */
  const revert = () => {
    autosave.cancel();
    photos.revert(original?.photo_id ?? null);
    if (original) {
      store.update('events', original.id, original);
      onReverted();
    } else {
      if (createdId.current) store.remove('events', createdId.current);
      onDone(null);
    }
  };

  return (
    <>
      <Card>
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 64 }}>
            <Label>{t('Ícono')}</Label>
            <TextInput
              value={icon}
              onChangeText={(t) => setIcon([...t].slice(-2).join(''))}
              placeholder="🧳"
              style={[styles.input, { textAlign: 'center', fontSize: fs.xxl, paddingVertical: 6 }]}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={t('Nombre')} value={name} onChangeText={setName} placeholder={t('Ej. Europa 2026')} autoFocus={!ev} />
          </View>
        </Row>
        <ChipRow>
          {SUGGESTIONS.map((e) => (
            <Pressable
              key={e}
              onPress={() => setIcon(e)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityState={{ selected: icon === e }}
              accessibilityLabel={e}
            >
              <CategoryBadge emoji={e} color={icon === e ? colors.primary : colors.muted} size={40} />
            </Pressable>
          ))}
        </ChipRow>
        <SelectField
          label={t('Tipo')}
          value={kind}
          onChange={setKind}
          noneLabel={t('Sin tipo')}
          options={EVENT_KINDS.map((k) => ({ value: k, label: t(EVENT_KIND_LABEL[k]), icon: EVENT_KIND_ICONS[k] }))}
        />
        <Row style={{ alignItems: 'flex-start' }}>
          <DateField
            label={t('Empieza')}
            value={start}
            onChange={(v) => {
              setStart(v);
              if (end < v) setEnd(v);
            }}
          />
          <DateField label={t('Termina')} value={end} onChange={setEnd} min={start} />
        </Row>
        {duration ? <Text style={{ color: colors.text, marginBottom: 12, fontWeight: '600' }}>⏱ {duration}</Text> : null}
        <Muted style={{ marginBottom: 12 }}>{t('Las fechas sirven para sugerir el evento al registrar un gasto. También puedes asignarle gastos de antes (reservas) o de después (pagos pendientes).')}</Muted>
      </Card>

      <Card>
        <Label>{t('Dónde')}</Label>
        <EventPlaces
          places={places}
          start={start}
          end={end}
          extra={ev ? placesFromExpenses({ ...ev, places }, store.all('expenses')) : []}
          extraLabel={t('En tus gastos de este evento aparecen también:')}
          onChange={setPlaces}
          onAdded={onPlaceAdded}
        />
      </Card>

      <Card>
        <Label>{t('Moneda principal del evento')}</Label>
        <CurrencyPicker
          value={currency}
          onChange={(c) => {
            setCurrency(c);
            setCurrencyTouched(true);
          }}
          allowNone
          noneLabel={t('La de siempre ({cur})', { cur: base })}
          suggested={[currency, ...places.map((p) => currencyForCountry(p.country_code)), base, 'USD', 'EUR']}
        />
        <Muted style={{ marginTop: 8 }}>{t('Se propone al añadir gastos al evento y es la moneda en la que se calcula su total.')}</Muted>
      </Card>

      <Card>
        <Field
          label={t('Límite de gasto ({c})', { c: currency ?? base })}
          value={limit}
          onChangeText={setLimit}
          keyboardType="decimal-pad"
          placeholder={t('Opcional')}
        />
        <Muted>
          {t('Lo que no son reservas ni gastos excluidos del promedio se reparte por igual entre los días del evento. Luego puedes ajustar el límite de cada día. Te avisamos al llegar al 80 % y al 100 %.')}
        </Muted>
      </Card>

      <Card>
        <Label>{t('Gastos globales')}</Label>
        <Row>
          <Switch value={outsideGlobal} onValueChange={setOutsideGlobal} accessibilityLabel={t('No contar en los gastos globales')} />
          <Text style={{ color: colors.text, flex: 1 }} onPress={() => setOutsideGlobal(!outsideGlobal)}>
            {t('No contar en los gastos globales')}
          </Text>
        </Row>
        <Muted style={{ marginTop: 6 }}>
          {t('Sus gastos no suman en Hoy, Este mes, el análisis ni Balances (salvo si eliges este evento). Siguen contando en el evento y en su límite.')}
        </Muted>
        {outsideGlobal ? (
          <Row style={{ marginTop: 12 }}>
            <Switch value={hideFromList} onValueChange={setHideFromList} accessibilityLabel={t('Ocultar sus gastos de la lista de Gastos')} />
            <Text style={{ color: colors.text, flex: 1 }} onPress={() => setHideFromList(!hideFromList)}>
              {t('Ocultar sus gastos de la lista de Gastos')}
            </Text>
          </Row>
        ) : null}
      </Card>

      {groups.length ? (
        <Card>
          <SelectField
            label={t('Compartido con')}
            value={groupId}
            noneLabel={t('Solo yo')}
            options={groups.map((g) => ({ value: g.id, label: g.name, icon: 'users' as const }))}
            onChange={setGroupId}
          />
          <Muted>{t('Los miembros del grupo ven el evento y sus gastos compartidos. Los gastos que añadas al evento se repartirán en el grupo por defecto.')}</Muted>
        </Card>
      ) : null}

      <Card>
        <Label>{t('Foto')}</Label>
        {photo.b64 ? (
          <View style={{ marginBottom: 8 }}>
            {/* vista previa de la foto nueva, aún sin subir */}
            <View style={{ height: 160, borderRadius: radius.md, overflow: 'hidden' }}>
              <PreviewImage b64={photo.b64} />
            </View>
          </View>
        ) : photo.id && ev ? (
          <View style={{ marginBottom: 8 }}>
            <EventPhoto photoId={photo.id} ownerId={ev.owner_id ?? ''} groupId={ev.group_id} height={160} />
          </View>
        ) : null}
        {photo.id || photo.b64 ? (
          <View style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ width: THUMB, height: THUMB, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
                <EventThumb ev={{ icon, kind, photo_id: photo.id, owner_id: ev?.owner_id ?? null, group_id: ev?.group_id ?? null }} fit={fit} previewB64={photo.b64} />
              </View>
              <View style={{ flex: 1 }}>
                <SelectField
                  label={t('En la lista')}
                  value={fit}
                  onChange={(f) => setFit(f ?? 'cover')}
                  options={PHOTO_FITS.map((f) => ({ value: f, label: t(PHOTO_FIT_LABEL[f]), hint: t(PHOTO_FIT_HINT[f]) }))}
                />
                <Muted>{t(PHOTO_FIT_HINT[fit])}</Muted>
              </View>
            </View>
          </View>
        ) : null}
        <Row>
          <Button
            small
            kind="secondary"
            title={photo.id || photo.b64 ? t('Cambiar foto') : t('Elegir foto')}
            onPress={async () => {
              const b64 = await pickPhoto();
              if (b64) setPhoto({ id: null, b64 });
            }}
          />
          {photo.id || photo.b64 ? (
            <Button small kind="secondary" title={t('Quitar')} onPress={() => setPhoto({ id: null, b64: null })} />
          ) : null}
        </Row>
        <Muted style={{ marginTop: 8 }}>{t('La foto se cifra en tu dispositivo antes de subirla.')}</Muted>
      </Card>

      <Card>
        <Field label={t('Nota')} value={note} onChangeText={setNote} placeholder={t('Opcional')} />
        {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
        <AutosaveNote status={autosave.status} waiting={!exists ? t('El evento se guarda solo en cuanto le pongas nombre.') : null} />
        <Button
          title={t('Listo')}
          onPress={async () => {
            if ((await autosave.flush()) !== 'invalid') onDone(createdId.current ?? ev?.id ?? null);
          }}
        />
      </Card>
      {autosave.changed && exists ? (
        <>
          <Button kind="secondary" icon="undo" title={original ? t('Deshacer cambios') : t('Descartar evento')} onPress={revert} />
          <View style={{ height: 12 }} />
        </>
      ) : null}
      {onRemove && ev ? (
        <Button
          kind="danger"
          title={t('Eliminar evento')}
          onPress={() => {
            autosave.cancel();
            onRemove();
          }}
        />
      ) : null}
    </>
  );
}

function PreviewImage({ b64 }: { b64: string }) {
  return <Image source={{ uri: `data:image/jpeg;base64,${b64}` }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />;
}

export default function EventScreen() {
  useScreenStoreVersion();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const ev = isNew ? undefined : store.get('events', id);
  const [editing, setEditing] = useState(isNew);
  const [round, setRound] = useState(0);
  const [limitOpen, setLimitOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (!isNew && !ev)
    return (
      <Screen>
        <Muted>{t('Este evento ya no existe.')}</Muted>
      </Screen>
    );

  if (editing || !ev)
    return (
      <Screen>
        <Stack.Screen options={{ title: ev ? t('Editar evento') : t('Nuevo evento') }} />
        <EventForm
          key={round}
          ev={ev}
          onReverted={() => setRound((r) => r + 1)}
          onDone={(newId) => {
            if (ev) setEditing(false);
            else if (newId) router.replace(`/event/${newId}`);
            else goBack('/events');
          }}
          onRemove={
            ev
              ? () => {
                  // los gastos se conservan, solo pierden la asignación
                  for (const e of store.all('expenses').filter((x) => x.event_id === ev.id))
                    store.update('expenses', e.id, { event_id: null });
                  store.remove('events', ev.id);
                  goBack('/events');
                }
              : undefined
          }
        />
      </Screen>
    );

  const cur = eventCurrency(ev, store.settings.baseCurrency);
  const value = (e: Parameters<typeof eventAmount>[0]) => eventAmount(e, ev);
  const expenses = store.all('expenses').filter((e) => e.event_id === ev.id && !e.transfer_to);
  const evGroup = store.group(ev.group_id);
  const me = store.settings.userId;
  const myPart = round2(expenses.filter((e) => store.get('categories', e.category_id)?.kind !== 'income').reduce((s, e) => s + (value(e) ?? 0) * shareFraction(e, me), 0));
  const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events'), cities: cityGroups(store.all('expenses'), store.all('events')) };
  const all = computeBalance(expenses, 'event_phase', lookups, {}, value);
  const today = localDay(new Date());
  const status = eventStatus(ev, today);
  // promedio: solo los días del viaje (hasta hoy si sigue en curso)
  const avgTo = status === 'active' ? today : ev.end_date;
  const totalDays = daysBetween(ev.start_date, ev.end_date);
  const avgDays = status === 'upcoming' ? 0 : daysBetween(ev.start_date, avgTo);
  const during = computeBalance(expenses, 'day', lookups, { from: ev.start_date, to: avgTo }, value);
  const average = dailyAverage(during, avgDays);
  const perDay = computeBalance(expenses, 'day', lookups, { from: ev.start_date, to: ev.end_date }, value);
  const dayRows = [...perDay.rows].sort((a, b) => a.key.localeCompare(b.key));
  const maxDay = Math.max(0, ...dayRows.map((r) => r.total));
  const outside = round2(all.total - perDay.total);
  const todayRow = perDay.rows.find((r) => r.key === today);
  const topDay = dayRows.reduce<(typeof dayRows)[number] | null>((m, r) => (!m || r.total > m.total ? r : m), null);
  const suggestions = placesFromExpenses(ev, expenses);
  const budget = eventBudgetStatus(ev);
  const todayBudget = budget?.days.find((d) => d.day === today);
  const open = (dim: string, key: string, label: string) =>
    router.push({ pathname: '/breakdown', params: { dim, key, label, event: ev.id } });

  return (
    <Screen>
      <Stack.Screen options={{ title: ev.name }} />
      {ev.photo_id ? (
        <View style={{ marginBottom: 12 }}>
          {/* sin cuenta (modo local) el evento no tiene dueño: la foto está solo en el dispositivo */}
          <EventPhoto photoId={ev.photo_id} ownerId={ev.owner_id ?? ''} groupId={ev.group_id} />
        </View>
      ) : null}
      <Card>
        {eventKind(ev) ? (
          <Text style={{ color: colors.text, fontWeight: '600', marginBottom: 4 }}>
            <InlineIcon name={EVENT_KIND_ICONS[eventKind(ev)!]} size={14} color={colors.text} /> {eventKindLabel(ev)}
          </Text>
        ) : null}
        <Muted>
          {formatRange(ev.start_date, ev.end_date)} · {durationSummary(ev.start_date, ev.end_date)} · {currencyLabel(cur)}
        </Muted>
        {all.unconverted ? (
          <Text style={{ color: colors.warn, marginTop: 4 }}>
            {t('{n} aún sin convertir a {cur}.', { n: plural(all.unconverted, 'gasto', 'gastos'), cur })}
          </Text>
        ) : null}
        {evGroup ? (
          <Text style={{ color: colors.text, marginTop: 4 }}>
            <InlineIcon name="users" size={14} color={colors.text} /> {evGroup.name} · {t('tu parte {x}', { x: formatMoney(myPart, cur) })}
          </Text>
        ) : null}
        {ev.exclude_from_global ? (
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            <InlineIcon name="ban" size={14} />{' '}
            {ev.hide_from_list ? t('No cuenta en los gastos globales y sus gastos no salen en la lista.') : t('No cuenta en los gastos globales.')}
          </Text>
        ) : null}
        {ev.note ? <Text style={{ marginTop: 6, color: colors.text }}>{ev.note}</Text> : null}
        <Row style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <Button small title={t('+ Gasto')} onPress={() => router.push(`/expense/new?event=${ev.id}`)} />
          <Button small kind="secondary" title={t('Editar')} onPress={() => setEditing(true)} />
          {!budget ? <Button small kind="secondary" title={t('Poner límite')} onPress={() => setLimitOpen(true)} /> : null}
          <Button
            small
            kind="secondary"
            title={t('Exportar CSV')}
            onPress={() =>
              void shareTextFile(
                `gastos-${ev.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.csv`,
                expensesToCsv(expenses, lookups, { userId: me, groups: store.settings.groups ?? [] }),
              )
            }
          />
        </Row>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12, width: '100%', maxWidth: 720 }}>
        <StatTile wide label={t('Total')} value={formatMoney(all.total, cur)} sub={plural(all.count, 'gasto', 'gastos')} />
        <StatTile
          label={t('Promedio por día')}
          value={status === 'upcoming' ? '—' : formatMoney(average, cur)}
          sub={
            status === 'upcoming'
              ? t('Empieza en {n}', { n: plural(daysBetween(today, ev.start_date) - 1, 'día', 'días') })
              : [
                  status === 'active' ? t('{a} de {b} días', { a: avgDays, b: totalDays }) : plural(totalDays, 'día', 'días'),
                  during.excluded ? t('sin {x} excluidos', { x: formatMoney(during.excluded, cur) }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
          }
        />
        {status === 'active' ? (
          <StatTile
            label={t('Hoy')}
            value={formatMoney(todayRow?.total ?? 0, cur)}
            sub={
              todayBudget
                ? todayBudget.spent > todayBudget.limit
                  ? t('{x} sobre el límite', { x: formatMoney(round2(todayBudget.spent - todayBudget.limit), cur) })
                  : t('quedan {x} de {y}', { x: formatMoney(round2(todayBudget.limit - todayBudget.spent), cur), y: formatMoney(todayBudget.limit, cur) })
                : plural(todayRow?.count ?? 0, 'gasto', 'gastos')
            }
          />
        ) : topDay ? (
          <StatTile label={t('Día de más gasto')} value={formatMoney(topDay.total, cur)} sub={formatDay(topDay.key)} />
        ) : null}
      </View>

      {budget ? (
        <Card>
          <BudgetCard ev={ev} s={budget} onEdit={() => setLimitOpen(true)} />
        </Card>
      ) : null}
      <LimitSheet key={`${ev.id}:${limitOpen}`} ev={ev} visible={limitOpen} onClose={() => setLimitOpen(false)} />

      <Card>
        <SectionTitle>{t('Dónde')}</SectionTitle>
        <EventPlaces
          places={ev.places ?? []}
          start={ev.start_date}
          end={ev.end_date}
          extra={suggestions}
          extraLabel={t('Según tus gastos, añade también:')}
          onChange={(places) => store.update('events', ev.id, { places })}
        />
      </Card>

      {budget ? (
        <Card>
          <DayBudgetList ev={ev} s={budget} onOpen={(d) => open('day', d, formatDay(d))} />
          {outside ? (
            <Muted style={{ marginTop: 6 }}>
              {t('Además, {x} antes o después del viaje (reservas y pagos posteriores).', { x: formatMoney(outside, cur) })}
            </Muted>
          ) : null}
        </Card>
      ) : dayRows.length ? (
        <Card>
          <SectionTitle>{t('Por día')}</SectionTitle>
          {dayRows.map((r) => (
            <BarRow
              key={r.key}
              label={`${formatDay(r.key)}${r.key === today ? ` · ${t('hoy')}` : ''}`}
              value={formatMoney(r.total, cur)}
              fraction={maxDay ? r.total / maxDay : 0}
              onPress={() => open('day', r.key, formatDay(r.key))}
            />
          ))}
          {outside ? (
            <Muted>{t('Además, {x} antes o después del viaje (reservas y pagos posteriores).', { x: formatMoney(outside, cur) })}</Muted>
          ) : null}
        </Card>
      ) : null}

      {all.rows.length ? (
        <Card>
          <Analysis
            expenses={expenses}
            lookups={lookups}
            currency={cur}
            valueOf={value}
            options={[
              { dim: 'category', label: t('Categoría') },
              { dim: 'country', label: t('País') },
              { dim: 'city', label: t('Ciudad') },
              { dim: 'event_phase', label: t('Antes/durante/después') },
              { dim: 'week', label: t('Semana') },
              { dim: 'merchant', label: t('Comercio') },
            ]}
            onOpen={(dim, key, label) => open(dim, key, label)}
          />
        </Card>
      ) : null}

      <Card>
        <SectionTitle
          right={
            <Pressable onPress={() => setDiscoverOpen(true)} hitSlop={8} accessibilityRole="button">
              <Text style={{ color: colors.primary }}>{t('Buscar en estas fechas')}</Text>
            </Pressable>
          }
        >
          {t('Gastos')}
        </SectionTitle>
        {notice ? <Text style={{ color: colors.ok, marginBottom: 6 }}>{notice}</Text> : null}
        <ExpenseSections
          expenses={expenses}
          sorts={evGroup ? ['date', 'category', 'group', 'amount'] : ['date', 'category', 'amount']}
          value={(e) => value(e) ?? 0}
          currency={cur}
          showEvent={false}
        />
        {!expenses.length ? <Muted>{t('Aún no hay gastos en este evento.')}</Muted> : null}
      </Card>
      <DiscoverSheet
        ev={ev}
        visible={discoverOpen}
        onClose={() => setDiscoverOpen(false)}
        onDone={(msg) => {
          setDiscoverOpen(false);
          setNotice(msg);
        }}
      />
    </Screen>
  );
}
