import { useState, type ReactNode } from 'react';
import { SelectField } from './SelectField';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import Svg, { Circle, Path } from 'react-native-svg';
import { computeBalance, type BalanceFilter, type BalanceRow, type Dimension, type Lookups } from '../lib/balances';
import { deltaOf, type Delta } from '../lib/compare';
import { formatMoney } from '../lib/money';
import { flagOf } from '../lib/places';
import type { Expense } from '../lib/types';
import { colors, SectionTitle } from './ui';
import { t } from '../lib/i18n';
import { fs, radius, readable } from '../lib/theme';
import { Glyph } from './Icon';

/** Orden fijo de colores para las porciones que no traen el suyo. */
const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const OTHER = '#9CA3AF';
const MAX_SLICES = 7;

/** Periodo con el que comparar (p. ej. el mismo tramo del mes anterior). */
export interface AnalysisCompare {
  filter: BalanceFilter;
  /** Cómo se llama ese periodo («Mes anterior (1–14 nov)»). */
  label: string;
}

export interface AnalysisOption {
  dim: Dimension;
  label: string;
}

export interface Slice {
  row: BalanceRow;
  color: string;
  fraction: number;
  other?: boolean;
}

/**
 * Porciones del gráfico: las mayores con su color y, si hay muchas, el resto junto
 * en «Otros». Con `all`, todas por separado. Las filas en negativo (con más
 * reembolsos que gastos) no tienen porción, y cada porción es su parte de lo
 * que suman las positivas: así el círculo nunca pasa del 100 %.
 */
export function slicesOf(rows: BalanceRow[], dim: Dimension, all = false): Slice[] {
  const positive = rows.filter((r) => r.total > 0);
  const total = positive.reduce((s, r) => s + r.total, 0);
  // los periodos se leen en orden cronológico
  if (dim === 'day' || dim === 'week' || dim === 'month') positive.sort((a, b) => a.key.localeCompare(b.key));
  const max = all ? positive.length : positive.length > MAX_SLICES + 1 ? MAX_SLICES : MAX_SLICES + 1;
  const head = positive.slice(0, max);
  const rest = positive.slice(head.length);
  const out: Slice[] = head.map((row, i) => ({
    row,
    color: readable(PALETTE[i % PALETTE.length]),
    fraction: total ? row.total / total : 0,
  }));
  if (rest.length) {
    const sum = rest.reduce((s, r) => s + r.total, 0);
    out.push({
      row: { key: '__other', label: t('Otros ({n})', { n: rest.length }), total: sum, count: rest.reduce((s, r) => s + r.count, 0) },
      color: OTHER,
      fraction: total ? sum / total : 0,
      other: true,
    });
  }
  return out;
}

function arc(cx: number, cy: number, r: number, start: number, end: number): string {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x1, y1] = p(start);
  const [x2, y2] = p(end);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${end - start > Math.PI ? 1 : 0} 1 ${x2} ${y2}`;
}

/** Hay más porciones de las que se ven por separado (algunas van en «Otros»). */
export function hasMoreSlices(rows: BalanceRow[]): boolean {
  return rows.filter((r) => r.total > 0).length > MAX_SLICES + 1;
}

/** Color de cada fila en el gráfico (las que van en «Otros», en gris). */
export function sliceColors(slices: Slice[]): (key: string) => string {
  const byKey = new Map(slices.filter((s) => !s.other).map((s) => [s.row.key, s.color]));
  return (key) => byKey.get(key) ?? OTHER;
}

/**
 * Gráfico circular. Tocar una porción hace lo mismo que tocar su fila en la leyenda
 * (normalmente, abrir su desglose).
 */
export function Donut({
  slices,
  size = 168,
  total,
  currency,
  onSlice,
}: {
  slices: Slice[];
  size?: number;
  total: number;
  currency: string;
  onSlice?: (s: Slice) => void;
}) {
  const stroke = 26;
  const r = (size - stroke) / 2;
  const c = size / 2;
  const gap = slices.length > 1 ? 0.025 : 0; // pequeño hueco entre porciones
  let a = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        {slices.length === 1 ? (
          <Circle
            cx={c}
            cy={c}
            r={r}
            stroke={slices[0].color}
            strokeWidth={stroke}
            fill="none"
            onPress={onSlice ? () => onSlice(slices[0]) : undefined}
          />
        ) : (
          slices.map((s) => {
            const start = a;
            a += s.fraction * Math.PI * 2;
            const end = Math.max(start + 0.001, a - gap);
            return (
              <Path
                key={s.row.key}
                d={arc(c, c, r, start, end)}
                stroke={s.color}
                strokeWidth={stroke}
                fill="none"
                onPress={onSlice ? () => onSlice(s) : undefined}
              />
            );
          })
        )}
      </Svg>
      <View pointerEvents="none" style={{ alignItems: 'center', maxWidth: size - stroke * 2 - 8 }}>
        <Text style={{ fontSize: fs.xs, color: colors.muted }}>{t('Total')}</Text>
        <Text style={{ fontSize: fs.md, fontWeight: '800', color: colors.text }} numberOfLines={1} adjustsFontSizeToFit>
          {formatMoney(total, currency)}
        </Text>
      </View>
    </View>
  );
}

/**
 * Análisis comparativo: gráfico circular con su leyenda (importe y porcentaje)
 * para la dimensión elegida. Tocar una porción o una fila abre su desglose;
 * tocar «Otros» lo despliega en sus porciones.
 */
export function Analysis({
  expenses,
  lookups,
  options,
  currency,
  filter = {},
  valueOf,
  onOpen,
  right,
  collapsed,
  compare,
}: {
  expenses: Expense[];
  lookups: Lookups;
  options: AnalysisOption[];
  currency: string;
  filter?: BalanceFilter;
  valueOf?: (e: Expense) => number | null | undefined;
  onOpen?: (dim: Dimension, key: string, label: string) => void;
  /** Algo a la derecha del título (p. ej. un botón para plegar). */
  right?: ReactNode;
  /** Solo el título, sin el gráfico. */
  collapsed?: boolean;
  /** Si se da, cada fila y el total muestran cuánto cambian respecto a ese periodo. */
  compare?: AnalysisCompare;
}) {
  const [dim, setDim] = useState<Dimension>(options[0].dim);
  // «Otros» se despliega en sus porciones al tocarlo
  const [expanded, setExpanded] = useState(false);
  const result = computeBalance(expenses, dim, lookups, filter, valueOf);
  const slices = slicesOf(result.rows, dim, expanded);
  // filas con más reembolsos que gastos: sin porción, pero en la leyenda para que cuadre el total
  const negative = result.rows.filter((r) => r.total < 0);
  // tocar una porción o su fila: abrir su desglose, o desplegar «Otros»
  const act = (s: Slice) => (s.other ? setExpanded(true) : onOpen?.(dim, s.row.key, s.row.label));
  const prev = compare ? computeBalance(expenses, dim, lookups, compare.filter, valueOf) : null;
  // las semanas o días de un periodo no tienen pareja en el otro: ahí solo se compara el total
  const perRow = !!prev && dim !== 'day' && dim !== 'week' && dim !== 'month';
  const prevByKey = new Map(prev?.rows.map((r) => [r.key, r.total]) ?? []);
  const rowDelta = (s: Slice): Delta | null => (perRow && !s.other ? deltaOf(s.row.total, prevByKey.get(s.row.key) ?? 0) : null);
  const totalDelta = prev ? deltaOf(result.total, prev.total) : null;
  const label = (s: Slice) =>
    dim === 'country' && !s.other ? `${flagOf(s.row.key.length === 2 ? s.row.key : null)} ${s.row.label}` : s.row.label;
  return (
    <View>
      <SectionTitle right={right}>{t('Análisis')}</SectionTitle>
      {collapsed ? null : (
        <>
          <SelectField
            label={t('Agrupar por')}
            value={dim}
            options={options.map((o) => ({ value: o.dim, label: o.label }))}
            onChange={(v) => {
              if (!v) return;
              setDim(v);
              setExpanded(false);
            }}
          />
          {!slices.length ? (
            <Text style={{ color: colors.muted }}>{t('Aún no hay gastos que comparar.')}</Text>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'center', marginTop: 4 }}>
              <Donut slices={slices} total={result.total} currency={currency} onSlice={onOpen ? act : undefined} />
              <View style={{ flex: 1, minWidth: 200 }}>
                {slices.map((s) => (
                  <Pressable
                    key={s.row.key}
                    disabled={!onOpen && !s.other}
                    onPress={() => act(s)}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8, opacity: pressed ? 0.6 : 1 })}
                  >
                    {s.row.icon && dim !== 'country' ? (
                      <Glyph emoji={s.row.icon} size={16} color={s.color} />
                    ) : (
                      <View style={{ width: 12, height: 12, margin: 2, borderRadius: radius.xs, backgroundColor: s.color }} />
                    )}
                    <Text style={{ flex: 1, color: colors.text, fontSize: fs.md }} numberOfLines={1}>
                      {label(s)}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: fs.sm, width: 42, textAlign: 'right' }}>
                      {Math.round(s.fraction * 100)}%
                    </Text>
                    {perRow ? <DeltaText delta={rowDelta(s)} width={58} /> : null}
                    <Text style={{ color: colors.text, fontSize: fs.md, fontWeight: '600', minWidth: 80, textAlign: 'right' }}>
                      {formatMoney(s.row.total, currency)}
                      {s.other ? (
                        <Text style={{ color: colors.muted }}>{' ⌄'}</Text>
                      ) : onOpen ? (
                        <Text style={{ color: colors.muted }}>{' ›'}</Text>
                      ) : null}
                    </Text>
                  </Pressable>
                ))}
                {negative.map((r) => (
                  <Pressable
                    key={r.key}
                    disabled={!onOpen}
                    onPress={() => onOpen?.(dim, r.key, r.label)}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8, opacity: pressed ? 0.6 : 1 })}
                  >
                    {r.icon && dim !== 'country' ? (
                      <Glyph emoji={r.icon} size={16} color={colors.muted} />
                    ) : (
                      <View style={{ width: 12, height: 12, margin: 2, borderRadius: radius.xs, borderWidth: 1, borderColor: colors.muted }} />
                    )}
                    <Text style={{ flex: 1, color: colors.text, fontSize: fs.md }} numberOfLines={1}>
                      {dim === 'country' ? `${flagOf(r.key.length === 2 ? r.key : null)} ${r.label}` : r.label}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: fs.sm }}>{t('reembolsos')}</Text>
                    <Text style={{ color: colors.text, fontSize: fs.md, fontWeight: '600', minWidth: 80, textAlign: 'right' }}>
                      {formatMoney(r.total, currency)}
                      {onOpen ? <Text style={{ color: colors.muted }}>{' ›'}</Text> : null}
                    </Text>
                  </Pressable>
                ))}
                {expanded && hasMoreSlices(result.rows) ? (
                  <Pressable onPress={() => setExpanded(false)} hitSlop={6} accessibilityRole="button" style={{ paddingVertical: 4 }}>
                    <Text style={{ color: colors.primary, fontSize: fs.sm }}>{t('Agrupar los pequeños en «Otros»')}</Text>
                  </Pressable>
                ) : null}
                {prev && compare ? (
                  <View
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: colors.border }}
                  >
                    <Text style={{ flex: 1, color: colors.muted, fontSize: fs.sm }} numberOfLines={2}>
                      {compare.label}: {formatMoney(prev.total, currency)}
                    </Text>
                    <DeltaText delta={totalDelta} />
                  </View>
                ) : null}
              </View>
            </View>
          )}
        </>
      )}
    </View>
  );
}

/** Diferencia con el periodo anterior («▲ 12%» en rojo, «▼ 5%» en verde). */
export function DeltaText({ delta, width, size = 12 }: { delta: Delta | null; width?: number; size?: number }) {
  return (
    <Text
      style={{ color: delta?.color ?? colors.muted, fontSize: size, fontWeight: '600', width, textAlign: 'right' }}
      numberOfLines={1}
      accessibilityLabel={delta?.label}
    >
      {delta?.text ?? ''}
    </Text>
  );
}

/** Cifra destacada en una tarjeta pequeña. */
export function StatTile({ label, value, sub, wide, basis = 100 }: { label: string; value: string; sub?: string; wide?: boolean; basis?: number }) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: wide ? '100%' : basis,
        backgroundColor: colors.card,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
      }}
    >
      <Text style={{ fontSize: fs.xs, color: colors.muted }}>{label}</Text>
      <Text style={{ fontSize: fs.xxl, fontWeight: '800', color: colors.text, marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? <Text style={{ fontSize: fs.xs, color: colors.muted, marginTop: 2 }}>{sub}</Text> : null}
    </View>
  );
}
