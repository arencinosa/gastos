import { Switch, View } from 'react-native';
import { SelectField } from './SelectField';
import { Text, TextInput } from './Text';
import { amountInput, formatMoney, parseAmount, round2 } from '../lib/money';
import { shareAmounts } from '../lib/splits';
import type { GroupInfo, Split, SplitMode } from '../lib/types';
import { colors, Muted, Row, styles } from './ui';
import { t } from '../lib/i18n';
import { fs } from '../lib/theme';

export interface SplitDraft {
  mode: SplitMode;
  /** equal: participantes; percent/exact: texto escrito por miembro. */
  on: Record<string, boolean>;
  values: Record<string, string>;
}

export function draftFromSplit(split: Split | null | undefined, group: GroupInfo): SplitDraft {
  const on: Record<string, boolean> = {};
  const values: Record<string, string> = {};
  if (!split) {
    for (const m of group.members) on[m.user_id] = true;
    return { mode: 'equal', on, values };
  }
  for (const s of split.shares) {
    on[s.user_id] = s.value > 0;
    if (split.mode !== 'equal') values[s.user_id] = amountInput(s.value);
  }
  return { mode: split.mode, on, values };
}

export function splitFromDraft(d: SplitDraft, group: GroupInfo): Split {
  const ids = new Set([...group.members.map((m) => m.user_id), ...Object.keys(d.on), ...Object.keys(d.values)]);
  if (d.mode === 'equal')
    return { mode: 'equal', shares: [...ids].filter((id) => d.on[id]).map((user_id) => ({ user_id, value: 1 })) };
  return {
    mode: d.mode,
    shares: [...ids]
      .map((user_id) => ({ user_id, value: parseAmount(d.values[user_id] ?? '', { grouping: d.mode !== 'percent' }) ?? 0 }))
      .filter((s) => s.value > 0),
  };
}

const MODES: { key: SplitMode; label: string }[] = [
  { key: 'equal', label: t('A partes iguales') },
  { key: 'percent', label: t('Por porcentaje') },
  { key: 'exact', label: t('Importes exactos') },
];

/** Quién pagó y cómo se reparte un gasto compartido. */
export function SplitEditor({
  group,
  me,
  paidBy,
  onPaidBy,
  draft,
  onDraft,
  amount,
  currency,
}: {
  group: GroupInfo;
  me: string | null;
  paidBy: string | null;
  onPaidBy: (id: string) => void;
  draft: SplitDraft;
  onDraft: (d: SplitDraft) => void;
  amount: number | null;
  currency: string;
}) {
  const split = splitFromDraft(draft, group);
  const sum = split.shares.reduce((s, x) => s + x.value, 0);
  // si los porcentajes no suman 100 se muestra lo que dice cada uno (no reescalado a 100 %), para que se note
  const preview = !amount
    ? new Map<string, number>()
    : split.mode === 'percent' && Math.abs(sum - 100) > 0.01
      ? new Map(split.shares.map((s) => [s.user_id, round2((Math.abs(amount) * s.value) / 100)]))
      : shareAmounts(Math.abs(amount), split);
  const name = (id: string) => (id === me ? t('Tú') : (group.members.find((m) => m.user_id === id)?.display_name ?? 'Alguien'));
  // miembros actuales y, si el gasto es antiguo, quien ya no está en el grupo
  const ids = [...new Set([...group.members.map((m) => m.user_id), ...Object.keys(draft.on)])];

  return (
    <View>
      <SelectField
        label={t('Pagó')}
        value={paidBy}
        options={ids.map((id) => ({ value: id, label: name(id), icon: 'user' as const }))}
        onChange={(id) => id && onPaidBy(id)}
      />
      <SelectField
        label={t('Reparto')}
        value={draft.mode}
        options={MODES.map((m) => ({ value: m.key, label: m.label }))}
        onChange={(key) => {
          if (!key || key === draft.mode) return;
          // al cambiar de modo se propone el reparto actual en el nuevo formato
          const values: Record<string, string> = {};
          const active = ids.filter((id) => (draft.mode === 'equal' ? draft.on[id] : (parseAmount(draft.values[id] ?? '', { grouping: draft.mode !== 'percent' }) ?? 0) > 0));
          const base = active.length ? active : ids;
          if (key === 'percent') {
            const pct = shareAmounts(100, { mode: 'equal', shares: base.map((user_id) => ({ user_id, value: 1 })) });
            for (const [id, v] of pct) values[id] = amountInput(v);
          } else if (key === 'exact' && amount) {
            const ex = shareAmounts(Math.abs(amount), { mode: 'equal', shares: base.map((user_id) => ({ user_id, value: 1 })) });
            for (const [id, v] of ex) values[id] = amountInput(Number(v.toFixed(2)));
          }
          const on: Record<string, boolean> = {};
          for (const id of base) on[id] = true;
          onDraft({ mode: key, on, values });
        }}
      />
      {ids.map((id) => (
        <Row key={id} style={{ paddingVertical: 4 }}>
          {draft.mode === 'equal' ? (
            <Switch value={!!draft.on[id]} onValueChange={(v) => onDraft({ ...draft, on: { ...draft.on, [id]: v } })} />
          ) : (
            <TextInput
              value={draft.values[id] ?? ''}
              onChangeText={(t) => onDraft({ ...draft, values: { ...draft.values, [id]: t } })}
              placeholder="0"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              inputMode="decimal"
              style={[styles.input, { width: 90, paddingVertical: 6, fontSize: fs.md, textAlign: 'right' }]}
            />
          )}
          {draft.mode === 'percent' ? <Text style={{ color: colors.muted }}>%</Text> : null}
          <Text style={{ flex: 1, color: colors.text }}>{name(id)}</Text>
          <Text style={{ color: colors.muted }}>{preview.has(id) ? formatMoney(preview.get(id)!, currency) : ''}</Text>
        </Row>
      ))}
      {draft.mode === 'percent' ? (
        <Muted style={{ marginTop: 4 }}>{t('Suma: {a} de {b}', { a: `${Math.round(sum * 100) / 100} %`, b: '100 %' })}</Muted>
      ) : draft.mode === 'exact' && amount ? (
        <Muted style={{ marginTop: 4 }}>{t('Suma: {a} de {b}', { a: formatMoney(sum, currency), b: formatMoney(Math.abs(amount), currency) })}
        </Muted>
      ) : null}
    </View>
  );
}
