import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { DEFAULT_RECEIPT_MODEL, readReceipt, ReceiptError, type ReceiptInput } from '../lib/claude';
import { fromB64, toB64 } from '../lib/crypto';
import { localDay } from '../lib/dates';
import { store } from '../lib/db';
import { t } from '../lib/i18n';
import { recognizeText, type OcrStage } from '../lib/ocr';
import { loadPhoto } from '../lib/photos';
import { openPdf, pickReceiptDocument, pickReceiptImage, type PickedReceipt } from '../lib/receiptFiles';
import { decodeText, toReceiptFields, type ReceiptFields, type ReceiptReading } from '../lib/receipts';
import { parseReceiptText } from '../lib/receiptText';
import { Button, Card, colors, Label, Muted, Row } from './ui';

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

function inputFor(picked: PickedReceipt): ReceiptInput {
  if (picked.kind === 'image') return { kind: 'image', base64: picked.base64, mediaType: 'image/jpeg' };
  if (picked.kind === 'pdf') return { kind: 'pdf', base64: picked.base64 };
  const { email } = picked;
  const head = [email.from && `De: ${email.from}`, email.subject && `Asunto: ${email.subject}`, email.date && `Fecha: ${email.date}`]
    .filter(Boolean)
    .join('\n');
  return { kind: 'text', text: `${head}\n\n${email.text}`.trim(), pdfs: email.pdfs.map((p) => p.base64) };
}

/** Tarjeta para escanear un recibo (cámara, galería, PDF o correo) y rellenar el gasto. */
export function ReceiptCapture({
  onRead,
  autoCamera,
  countryCode,
}: {
  onRead: (r: ReceiptResult) => void;
  autoCamera?: boolean;
  countryCode?: string | null;
}) {
  const [status, setStatus] = useState<'idle' | 'reading' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [stage, setStage] = useState<OcrStage | null>(null);
  const started = useRef(false);
  const apiKey = store.settings.anthropicKey;
  const useClaude = store.settings.receiptEngine === 'claude';

  /** Lectura en el dispositivo: OCR o texto del PDF/correo, y reglas. */
  const readOnDevice = async (picked: PickedReceipt): Promise<ReceiptReading> => {
    let text: string;
    let from: string | null = null;
    let subject: string | null = null;
    if (picked.kind === 'email') {
      ({ from, subject } = picked.email);
      const pdfTexts: string[] = [];
      for (const pdf of picked.email.pdfs.slice(0, 2)) pdfTexts.push(await recognizeText({ kind: 'pdf', base64: pdf.base64 }, setStage));
      // la fecha del correo sirve si el recibo no trae otra
      text = [picked.email.text, ...pdfTexts, picked.email.date ?? ''].join('\n\n');
    } else text = await recognizeText({ kind: picked.kind, base64: picked.base64 }, setStage);
    return parseReceiptText(text, {
      today: localDay(new Date()),
      baseCurrency: store.settings.baseCurrency,
      countryCode,
      from,
      subject,
    });
  };

  const handle = async (pick: () => Promise<PickedReceipt | null>) => {
    setMessage(null);
    let picked: PickedReceipt | null;
    try {
      picked = await pick();
    } catch (e) {
      setStatus('error');
      setMessage(e instanceof Error ? e.message : String(e));
      return;
    }
    if (!picked) return;
    const file = fileFor(picked);
    const source = picked.kind === 'email' ? 'email' : 'receipt';
    const note = picked.kind === 'email' ? picked.email.subject : null;
    if (useClaude && !apiKey) {
      onRead({ fields: null, file, source, note });
      setStatus('done');
      setMessage(t('Recibo adjuntado. Para leerlo automáticamente, añade tu clave de Claude en Ajustes.'));
      return;
    }
    setStatus('reading');
    setStage(null);
    try {
      const reading = !useClaude ? await readOnDevice(picked) : await readReceipt(
        apiKey!,
        inputFor(picked),
        {
          categories: store.all('categories').filter((c) => !c.archived).map((c) => c.name),
          merchants: store.all('merchants').map((m) => m.name),
          baseCurrency: store.settings.baseCurrency,
          today: localDay(new Date()),
          countryCode,
        },
        store.settings.receiptModel ?? DEFAULT_RECEIPT_MODEL,
      );
      if (!reading.is_receipt) {
        onRead({ fields: null, file, source, note });
        setStatus('error');
        setMessage(t('No parece un recibo. Lo adjunté igualmente; completa los datos a mano.'));
        return;
      }
      const fields = toReceiptFields(reading, store.all('categories'), store.all('merchants'));
      onRead({ fields, file, source, note });
      setStatus('done');
      setMessage(
        fields.amount == null
          ? t('No pude leer el importe: complétalo a mano.')
          : useClaude
            ? t('Revisa los datos antes de guardar.')
            : t('Revisa los datos antes de guardar: la lectura automática puede equivocarse.'),
      );
    } catch (e) {
      onRead({ fields: null, file, source, note });
      setStatus('error');
      const msg = e instanceof Error ? e.message : String(e);
      setMessage(
        e instanceof ReceiptError
          ? t('{e} El recibo quedó adjuntado.', { e: msg })
          : t('No se pudo leer el recibo ({e}). Quedó adjuntado; completa los datos a mano.', { e: msg }),
      );
    }
  };

  // Desde el botón de cámara de la lista: abre la cámara directamente (en web hace falta un toque).
  useEffect(() => {
    if (!autoCamera || started.current || Platform.OS === 'web') return;
    started.current = true;
    void handle(() => pickReceiptImage('camera'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCamera]);

  return (
    <Card>
      <Label>{t('Escanear recibo')}</Label>
      {status === 'reading' ? (
        <Row>
          <ActivityIndicator color={colors.primary} />
          <Muted>
            {useClaude
              ? t('Leyendo el recibo con Claude…')
              : stage === 'load'
                ? t('Preparando el lector (la primera vez descarga unos 6 MB)…')
                : stage === 'pdf'
                  ? t('Leyendo el PDF…')
                  : t('Leyendo el recibo…')}
          </Muted>
        </Row>
      ) : (
        <Row style={{ flexWrap: 'wrap' }}>
          <Button small title={t('📷 Cámara')} onPress={() => void handle(() => pickReceiptImage('camera'))} />
          <Button small kind="secondary" title={t('🖼️ Galería')} onPress={() => void handle(() => pickReceiptImage('library'))} />
          <Button small kind="secondary" title={t('📄 PDF o correo')} onPress={() => void handle(pickReceiptDocument)} />
        </Row>
      )}
      {message ? (
        <Text style={{ marginTop: 8, color: status === 'error' ? colors.danger : colors.text }}>{message}</Text>
      ) : useClaude && !apiKey ? (
        <Pressable onPress={() => router.push('/settings')}>
          <Muted style={{ marginTop: 8 }}>
            {t('Sin clave de Claude el recibo solo se adjunta. Añádela en Ajustes o cambia a la lectura en el dispositivo.')}
          </Muted>
        </Pressable>
      ) : (
        <Muted style={{ marginTop: 8 }}>
          {useClaude
            ? t('Claude lee el importe, la fecha y el comercio. Tú confirmas antes de guardar.')
            : t('La app lee en tu dispositivo el importe, la fecha y el comercio. Tú confirmas antes de guardar.')}
        </Muted>
      )}
    </Card>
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
        setError(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    setUri(data);
    setOpen(true);
  };

  const text = uri && mime.startsWith('text/') ? decodeText(fromB64(uri.slice(uri.indexOf(',') + 1))) : null;

  return (
    <>
      <Button small kind="secondary" title={loading ? t('Abriendo…') : t('🧾 Ver recibo')} onPress={() => void show()} disabled={loading} />
      {error ? <Text style={{ color: colors.danger, marginTop: 4 }}>{error}</Text> : null}
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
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
