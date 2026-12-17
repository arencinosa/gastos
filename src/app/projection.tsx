import { router } from 'expo-router';
import { SelectField } from '../components/SelectField';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/Text';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { StatTile } from '../components/Analysis';
import { BarRow, Card, colors, Muted, Screen } from '../components/ui';
import { formatDay, formatMonth, formatShortMonth, localDay } from '../lib/dates';
import { useScreenStoreVersion } from '../lib/db';
import { t } from '../lib/i18n';
import { formatMoney, round2 } from '../lib/money';
import { personalHistory } from '../lib/projectionData';
import {
  actualByMonth,
  endOfMonthAfter,
  forecastMonth,
  project,
  REFERENCES,
  shiftMonth,
  type Projection,
  type Reference,
} from '../lib/projection';
import { fs, radius } from '../lib/theme';

type Horizon = 0 | 2 | 5 | 11;

const HORIZONS: { key: Horizon; label: string }[] = [
  { key: 0, label: 'Fin de mes' },
  { key: 2, label: '3 meses' },
  { key: 5, label: '6 meses' },
  { key: 11, label: '12 meses' },
];

const REF_LABELS: Record<Reference, { title: string; hint: string }> = {
  week: { title: 'Patrón semanal', hint: 'Cada día de la semana' },
  month: { title: 'Patrón mensual', hint: 'Cada día del mes' },
  year: { title: 'Patrón anual', hint: 'El mismo mes de otros años' },
};

/** Meses de historial que se dibujan antes del actual. */
const PAST_MONTHS = 5;

export default function ProjectionScreen() {
  const v = useScreenStoreVersion();
  const [horizon, setHorizon] = useState<Horizon>(0);
  const [picked, setPicked] = useState<Reference | null>(null);
  const [selectedBar, setSelectedBar] = useState<string | null>(null);
  const today = localDay(new Date());
  const month = today.slice(0, 7);
  const end = endOfMonthAfter(today, horizon);

  const { history, labels, base, projections, actual } = useMemo(() => {
    const { history, labels, base } = personalHistory();
    const projections = Object.fromEntries(REFERENCES.map((r) => [r, project(history, r, today, end)])) as Record<
      Reference,
      Projection | null
    >;
    const actual = actualByMonth(history, shiftMonth(month, -PAST_MONTHS), month);
    return { history, labels, base, projections, actual };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, end, today]);

  // por defecto el mensual; si aún no hay un mes completo, el semanal
  const reference: Reference | null =
    picked && projections[picked] ? picked : (['month', 'week', 'year'] as Reference[]).find((r) => projections[r]) ?? null;
  const p = reference ? projections[reference] : null;
  const spentThisMonth = actual.get(month) ?? 0;

  if (!history.start || !reference || !p) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontSize: fs.xl, fontWeight: '700', color: colors.text }}>{t('Aún no hay datos suficientes')}</Text>
          <Muted style={{ marginTop: 6 }}>
            {t('La proyección necesita al menos dos semanas de gastos registrados. Sigue anotando y vuelve en unos días.')}
          </Muted>
        </Card>
      </Screen>
    );
  }

  const total = round2(spentThisMonth + p.total);
  const categoryRows = p.byKey.map(([key, value]) => {
    const info = labels.get(key) ?? { label: t('Sin categoría') };
    return { key, value, label: info.label, icon: 'icon' in info ? info.icon : null, color: info.color };
  });
  const maxCat = Math.max(0, ...categoryRows.map((r) => r.value));

  // barras con lo gastado y, encima, la proyección de cada mes: en los pasados
  // y en el actual, lo que preveía el patrón al empezar el mes; en los futuros, la de ahora
  const bars: MonthPoint[] = [];
  for (const [m, s] of actual) bars.push({ month: m, spent: s, projected: forecastMonth(history, reference, m) });
  for (const [m, v] of p.byMonth) if (m !== month) bars.push({ month: m, spent: null, projected: v });
  const shown = bars.find((b) => b.month === selectedBar) ?? bars.find((b) => b.month === month)!;
  const money = (n: number | null) => (n == null ? '—' : formatMoney(n, base));

  return (
    <Screen>
      <Card>
        <SelectField
          label={t('Proyectar hasta')}
          value={String(horizon)}
          options={HORIZONS.map((h) => ({ value: String(h.key), label: t(h.label) }))}
          onChange={(v) => {
            const h = HORIZONS.find((x) => String(x.key) === v);
            if (h) setHorizon(h.key);
          }}
        />
        <Text style={{ fontSize: fs.sm, color: colors.muted }}>{t('Según')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          {REFERENCES.map((r) => {
            const pr = projections[r];
            const selected = r === reference;
            return (
              <Pressable
                key={r}
                disabled={!pr}
                onPress={() => setPicked(r)}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: !pr }}
                style={{
                  flexGrow: 1,
                  flexBasis: 140,
                  borderRadius: radius.md,
                  borderWidth: selected ? 2 : 1,
                  borderColor: selected ? colors.primary : colors.border,
                  padding: selected ? 11 : 12,
                  opacity: pr ? 1 : 0.55,
                }}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>{t(REF_LABELS[r].title)}</Text>
                <Text style={{ color: colors.muted, fontSize: fs.xs }}>{t(REF_LABELS[r].hint)}</Text>
                <Text style={{ color: colors.text, fontSize: fs.xl, fontWeight: '800', marginTop: 6 }} numberOfLines={1} adjustsFontSizeToFit>
                  {pr ? formatMoney(pr.total, base) : '—'}
                </Text>
                {!pr ? <Text style={{ color: colors.muted, fontSize: fs.xs }}>{r === 'year' ? t('Hace falta un año de gastos') : r === 'month' ? t('Hace falta un mes completo') : t('Hacen falta dos semanas')}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card>
        <Text style={{ fontSize: fs.sm, color: colors.muted }}>
          {t('Previsto del {from} al {to}', { from: formatDay(p.from), to: formatDay(p.to) })}
        </Text>
        <Text style={{ fontSize: fs.title, fontWeight: '800', color: colors.text }}>{formatMoney(p.total, base)}</Text>
        <Muted>{basisText(p)}</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <StatTile basis={150} label={t('Gastado este mes')} value={formatMoney(spentThisMonth, base)} />
          <StatTile basis={150} label={t('Al cerrar {month}', { month: formatMonth(month) })} value={formatMoney(round2(spentThisMonth + (p.byMonth.get(month) ?? 0)), base)} />
          {horizon ? <StatTile basis={150} label={t('Con lo gastado este mes')} value={formatMoney(total, base)} /> : null}
        </View>
      </Card>

      <Card>
        <MonthBars bars={bars} current={month} selected={shown.month} onSelect={setSelectedBar} />
        <Text style={{ color: colors.text, marginTop: 8 }}>
          <Text style={{ fontWeight: '700' }}>{formatMonth(shown.month)}: </Text>
          {shown.spent == null
            ? t('proyección {y}', { y: money(shown.projected) })
            : shown.month === month
              ? t('gastado hasta hoy {x} · proyección {y}', { x: money(shown.spent), y: money(shown.projected) })
              : t('gastado {x} · proyección {y}', { x: money(shown.spent), y: money(shown.projected) })}
        </Text>
        <Muted style={{ marginTop: 4, fontSize: fs.xs }}>
          {t('En los meses pasados y en el actual, la línea muestra lo que preveía el patrón al empezar cada mes.')}
        </Muted>
      </Card>

      <Card>
        <Text style={{ fontSize: fs.lg, fontWeight: '700', color: colors.text, marginBottom: 10 }}>{t('Previsto por categoría')}</Text>
        {categoryRows.map((r) => (
          <BarRow
            key={r.key || '_none'}
            label={r.label}
            emoji={r.icon}
            value={formatMoney(r.value, base)}
            color={r.color}
            fraction={maxCat ? r.value / maxCat : 0}
            sub={`${p.total ? Math.round((r.value / p.total) * 100) : 0} %`}
            onPress={
              r.key && !r.key.startsWith('name:')
                ? () => router.push({ pathname: '/breakdown', params: { dim: 'category', key: r.key, label: r.label, category: r.key, from: p.basis.from, to: p.basis.to, scope: 'me' } })
                : undefined
            }
          />
        ))}
        {!categoryRows.length ? <Muted>{t('No se prevén gastos.')}</Muted> : null}
      </Card>
      <Muted>
        {t('Es una estimación a partir de tus gastos personales y tu parte de los compartidos, en {cur}. Los ingresos no cuentan.', { cur: base })}
      </Muted>
    </Screen>
  );
}

function basisText(p: Projection): string {
  const range = `${formatDay(p.basis.from)} – ${formatDay(p.basis.to)}`;
  const n = p.basis.units;
  if (p.reference === 'week')
    return t('Promedio de cada día de la semana en las últimas {n} semanas ({range}). Sin los gastos fuera del promedio.', { n, range });
  if (p.reference === 'month')
    return n === 1
      ? t('Promedio de cada día del mes en el último mes completo ({range}). Sin los gastos fuera del promedio.', { range })
      : t('Promedio de cada día del mes en los últimos {n} meses completos ({range}). Sin los gastos fuera del promedio.', { n, range });
  const out =
    n === 1
      ? t('Lo gastado en los mismos meses del año anterior, viajes incluidos ({range}).', { range })
      : t('Promedio de los mismos meses en los {n} años anteriores, viajes incluidos ({range}).', { n, range });
  return p.filledDays ? `${out} ${t('Los meses sin datos del año pasado siguen el patrón mensual.')}` : out;
}

interface MonthPoint {
  month: string;
  /** Gastado; null en los meses futuros. */
  spent: number | null;
  /** Proyección del mes; null si entonces no había historial suficiente. */
  projected: number | null;
}

/**
 * Barras con lo gastado cada mes y una línea de puntos con la proyección,
 * para comparar «real frente a proyección». Tocar un mes muestra sus cifras.
 */
function MonthBars({
  bars,
  current,
  selected,
  onSelect,
}: {
  bars: MonthPoint[];
  current: string;
  selected: string;
  onSelect: (m: string) => void;
}) {
  const H = 140;
  const TOP = 8; // margen para los puntos más altos
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...bars.map((b) => Math.max(b.spent ?? 0, b.projected ?? 0)));
  const y = (v: number) => TOP + H - (v / max) * H;
  const GAP = 4;
  const slot = bars.length ? (width - GAP * (bars.length - 1)) / bars.length : 0;
  const cx = (i: number) => i * (slot + GAP) + slot / 2;
  // tramos de la línea: se corta en los meses sin proyección
  const segments: string[] = [];
  let path = '';
  bars.forEach((b, i) => {
    if (b.projected == null) {
      if (path) segments.push(path);
      path = '';
      return;
    }
    path += `${path ? ' L' : 'M'} ${cx(i)} ${y(b.projected)}`;
  });
  if (path) segments.push(path);
  const line = colors.text;
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 14, marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 12, height: 12, borderRadius: radius.xs, backgroundColor: colors.primary }} />
          <Text style={{ fontSize: fs.xs, color: colors.text }}>{t('Gastado')}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Svg width={22} height={12}>
            <Line x1={2} y1={6} x2={20} y2={6} stroke={line} strokeWidth={2} strokeDasharray="1 4" strokeLinecap="round" />
          </Svg>
          <Text style={{ fontSize: fs.xs, color: colors.text }}>{t('Proyección')}</Text>
        </View>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: GAP }}>
          {bars.map((b, i) => {
            const isSel = b.month === selected;
            const yearChange = i === 0 || bars[i - 1].month.slice(0, 4) !== b.month.slice(0, 4);
            const h = b.spent ? Math.max(2, (b.spent / max) * H) : 0;
            return (
              <Pressable
                key={b.month}
                onPress={() => onSelect(b.month)}
                accessibilityRole="button"
                accessibilityLabel={formatMonth(b.month)}
                style={{ flex: 1, alignItems: 'center' }}
              >
                <View
                  style={{
                    height: H + TOP,
                    width: '100%',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    borderRadius: radius.sm,
                    backgroundColor: isSel ? colors.border : 'transparent',
                  }}
                >
                  {h ? (
                    <View
                      style={{
                        width: '60%',
                        maxWidth: 28,
                        height: h,
                        backgroundColor: colors.primary,
                                                borderTopLeftRadius: 4,
                        borderTopRightRadius: 4,
                      }}
                    />
                  ) : null}
                </View>
                <Text
                  style={{ fontSize: fs.xs, marginTop: 4, color: isSel ? colors.text : colors.muted, fontWeight: isSel || b.month === current ? '700' : '400' }}
                  numberOfLines={1}
                >
                  {formatShortMonth(b.month)}
                </Text>
                <Text style={{ fontSize: fs.xs, color: colors.muted }}>{yearChange ? b.month.slice(0, 4) : ' '}</Text>
              </Pressable>
            );
          })}
        </View>
        {width ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
          <Svg width={width} height={H + TOP}>
            {segments.map((d, i) => (
              <Path key={i} d={d} stroke={line} strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" fill="none" />
            ))}
            {bars.map((b, i) =>
              b.projected == null ? null : (
                <Circle key={b.month} cx={cx(i)} cy={y(b.projected)} r={b.month === selected ? 5 : 4} fill={colors.card} stroke={line} strokeWidth={2} />
              ),
            )}
          </Svg>
          </View>
        ) : null}
      </View>
    </View>
  );
}
