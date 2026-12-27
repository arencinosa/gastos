import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { KeyboardArea } from './KeyboardArea';
import { Text } from './Text';
import { Icon } from './Icon';
import { Button, Card, colors, Field, Label, MODAL_ORIENTATIONS, Muted, Row } from './ui';
import { normalizeHost } from '../lib/escl';
import { t } from '../lib/i18n';
import { findScanners, probe, rememberScanner, savedScanner, type NetworkScanner } from '../lib/networkScanner';
import { userError } from '../lib/userError';

/**
 * Elegir el escáner de la red (el último usado, uno encontrado en el wifi o
 * uno escrito a mano) y empezar a escanear con él.
 */
export function NetworkScannerSheet({ onScan, onClose }: { onScan: (s: NetworkScanner) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<NetworkScanner | null>(null);
  const [found, setFound] = useState<NetworkScanner[]>([]);
  const [searching, setSearching] = useState(false);
  const [progress, setProgress] = useState(0);
  const [searched, setSearched] = useState(false);
  const [address, setAddress] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef({ cancelled: false });

  const search = async () => {
    setError(null);
    setSearching(true);
    setProgress(0);
    setFound([]);
    cancel.current = { cancelled: false };
    try {
      const list = await findScanners((s) => setFound((f) => [...f, s]), setProgress, cancel.current);
      // si solo hay uno y no había ninguno elegido, se elige solo
      if (list.length === 1) setChosen((c) => c ?? list[0]);
    } catch (e) {
      setError(userError(e));
    } finally {
      setSearching(false);
      setSearched(true);
    }
  };

  useEffect(() => {
    void savedScanner().then((s) => {
      if (s) setChosen(s);
      else void search();
    });
    return () => {
      cancel.current.cancelled = true;
    };
  }, []);

  const applyAddress = async () => {
    const base = normalizeHost(address);
    if (!base) return setError(t('Escribe la dirección IP del escáner, por ejemplo 192.168.1.20.'));
    setError(null);
    setChecking(true);
    const caps = await probe(base, 5000);
    setChecking(false);
    if (!caps) return setError(t('No encontré un escáner compatible (eSCL/AirPrint) en {x}.', { x: base }));
    setChosen({ base, name: caps.model ?? base.replace(/^https?:\/\//, '') });
    setAddress('');
  };

  const start = () => {
    if (!chosen) return;
    cancel.current.cancelled = true;
    void rememberScanner(chosen);
    onScan(chosen);
  };

  const others = found.filter((s) => s.base !== chosen?.base);

  return (
    <Modal supportedOrientations={[...MODAL_ORIENTATIONS]} visible animationType="slide" onRequestClose={onClose}>
      <KeyboardArea style={{ backgroundColor: colors.bg }}>
        <View style={{ flex: 1, paddingTop: Platform.OS === 'ios' ? 50 : 16 }}>
          <Row style={{ justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 }}>
            <Text style={{ fontWeight: '600', fontSize: 18, color: colors.text, flexShrink: 1 }}>{t('Escanear con un escáner de la red')}</Text>
            <Button small kind="secondary" title={t('Cerrar')} onPress={onClose} />
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
            <Card>
              <Label>{t('Escáner')}</Label>
              {chosen ? (
                <>
                  <Row>
                    <Icon name="printer" size={20} color={colors.primary} />
                    <View style={{ flexShrink: 1 }}>
                      <Text style={{ color: colors.text }}>{chosen.name}</Text>
                      <Muted>{chosen.base.replace(/^https?:\/\//, '')}</Muted>
                    </View>
                  </Row>
                  <Muted style={{ marginTop: 8 }}>{t('Pon los recibos boca abajo en el cristal, separados para que no se toquen, y cierra la tapa.')}</Muted>
                  <View style={{ marginTop: 8, alignItems: 'flex-start' }}>
                    <Button icon="printer" title={t('Escanear')} onPress={start} />
                  </View>
                </>
              ) : (
                <Muted>{searching ? t('Buscando escáneres en tu wifi…') : t('Todavía no hay ningún escáner elegido.')}</Muted>
              )}
            </Card>

            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <Label>{t('Escáneres en tu wifi')}</Label>
                {searching ? null : <Button small kind="secondary" icon="search" title={t('Buscar')} onPress={() => void search()} />}
              </Row>
              {searching ? (
                <Row>
                  <ActivityIndicator color={colors.primary} />
                  <Muted>{t('Buscando… {n} %', { n: Math.round(progress * 100) })}</Muted>
                </Row>
              ) : null}
              {others.map((s) => (
                <Pressable
                  key={s.base}
                  accessibilityRole="button"
                  onPress={() => setChosen(s)}
                  style={({ pressed }) => ({ paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}
                >
                  <Row>
                    <Icon name="printer" size={18} color={colors.muted} />
                    <View style={{ flexShrink: 1 }}>
                      <Text style={{ color: colors.text }}>{s.name}</Text>
                      <Muted>{s.base.replace(/^https?:\/\//, '')}</Muted>
                    </View>
                  </Row>
                </Pressable>
              ))}
              {searched && !searching && !found.length && !error ? (
                <Muted>{t('No encontré ninguno. Comprueba que el escáner está encendido y en el mismo wifi, o escribe su dirección.')}</Muted>
              ) : null}
            </Card>

            <Card>
              <Label>{t('Escribir la dirección')}</Label>
              <Muted style={{ marginBottom: 8 }}>
                {t('La dirección IP sale en la pantalla de la impresora (ajustes de red o wifi) o en la página de configuración de red que imprime.')}
              </Muted>
              <Field
                value={address}
                onChangeText={setAddress}
                placeholder="192.168.1.20"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'url'}
                onSubmitEditing={() => void applyAddress()}
              />
              <View style={{ alignItems: 'flex-start' }}>
                <Button small kind="secondary" title={checking ? t('Comprobando…') : t('Usar esta dirección')} disabled={checking} onPress={() => void applyAddress()} />
              </View>
            </Card>

            {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
            <Muted>{t('Funciona con escáneres e impresoras compatibles con AirPrint o eSCL, como la HP OfficeJet 8022e.')}</Muted>
          </ScrollView>
        </View>
      </KeyboardArea>
    </Modal>
  );
}
