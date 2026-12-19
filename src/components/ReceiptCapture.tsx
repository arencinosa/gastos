import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from './Text';
import type { IconName } from './Icon';
import { NetworkScannerSheet } from './NetworkScannerSheet';
import { fromB64, toB64 } from '../lib/crypto';
import { localDay } from '../lib/dates';
import { store } from '../lib/db';
import { t } from '../lib/i18n';
import { recognizeImage, recognizeText, usesNativeOcr, type OcrStage } from '../lib/ocr';
import { loadPhoto } from '../lib/photos';
import { canUseNetworkScanner, scanFrom, type NetworkScanner } from '../lib/networkScanner';
import { cropReceipt, openPdf, openSharedReceipt, pickReceiptDocument, pickReceiptImage, pickScannedPage, type PickedReceipt } from '../lib/receiptFiles';
import type { SharedItem } from '../lib/sharedReceipts';
import { amountSpots, inFrame, linesToRows, textBounds, type AmountSpot } from '../lib/receiptLayout';
import { decodeText, toReceiptFields, type ReadingDoubt, type ReceiptFields, type ReceiptReading } from '../lib/receipts';
import { parseReceiptText } from '../lib/receiptText';
import { Button, Card, colors, Label, MODAL_ORIENTATIONS, Muted, Row } from './ui';
import { radius } from '../lib/theme';
import { userError } from '../lib/userError';

/** Archivo de recibo aún sin guardar (se cifra y sube al guardar el gasto). */
export interface PendingReceipt {
  base64: string;
  mime: string;
}

export interface ReceiptResult {
  fields: ReceiptFields | null;
  file: PendingReceipt | null;
  source: 'receipt' | 'email';
  /** Texto para la nota (p. ej. asunto del correo). */
  note: string | null;
}

const utf8ToB64 = (s: string) => toB64(new TextEncoder().encode(s));

function fileFor(picked: PickedReceipt): PendingReceipt | null {
  if (picked.kind === 'image' || picked.kind === 'pdf') return { base64: picked.base64, mime: picked.mime };
  const { email } = picked;
  if (email.pdfs[0]) return { base64: email.pdfs[0].base64, mime: 'application/pdf' };
  const head = [email.from && `De: ${email.from}`, email.subject && `Asunto: ${email.subject}`, email.date && `Fecha: ${email.date}`]
    .filter(Boolean)
    .join('\n');
  return { base64: utf8ToB64(`${head}\n\n${email.text}`.trim()), mime: 'text/plain' };
}

const DOUBT_LABELS: Record<ReadingDoubt, string> = { total: 'el importe', date: 'la fecha', merchant: 'el comercio' };

/** Foto leída: dónde está cada importe, para poder elegir el total tocándolo. */
interface PhotoSpots {
  uri: string;
  aspect: number; // alto / ancho
  spots: AmountSpot[];
}

/** Tarjeta para escanear un recibo (cámara, galería, PDF o correo) y rellenar el gasto. */
export function ReceiptCapture({
  onRead,
  onAmount,
  onStart,
  autoCamera,
  shared,
  onSharedPage,
  countryCode,
  compact,
}: {
  onRead: (r: ReceiptResult) => void;
  /** El usuario tocó un importe en la foto: es el total. */
  onAmount?: (amount: number) => void;
  /** Empieza una lectura nueva: el formulario quita el aviso de la anterior. */
  onStart?: () => void;
  autoCamera?: boolean;
  /** Recibo que llegó por el menú Compartir: se lee en cuanto cambia. */
  shared?: SharedItem | null;
  /** Qué página de un PDF de varias se está leyendo (null si no es el caso). */
  onSharedPage?: (p: { page: number; pages: number; pdfUri: string } | null) => void;
  countryCode?: string | null;
  /**
   * Una sola fila de iconos, sin tarjeta ni explicación: en un gasto nuevo el
   * teclado ocupa media pantalla y el formulario tiene que verse primero.
   */
  compact?: boolean;
}) {
  // un recibo compartido ya está elegido: se lee desde el principio (separar un PDF lleva un rato)
  const [status, setStatus] = useState<'idle' | 'reading' | 'done' | 'error'>(shared ? 'reading' : 'idle');
  const [message, setMessage] = useState<string | null>(null);
  const [stage, setStage] = useState<OcrStage | null>(null);
  const [photo, setPhoto] = useState<PhotoSpots | null>(null);
  const [picking, setPicking] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  /** Escáner de la red que está escaneando ahora. */
  const [scanningWith, setScanningWith] = useState<string | null>(null);
  const started = useRef(false);

  /** Lectura en el dispositivo: OCR o texto del PDF/correo, y reglas. */
  const readOnDevice = async (picked: PickedReceipt): Promise<{ reading: ReceiptReading; file?: PendingReceipt }> => {
    let file: PendingReceipt | undefined;
    let text: string;
    let from: string | null = null;
    let subject: string | null = null;
    if (picked.kind === 'email') {
      ({ from, subject } = picked.email);
      const pdfTexts: string[] = [];
      for (const pdf of picked.email.pdfs.slice(0, 2)) pdfTexts.push(await recognizeText({ kind: 'pdf', base64: pdf.base64 }, setStage));
      // la fecha del correo sirve si el recibo no trae otra
      text = [picked.email.text, ...pdfTexts, picked.email.date ?? ''].join('\n\n');
    } else if (picked.kind === 'image' && picked.text) {
      text = picked.text; // página de un PDF que ya trae el texto
    } else if (picked.kind === 'image') {
      const r = await recognizeImage(picked.ocr, setStage);
      // el OCR nativo agrupa por bloques: se rehacen las filas (etiqueta e importe juntos)
      text = usesNativeOcr() && r.lines.length ? linesToRows(r.lines) : r.text;
      let lines = r.lines;
      let base64 = picked.base64;
      let aspect = picked.ocr.height / picked.ocr.width;
      // página entera del escáner: se guarda solo el trozo con el recibo
      const bounds = picked.fromScanner ? textBounds(r.lines) : null;
      if (bounds && bounds.w * bounds.h < 0.8) {
        try {
          const cropped = await cropReceipt(picked, bounds);
          ({ base64, aspect } = cropped);
          lines = r.lines.map((l) => ({ ...l, box: inFrame(l.box, bounds) }));
          file = { base64, mime: 'image/jpeg' };
        } catch {
          // se queda la página entera
        }
      }
      const spots = amountSpots(lines);
      if (spots.length) setPhoto({ uri: `data:image/jpeg;base64,${base64}`, aspect, spots });
    } else text = await recognizeText({ kind: picked.kind, base64: picked.base64 }, setStage);
    const reading = parseReceiptText(text, {
      today: localDay(new Date()),
      baseCurrency: store.settings.baseCurrency,
      countryCode,
      from,
      subject,
    });
    return { reading, file };
  };

  const handle = async (pick: () => Promise<PickedReceipt | null>) => {
    setMessage(null);
    let picked: PickedReceipt | null;
    try {
      picked = await pick();
    } catch (e) {
      setStatus('error');
      setMessage(userError(e));
      return;
    }
    if (!picked) {
      setStatus((st) => (st === 'reading' ? 'idle' : st));
      return;
    }
    if (onSharedPage) onSharedPage(picked.kind === 'image' ? (picked.page ?? null) : null);
    let file = fileFor(picked);
    const source = picked.kind === 'email' ? 'email' : 'receipt';
    const note = picked.kind === 'email' ? picked.email.subject : null;
    setStatus('reading');
    setStage(null);
    setPhoto(null);
    onStart?.();
    try {
      const read = await readOnDevice(picked);
      const { reading } = read;
      if (read.file) file = read.file;
      if (!reading.is_receipt) {
        onRead({ fields: null, file, source, note });
        setStatus('error');
        setMessage(t('No parece un recibo. Lo adjunté igualmente; completa los datos a mano.'));
        return;
      }
      const fields = toReceiptFields(reading, store.all('categories'), store.all('merchants'));
      onRead({ fields, file, source, note });
      setStatus('done');
      const doubts = (reading.doubts ?? []).filter((d) => d !== 'total' || fields.amount != null);
      setMessage(
        fields.amount == null
          ? t('No pude leer el importe: complétalo a mano.')
          : doubts.length
            ? t('Revisa sobre todo {x}: no estoy seguro de haberlo leído bien.', { x: listOf(doubts.map((d) => t(DOUBT_LABELS[d]))) })
            : t('Revisa los datos antes de guardar: la lectura automática puede equivocarse.'),
      );
    } catch (e) {
      onRead({ fields: null, file, source, note });
      setStatus('error');
      const msg = userError(e);
      setMessage(t('No se pudo leer el recibo ({e}). Quedó adjuntado; completa los datos a mano.', { e: msg }));
    }
  };

  /** Escanea en un escáner de la red y lo lee como una foto. */
  const scanWith = (scanner: NetworkScanner) => {
    setScannerOpen(false);
    void handle(async () => {
      setScanningWith(scanner.name);
      try {
        return await pickScannedPage(await scanFrom(scanner), !usesNativeOcr());
      } finally {
        setScanningWith(null);
      }
    });
  };

  // Desde el botón de cámara de la lista: abre la cámara directamente (en web hace falta un toque).
  useEffect(() => {
    if (!autoCamera || started.current || Platform.OS === 'web') return;
    started.current = true;
    void handle(() => pickReceiptImage('camera', !usesNativeOcr()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCamera]);

  // Desde el menú Compartir (HP Smart, Canon PRINT…): se lee el recibo que toca.
  const sharedRead = useRef<SharedItem | null>(null);
  useEffect(() => {
    if (!shared || sharedRead.current === shared) return;
    sharedRead.current = shared;
    void handle(() => openSharedReceipt(shared, !usesNativeOcr(), setStage));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);
  const sources: { icon: IconName; title: string; onPress: () => void }[] = [
    { icon: 'camera', title: t('Cámara'), onPress: () => void handle(() => pickReceiptImage('camera', !usesNativeOcr())) },
    { icon: 'image', title: t('Galería'), onPress: () => void handle(() => pickReceiptImage('library', !usesNativeOcr())) },
    { icon: 'fileText', title: t('PDF o correo'), onPress: () => void handle(() => pickReceiptDocument(!usesNativeOcr())) },
    ...(canUseNetworkScanner() ? [{ icon: 'printer' as const, title: t('Escáner'), onPress: () => setScannerOpen(true) }] : []),
  ];
  const Wrapper = compact ? View : Card;

  return (
    <Wrapper style={compact ? { marginBottom: 8 } : undefined}>
      {compact ? null : <Label>{t('Escanear recibo')}</Label>}
      {scanningWith ? (
        <Row>
          <ActivityIndicator color={colors.primary} />
          <Muted style={{ flexShrink: 1 }}>{t('Escaneando en {x}…', { x: scanningWith })}</Muted>
        </Row>
      ) : status === 'reading' ? (
        <Row>
          <ActivityIndicator color={colors.primary} />
          <Muted>
            {stage === 'load'
              ? t('Preparando el lector (la primera vez descarga unos 6 MB)…')
              : stage === 'pdf'
                ? t('Leyendo el PDF…')
                : t('Leyendo el recibo…')}
          </Muted>
        </Row>
      ) : compact ? (
        <Row style={{ flexWrap: 'wrap' }}>
          <Muted>{t('Leer un recibo:')}</Muted>
          {sources.map((b) => (
            <Button key={b.icon} small kind="secondary" icon={b.icon} title="" accessibilityLabel={b.title} onPress={b.onPress} />
          ))}
        </Row>
      ) : (
        <Row style={{ flexWrap: 'wrap' }}>
          {sources.map((b, i) => (
            <Button key={b.icon} small kind={i === 0 ? 'primary' : 'secondary'} icon={b.icon} title={b.title} onPress={b.onPress} />
          ))}
        </Row>
      )}
      {message ? (
        <Text style={{ marginTop: 8, color: status === 'error' ? colors.danger : colors.text }}>{message}</Text>
      ) : compact ? null : (
        <Muted style={{ marginTop: 8 }}>
          {t('La app lee en tu dispositivo el importe, la fecha y el comercio. Después puedes revisarlos y corregirlos.')}
        </Muted>
      )}
      {photo && onAmount && status !== 'reading' ? (
        <View style={{ marginTop: 8, alignItems: 'flex-start' }}>
          <Button small kind="secondary" icon="pointer" title={t('Elegir el total en la foto')} onPress={() => setPicking(true)} />
        </View>
      ) : null}
      {scannerOpen ? <NetworkScannerSheet onScan={scanWith} onClose={() => setScannerOpen(false)} /> : null}
      {photo && picking ? (
        <AmountPicker
          photo={photo}
          onClose={() => setPicking(false)}
          onPick={(n) => {
            setPicking(false);
            onAmount?.(n);
            setMessage(t('Usaré {x} como total.', { x: n.toFixed(2) }));
          }}
        />
      ) : null}
    </Wrapper>
  );
}

/** "a", "a y b", "a, b y c" */
function listOf(items: string[]): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} ${t('y')} ${items[items.length - 1]}`;
}

/** La foto del recibo con sus importes marcados: se toca el que es el total. */
function AmountPicker({ photo, onPick, onClose }: { photo: PhotoSpots; onPick: (n: number) => void; onClose: () => void }) {
  const [width, setWidth] = useState(0);
  const height = width * photo.aspect;
  return (
    <Modal supportedOrientations={[...MODAL_ORIENTATIONS]} visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000', paddingTop: Platform.OS === 'ios' ? 50 : 16 }}>
        <Row style={{ justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 }}>
          <Text style={{ color: '#fff', flexShrink: 1 }}>{t('Toca el importe que es el total.')}</Text>
          <Button small kind="secondary" title={t('Cerrar')} onPress={onClose} />
        </Row>
        <ScrollView onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {width > 0 ? (
            <View style={{ width, height }}>
              <Image source={{ uri: photo.uri }} style={{ width, height }} resizeMode="stretch" accessibilityLabel={t('Recibo')} />
              {photo.spots.map((s, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={s.value.toFixed(2)}
                  onPress={() => onPick(s.value)}
                  hitSlop={6}
                  style={{
                    position: 'absolute',
                    left: s.box.x * width - 3,
                    top: s.box.y * height - 3,
                    width: s.box.w * width + 6,
                    height: s.box.h * height + 6,
                    borderWidth: 2,
                    borderRadius: radius.xs,
                    borderColor: colors.primary,
                    backgroundColor: 'rgba(31,111,235,0.15)',
                  }}
                />
              ))}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Botón para ver el recibo adjunto: imagen o texto en pantalla, PDF en el visor. */
export function ReceiptViewer({
  receiptId,
  mime,
  ownerId,
  groupId,
  pending,
}: {
  receiptId: string | null;
  mime: string;
  ownerId: string | null;
  groupId: string | null;
  pending: PendingReceipt | null;
}) {
  const [open, setOpen] = useState(false);
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const show = async () => {
    setError(null);
    let data = pending ? `data:${pending.mime};base64,${pending.base64}` : null;
    if (!data && receiptId) {
      setLoading(true);
      data = await loadPhoto(receiptId, ownerId ?? store.settings.userId ?? '', groupId, mime).catch(() => null);
      setLoading(false);
    }
    if (!data) return setError(t('No se pudo abrir el recibo. Sincroniza e inténtalo de nuevo.'));
    if (mime === 'application/pdf') {
      try {
        await openPdf(data);
      } catch (e) {
        setError(userError(e));
      }
      return;
    }
    setUri(data);
    setOpen(true);
  };

  const text = uri && mime.startsWith('text/') ? decodeText(fromB64(uri.slice(uri.indexOf(',') + 1))) : null;

  return (
    <>
      <Button small kind="secondary" icon="receipt" title={loading ? t('Abriendo…') : t('Ver recibo')} onPress={() => void show()} disabled={loading} />
      {error ? <Text style={{ color: colors.danger, marginTop: 4 }}>{error}</Text> : null}
      <Modal supportedOrientations={[...MODAL_ORIENTATIONS]} visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: text ? colors.bg : '#000', paddingTop: Platform.OS === 'ios' ? 50 : 16 }}>
          <Row style={{ justifyContent: 'flex-end', paddingHorizontal: 16, paddingBottom: 8 }}>
            <Button small kind="secondary" title={t('Cerrar')} onPress={() => setOpen(false)} />
          </Row>
          {text != null ? (
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text selectable style={{ color: colors.text }}>
                {text}
              </Text>
            </ScrollView>
          ) : uri ? (
            <Image source={{ uri }} style={{ flex: 1 }} resizeMode="contain" accessibilityLabel={t('Recibo')} />
          ) : null}
        </View>
      </Modal>
    </>
  );
}
