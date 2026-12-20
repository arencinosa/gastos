import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SelectField } from '../../components/SelectField';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Switch, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { hasAutoRate } from '../../lib/currencies';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { DateField } from '../../components/DateField';
import { duplicateReasonText } from '../../components/DuplicateReason';
import { PlacePicker, placeFromGeo } from '../../components/PlacePicker';
import { ReceiptCapture, ReceiptViewer, type PendingReceipt, type ReceiptResult } from '../../components/ReceiptCapture';
import { draftFromSplit, splitFromDraft, SplitEditor, type SplitDraft } from '../../components/SplitEditor';
import { showUndo } from '../../components/Hint';
import { Button, Card, Chip, ChipRow, colors, Field, Label, Muted, Row, Screen, styles } from '../../components/ui';
import { addDays, combineLocal, formatDay, formatMonth, formatRange, isValidDay, isValidTime, localDay, localMonth, localTime } from '../../lib/dates';
import { newId, store, useScreenStoreVersion } from '../../lib/db';
import { placeFields, placeKey, placeLabel, placeOf, placesOnDay, samePlace, suggestEvent, suggestPlace } from '../../lib/events';
import { fetchRate, fxKey } from '../../lib/fx';
import { currentPlace } from '../../lib/location';
import { normalizeMerchant } from '../../lib/merchants';
import { photoBase64, savePhoto } from '../../lib/photos';
import { usePhotoCleanup } from '../../lib/photoCleanup';
import { formatTags, parseTags, tagKey, tagsInUse, toggleTagText } from '../../lib/tags';
import { findDuplicates } from '../../lib/receipts';
import { obviousOriginal, refundCandidates, refundsOf } from '../../lib/refunds';
import { amountInput, amountPlaceholder, decimalInput, formatMoney, parseAmount, toBase } from '../../lib/money';
import { flagFor, geocodeAddress, merchantAt } from '../../lib/places';
import { addressKey } from '../../lib/receiptText';
import { mapsUrl } from '../../lib/maps';
import { parentHref } from '../../lib/nav';
import { resolveCountryCode } from '../../lib/countries';
import { currencyForCountry, proposedCurrency } from '../../lib/currencies';
import { validateSplit } from '../../lib/splits';
import { fillMissingRates } from '../../lib/sync';
import { findTemplate, markTemplateUsed, saveTemplate, sortTemplates, templateShare } from '../../lib/templates';
import { frequencyLabel, generateRecurring, RECURRENCE_OPTIONS, templateFrom } from '../../lib/recurring';
import { restoreExpense, trashExpense } from '../../lib/trash';
import { dropPagesOf, hasMoreShared, sharedFor, sharedProgress, type SharedItem } from '../../lib/sharedReceipts';
import type { Category, Expense, ExpenseTemplate, Place, RecurringFrequency } from '../../lib/types';
import { categoryName, t } from '../../lib/i18n';
import { fs } from '../../lib/theme';
import { Icon, InlineIcon } from '../../components/Icon';
import { IconButton } from '../../components/IconPicker';
import { NewCategoryForm } from '../../components/NewCategory';
import { AutosaveNote } from '../../components/AutosaveNote';
import { useAutosave, type SaveResult } from '../../lib/autosave';
import { localExpensePlace } from '../../lib/placeNames';
import { userError } from '../../lib/userError';

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/** Cierra el formulario; sin historial (página recargada) vuelve al evento, al grupo o a la lista. */
function close(params: { event?: string; group?: string }) {
  if (router.canGoBack()) router.back();
  else router.replace(parentHref('expense/[id]', params) as never);
}

type ExpensePlace = Pick<Expense, 'city' | 'region' | 'country' | 'country_code' | 'latitude' | 'longitude' | 'address' | 'postal_code'>;

const placeToExpense = (p: Place): ExpensePlace => ({ ...placeFields(p), address: null, postal_code: null });

const NO_PLACE: ExpensePlace = {
  city: null,
  region: null,
  country: null,
  country_code: null,
  latitude: null,
  longitude: null,
  address: null,
  postal_code: null,
};


/** Al deshacer los cambios, el formulario se vuelve a abrir desde cero con el gasto como estaba. */
export default function ExpenseScreen() {
  const [round, setRound] = useState(0);
  // cada recibo compartido de una tanda abre un formulario nuevo
  const { shared } = useLocalSearchParams<{ shared?: string }>();
  return <ExpenseForm key={`${round}-${shared ?? ''}`} onReverted={() => setRound((r) => r + 1)} />;
}

function ExpenseForm({ onReverted }: { onReverted: () => void }) {
  const version = useScreenStoreVersion();
  const params = useLocalSearchParams<{ id: string; event?: string; group?: string; scan?: string; template?: string; shared?: string }>();
  const isNew = params.id === 'new';
  // recibo que llegó por el menú Compartir (HP Smart, Canon PRINT…) y cuál es de la tanda
  const [sharedStart] = useState(() => (isNew && params.shared ? sharedFor(params.shared) : null));
  const [sharedItem, setSharedItem] = useState<SharedItem | null>(sharedStart?.item ?? null);
  const [sharedAt, setSharedAt] = useState(sharedStart?.at ?? null);
  const [sharedPage, setSharedPage] = useState<{ page: number; pages: number; pdfUri: string } | null>(null);
  // un gasto nuevo se crea solo en cuanto tiene importe; desde ahí los cambios lo actualizan
  const createdId = useRef<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const shownId = created ?? (isNew ? null : params.id);
  const existing = shownId ? store.get('expenses', shownId) : undefined;
  const base = existing?.base_currency ?? store.settings.baseCurrency;

  const now = new Date();
  const [name, setName] = useState(existing?.name ?? '');
  const [nameFocused, setNameFocused] = useState(false);
  const [amount, setAmount] = useState(existing ? amountInput(Math.abs(existing.amount)) : '');
  const [isRefund, setIsRefund] = useState(existing ? existing.amount < 0 : false);
  // reembolso: el gasto que devuelve (no cuenta en su mes, se descuenta de ese)
  const [refundOf, setRefundOf] = useState<string | null>(existing?.refund_of ?? null);
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(existing?.currency ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.category_id ?? null);
  // la lista de categorías se abre al pulsar el ícono junto al nombre
  const [pickingCat, setPickingCat] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [merchant, setMerchant] = useState(store.get('merchants', existing?.merchant_id)?.name ?? existing?.merchant_name ?? '');
  const [merchantFocused, setMerchantFocused] = useState(false);
  const [day, setDay] = useState(existing ? localDay(existing.spent_at) : localDay(now));
  const [time, setTime] = useState(existing ? localTime(existing.spent_at) : localTime(now));
  const [chosenEventId, setEventId] = useState<string | null>(existing ? existing.event_id : (params.event ?? null));
  const [eventTouched, setEventTouched] = useState(!isNew || !!params.event);
  const [note, setNote] = useState(existing?.note ?? '');
  const [tagsText, setTagsText] = useState(formatTags(existing?.tags));
  const [spread, setSpread] = useState((existing?.spread_days ?? 1) > 1);
  const [spreadText, setSpreadText] = useState(String(Math.max(existing?.spread_days ?? 2, 2)));
  const [noAverage, setNoAverage] = useState(!!existing?.exclude_from_average);
  // Lugar elegido a mano, leído de un recibo o el del gasto guardado.
  const [chosenPlace, setChosenPlace] = useState<ExpensePlace>({
    city: existing?.city ?? null,
    region: existing?.region ?? null,
    country: existing?.country ?? null,
    country_code: existing?.country_code ?? null,
    latitude: existing?.latitude ?? null,
    longitude: existing?.longitude ?? null,
    address: existing?.address ?? null,
    postal_code: existing?.postal_code ?? null,
  });
  // dirección del recibo que se está situando en el mapa (para no pisar un lugar elegido después)
  const geocoding = useRef<string | null>(null);
  /** Lo que el lector propuso como comercio y la dirección del recibo, para aprender de las correcciones al guardar. */
  const receiptGuess = useRef<{ merchant: string | null; address: string | null; postalCode: string | null } | null>(null);
  const [placeOpen, setPlaceOpen] = useState(false);
  // En un gasto nuevo, mientras no se elija otro, el lugar sale del GPS o del evento.
  const [placeChosen, setPlaceChosen] = useState(!isNew);
  const [gpsPlace, setGpsPlace] = useState<ExpensePlace | null>(null);
  const pickPlace = (p: ExpensePlace) => {
    setPlaceChosen(true);
    setChosenPlace(p);
  };
  const autoLocate = isNew && store.settings.autoLocation;
  const [locStatus, setLocStatus] = useState<'idle' | 'loading' | 'done' | 'failed'>(autoLocate ? 'loading' : 'idle');
  // Tipo de cambio escrito a mano (o el guardado en un gasto existente).
  const [manualRate, setManualRate] = useState<string | null>(
    existing && existing.fx_rate != null && existing.currency !== existing.base_currency ? decimalInput(existing.fx_rate) : null,
  );
  const [failedRates, setFailedRates] = useState<Record<string, true>>({});
  const [error, setError] = useState<string | null>(null);
  // Fase 2: grupo (undefined = el del evento), quién pagó y reparto.
  const me = store.settings.userId;
  const groups = store.settings.groups ?? [];
  const [chosenGroupId, setGroupId] = useState<string | null | undefined>(existing ? existing.group_id : (params.group ?? undefined));
  const [paidBy, setPaidBy] = useState<string | null>(existing?.paid_by ?? me);
  const [splitDraft, setSplitDraft] = useState<SplitDraft | null>(null);
  // Fase 4: recibo adjunto (el guardado, o uno nuevo pendiente de cifrar y subir).
  const [receiptId, setReceiptId] = useState<string | null>(existing?.receipt_id ?? null);
  const [receiptMime, setReceiptMime] = useState<string>(existing?.receipt_mime ?? 'image/jpeg');
  const [pendingReceipt, setPendingReceipt] = useState<PendingReceipt | null>(null);
  const [source, setSource] = useState<Expense['source']>(existing?.source ?? 'manual');
  const [scanned, setScanned] = useState(false);
  // recibo ya cifrado y subido en un guardado anterior (para no subirlo dos veces)
  const uploaded = useRef<{ from: PendingReceipt; id: string } | null>(null);
  const photos = usePhotoCleanup();
  // cómo estaba el gasto al abrir el formulario, para deshacer los cambios
  const [original] = useState(() => (existing ? { ...existing } : null));
  // serie creada desde este formulario: los cambios siguientes también van a sus próximas repeticiones
  const seriesHere = useRef(false);
  // Plantilla usada para rellenar el gasto (se anota al guardarlo) y aviso al guardar una.
  const [templateId, setTemplateId] = useState<string | null>(null);
  /** Las plantillas se abren desde la fila de arriba, junto a escáner, cámara y archivo. */
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateMsg, setTemplateMsg] = useState<string | null>(null);
  // Gasto recurrente: la serie de la que sale este gasto, o la que se crea al guardar.
  const series = store.get('recurring', existing?.recurring_id);
  const activeSeries = series && !series.deleted_at ? series : undefined;
  const [repeat, setRepeat] = useState<{ frequency: RecurringFrequency; interval: number } | null>(null);
  const [applyToSeries, setApplyToSeries] = useState(false);
  const [seriesBefore] = useState(() => (activeSeries ? { ...activeSeries } : null));
  const changeDay = (d: string) => {
    setDay(d);
    setManualRate(null);
  };

  const allCategories = store
    .all('categories')
    .filter((c) => !c.archived || c.id === categoryId)
    .sort((a, b) => a.sort_order - b.sort_order);
  const expenseCats = allCategories.filter((c) => c.kind !== 'income');
  const incomeCats = allCategories.filter((c) => c.kind === 'income');
  const events = store.all('events').sort((a, b) => b.start_date.localeCompare(a.start_date));
  const suggested = isValidDay(day) ? suggestEvent(events, day) : null;
  // etiquetas ya usadas, para añadirlas con un toque (las más usadas primero)
  const knownTags = useMemo(() => tagsInUse(store.all('expenses')).slice(0, 12).map((x) => x.tag), []);
  const typedTags = parseTags(tagsText);

  // Ubicación automática al crear un gasto.
  useEffect(() => {
    if (!autoLocate) return;
    currentPlace().then((p) => {
      if (p) {
        setGpsPlace(placeToExpense(placeFromGeo(p)));
        setLocStatus('done');
      } else setLocStatus('failed');
    });
  }, [autoLocate]);

  // Evento sugerido por fecha, mientras el usuario no elija otro.
  const eventId = eventTouched ? chosenEventId : (suggested?.id ?? null);
  const event = store.get('events', eventId);
  const eventCur = event?.base_currency ?? null;
  // Lugar sugerido por el evento según la fecha (sus lugares pueden tener fechas propias).
  const eventPlace = isNew && event && isValidDay(day) ? suggestPlace(event, day) : null;
  // el GPS manda en los gastos de hoy (es donde estás); en los de otro día, el lugar del evento
  const placeFromEvent = !placeChosen && !!eventPlace && !(gpsPlace && day === localDay(now));
  const place: ExpensePlace = placeChosen
    ? chosenPlace
    : placeFromEvent && eventPlace
      ? placeToExpense(eventPlace)
      : (gpsPlace ?? NO_PLACE);
  // Otros lugares del evento ese día, para elegirlos con un toque.
  const dayPlaces = event && isValidDay(day) ? placesOnDay(event, day) : [];
  const groupId = chosenGroupId !== undefined ? chosenGroupId : (event?.group_id ?? null);
  const group = store.group(groupId);
  const draft = group
    ? (splitDraft ?? draftFromSplit(existing?.group_id === group.id ? existing.split : null, group))
    : null;
  // Moneda: la elegida o leída del recibo; si no, la del lugar; si no, la del evento, la última o la principal.
  // En un gasto ya guardado, la suya (chosenCurrency empieza con ella).
  const placeCountry = isNew ? resolveCountryCode(place.country_code, place.country) : null;
  const currency = proposedCurrency({
    chosen: chosenCurrency,
    placeCountry,
    eventCurrency: eventCur,
    last: store.settings.lastCurrency,
    base,
  });
  // sin conversión automática (p. ej. CUP) no se busca el tipo de cambio: se escribe a mano
  const autoRate = hasAutoRate(currency) && hasAutoRate(base);

  // Tipo de cambio de la fecha del gasto (caché local o Frankfurter).
  const rateKey = currency !== base && autoRate && isValidDay(day) ? fxKey(day, currency, base) : null;
  const cachedRate = rateKey ? store.settings.fxCache[rateKey] : undefined;
  const rateLoading = !!rateKey && manualRate == null && cachedRate == null && !failedRates[rateKey];
  const rateText = currency === base ? '1' : (manualRate ?? (cachedRate != null ? decimalInput(cachedRate) : ''));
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

  // Tipo de cambio a la moneda del evento, si es distinta.
  const eventRateKey =
    eventCur && eventCur !== currency && eventCur !== base && isValidDay(day) ? fxKey(day, currency, eventCur) : null;
  const eventRate = eventRateKey ? store.settings.fxCache[eventRateKey] : undefined;
  useEffect(() => {
    if (!eventRateKey || eventRate != null || !eventCur) return;
    let cancelled = false;
    withTimeout(fetchRate(day, currency, eventCur), 5000)
      .then((r) => {
        if (!cancelled) store.setSettings({ fxCache: { ...store.settings.fxCache, [eventRateKey]: r } });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [eventRateKey, eventRate, day, currency, eventCur]);

  const nameSuggestions = useMemo(() => {
    const term = name.trim().toLowerCase();
    if (!nameFocused || term.length < 2) return [];
    const seen = new Set<string>();
    const out: Expense[] = [];
    for (const e of store.all('expenses').sort((a, b) => b.spent_at.localeCompare(a.spent_at))) {
      const n = e.name?.trim();
      if (!n || seen.has(n.toLowerCase()) || !n.toLowerCase().includes(term) || n === name) continue;
      seen.add(n.toLowerCase());
      out.push(e);
      if (out.length >= 5) break;
    }
    return out;
  }, [name, nameFocused]);

  const templates = isNew ? sortTemplates(store.all('expense_templates')) : [];

  /** Rellena el formulario con los datos de una plantilla; fecha, hora, lugar y evento siguen siendo los de ahora. */
  const applyTemplate = (tpl: ExpenseTemplate) => {
    setShowTemplates(false);
    setTemplateId(tpl.id);
    setTemplateMsg(null);
    setError(null);
    setName(tpl.name);
    setNameFocused(false);
    if (tpl.amount != null) {
      setAmount(amountInput(Math.abs(tpl.amount)));
      setIsRefund(tpl.amount < 0);
    } else {
      setAmount('');
      setIsRefund(false);
    }
    if (tpl.currency) {
      setChosenCurrency(tpl.currency);
      setManualRate(null);
    }
    setCategoryId(tpl.category_id && store.get('categories', tpl.category_id) ? tpl.category_id : null);
    setMerchant(tpl.merchant_name ?? '');
    setNote(tpl.note ?? '');
    setSpread((tpl.spread_days ?? 1) > 1);
    setSpreadText(String(Math.max(tpl.spread_days ?? 2, 2)));
    setNoAverage(!!tpl.exclude_from_average);
    const share = templateShare(tpl, groups);
    if (share) {
      setGroupId(share.group.id);
      setSplitDraft(share.split ? draftFromSplit(share.split, share.group) : null);
      setPaidBy(share.paidBy ?? me);
    } else if (!params.group) {
      // plantilla personal (o de un grupo que ya no tienes): sin grupo salvo el del evento
      setGroupId(tpl.share_group_id ? null : undefined);
      setSplitDraft(null);
    }
  };

  // Abierto desde la lista de plantillas: se aplica una sola vez, en el primer render.
  const [paramTemplateDone, setParamTemplateDone] = useState(false);
  if (!paramTemplateDone && isNew && params.template) {
    setParamTemplateDone(true);
    const tpl = store.get('expense_templates', params.template);
    if (tpl && !tpl.deleted_at) applyTemplate(tpl);
  }

  const pickName = (e: Expense) => {
    setName(e.name ?? '');
    setNameFocused(false);
    if (!categoryId && e.category_id) setCategoryId(e.category_id);
    if (!merchant && e.merchant_id) setMerchant(store.get('merchants', e.merchant_id)?.name ?? '');
  };

  const merchantSuggestions = useMemo(() => {
    const term = normalizeMerchant(merchant);
    if (!merchantFocused || !term) return [];
    return store
      .all('merchants')
      .filter((m) => m.normalized_name.includes(term) && m.name !== merchant)
      .slice(0, 5);
  }, [merchant, merchantFocused]);

  const pickMerchant = (mName: string) => {
    setMerchant(mName);
    setMerchantFocused(false);
    const m = store.all('merchants').find((x) => x.normalized_name === normalizeMerchant(mName));
    if (m?.default_category_id && !categoryId) setCategoryId(m.default_category_id);
  };

  const applyReceipt = ({ fields, file, source: src, note: subject, text: readText }: ReceiptResult) => {
    if (file) {
      setPendingReceipt(file);
      setReceiptMime(file.mime);
    }
    setSource(src);
    if (subject && !note.trim()) setNote(subject);
    if (!fields) return;
    receiptGuess.current = { merchant: fields.merchant, address: fields.address, postalCode: fields.postalCode };
    setScanned(true);
    setError(null);
    if (!isNew) {
      // gasto ya guardado: el recibo solo completa lo que falta
      if (fields.merchant && !merchant.trim()) setMerchant(fields.merchant);
      if (fields.categoryId && !categoryId) setCategoryId(fields.categoryId);
      if (fields.name && !name.trim()) setName(fields.name);
      return;
    }
    if (fields.amount != null) setAmount(amountInput(fields.amount));
    setIsRefund(fields.isRefund);
    if (fields.currency) {
      setChosenCurrency(fields.currency);
      setManualRate(null);
    }
    if (fields.day) changeDay(fields.day);
    if (fields.time) setTime(fields.time);
    if (fields.merchant) setMerchant(fields.merchant);
    if (fields.name) setName(fields.name);
    if (fields.categoryId) setCategoryId(fields.categoryId);
    if (fields.countryCode || fields.city || fields.address || fields.postalCode) {
      let country: string | null = null;
      try {
        country = fields.countryCode ? (new Intl.DisplayNames(['es'], { type: 'region' }).of(fields.countryCode) ?? null) : null;
      } catch {
        country = null;
      }
      // el lugar del recibo manda sobre el GPS (se puede escanear días después)
      const sameCountry = place.country_code && fields.countryCode && place.country_code.toUpperCase() === fields.countryCode;
      const next: ExpensePlace = {
        city: fields.city,
        region: sameCountry && !fields.city ? place.region : null,
        country: country ?? (sameCountry ? place.country : null),
        country_code: fields.countryCode ?? (sameCountry ? place.country_code : null),
        latitude: null,
        longitude: null,
        address: fields.address,
        postal_code: fields.postalCode,
      };
      pickPlace(next);
      setLocStatus('done');
      // con calle o código postal, se buscan las coordenadas para el mapa
      if (fields.address || fields.postalCode) {
        const key = `${fields.address}|${fields.postalCode}`;
        geocoding.current = key;
        void geocodeAddress([fields.address, fields.postalCode, fields.city, country]).then((found) => {
          if (!found || geocoding.current !== key) return;
          // qué comercio hay en esa dirección, si sale escrito en el recibo: confirma el leído y lo escribe bien
          if (isNew && readText && found.latitude != null && found.longitude != null) {
            const proposed = fields.merchant;
            void merchantAt(found.latitude, found.longitude, readText.split('\n')).then((poi) => {
              if (!poi || geocoding.current !== key) return;
              setMerchant((m) => (m.trim() === (proposed ?? '').trim() ? poi : m));
              if (receiptGuess.current) receiptGuess.current.merchant = poi;
            });
          }
          setChosenPlace((p) =>
            p.address === next.address && p.postal_code === next.postal_code
              ? {
                  ...p,
                  latitude: found.latitude,
                  longitude: found.longitude,
                  city: p.city ?? found.city,
                  region: p.region ?? found.region,
                  country: p.country ?? found.country,
                  country_code: p.country_code ?? found.country_code,
                }
              : p,
          );
        });
      }
    }
  };

  const parsedAmount = parseAmount(amount);
  const rate = rateText ? Number(rateText.replace(',', '.')) : null;
  const signed = parsedAmount != null ? (isRefund ? -Math.abs(parsedAmount) : Math.abs(parsedAmount)) : null;
  const baseAmount = signed != null ? toBase(signed, currency, base, rate && rate > 0 ? rate : null) : null;

  // Posibles duplicados: mismo importe y comercio, misma hora o mismo trayecto (ver duplicates.ts).
  const duplicates = useMemo(() => {
    if (signed == null || signed === 0 || !isValidDay(day) || !isValidTime(time) || !/^[A-Z]{3}$/.test(currency)) return [];
    if (!isNew && !scanned) return [];
    return findDuplicates(
      {
        id: existing?.id,
        amount: signed,
        currency,
        spent_at: combineLocal(day, time),
        merchant: merchant.trim() || null,
        text: [name, note].filter((x) => x.trim()).join(' '),
      },
      store.all('expenses'),
      (e) => store.get('merchants', e.merchant_id)?.name ?? e.merchant_name ?? null,
    ).slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signed, day, time, currency, merchant, name, note, isNew, scanned, existing?.id, version]);

  // Reembolso: gastos que puede estar devolviendo, y el evidente (mismo comercio e importe) para proponerlo.
  const merchantOf = (e: Expense) => store.get('merchants', e.merchant_id)?.name ?? e.merchant_name ?? null;
  const refundChoices = useMemo(() => {
    if (!isRefund || !isValidDay(day)) return [];
    const draft = { id: existing?.id, amount: signed ?? 0, currency, spent_at: combineLocal(day, isValidTime(time) ? time : '12:00'), merchant, name, category_id: categoryId };
    const list = refundCandidates(draft, store.all('expenses'), merchantOf);
    const linked = refundOf ? store.get('expenses', refundOf) : undefined;
    // el ya vinculado se ve aunque no esté entre los propuestos
    return linked && !list.some((e) => e.id === linked.id) ? [linked, ...list] : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRefund, day, time, signed, currency, merchant, name, categoryId, refundOf, existing?.id, version]);
  const refundGuess = useMemo(() => {
    if (!isRefund || refundOf || signed == null || !isValidDay(day)) return null;
    return obviousOriginal({ id: existing?.id, amount: signed, currency, spent_at: combineLocal(day, '23:59'), merchant, name }, store.all('expenses'), merchantOf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRefund, refundOf, signed, currency, day, merchant, name, existing?.id, version]);
  const refundedBy = existing && existing.amount > 0 ? refundsOf(existing.id, store.all('expenses')) : [];
  const linkedTo = isRefund && refundOf ? store.get('expenses', refundOf) : undefined;
  const expenseLabel = (e: Expense) =>
    `${e.name || merchantOf(e) || t('Gasto')} · ${formatMoney(e.amount, e.currency)} · ${formatDay(localDay(e.spent_at))}`;
  /** Vincula el reembolso a su gasto: si aún no tiene categoría ni evento, toma los del original. */
  const linkRefund = (id: string | null) => {
    setRefundOf(id);
    const o = id ? store.get('expenses', id) : undefined;
    if (!o) return;
    if (!categoryId && o.category_id) setCategoryId(o.category_id);
    if (!eventId && o.event_id) {
      setEventTouched(true);
      setEventId(o.event_id);
    }
  };

  const spreadN = Math.min(Math.max(Math.floor(Number(spreadText)) || 1, 1), 366);
  const spreadEnd = isValidDay(day) ? addDays(day, spreadN - 1) : null;
  /** Guarda el gasto (lo crea la primera vez). Se llama solo, un momento después de cada cambio. */
  const save = async (): Promise<SaveResult> => {
    const id = createdId.current ?? (isNew ? null : params.id);
    const existing = id ? store.get('expenses', id) : undefined;
    if (existing?.deleted_at) return null;
    const fail = (msg: string) => {
      setError(msg);
      return false;
    };
    // un gasto nuevo sin importe todavía no se crea; con un importe que no se entiende, se avisa
    if (!existing && (signed == null || signed === 0)) return amount.trim() && signed == null ? fail(t('Escribe un importe válido.')) : null;
    if (signed == null || signed === 0) return fail(t('Escribe un importe válido.'));
    if (!/^[A-Z]{3}$/.test(currency)) return fail(t('Elige una moneda.'));
    if (!isValidDay(day)) return fail(t('Elige una fecha.'));
    if (!isValidTime(time)) return fail(t('Elige una hora.'));
    if (spread && spreadN < 2) return fail(t('Para repartir el gasto, indica al menos 2 días.'));
    if (existing?.group_id && (group?.id ?? null) !== existing.group_id && existing.owner_id && existing.owner_id !== me)
      return fail(t('Solo quien creó el gasto puede cambiarlo de grupo.'));
    if (groupId && !group) return fail(t('Ese grupo aún no está disponible en este dispositivo. Sincroniza e inténtalo de nuevo.'));
    const split = group && draft ? splitFromDraft(draft, group) : null;
    if (split) {
      const splitError = validateSplit(split, signed);
      if (splitError) return fail(splitError);
      if (!paidBy) return fail(t('Indica quién pagó.'));
    }

    // Recibo: se cifra con la clave del gasto (la del grupo si es compartido).
    const newGroupId = group ? group.id : null;
    const oldGroupId = existing?.group_id ?? null;
    let finalReceiptId = receiptId;
    try {
      if (pendingReceipt && uploaded.current?.from === pendingReceipt && newGroupId === oldGroupId) {
        finalReceiptId = uploaded.current.id;
      } else if (pendingReceipt) {
        finalReceiptId = newId();
        await savePhoto(finalReceiptId, pendingReceipt.base64, newGroupId);
        uploaded.current = { from: pendingReceipt, id: finalReceiptId };
        if (me) photos.add({ id: finalReceiptId, owner: existing?.owner_id ?? me, group: newGroupId });
        if (existing?.receipt_id && existing.owner_id)
          photos.drop({ id: existing.receipt_id, owner: existing.owner_id, group: oldGroupId });
      } else if (!receiptId && existing?.receipt_id && existing.owner_id) {
        photos.drop({ id: existing.receipt_id, owner: existing.owner_id, group: oldGroupId });
      } else if (receiptId && existing?.owner_id && newGroupId !== oldGroupId) {
        const b64 = await photoBase64(receiptId, existing.owner_id, oldGroupId);
        if (b64) {
          finalReceiptId = newId();
          await savePhoto(finalReceiptId, b64, newGroupId);
          photos.add({ id: finalReceiptId, owner: existing.owner_id, group: newGroupId });
          photos.drop({ id: receiptId, owner: existing.owner_id, group: oldGroupId });
        }
      }
    } catch (e) {
      return fail(userError(e));
    }

    let merchantId: string | null = null;
    const mName = merchant.trim();
    if (mName) {
      const norm = normalizeMerchant(mName) || mName.toLowerCase();
      const found = store.all('merchants').find((m) => m.normalized_name === norm);
      if (found) {
        merchantId = found.id;
        // el mismo comercio escrito de otra forma («CoSTCO» → «Costco»): manda lo último que se escribió
        if (found.name !== mName) store.update('merchants', found.id, { name: mName });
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
      // aprender del recibo: la dirección de este comercio, para reconocerlo por ella la próxima vez
      const guess = receiptGuess.current;
      const addr = guess ? addressKey(guess.address, guess.postalCode) : null;
      if (addr) learnFromReceipt(merchantId, [addr]);
    }

    const validRate = currency === base ? 1 : rate && rate > 0 ? rate : null;
    let eventFields: Pick<Expense, 'event_currency' | 'event_fx_rate' | 'amount_event'> = {
      event_currency: null,
      event_fx_rate: null,
      amount_event: null,
    };
    if (eventCur && eventCur !== currency && eventCur !== base && eventRate != null)
      eventFields = { event_currency: eventCur, event_fx_rate: eventRate, amount_event: toBase(signed, currency, eventCur, eventRate) };

    let sharedFields: Pick<
      Expense,
      'split' | 'group_currency' | 'group_fx_rate' | 'amount_group' | 'category_snapshot' | 'merchant_name'
    > = { split: null, group_currency: null, group_fx_rate: null, amount_group: null, category_snapshot: null, merchant_name: null };
    if (group && split) {
      const cat = store.get('categories', categoryId);
      const gcur = group.base_currency;
      const gRate = isValidDay(day) ? store.settings.fxCache[fxKey(day, currency, gcur)] : undefined;
      sharedFields = {
        split,
        ...(gcur !== currency && gcur !== base && gcur !== eventCur && gRate != null
          ? { group_currency: gcur, group_fx_rate: gRate, amount_group: toBase(signed, currency, gcur, gRate) }
          : { group_currency: null, group_fx_rate: null, amount_group: null }),
        // los demás miembros no tienen tus categorías ni tus comercios: se copia el nombre
        category_snapshot: cat
          ? { name: cat.name, names: cat.names ?? null, icon: cat.icon, color: cat.color }
          : categoryId && categoryId === existing?.category_id
            ? (existing.category_snapshot ?? null)
            : null,
        merchant_name: mName || null,
      };
    }

    const fallbackName = mName || store.get('categories', categoryId)?.name || existing?.category_snapshot?.name || null;
    const data: Omit<Expense, 'id' | 'owner_id' | 'group_id' | 'created_at' | 'updated_at' | 'deleted_at'> = {
      name: name.trim() || fallbackName,
      paid_by: group ? paidBy : (existing?.paid_by ?? me),
      event_id: eventId,
      category_id: categoryId,
      merchant_id: merchantId,
      amount: signed,
      currency,
      base_currency: base,
      fx_rate: validRate,
      amount_base: toBase(signed, currency, base, validRate),
      ...eventFields,
      spent_at: combineLocal(day, time),
      ...place,
      country_code: resolveCountryCode(place.country_code, place.country),
      note: note.trim() || null,
      tags: typedTags.length ? typedTags : null,
      source,
      receipt_id: finalReceiptId,
      receipt_mime: finalReceiptId ? receiptMime : null,
      spread_days: spread && spreadN > 1 ? spreadN : null,
      exclude_from_average: noAverage || null,
      refund_of: isRefund ? refundOf : null,
      ...sharedFields,
    };
    const series = store.get('recurring', existing?.recurring_id);
    const activeSeries = series && !series.deleted_at ? series : undefined;
    const newSeriesId = repeat && !activeSeries ? newId() : null;
    const recurring_id = newSeriesId ?? existing?.recurring_id ?? null;
    const saved = existing
      ? store.update('expenses', existing.id, { ...data, recurring_id, group_id: group ? group.id : null })!
      : store.insert('expenses', { id: newId(), ...data, recurring_id, group_id: group ? group.id : null });
    if (newSeriesId && repeat)
      store.insert('recurring', {
        id: newSeriesId,
        frequency: repeat.frequency,
        interval: repeat.interval,
        start_date: day,
        end_date: null,
        time,
        // este gasto es la primera repetición; si la fecha es pasada, las que faltan se crean al sincronizar
        last_date: day,
        paused: false,
        template: templateFrom(saved),
      });
    // si empieza en el pasado, se anotan ya las repeticiones que faltan hasta hoy
    if (newSeriesId) {
      generateRecurring(store, new Date(), newSeriesId);
      seriesHere.current = true;
      setApplyToSeries(true);
    } else if (activeSeries && (applyToSeries || seriesHere.current))
      store.update('recurring', activeSeries.id, { template: templateFrom(saved), time });
    if (!existing) {
      createdId.current = saved.id;
      setCreated(saved.id);
      if (templateId) markTemplateUsed(store, templateId);
    }
    // el recibo ya está guardado con el gasto
    if (finalReceiptId !== receiptId) setReceiptId(finalReceiptId);
    if (pendingReceipt) setPendingReceipt(null);
    store.setSettings({ lastCurrency: currency });
    void fillMissingRates(store).catch(() => undefined);
    setError(null);
    return true;
  };

  // Todo lo que se guarda: al cambiar algo, se guarda solo tras un momento.
  const formKey = JSON.stringify([
    name, amount, isRefund, refundOf, currency, rateText, categoryId, merchant, day, time, eventId, note, tagsText,
    spread, spreadText, noAverage, place, groupId, paidBy, draft, receiptId, !!pendingReceipt, receiptMime, source, repeat, applyToSeries,
  ]);
  // mientras se escribe el comercio no se guarda (se crearía un comercio por cada letra)
  const autosave = useAutosave(formKey, save, { hold: merchantFocused });

  /** Guarda los datos actuales como plantilla (o actualiza la del mismo nombre). */
  const saveAsTemplate = () => {
    const tplName = name.trim() || merchant.trim() || (categoryId ? categoryName(store.get('categories', categoryId) ?? { name: '' }) : '');
    if (!tplName) return setError(t('Escribe un nombre para guardar la plantilla.'));
    const existed = !!findTemplate(store, tplName);
    const tpl = saveTemplate(
      store,
      {
        name: tplName,
        amount: signed != null && signed !== 0 ? signed : null,
        currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
        category_id: categoryId && store.get('categories', categoryId) ? categoryId : null,
        merchant_name: merchant,
        note,
        share_group_id: group?.id ?? null,
        paid_by: group ? paidBy : null,
        split: group && draft ? splitFromDraft(draft, group) : null,
        spread_days: spread ? spreadN : null,
        exclude_from_average: noAverage,
      },
      newId,
    );
    if (isNew) setTemplateId(tpl.id);
    setError(null);
    setTemplateMsg(
      existed ? t('Plantilla «{name}» actualizada.', { name: tpl.name }) : t('Plantilla «{name}» guardada.', { name: tpl.name }),
    );
  };

  /** Vuelve a como estaba al abrir el formulario; un gasto creado aquí se descarta. */
  const revert = () => {
    autosave.cancel();
    const id = createdId.current;
    photos.revert(original?.receipt_id ?? null);
    if (original) {
      // la serie creada desde aquí se quita; si se aplicaron cambios a una que ya existía, vuelve a su plantilla
      const cur = store.get('expenses', original.id);
      if (cur?.recurring_id && cur.recurring_id !== original.recurring_id) store.remove('recurring', cur.recurring_id);
      const seriesNow = seriesBefore && store.get('recurring', seriesBefore.id);
      if (seriesBefore && seriesNow && JSON.stringify([seriesNow.template, seriesNow.time]) !== JSON.stringify([seriesBefore.template, seriesBefore.time]))
        store.update('recurring', seriesBefore.id, { template: seriesBefore.template, time: seriesBefore.time });
      store.update('expenses', original.id, { refund_of: null, ...original });
      onReverted();
    } else {
      if (id) {
        const cur = store.get('expenses', id);
        if (cur?.recurring_id) store.remove('recurring', cur.recurring_id);
        store.remove('expenses', id);
      }
      close(params);
    }
  };

  /** Guarda este gasto (si tiene importe) y abre el formulario del siguiente recibo compartido. */
  const nextSharedForm = async () => {
    await autosave.flush();
    router.replace({ pathname: '/expense/[id]', params: { id: 'new', shared: String(Date.now()), ...(params.event ? { event: params.event } : {}), ...(params.group ? { group: params.group } : {}) } });
  };

  /** Las páginas del PDF eran un solo recibo: se lee entero y se quitan las demás de la cola. */
  const readWholePdf = () => {
    if (!sharedItem || !sharedPage) return;
    dropPagesOf(sharedPage.pdfUri);
    setSharedAt(sharedProgress());
    setSharedPage(null);
    setSharedItem({ kind: 'file', file: sharedItem.file, whole: true });
  };

  const remove = () => {
    if (!existing) return;
    // va a la papelera con su recibo: se puede deshacer aquí mismo o recuperar desde Ajustes
    const id = existing.id;
    autosave.cancel();
    trashExpense(store, id);
    showUndo(t('Gasto movido a la papelera'), () => restoreExpense(store, id));
    close(params);
  };

  if (!isNew && !existing)
    return (
      <Screen>
        <Muted>{t('Este gasto ya no existe.')}</Muted>
      </Screen>
    );
  if (existing?.deleted_at)
    return (
      <Screen>
        <Muted>{existing.purged_at ? t('Este gasto ya no existe.') : t('Este gasto está en la papelera.')}</Muted>
        {existing.purged_at ? null : (
          <View style={{ marginTop: 12 }}>
            <Button title={t('Recuperar')} onPress={() => restoreExpense(store, existing.id)} />
          </View>
        )}
      </Screen>
    );

  const pickCat = (id: string | null) => {
    setCategoryId(id);
    setPickingCat(false);
  };
  const catChip = (c: Category) => (
    <Chip
      key={c.id}
      label={categoryName(c)} emoji={c.icon}
      color={c.color}
      selected={categoryId === c.id}
      onPress={() => pickCat(categoryId === c.id ? null : c.id)}
    />
  );
  const placeText = localExpensePlace(place);
  const badgeCat = (categoryId ? store.get('categories', categoryId) : null) ?? (categoryId === existing?.category_id ? existing?.category_snapshot : null);

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? t('Nuevo gasto') : t('Editar gasto') }} />
      {existing?.pending ? (
        <Card style={{ backgroundColor: colors.primarySoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="pending" size={16} color={colors.text} />
            <Text style={{ color: colors.text, fontWeight: '600' }}>{t('En camino')}</Text>
          </View>
          <Muted>
            {t('El banco aún tiene este movimiento pendiente: el importe puede cambiar o anularse. Se confirmará solo al importar el extracto con el cargo definitivo, y mientras tanto se cuenta aparte.')}
          </Muted>
          <Row style={{ marginTop: 8 }}>
            <Button small kind="secondary" title={t('Marcar como confirmado')} onPress={() => store.update('expenses', existing.id, { pending: null })} />
          </Row>
        </Card>
      ) : null}
      {isNew ? (
        <>
          {sharedAt ? (
            <Card style={{ backgroundColor: colors.primarySoft }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>
                {sharedAt.total > 1 ? t('Recibo compartido {i} de {n}', { i: sharedAt.index, n: sharedAt.total }) : t('Recibo compartido')}
                {sharedPage ? ` · ${t('página {p} de {n} del PDF', { p: sharedPage.page, n: sharedPage.pages })}` : ''}
              </Text>
              <Muted>
                {hasMoreShared()
                  ? t('Revisa los datos. Se guarda solo; luego pasa al siguiente. Si no escribes el importe, este recibo se salta.')
                  : t('Revisa los datos: se guarda solo. Es el último recibo que compartiste.')}
              </Muted>
              <Row style={{ marginTop: 8, flexWrap: 'wrap' }}>
                {hasMoreShared() ? (
                  <Button small icon="chevronRight" title={t('Siguiente recibo')} onPress={() => void nextSharedForm()} />
                ) : null}
                {sharedPage ? (
                  <Button small kind="secondary" icon="fileText" title={t('Es un solo recibo: leer el PDF entero')} onPress={readWholePdf} />
                ) : null}
              </Row>
            </Card>
          ) : null}
          <ReceiptCapture
            onRead={applyReceipt}
            onAmount={(n) => setAmount(amountInput(n))}
            onStart={() => setScanned(false)}
            autoCamera={params.scan === 'camera'}
            shared={sharedItem}
            onSharedPage={setSharedPage}
            countryCode={place.country_code}
            compact
            batch
            more={templates.length ? [{ icon: 'copy', title: t('Plantilla'), onPress: () => setShowTemplates((v) => !v) }] : undefined}
          />
        </>
      ) : null}
      {templates.length && showTemplates ? (
        <Card>
          <Label>{t('Plantillas')}</Label>
          <ChipRow>
            {templates.slice(0, 12).map((tpl) => {
              const c = store.get('categories', tpl.category_id);
              return (
                <Chip
                  key={tpl.id}
                  label={`${c?.icon ? c.icon + ' ' : ''}${tpl.name}${tpl.amount != null ? ' · ' + formatMoney(tpl.amount, tpl.currency ?? base) : ''}`}
                  selected={templateId === tpl.id}
                  onPress={() => applyTemplate(tpl)}
                />
              );
            })}
          </ChipRow>
          {templates.length > 12 ? (
            <Pressable onPress={() => router.push('/templates')}>
              <Text style={{ color: colors.primary }}>{t('Ver todas ({n})', { n: templates.length })}</Text>
            </Pressable>
          ) : null}
        </Card>
      ) : null}
      {scanned ? (
        <Card style={{ backgroundColor: colors.primarySoft }}>
          <Text style={{ color: colors.text }}>
            <InlineIcon name="receipt" size={14} color={colors.text} />{' '}
            {isNew
              ? t('Datos leídos del recibo. Revísalos: los cambios se guardan solos.')
              : t('Recibo adjuntado; completé los datos que faltaban.')}
          </Text>
        </Card>
      ) : null}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Label>{t('Nombre')}</Label>
          <View style={{ marginBottom: 6 }}>
            <DateField compact value={day} onChange={changeDay} accessibilityLabel={t('Fecha')} />
          </View>
        </View>
        <Row style={{ marginBottom: 12 }}>
          {/* el ícono de la categoría elegida, como en la lista de gastos */}
          <IconButton
            emoji={badgeCat?.icon}
            color={badgeCat?.color}
            open={pickingCat}
            onPress={() => setPickingCat((o) => !o)}
            label={badgeCat ? `${t('Categoría')}: ${categoryName(badgeCat)}` : t('Categoría')}
          />
          <TextInput
            value={name}
            onChangeText={setName}
            onFocus={() => setNameFocused(true)}
            onBlur={() => setTimeout(() => setNameFocused(false), 200)}
            placeholder={t('Ej. Cena en Trastevere, Metro, Hotel en Roma')}
            placeholderTextColor={colors.muted}
            accessibilityLabel={t('Nombre')}
            autoFocus={isNew && !params.scan}
            style={[styles.input, { flex: 1, minWidth: 0, fontSize: fs.xl }]}
          />
        </Row>
        {pickingCat ? (
          <View style={{ marginBottom: 12 }}>
            <ChipRow>
              {expenseCats.map(catChip)}
              {categoryId && !store.get('categories', categoryId) && existing?.category_snapshot ? (
                <Chip
                  label={categoryName(existing.category_snapshot)} emoji={existing.category_snapshot.icon}
                  color={existing.category_snapshot.color}
                  selected
                  onPress={() => pickCat(null)}
                />
              ) : null}
              {addingCategory ? null : <Chip icon="plus" label={t('Nueva categoría')} onPress={() => setAddingCategory(true)} />}
            </ChipRow>
            {addingCategory ? (
              <View style={{ marginBottom: 12 }}>
                <NewCategoryForm
                  autoFocus
                  onCreated={(c) => {
                    setAddingCategory(false);
                    pickCat(c.id);
                  }}
                  onCancel={() => setAddingCategory(false)}
                />
              </View>
            ) : null}
            {incomeCats.length ? (
              <>
                <Label>{t('Ingresos')}</Label>
                <ChipRow>{incomeCats.map(catChip)}</ChipRow>
              </>
            ) : null}
          </View>
        ) : null}
        {nameSuggestions.length ? (
          <View style={{ marginTop: -6, marginBottom: 12 }}>
            {nameSuggestions.map((e) => (
              <Pressable key={e.id} onPress={() => pickName(e)} style={{ paddingVertical: 8 }}>
                <Text style={{ color: colors.primary }}>{e.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Label>{t('Importe')}</Label>
        <Row style={{ alignItems: 'stretch' }}>
          <TextInput
            value={amount}
            onChangeText={(t) => {
              setAmount(t);
              setError(null);
            }}
            placeholder={amountPlaceholder()}
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            inputMode="decimal"
            style={[styles.input, { fontSize: fs.title, fontWeight: '700', paddingVertical: 10, flex: 1, minWidth: 0, width: 0 }]}
          />
          <CurrencyPicker
            value={currency}
            onChange={(c) => {
              setChosenCurrency(c);
              setManualRate(null);
            }}
            suggested={[currencyForCountry(placeCountry), eventCur, base, store.settings.lastCurrency, 'USD']}
          />
        </Row>
        <Row style={{ marginTop: 10 }}>
          <Switch value={isRefund} onValueChange={setIsRefund} />
          <Text style={{ color: colors.text }}>{t('Es un reembolso o devolución')}</Text>
        </Row>
        {isRefund ? (
          <View style={{ marginTop: 10 }}>
            <SelectField
              label={t('Devuelve el gasto')}
              value={refundOf}
              noneLabel={t('Ninguno')}
              options={refundChoices.map((e) => ({
                value: e.id,
                label: expenseLabel(e),
                emoji: store.get('categories', e.category_id)?.icon ?? e.category_snapshot?.icon ?? null,
                color: store.get('categories', e.category_id)?.color ?? e.category_snapshot?.color ?? null,
              }))}
              onChange={linkRefund}
            />
            {refundGuess ? (
              <Pressable onPress={() => linkRefund(refundGuess.id)}>
                <Text style={{ color: colors.primary, marginBottom: 4 }}>
                  {t('¿Devuelve «{name}» del {day}? Toca para vincularlo.', { name: refundGuess.name || merchantOf(refundGuess) || t('Gasto'), day: formatDay(localDay(refundGuess.spent_at)) })}
                </Text>
              </Pressable>
            ) : null}
            <Muted>
              {linkedTo
                ? t('No cuenta en el mes en que entró: se descuenta de ese gasto, en su mes ({month}).', { month: formatMonth(localMonth(linkedTo.spent_at)) })
                : t('Sin vincular, cuenta en su propia fecha. Vincúlalo al gasto que devuelve para que se descuente de él, en su mes.')}
            </Muted>
          </View>
        ) : refundedBy.length ? (
          <Muted style={{ marginTop: 8 }}>
            {t('Reembolsado: {list}. Cuenta solo lo que queda.', {
              list: refundedBy.map((r) => `${formatMoney(r.amount, r.currency)} (${formatDay(localDay(r.spent_at))})`).join(', '),
            })}
          </Muted>
        ) : null}
        {currency !== base ? (
          <View style={{ marginTop: 12 }}>
            <Row>
              <Text style={{ color: colors.text }}>1 {currency} =</Text>
              <TextInput
                value={rateText}
                onChangeText={setManualRate}
                placeholder={rateLoading ? t('buscando…') : t('tipo de cambio')}
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                inputMode="decimal"
                style={[styles.input, { paddingVertical: 6, width: 120, fontSize: fs.md }]}
              />
              <Text style={{ color: colors.text }}>{base}</Text>
            </Row>
            <Muted style={{ marginTop: 4 }}>
              {baseAmount != null
                ? t('≈ {x} (tipo de cambio del {day})', { x: formatMoney(baseAmount, base), day: formatDay(day) })
                : autoRate
                  ? t('Sin tipo de cambio: se calculará al recuperar la conexión, o escríbelo.')
                  : t('No hay conversión automática para {c}: escribe el tipo de cambio para que cuente en los totales.', { c: hasAutoRate(currency) ? base : currency })}
            </Muted>
          </View>
        ) : null}
        {eventCur && eventCur !== currency && eventCur !== base && signed != null && eventRate != null ? (
          <Muted style={{ marginTop: 4 }}>{t('≈ {x} en la moneda del evento', { x: formatMoney(toBase(signed, currency, eventCur, eventRate)!, eventCur) })}</Muted>
        ) : null}
      </Card>

      <Card>
        <Field
          label={t('Comercio')}
          value={merchant}
          onChangeText={setMerchant}
          onFocus={() => setMerchantFocused(true)}
          onBlur={() => setTimeout(() => setMerchantFocused(false), 200)}
          placeholder={t('Ej. Metro, IGA, Uber')}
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
        <Field label={t('Nota')} value={note} onChangeText={setNote} placeholder={t('Opcional')} />
        <Field
          label={t('Etiquetas')}
          value={tagsText}
          onChangeText={setTagsText}
          placeholder={t('Ej. #deducible #trabajo')}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {knownTags.length ? (
          <View style={{ marginTop: -6, marginBottom: 12 }}>
            <ChipRow>
              {knownTags.map((tag) => (
                <Chip
                  key={tagKey(tag)}
                  label={`#${tag}`}
                  selected={typedTags.some((x) => tagKey(x) === tagKey(tag))}
                  onPress={() => setTagsText(toggleTagText(tagsText, tag))}
                />
              ))}
            </ChipRow>
          </View>
        ) : null}
        <Label>{t('Recibo')}</Label>
        {receiptId || pendingReceipt ? (
          <Row style={{ flexWrap: 'wrap' }}>
            <ReceiptViewer
              receiptId={receiptId}
              mime={receiptMime}
              ownerId={existing?.owner_id ?? null}
              groupId={existing?.group_id ?? null}
              pending={pendingReceipt}
            />
            <Button
              small
              kind="secondary"
              title={t('Quitar')}
              onPress={() => {
                setPendingReceipt(null);
                setReceiptId(null);
              }}
            />
          </Row>
        ) : !isNew ? (
          <ReceiptCapture onRead={applyReceipt} onAmount={(n) => setAmount(amountInput(n))} onStart={() => setScanned(false)} countryCode={place.country_code} />
        ) : (
          <Muted>{t('Sin recibo adjunto.')}</Muted>
        )}
      </Card>

      <Card>
        <Label>{t('Fecha y hora')}</Label>
        <Row style={{ marginBottom: 10 }}>
          <View style={{ flex: 2 }}>
            <DateField value={day} onChange={changeDay} />
          </View>
          <View style={{ flex: 1 }}>
            <DateField value={time} onChange={setTime} mode="time" />
          </View>
        </Row>
        <ChipRow>
          <Chip label={t('Hoy')} selected={day === localDay(new Date())} onPress={() => changeDay(localDay(new Date()))} />
          <Chip
            label={t('Ayer')}
            selected={day === addDays(localDay(new Date()), -1)}
            onPress={() => changeDay(addDays(localDay(new Date()), -1))}
          />
        </ChipRow>
        <Row style={{ marginTop: 12 }}>
          <Switch value={spread} onValueChange={setSpread} />
          <Text style={{ color: colors.text, flex: 1 }} onPress={() => setSpread(!spread)}>{t('Repartir a lo largo de varios días')}</Text>
        </Row>
        {spread ? (
          <View style={{ marginTop: 8 }}>
            <Row>
              <TextInput
                value={spreadText}
                onChangeText={(t) => setSpreadText(t.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                accessibilityLabel={t('Número de días')}
                style={[styles.input, { width: 70, textAlign: 'center' }]}
              />
              <Text style={{ color: colors.text, flex: 1 }}>{spreadEnd && spreadN > 1 ? t('días, hasta el {day}', { day: formatDay(spreadEnd) }) : t('días')}
              </Text>
            </Row>
            {event && isValidDay(day) && day >= event.start_date && day <= event.end_date ? (
              <ChipRow>
                <Chip
                  label={t('Hasta el fin del evento')}
                  selected={spreadEnd === event.end_date}
                  onPress={() =>
                    setSpreadText(String(Math.round((Date.parse(event.end_date) - Date.parse(day)) / 86400000) + 1))
                  }
                />
              </ChipRow>
            ) : null}
            <Muted>
              {spreadN > 1 && parsedAmount
                ? t('Cuenta {x} en cada día de los resúmenes.', { x: formatMoney(parsedAmount / spreadN, currency) })
                : t('Indica al menos 2 días.')}
            </Muted>
          </View>
        ) : null}
        <Row style={{ marginTop: 12 }}>
          <Switch value={noAverage} onValueChange={setNoAverage} />
          <Text style={{ color: colors.text, flex: 1 }} onPress={() => setNoAverage(!noAverage)}>{t('No incluir en el promedio diario')}</Text>
        </Row>
      </Card>

      <Card>
        {activeSeries ? (
          <>
            <Label>{t('Repetir')}</Label>
            <Pressable onPress={() => router.push('/recurring')} accessibilityRole="link">
              <Text style={{ color: colors.primary }}>
                <InlineIcon name="repeat" size={14} color={colors.primary} />
                {` ${frequencyLabel(activeSeries.frequency, activeSeries.interval)}${activeSeries.paused ? ` (${t('en pausa')})` : ''} · ${t('Gestionar gastos recurrentes')}`}
              </Text>
            </Pressable>
            <Row style={{ marginTop: 12 }}>
              <Switch value={applyToSeries} onValueChange={setApplyToSeries} />
              <Text style={{ color: colors.text, flex: 1 }} onPress={() => setApplyToSeries(!applyToSeries)}>
                {t('Aplicar los cambios también a las próximas repeticiones')}
              </Text>
            </Row>
          </>
        ) : (
          <>
            <SelectField
              label={t('Repetir')}
              value={repeat ? `${repeat.frequency}${repeat.interval}` : null}
              noneLabel={t('No se repite')}
              options={RECURRENCE_OPTIONS.map((o) => ({ value: `${o.frequency}${o.interval}`, label: frequencyLabel(o.frequency, o.interval) }))}
              onChange={(v) => setRepeat(RECURRENCE_OPTIONS.find((o) => `${o.frequency}${o.interval}` === v) ?? null)}
            />
            <Muted>
              {repeat
                ? t('Se anotará solo cada periodo a partir del {day}, con estos mismos datos. Si la fecha es pasada, se anotan también las repeticiones que faltan hasta hoy. Puedes pausarlo o terminarlo en Ajustes › Gastos recurrentes.', {
                    day: isValidDay(day) ? formatDay(day) : '…',
                  })
                : t('Para el alquiler, las suscripciones o las cuotas: se anotan solos cada periodo.')}
            </Muted>
          </>
        )}
      </Card>

      <Card>
        <SelectField
          label={t('Evento')}
          value={eventId}
          noneLabel={t('Ninguno')}
          options={events.map((ev) => ({ value: ev.id, label: ev.name, emoji: ev.icon ?? '🧳' }))}
          onChange={(v) => {
            setEventTouched(true);
            setEventId(v);
          }}
        />
        {suggested && eventId !== suggested.id ? (
          <Pressable
            onPress={() => {
              setEventTouched(true);
              setEventId(suggested.id);
            }}
          >
            <Text style={{ color: colors.primary, marginBottom: 8 }}>{t('¿Es del viaje «{name}»? Toca para asignarlo.', { name: suggested.name })}</Text>
          </Pressable>
        ) : null}
        {event ? (
          <Muted>
            {(() => {
              const where =
                day < event.start_date
                  ? t('antes del viaje (reserva)')
                  : day > event.end_date
                    ? t('después del viaje (pago posterior)')
                    : t('durante el viaje');
              return `${formatRange(event.start_date, event.end_date)} · ${t('este gasto cuenta como {where}', { where })}`;
            })()}
          </Muted>
        ) : null}
      </Card>

      {groups.length || group ? (
        <Card>
          <SelectField
            label={t('Compartido')}
            value={groupId}
            noneLabel={t('Solo mío')}
            options={groups.map((g) => ({ value: g.id, label: g.name, icon: 'users' as const }))}
            onChange={(v) => {
              setGroupId(v);
              if (v) {
                setSplitDraft(null);
                if (!paidBy) setPaidBy(me);
              }
            }}
          />
          {group && draft ? (
            <SplitEditor
              group={group}
              me={me}
              paidBy={paidBy}
              onPaidBy={setPaidBy}
              draft={draft}
              onDraft={setSplitDraft}
              amount={signed}
              currency={currency}
            />
          ) : (
            <Muted>{t('Elige un grupo para indicar quién pagó y repartir el gasto.')}</Muted>
          )}
        </Card>
      ) : null}

      <Card>
        <Label>{t('Lugar')}</Label>
        <Pressable
          onPress={() => setPlaceOpen(true)}
          accessibilityRole="button"
          style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
        >
          <Text style={{ fontSize: fs.xl }}>{flagFor(place.country_code, place.country)}</Text>
          <Text style={{ flex: 1, fontSize: fs.lg, color: placeText ? colors.text : colors.muted }}>
            {placeText || (locStatus === 'loading' ? t('Obteniendo ubicación…') : t('Elegir lugar'))}
          </Text>
          {placeText ? (
            <Pressable
              hitSlop={10}
              onPress={() => pickPlace(NO_PLACE)}
            >
              <Icon name="x" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </Pressable>
        {place.address || place.postal_code ? (() => {
          const address = [place.address, place.postal_code].filter(Boolean).join(', ');
          // con coordenadas, el punto exacto; sin ellas, la app de mapas busca la dirección
          const url = mapsUrl(
            { latitude: place.latitude, longitude: place.longitude, label: [address, placeText].filter(Boolean).join(', ') },
            Platform.OS,
          );
          const line = (
            <Muted style={{ marginTop: 6 }}>
              <InlineIcon name="pin" size={13} />
              {` ${address}`}
              {url ? (
                <>
                  {' · '}
                  <Text style={{ color: colors.primary, textDecorationLine: 'underline' }}>{t('en el mapa')}</Text>
                </>
              ) : null}
            </Muted>
          );
          return url ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${address}, ${t('Abrir en la app de mapas')}`}
              onPress={() => { Linking.openURL(url).catch(() => {}); }}
            >
              {line}
            </Pressable>
          ) : line;
        })() : null}
        {placeFromEvent && placeText ? (
          <Muted style={{ marginTop: 6 }}>{t('Según los lugares del evento en esta fecha.')}</Muted>
        ) : null}
        {(() => {
          const current = placeOf(place);
          const others: Place[] = [];
          for (const p of dayPlaces) {
            if (!(current && samePlace(current, p)) && !others.some((x) => samePlace(x, p))) others.push(p);
          }
          return others.length ? (
            <View style={{ marginTop: 8 }}>
              <Muted style={{ marginBottom: 6 }}>{t('Lugares del evento en esta fecha:')}</Muted>
              <ChipRow>
                {others.map((p) => (
                  <Chip key={placeKey(p)} label={`${flagFor(p.country_code, p.country)} ${placeLabel(p)}`} onPress={() => pickPlace(placeToExpense(p))} />
                ))}
              </ChipRow>
            </View>
          ) : null;
        })()}
        {locStatus === 'failed' && !placeText ? (
          <Muted style={{ marginTop: 6 }}>{t('No se pudo obtener la ubicación. Elige el lugar a mano.')}</Muted>
        ) : null}
      </Card>
      <PlacePicker visible={placeOpen} onClose={() => setPlaceOpen(false)} onPick={(p) => pickPlace(placeToExpense(p))} />

      {duplicates.length ? (
        <Card style={{ borderColor: colors.warn, borderWidth: 1 }}>
          <Text style={{ color: colors.warn, fontWeight: '600', marginBottom: 4 }}>
            <InlineIcon name="alert" size={14} color={colors.warn} /> {t('¿Ya lo registraste?')}
          </Text>
          <Muted>{duplicates.length === 1 ? t('Hay un gasto parecido:') : t('Hay gastos parecidos:')}</Muted>
          {duplicates.map(({ item: d, reason }) => (
            <Pressable key={d.id} onPress={() => router.push(`/expense/${d.id}`)} style={{ paddingVertical: 6 }}>
              <Text style={{ color: colors.primary }}>
                {d.name ?? store.get('merchants', d.merchant_id)?.name ?? t('Gasto')} · {formatMoney(d.amount, d.currency)} ·{' '}
                {formatDay(localDay(d.spent_at))}
              </Text>
              <Muted>{duplicateReasonText(reason)}</Muted>
            </Pressable>
          ))}
          <Muted>{t('Si es el mismo gasto, elimina este; si es otro distinto, no hace falta hacer nada.')}</Muted>
        </Card>
      ) : null}
      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
      <AutosaveNote
        status={autosave.status}
        waiting={!existing ? t('El gasto se guarda solo en cuanto escribas el importe.') : null}
      />
      <Button
        title={t('Listo')}
        onPress={async () => {
          // se guarda lo último antes de cerrar; si algo no es válido, se queda abierto para corregirlo
          if ((await autosave.flush()) !== 'invalid') close(params);
        }}
      />
      <View style={{ marginTop: 12 }}>
        <Button kind="secondary" title={t('Guardar como plantilla')} onPress={saveAsTemplate} />
        {templateMsg ? <Muted style={{ marginTop: 6 }}>{templateMsg}</Muted> : null}
      </View>
      {autosave.changed && (original || existing) ? (
        <View style={{ marginTop: 12 }}>
          <Button
            kind="secondary"
            icon="undo"
            title={original ? t('Deshacer cambios') : t('Descartar gasto')}
            onPress={revert}
          />
        </View>
      ) : null}
      {/* un gasto creado en este formulario ya se quita con «Descartar gasto»: no se repite el botón */}
      {existing && original ? (
        <View style={{ marginTop: 12 }}>
          <Button kind="danger" title={t('Eliminar gasto')} onPress={remove} />
        </View>
      ) : null}
    </Screen>
  );
}

/**
 * Guarda en el comercio la dirección de un recibo, para reconocerlo la próxima
 * vez por ella. Una dirección es de un solo comercio: si la tenía otro (un
 * nombre a medio escribir mientras se guardaba solo, o un local que cambió de
 * dueño), pasa a este.
 */
function learnFromReceipt(merchantId: string, aliases: string[]) {
  const me = store.get('merchants', merchantId);
  if (!me) return;
  const mine = new Set(me.receipt_aliases ?? []);
  const fresh = aliases.filter((a) => !mine.has(a));
  if (!fresh.length) return;
  for (const other of store.all('merchants')) {
    if (other.id === merchantId || !other.receipt_aliases?.some((a) => fresh.includes(a))) continue;
    store.update('merchants', other.id, { receipt_aliases: other.receipt_aliases.filter((a) => !fresh.includes(a)) });
  }
  store.update('merchants', merchantId, { receipt_aliases: [...mine, ...fresh] });
}
