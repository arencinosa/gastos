import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import type { TrendLine } from '../lib/trends';
import { t } from '../lib/i18n';
import { Card, colors, Muted, SectionTitle } from './ui';
import { fs } from '../lib/theme';
import { Glyph } from './Icon';

const VISIBLE = 4;

/**
 * Tarjeta de tendencias: frases como «Sueles gastar unos 50 $ en gasolina cada
 * dos semanas». Las que corresponden a un comercio o categoría abren su desglose.
 */
export function Trends({ lines, onOpen }: { lines: TrendLine[]; onOpen?: (line: TrendLine) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, VISIBLE);
  return (
    <Card>
      <SectionTitle
        right={
          lines.length > VISIBLE ? (
            <Pressable onPress={() => setAll(!all)} hitSlop={8}>
              <Text style={{ color: colors.primary, fontSize: fs.md }}>
                {all ? t('Ver menos') : t('Ver todas ({n})', { n: lines.length })}
              </Text>
            </Pressable>
          ) : null
        }
      >
        {t('Tendencias')}
      </SectionTitle>
      {!lines.length ? (
        <Muted>{t('Aún no hay suficiente historial para ver tendencias. Aparecerán cuando se repitan gastos.')}</Muted>
      ) : null}
      {shown.map((l) => (
        <Pressable
          key={l.id}
          disabled={!l.open || !onOpen}
          onPress={() => onOpen?.(l)}
          style={({ pressed }) => ({ flexDirection: 'row', gap: 10, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
        >
          <View style={{ width: 24, paddingTop: 1, alignItems: 'center' }}>
            <Glyph emoji={l.icon} size={18} color={colors.muted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: fs.md }}>
              {l.text}
              {l.open && onOpen ? <Text style={{ color: colors.muted }}>{'  ›'}</Text> : null}
            </Text>
            {l.sub ? <Muted style={{ fontSize: fs.xs, marginTop: 1 }}>{l.sub}</Muted> : null}
          </View>
        </Pressable>
      ))}
    </Card>
  );
}
