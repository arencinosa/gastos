import { goBack } from '../../lib/nav';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { duplicateReasonText } from '../../components/DuplicateReason';
import { Button, Card, Chip, ChipRow, colors, Muted, Row, Screen, SectionTitle, styles } from '../../components/ui';
import { getPendingImport, setPendingImport } from '../../lib/bankFiles';
import { invertSigns } from '../../lib/bankFormats';
import { applyImport, buildProposals, matchCandidates, type ImportSummary, type Proposal, type ProposalAction } from '../../lib/bankImport';
import { formatDay, localDay } from '../../lib/dates';
import { newId, store, useScreenStoreVersion } from '../../lib/db';
import { categoryName, t } from '../../lib/i18n';
import { formatMoney, plural } from '../../lib/money';
import { fs, radius } from '../../lib/theme';
import { InlineIcon } from '../../components/Icon';

const SECTIONS: { action: ProposalAction; title: string; help: string }[] = [
  { action: 'match', title: 'Ya registrados', help: 'Se enlazan con el gasto que ya anotaste; no se crea nada nuevo.' },
  { action: 'new', title: 'Nuevos', help: 'Se crean como gastos con la categoría propuesta.' },
  { action: 'ignore', title: 'Se ignoran', help: 'Pagos de la tarjeta, traspasos entre cuentas y otros movimientos que no son gastos.' },
];

export default function BankReviewScreen() {
  useScreenStoreVersion();
  const pending = getPendingImport();
  const account = store.get('bank_accounts', pending?.accountId);
  const [inverted, setInverted] = useState(false);
  const statement = pending ? (inverted ? invertSigns(pending.statement) : pending.statement) : null;
  const ctx = account ? { store, account, userId: store.settings.userId } : null;
  const initial = useMemo(() => (ctx && statement ? buildProposals(ctx, statement.txns) : []), [inverted, pending, account?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [edits, setEdits] = useState<Record<string, Partial<Proposal>>>({});
  const [result, setResult] = useState<ImportSummary | null>(null);

  if (result) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontSize: fs.lg, fontWeight: '700', color: colors.text, marginBottom: 6 }}>{t('Importación terminada')}</Text>
          <Muted>{t('Gastos nuevos: {n}', { n: result.created })}</Muted>
          <Muted>{t('Conciliados con gastos ya registrados: {n}', { n: result.matched })}</Muted>
          <Muted>{t('Ignorados: {n}', { n: result.ignored })}</Muted>
          {result.duplicates ? <Muted>{t('De ellos, duplicados: {n}', { n: result.duplicates })}</Muted> : null}
          {result.pending ? <Muted>{t('Aún pendientes en el banco (en camino): {n}', { n: result.pending })}</Muted> : null}
          {result.settled ? <Muted>{t('Pendientes que el banco ya confirmó: {n}', { n: result.settled })}</Muted> : null}
          {result.learned ? <Muted>{t('Reglas aprendidas: {n}', { n: result.learned })}</Muted> : null}
          <View style={{ height: 12 }} />
          <Button title={t('Listo')} onPress={() => goBack('/bank')} />
        </Card>
      </Screen>
    );
  }

  if (!pending || !account || !ctx || !statement) {
    return (
      <Screen>
        <Muted>{t('No hay ningún extracto pendiente de revisar.')}</Muted>
      </Screen>
    );
  }

  const proposals = initial.map((p) => ({ ...p, ...edits[p.key] }));
  const todo = proposals.filter((p) => !p.done);
  const done = proposals.length - todo.length;
  const set = (key: string, patch: Partial<Proposal>) => setEdits((e) => ({ ...e, [key]: { ...e[key], ...patch } }));
  const taken = new Set(todo.filter((p) => p.action === 'match' && p.expenseId).map((p) => p.expenseId!));
  const currencyMismatch = statement.currency && statement.currency !== account.currency;
  const byKey = new Map(proposals.map((p) => [p.key, p]));
  const suspicious = todo.filter((p) => p.action === 'new' && p.similar.length).length;

  const confirm = () => {
    const summary = applyImport(ctx, proposals, { newId, baseCurrency: store.settings.baseCurrency });
    setPendingImport(null);
    setResult(summary);
  };

  return (
    <Screen>
      <Card>
        <Text style={{ fontSize: fs.lg, fontWeight: '600', color: colors.text }}>{account.name}</Text>
        <Muted>{pending.fileName}</Muted>
        <Muted style={{ marginTop: 6 }}>
          {plural(proposals.length, 'movimiento', 'movimientos')}
          {done ? ` · ${t('{n} ya importados antes', { n: done })}` : ''}
        </Muted>
        {currencyMismatch ? (
          <Text style={{ color: colors.warn, marginTop: 6 }}>
            {t('El archivo está en {a} y la cuenta en {b}. Comprueba que elegiste la cuenta correcta.', { a: statement.currency, b: account.currency })}
          </Text>
        ) : null}
        {suspicious ? (
          <Text style={{ color: colors.warn, marginTop: 6 }}>
            <InlineIcon name="alert" size={14} color={colors.warn} />{' '}
            {suspicious === 1
              ? t('1 movimiento nuevo podría estar duplicado. Revísalo abajo.')
              : t('{n} movimientos nuevos podrían estar duplicados. Revísalos abajo.', { n: suspicious })}
          </Text>
        ) : null}
        {statement.signGuessed && (account.kind === 'credit' || statement.txns.filter((x) => x.amount > 0).length > statement.txns.length / 2) ? (
          <View style={{ marginTop: 8 }}>
            <Muted>{t('Este banco usa una sola columna de importe. Si las compras aparecen como ingresos, invierte los signos.')}</Muted>
            <View style={{ height: 6 }} />
            <Button
              small
              kind="secondary"
              title={inverted ? t('Volver a los signos del archivo') : t('Invertir signos')}
              onPress={() => {
                setEdits({});
                setInverted(!inverted);
              }}
            />
          </View>
        ) : null}
      </Card>

      {SECTIONS.map((s) => {
        const list = todo.filter((p) => p.action === s.action);
        if (!list.length) return null;
        return (
          <View key={s.action}>
            <SectionTitle right={<Muted>{list.length}</Muted>}>{t(s.title)}</SectionTitle>
            <Muted style={{ marginBottom: 8 }}>{t(s.help)}</Muted>
            {list.map((p) => (
              <TxnCard
                key={p.key}
                p={p}
                currency={account.currency}
                taken={taken}
                byKey={byKey}
                ctx={ctx}
                onChange={(patch) => set(p.key, patch)}
              />
            ))}
          </View>
        );
      })}

      {todo.length ? (
        <Button
          title={t('Importar {n}', { n: plural(todo.length, 'movimiento', 'movimientos') })}
          onPress={confirm}
        />
      ) : (
        <Card>
          <Muted>{t('Todos los movimientos de este archivo ya se importaron antes.')}</Muted>
        </Card>
      )}
    </Screen>
  );
}

function TxnCard({
  p,
  currency,
  taken,
  byKey,
  ctx,
  onChange,
}: {
  p: Proposal;
  currency: string;
  taken: Set<string>;
  byKey: Map<string, Proposal>;
  ctx: Parameters<typeof matchCandidates>[0];
  onChange: (patch: Partial<Proposal>) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const cat = store.get('categories', p.categoryId);
  const expense = store.get('expenses', p.expenseId);
  const categories = store.all('categories').filter((c) => !c.archived).sort((a, b) => a.sort_order - b.sort_order);
  const income = p.txn.amount > 0;

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={2}>
            {p.txn.description}
          </Text>
          <Muted>
            {formatDay(p.txn.date)}
            {p.txn.pending ? (
              <>
                {' · '}
                <InlineIcon name="pending" size={12} />
                {` ${t('Pendiente en el banco')}`}
              </>
            ) : null}
          </Muted>
        </View>
        <Text style={{ fontWeight: '700', color: income ? colors.ok : colors.text, opacity: p.txn.pending ? 0.55 : 1 }}>
          {income ? '+' : ''}
          {formatMoney(p.txn.amount < 0 ? -p.txn.amount : p.txn.amount, currency)}
        </Text>
      </Row>

      {p.action === 'match' && expense ? (
        <View style={{ marginTop: 8 }}>
          <Muted>
            {expense.pending && !p.txn.pending ? `${t('Confirma el pendiente:')} ` : ''}
            {t('Coincide con «{name}» del {day} ({amount})', {
              name: expense.name ?? '',
              day: formatDay(localDay(expense.spent_at)),
              amount: formatMoney(expense.amount, expense.currency),
            })}
          </Muted>
          <Row style={{ marginTop: 6, flexWrap: 'wrap' }}>
            <Button small kind="secondary" title={t('No es este gasto')} onPress={() => onChange({ action: 'new', expenseId: null })} />
          </Row>
        </View>
      ) : null}

      {p.action === 'new' && p.similar.length ? (
        <SimilarWarning p={p} currency={currency} taken={taken} byKey={byKey} onChange={onChange} />
      ) : null}

      {p.action === 'new' ? (
        <View style={{ marginTop: 8 }}>
          <TextInput
            value={p.name}
            onChangeText={(name) => onChange({ name })}
            placeholder={t('Nombre del gasto')}
            placeholderTextColor={colors.muted}
            style={[styles.input, { paddingVertical: 6, fontSize: fs.md }]}
          />
          <Row style={{ marginTop: 6, marginBottom: 8, flexWrap: 'wrap' }}>
            <Chip
              label={cat ? `${cat.icon ?? ''} ${categoryName(cat)}`.trim() : t('Sin categoría')}
              selected={!!cat}
              color={cat?.color}
              onPress={() => setPicking(!picking)}
            />
            {p.categorySource === 'rule' && p.categoryId === p.suggested.categoryId ? <Muted>{t('por una regla')}</Muted> : null}
            {income && cat?.kind !== 'income' ? <Muted>{t('reembolso')}</Muted> : null}
          </Row>
          {picking ? (
            <View style={{ marginTop: 8 }}>
              <ChipRow>
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={categoryName(c)} emoji={c.icon}
                    selected={c.id === p.categoryId}
                    color={c.color}
                    onPress={() => {
                      onChange({ categoryId: c.id });
                      setPicking(false);
                    }}
                  />
                ))}
              </ChipRow>
            </View>
          ) : null}
          <Row style={{ flexWrap: 'wrap' }}>
            <Button small kind="secondary" title={t('Ignorar')} onPress={() => onChange({ action: 'ignore' })} />
            <Button small kind="secondary" title={t('Ya lo registré')} onPress={() => setChoosing(!choosing)} />
          </Row>
          {choosing ? (
            <Candidates p={p} taken={taken} ctx={ctx} onPick={(id) => onChange({ action: 'match', expenseId: id })} />
          ) : null}
        </View>
      ) : null}

      {p.action === 'ignore' ? (
        <View style={{ marginTop: 8 }}>
          {p.asDuplicate ? <Muted style={{ marginBottom: 6 }}>{t('Duplicado: no se importa ni se aprende ninguna regla.')}</Muted> : null}
          <Row>
            <Button small kind="secondary" title={t('Importar como gasto')} onPress={() => onChange({ action: 'new', asDuplicate: false })} />
          </Row>
        </View>
      ) : null}
    </Card>
  );
}

/** Aviso de posible duplicado: con qué se parece y por qué, y qué hacer. */
function SimilarWarning({
  p,
  currency,
  taken,
  byKey,
  onChange,
}: {
  p: Proposal;
  currency: string;
  taken: Set<string>;
  byKey: Map<string, Proposal>;
  onChange: (patch: Partial<Proposal>) => void;
}) {
  return (
    <View style={{ marginTop: 8, padding: 8, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.warn }}>
      <Text style={{ color: colors.warn, fontWeight: '600' }}>
        <InlineIcon name="alert" size={14} color={colors.warn} /> {t('¿Duplicado?')}
      </Text>
      {p.similar.map((s) => {
        const e = s.expenseId ? store.get('expenses', s.expenseId) : undefined;
        const o = s.key ? byKey.get(s.key) : undefined;
        if (!e && !o) return null;
        const label = e
          ? t('Se parece a «{name}» del {day} ({amount})', {
              name: e.name ?? store.get('merchants', e.merchant_id)?.name ?? t('Gasto'),
              day: formatDay(localDay(e.spent_at)),
              amount: formatMoney(e.amount, e.currency),
            })
          : t('Se parece a otro movimiento de este archivo: «{name}» del {day} ({amount})', {
              name: o!.txn.description,
              day: formatDay(o!.txn.date),
              amount: formatMoney(Math.abs(o!.txn.amount), currency),
            });
        // se puede enlazar con un gasto que aún no viene de ningún extracto
        const canLink = e && !e.bank_ref && !taken.has(e.id);
        return (
          <View key={s.expenseId ?? s.key} style={{ marginTop: 6 }}>
            <Muted>{label}</Muted>
            <Muted style={{ fontStyle: 'italic' }}>{duplicateReasonText(s.reason)}</Muted>
            {canLink ? (
              <Row style={{ marginTop: 4 }}>
                <Button small kind="secondary" title={t('Es este gasto')} onPress={() => onChange({ action: 'match', expenseId: e.id })} />
              </Row>
            ) : null}
          </View>
        );
      })}
      <Row style={{ marginTop: 8 }}>
        <Button small kind="secondary" title={t('Es un duplicado: ignorar')} onPress={() => onChange({ action: 'ignore', asDuplicate: true })} />
      </Row>
    </View>
  );
}

function Candidates({
  p,
  taken,
  ctx,
  onPick,
}: {
  p: Proposal;
  taken: Set<string>;
  ctx: Parameters<typeof matchCandidates>[0];
  onPick: (expenseId: string) => void;
}) {
  const list = matchCandidates(ctx, p.txn, taken).slice(0, 5);
  if (!list.length) return <Muted style={{ marginTop: 6 }}>{t('No hay gastos con un importe y una fecha parecidos.')}</Muted>;
  return (
    <View style={{ marginTop: 6, gap: 6 }}>
      {list.map((e) => (
        <Button
          key={e.id}
          small
          kind="secondary"
          title={`${e.name ?? ''} · ${formatDay(localDay(e.spent_at))} · ${formatMoney(e.amount, e.currency)}`}
          onPress={() => onPick(e.id)}
        />
      ))}
    </View>
  );
}
