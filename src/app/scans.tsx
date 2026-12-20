import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Switch, View } from 'react-native';
import { DateField } from '../components/DateField';
import { duplicateReasonText } from '../components/DuplicateReason';
import { Icon, InlineIcon } from '../components/Icon';
import { ReadTextViewer, ReceiptViewer } from '../components/ReceiptCapture';
import { SelectField } from '../components/SelectField';
import { Text, TextInput } from '../components/Text';
import { Button, Card, colors, Label, Muted, Row, Screen, SectionTitle, styles } from '../components/ui';
import { merchantFor } from '../lib/bankImport';
import { formatDay, localDay } from '../lib/dates';
import { newId, store, useScreenStoreVersion } from '../lib/db';
import { categoryName, t } from '../lib/i18n';
import { amountInput, formatMoney, parseAmount, plural } from '../lib/money';
import type { OcrStage } from '../lib/ocr';
import { savePhoto } from '../lib/photos';
import {
  batchDuplicates,
  draftCurrency,
  draftFromFields,
  draftIssues,
  draftReady,
  expenseFromDraft,
  isScanFile,
  sortScanFiles,
  type ScanDraft,
} from '../lib/receiptBatch';
import { canPickFolder, pickReceiptFiles, pickReceiptFolder, type ReceiptFile } from '../lib/receiptFiles';
import { takeScanBatch } from '../lib/scanBatch';
import { readScanFile, type ScanRead } from '../lib/scanReader';
import { fillMissingRates } from '../lib/sync';
import { userError } from '../lib/userError';

/** Un recibo del lote: lo leído, lo que se va a guardar y si se incluye. */
interface Item {
  key: string;
  read: ScanRead;
  draft: ScanDraft;
  include: boolean;
  /** Texto del importe tal como lo escribe el usuario. */
  amountText: string;
  /** Gasto creado a partir de este recibo. */
  savedId?: string;
  saveError?: string;
}

const ISSUE_LABELS = { amount: 'el importe', date: 'la fecha', merchant: 'el comercio' } as const;

/**
 * Importar recibos escaneados en lote: lo que la impresora deja en una carpeta
 * (o manda por correo) se lee en el dispositivo, se revisa y se crean los gastos.
 */
export default function ScansScreen() {
  useScreenStoreVersion();
  const [splitPages, setSplitPages] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [reading, setReading] = useState<{ file: string; n: number; of: number; stage: OcrStage | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<number | null>(null);
  const stop = useRef(false);

  // al salir de la pantalla se deja de leer
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  const base = store.settings.baseCurrency;
  const today = localDay(new Date());
  const merchantName = (e: { merchant_id: string | null; merchant_name?: string | null }) =>
    store.get('merchants', e.merchant_id)?.name ?? e.merchant_name ?? null;
  const dups = useMemo(
    () =>
      batchDuplicates(
        items.map((i) => (i.savedId ? null : i.draft)),
        store.all('expenses').filter((e) => !items.some((i) => i.savedId === e.id)),
        { baseCurrency: base, today, merchantName },
      ),
    [items, base, today],
  );

  const read = async (pick: () => Promise<ReceiptFile[]>) => {
    setError(null);
    let files: ReceiptFile[];
    try {
      files = sortScanFiles((await pick()).filter((f) => isScanFile(f.name)));
    } catch (e) {
      setError(userError(e));
      return;
    }
    if (!files.length) return;
    stop.current = false;
    setCreated(null);
    let blankOrFailed = 0;
    // para no marcar solos los que parecen repetidos (con lo ya registrado o dentro del lote)
    const seen: (ScanDraft | null)[] = items.map((i) => (i.savedId ? null : i.draft));
    const expenses = store.all('expenses');
    for (let i = 0; i < files.length && !stop.current; i++) {
      const f = files[i];
      setReading({ file: f.name, n: i + 1, of: files.length, stage: null });
      let found = 0;
      try {
        for await (const r of readScanFile(f, {
          splitPages,
          stopped: () => stop.current,
          onStage: (stage) => setReading((p) => (p ? { ...p, stage } : p)),
        })) {
          found++;
          const draft = draftFromFields(r.fields, r.note);
          if (!draft.day && !r.fields) draft.day = today;
          seen.push(draft);
          const dup = batchDuplicates(seen, expenses, { baseCurrency: base, today, merchantName }).at(-1);
          const item: Item = {
            key: newId(),
            read: r,
            draft,
            include: !!r.fields && draftReady(draft) && !dup,
            amountText: draft.amount != null ? amountInput(draft.amount) : '',
          };
          setItems((list) => [...list, item]);
        }
      } catch (e) {
        found++;
        setItems((list) => [
          ...list,
          { key: newId(), read: { fileName: f.name, page: null, file: null, fields: null, note: null, error: userError(e) }, draft: draftFromFields(null), include: false, amountText: '' },
        ]);
      }
      if (!found) blankOrFailed++;
    }
    setSkipped((n) => n + blankOrFailed);
    setReading(null);
  };


  // archivos elegidos en el formulario de un gasto nuevo: se leen al llegar
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const files = takeScanBatch();
    // tras pintar la pantalla, para que se vea el progreso desde el principio
    if (files) setTimeout(() => void read(async () => files), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const setDraft = (it: Item, patch: Partial<ScanDraft>) => update(it.key, { draft: { ...it.draft, ...patch } });

  const pending = items.filter((i) => !i.savedId);
  const toSave = pending.filter((i) => i.include && draftReady(i.draft));
  const savedCount = items.filter((i) => i.savedId).length;

  const save = async () => {
    setSaving(true);
    setError(null);
    let n = 0;
    const events = store.all('events').filter((e) => !e.deleted_at);
    const regions = (() => {
      try {
        return new Intl.DisplayNames(['es'], { type: 'region' });
      } catch {
        return null;
      }
    })();
    for (const it of toSave) {
      try {
        let receipt_id: string | null = null;
        if (it.read.file) {
          receipt_id = newId();
          await savePhoto(receipt_id, it.read.file.base64, null);
        }
        const data = expenseFromDraft(it.draft, {
          userId: store.settings.userId,
          baseCurrency: base,
          today,
          events,
          countryName: (c) => regions?.of(c) ?? null,
        });
        const merchant_id = it.draft.merchant ? merchantFor(store, it.draft.merchant, it.draft.categoryId, newId) : null;
        const saved = store.insert('expenses', {
          id: newId(),
          ...data,
          merchant_id,
          receipt_id,
          receipt_mime: receipt_id ? it.read.file!.mime : null,
        });
        update(it.key, { savedId: saved.id, saveError: undefined });
        n++;
      } catch (e) {
        update(it.key, { saveError: userError(e) });
      }
    }
    void fillMissingRates(store).catch(() => undefined);
    setSaving(false);
    setCreated((c) => (c ?? 0) + n);
  };

  const clear = () => {
    setItems([]);
    setSkipped(0);
    setCreated(null);
  };

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        {t('Escanea varios recibos con la impresora (mejor con el alimentador automático) a una carpeta o a tu correo, y elige aquí los archivos. La app los lee en tu dispositivo, te deja revisarlos y crea un gasto por recibo, con el recibo adjunto.')}
      </Muted>

      <Card>
        <Label>{t('Elegir los escaneos')}</Label>
        {reading ? (
          <View>
            <Row>
              <ActivityIndicator color={colors.primary} />
              <Muted style={{ flex: 1 }}>
                {t('Leyendo {file} ({n} de {of})…', { file: reading.file, n: reading.n, of: reading.of })}
                {reading.stage === 'load' ? ` ${t('La primera vez se descarga el lector (unos 6 MB).')}` : ''}
              </Muted>
            </Row>
            <View style={{ height: 8 }} />
            <Button small kind="secondary" title={t('Parar')} onPress={() => (stop.current = true)} />
          </View>
        ) : (
          <>
            <Row style={{ flexWrap: 'wrap' }}>
              <Button small icon="files" title={t('Elegir archivos')} onPress={() => void read(pickReceiptFiles)} />
              {canPickFolder() ? (
                <Button small kind="secondary" icon="folder" title={t('Elegir carpeta')} onPress={() => void read(pickReceiptFolder)} />
              ) : null}
            </Row>
            <Muted style={{ marginTop: 8 }}>{t('PDF, JPG o PNG, y correos guardados (.eml) con los escaneos adjuntos.')}</Muted>
          </>
        )}
        <Row style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text }}>{t('Un recibo por página')}</Text>
            <Muted>{t('En los PDF de varias páginas, cada página es un recibo y se saltan las páginas en blanco.')}</Muted>
          </View>
          <Switch value={splitPages} onValueChange={setSplitPages} disabled={!!reading} />
        </Row>
        {error ? <Text style={{ color: colors.danger, marginTop: 8 }}>{error}</Text> : null}
      </Card>

      {items.length ? (
        <>
          <SectionTitle right={<Muted>{items.length}</Muted>}>{t('Recibos leídos')}</SectionTitle>
          {skipped ? <Muted style={{ marginBottom: 8 }}>{t('Archivos sin recibos (en blanco): {n}', { n: skipped })}</Muted> : null}
          {items.map((it, i) => (
            <ScanCard
              key={it.key}
              it={it}
              dup={dups[i]}
              dupWith={dups[i]?.index != null ? items[dups[i]!.index!] : undefined}
              onToggle={() => update(it.key, { include: !it.include })}
              onAmount={(text) => {
                const n = parseAmount(text);
                update(it.key, { amountText: text, draft: { ...it.draft, amount: n != null && n > 0 ? n : null } });
              }}
              onDraft={(patch) => setDraft(it, patch)}
            />
          ))}
        </>
      ) : null}

      {created != null ? (
        <Card>
          <Text style={{ color: colors.ok, fontWeight: '600' }}>
            <InlineIcon name="check" size={14} color={colors.ok} /> {t('Gastos creados: {n}', { n: created })}
          </Text>
          <Muted>{t('Están en la lista de gastos, con el recibo adjunto. Puedes abrir cada uno para cambiar lo que haga falta.')}</Muted>
          <View style={{ height: 8 }} />
          <Row style={{ flexWrap: 'wrap' }}>
            <Button small title={t('Ver gastos')} onPress={() => router.push('/')} />
            <Button small kind="secondary" title={t('Importar más')} onPress={clear} />
          </Row>
        </Card>
      ) : null}

      {pending.length && !reading ? (
        <Button
          title={saving ? t('Creando gastos…') : t('Crear {n}', { n: plural(toSave.length, 'gasto', 'gastos') })}
          disabled={saving || !toSave.length}
          onPress={() => void save()}
        />
      ) : null}
      {pending.length && !reading && savedCount === 0 ? (
        <Muted style={{ marginTop: 8 }}>{t('Solo se crean los marcados. Los que no tienen importe, o parecen repetidos, quedan sin marcar hasta que los revises.')}</Muted>
      ) : null}

      <SectionTitle>{t('Preparar la impresora')}</SectionTitle>
      <PrinterHelp />
    </Screen>
  );
}

function ScanCard({
  it,
  dup,
  dupWith,
  onToggle,
  onAmount,
  onDraft,
}: {
  it: Item;
  dup: ReturnType<typeof batchDuplicates>[number];
  dupWith?: Item;
  onToggle: () => void;
  onAmount: (text: string) => void;
  onDraft: (patch: Partial<ScanDraft>) => void;
}) {
  const { read, draft } = it;
  const currency = draftCurrency(draft, store.settings.baseCurrency);
  const title = readLabel(read);
  const categories = store.all('categories').filter((c) => !c.archived).sort((a, b) => a.sort_order - b.sort_order);
  const issues = draftIssues(draft);

  if (it.savedId) {
    return (
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>
              <InlineIcon name="check" size={14} color={colors.ok} /> {draft.merchant || draft.name || title}
            </Text>
            <Muted>{draft.day ? formatDay(draft.day) : ''}</Muted>
          </View>
          <Text style={{ fontWeight: '700', color: colors.text }}>{formatMoney(draft.amount ?? 0, currency)}</Text>
        </Row>
        <View style={{ height: 6 }} />
        <Button small kind="secondary" title={t('Abrir el gasto')} onPress={() => router.push(`/expense/${it.savedId}`)} />
      </Card>
    );
  }

  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: it.include }}
          accessibilityLabel={t('Crear este gasto')}
          onPress={onToggle}
          disabled={!draftReady(draft)}
          hitSlop={8}
          style={{ paddingTop: 2, opacity: draftReady(draft) ? 1 : 0.4 }}
        >
          <Icon name={it.include ? 'squareCheck' : 'square'} size={22} color={it.include ? colors.primary : colors.muted} />
        </Pressable>
        {read.file?.mime === 'image/jpeg' ? (
          <ReceiptViewer receiptId={null} mime={read.file.mime} ownerId={null} groupId={null} pending={read.file} thumbnail={{ width: 48, height: 64 }} />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.muted} numberOfLines={1}>{title}</Text>
          {read.error ? (
            <Text style={{ color: colors.danger }}>{t('No se pudo leer: {e}', { e: read.error })}</Text>
          ) : !read.fields ? (
            <Text style={{ color: colors.warn }}>{t('No parece un recibo. Completa los datos a mano o déjalo sin marcar.')}</Text>
          ) : issues.length ? (
            <Text style={{ color: colors.warn }}>
              <InlineIcon name="alert" size={12} color={colors.warn} /> {t('Revisa {x}.', { x: issues.map((x) => t(ISSUE_LABELS[x])).join(', ') })}
            </Text>
          ) : null}
          {dup ? (
            <Text style={{ color: colors.warn }}>
              <InlineIcon name="alert" size={12} color={colors.warn} />{' '}
              {dup.expense
                ? t('Ya tienes un gasto parecido ({r}): {x}.', {
                    r: duplicateReasonText(dup.reason),
                    x: `${dup.expense.name ?? ''} · ${formatMoney(dup.expense.amount, dup.expense.currency)} · ${formatDay(localDay(dup.expense.spent_at))}`,
                  })
                : t('Parece el mismo recibo que {x}.', {
                    x: dupWith ? readLabel(dupWith.read) : '',
                  })}
            </Text>
          ) : null}
        </View>
      </Row>

      <Row style={{ marginTop: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <View style={{ width: 120 }}>
          <Label>{t('Importe ({c})', { c: currency })}</Label>
          <TextInput
            style={styles.input}
            value={it.amountText}
            onChangeText={onAmount}
            keyboardType="decimal-pad"
            placeholder="0,00"
            placeholderTextColor={colors.muted}
            accessibilityLabel={t('Importe')}
          />
        </View>
        <View style={{ minWidth: 150 }}>
          <Label>{t('Fecha')}</Label>
          <DateField value={draft.day ?? ''} onChange={(day) => onDraft({ day })} accessibilityLabel={t('Fecha')} />
        </View>
      </Row>
      <View style={{ marginTop: 8 }}>
        <Label>{t('Comercio')}</Label>
        <TextInput
          style={styles.input}
          value={draft.merchant ?? ''}
          onChangeText={(v) => onDraft({ merchant: v || null })}
          placeholder={t('Comercio')}
          placeholderTextColor={colors.muted}
          accessibilityLabel={t('Comercio')}
        />
      </View>
      <View style={{ marginTop: 8 }}>
        <SelectField
          label={t('Categoría')}
          value={draft.categoryId}
          noneLabel={t('Sin categoría')}
          options={categories.map((c) => ({ value: c.id, label: categoryName(c), emoji: c.icon ?? undefined }))}
          onChange={(categoryId) => onDraft({ categoryId })}
        />
      </View>
      {(read.file && read.file.mime !== 'image/jpeg') || read.text ? (
        <Row style={{ marginTop: 8, flexWrap: 'wrap' }}>
          {read.file && read.file.mime !== 'image/jpeg' ? (
            <ReceiptViewer receiptId={null} mime={read.file.mime} ownerId={null} groupId={null} pending={read.file} />
          ) : null}
          {read.text ? <ReadTextButton text={read.text} /> : null}
        </Row>
      ) : null}
      {it.saveError ? <Text style={{ color: colors.danger, marginTop: 6 }}>{it.saveError}</Text> : null}
    </Card>
  );
}

/** Lo que leyó el lector en este recibo: para ver por qué salió mal un importe o un comercio. */
function ReadTextButton({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button small kind="secondary" icon="fileText" title={t('Ver el texto leído')} onPress={() => setOpen(true)} />
      {open ? <ReadTextViewer text={text} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** De dónde sale un recibo: archivo, página y, si había varios juntos, cuál. */
function readLabel(r: ScanRead): string {
  const base = r.page ? t('{file}, página {n}', { file: r.fileName, n: r.page }) : r.fileName;
  return r.part ? t('{x}, recibo {n}', { x: base, n: r.part }) : base;
}

/** Cómo dejar las impresoras listas para escanear a una carpeta o al correo. */
function PrinterHelp() {
  return (
    <>
      <HelpCard title="HP OfficeJet Pro 8022e" open>
        <Muted>{t('No tiene «Escanear a carpeta de red» ni «a correo» en el panel: se hace con los atajos (Shortcuts) de HP Smart.')}</Muted>
        <Muted>{t('1. En la app HP Smart, abre Atajos y crea uno que guarde en Google Drive, Dropbox u OneDrive, o que mande un correo, en PDF.')}</Muted>
        <Muted>{t('2. Pon los recibos en el alimentador y, en el panel de la impresora, toca Atajos y elige el tuyo.')}</Muted>
        <Muted>{t('3. Aquí, toca Elegir archivos y elige los PDF de esa carpeta: en el móvil, Google Drive, Dropbox y OneDrive salen en el selector de archivos. Si usaste el correo, descarga antes el PDF adjunto.')}</Muted>
        <Muted>{t('Desde un ordenador con el programa de HP también puedes usar Escanear a ordenador, que guarda en una carpeta del ordenador.')}</Muted>
      </HelpCard>
      <HelpCard title="HP OfficeJet 6500A Plus">
        <Muted>{t('1. Abre la página de la impresora en el navegador (escribe su dirección IP, que sale en el panel en Red o Inalámbrico).')}</Muted>
        <Muted>{t('2. En Escanear, configura Escanear a carpeta de red (una carpeta compartida del ordenador, con su usuario y contraseña) o Escanear a correo electrónico (el servidor de correo de salida y tu dirección).')}</Muted>
        <Muted>{t('3. Elige PDF. Pon los recibos en el alimentador y, en el panel, toca Escanear y elige la carpeta o el correo.')}</Muted>
        <Muted>{t('4. Aquí, toca Elegir carpeta (en el ordenador) o Elegir archivos y selecciona los nuevos.')}</Muted>
      </HelpCard>
      <Muted>
        {t('Pon un recibo por página. Los recibos pequeños o arrugados pueden atascarse en el alimentador: pégalos a una hoja o escanéalos en el cristal, de uno en uno.')}
      </Muted>
    </>
  );
}

function HelpCard({ title, children, open: initial = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text, fontWeight: '600', flex: 1 }}>{title}</Text>
          <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={colors.muted} />
        </Row>
      </Pressable>
      {open ? <View style={{ marginTop: 8, gap: 6 }}>{children}</View> : null}
    </Card>
  );
}
