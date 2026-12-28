import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { KeyboardArea } from './KeyboardArea';
import { SheetShown } from './sheetFocus';
import { Text } from './Text';
import { colors, MODAL_ORIENTATIONS } from './ui';
import { t } from '../lib/i18n';
import { fs } from '../lib/theme';

/** Hoja modal con título y botón de cerrar, siempre por encima del teclado. Con `header` (un buscador) ocupa siempre el mismo alto. */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  header,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  header?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => (visible ? () => setShown(false) : undefined), [visible]);
  return (
    <Modal supportedOrientations={[...MODAL_ORIENTATIONS]} visible={visible} transparent animationType="slide" onShow={() => setShown(true)} onRequestClose={onClose}>
      <SheetShown.Provider value={shown}>
        <KeyboardArea style={{ backgroundColor: colors.backdrop, justifyContent: 'flex-end', alignItems: 'center' }}>
          <View
            style={{
              backgroundColor: colors.bg,
              width: '100%',
              maxWidth: 720,
              maxHeight: '88%',
              // con buscador, alto fijo: si los resultados cambian, el buscador no baja detrás del teclado
              height: header ? '88%' : undefined,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              paddingTop: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 }}>
              <Text style={{ flex: 1, fontSize: fs.lg, fontWeight: '700', color: colors.text }}>{title}</Text>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Cerrar')} hitSlop={12}>
                <Text style={{ fontSize: fs.lg, color: colors.primary }}>{t('Cerrar')}</Text>
              </Pressable>
            </View>
            {header ? <View style={{ paddingHorizontal: 16 }}>{header}</View> : null}
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </View>
        </KeyboardArea>
      </SheetShown.Provider>
    </Modal>
  );
}
