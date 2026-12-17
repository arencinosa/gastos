import { Pressable } from 'react-native';
import { Text, TextInput } from './Text';
import { colors, Row, styles } from './ui';
import { lang, LANGUAGES, t, type Lang } from '../lib/i18n';
import { fs } from '../lib/theme';

const LANG_LABEL = Object.fromEntries(LANGUAGES.map((x) => [x.key, x.label])) as Record<Lang, string>;

/** Los idiomas de la app que no son el actual. */
export function otherLangs(): Lang[] {
  return (['es', 'en', 'fr'] as Lang[]).filter((l) => l !== lang());
}

export function TranslateToggle({ open, onPress }: { open: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 8 }}>
      <Text style={{ color: colors.primary, fontSize: fs.sm }}>
        {open ? t('Ocultar traducciones') : t('Traducciones')}
      </Text>
    </Pressable>
  );
}

/** Campo del nombre en un idioma; vacío, muestra en gris el nombre que se usará. */
export function LangField({ l, value, placeholder, onChange, onCommit }: { l: Lang; value: string; placeholder: string; onChange: (v: string) => void; onCommit?: () => void }) {
  return (
    <Row style={{ marginTop: 6 }}>
      <Text style={{ color: colors.muted, fontSize: fs.sm, width: 72 }}>{LANG_LABEL[l]}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={onCommit}
        onSubmitEditing={onCommit}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t('Nombre en {lang}', { lang: LANG_LABEL[l] })}
        style={[styles.input, { flex: 1 }]}
      />
    </Row>
  );
}

