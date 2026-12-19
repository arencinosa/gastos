import { router } from 'expo-router';
import { SelectField } from '../../components/SelectField';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../components/Text';
import { Button, Card, colors, Field, Muted, Row, Screen, SectionTitle } from '../../components/ui';
import { pickStatementFile, setPendingImport } from '../../lib/bankFiles';
import { parseStatement } from '../../lib/bankFormats';
import { institution, INSTITUTIONS } from '../../lib/banks';
import { formatDay } from '../../lib/dates';
import { newId, store, useScreenStoreVersion } from '../../lib/db';
import { t } from '../../lib/i18n';
import { plural } from '../../lib/money';
import type { BankAccount, BankInstitution } from '../../lib/types';
import { fs } from '../../lib/theme';
import { InlineIcon } from '../../components/Icon';
import { AutosaveNote } from '../../components/AutosaveNote';
import { useAutosave, type SaveResult } from '../../lib/autosave';
import { userError } from '../../lib/userError';

const institutionName = (id: BankInstitution) => (id === 'other' ? t('Otro banco') : institution(id).name);

export default function BankAccountsScreen() {
  useScreenStoreVersion();
  const accounts = store.all('bank_accounts').sort((a, b) => a.name.localeCompare(b.name));
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counts = new Map<string, number>();
  for (const e of store.all('expenses')) {
    const id = e.bank_ref?.split(':')[0];
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const importFor = async (a: BankAccount) => {
    setError(null);
    try {
      const file = await pickStatementFile();
      if (!file) return;
      const statement = parseStatement(file.text, { credit: a.kind === 'credit' });
      setPendingImport({ accountId: a.id, fileName: file.name, statement });
      router.push('/bank/review');
    } catch (e) {
      setError(userError(e));
    }
  };

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        {t('Descarga el extracto desde la web de tu banco (formato CSV, OFX o QFX, el de «Quicken» o «Money») e impórtalo aquí. La app concilia cada movimiento con los gastos que ya registraste, para no duplicarlos, y propone la categoría de los nuevos.')}
      </Muted>
      {error ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}

      {accounts.map((a) => (
        <AccountCard key={a.id} a={a} imported={counts.get(a.id) ?? 0} onImport={() => void importFor(a)} />
      ))}

      {adding ? (
        <NewAccount onDone={() => setAdding(false)} />
      ) : (
        <Button kind={accounts.length ? 'secondary' : 'primary'} title={t('Añadir cuenta o tarjeta')} onPress={() => setAdding(true)} />
      )}

      <SectionTitle>{t('Reglas de categorización')}</SectionTitle>
      <Card>
        <Muted style={{ marginBottom: 8 }}>
          {t('Cada vez que corriges la categoría de un movimiento, o lo ignoras, la app crea una regla para los próximos del mismo comercio. Puedes revisarlas y crear las tuyas.')}
        </Muted>
        <Button
          small
          kind="secondary"
          title={t('Ver reglas ({n})', { n: store.all('bank_rules').length })}
          onPress={() => router.push('/bank/rules')}
        />
      </Card>
      <Muted>{t('La conexión directa con el banco (Plaid) llegará más adelante; mientras tanto, los extractos no salen de tu dispositivo.')}</Muted>
    </Screen>
  );
}

function AccountCard({ a, imported, onImport }: { a: BankAccount; imported: number; onImport: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: fs.lg, fontWeight: '600', color: colors.text }}>
            <InlineIcon name={a.kind === 'credit' ? 'card' : 'bank'} size={16} color={colors.text} />{' '}
            {a.name}
            {a.last4 ? ` ··${a.last4}` : ''}
          </Text>
          <Muted>
            {institutionName(a.institution)} · {a.currency} · {a.kind === 'credit' ? t('Tarjeta de crédito') : t('Cuenta bancaria')}
          </Muted>
          <Muted>
            {a.last_txn_date
              ? t('{n} · último movimiento: {day}', { n: plural(imported, 'gasto importado', 'gastos importados'), day: formatDay(a.last_txn_date) })
              : t('Aún sin importar')}
          </Muted>
        </View>
      </Row>
      <Row style={{ marginTop: 10 }}>
        <Button small title={t('Importar extracto')} onPress={onImport} />
        {confirm ? (
          <>
            <Button small kind="danger" title={t('Quitar')} onPress={() => store.remove('bank_accounts', a.id)} />
            <Button small kind="secondary" title={t('Cancelar')} onPress={() => setConfirm(false)} />
          </>
        ) : (
          <Button small kind="secondary" title={t('Quitar')} onPress={() => setConfirm(true)} />
        )}
      </Row>
      {confirm ? <Muted style={{ marginTop: 6 }}>{t('Los gastos ya importados se conservan.')}</Muted> : null}
    </Card>
  );
}

function NewAccount({ onDone }: { onDone: () => void }) {
  const [inst, setInst] = useState<BankInstitution>('rbc');
  const info = institution(inst);
  const [kind, setKind] = useState<BankAccount['kind']>(info.kind);
  const [currency, setCurrency] = useState(info.currency);
  const [name, setName] = useState('');
  const [last4, setLast4] = useState('');

  const pick = (id: BankInstitution) => {
    const i = institution(id);
    setInst(id);
    setKind(i.kind);
    setCurrency(i.currency);
  };

  // la cuenta se crea con el primer cambio (o al tocar Listo); desde ahí cada cambio la actualiza
  const createdId = useRef<string | null>(null);
  const save = (): SaveResult => {
    const fields = {
      name: name.trim() || `${institutionName(inst)} ${kind === 'credit' ? t('Tarjeta') : t('Cuenta')}`.trim(),
      institution: inst,
      kind,
      currency,
      last4: last4.replace(/\D/g, '').slice(-4) || null,
    };
    const id = createdId.current;
    if (id) {
      if (!store.get('bank_accounts', id) || store.get('bank_accounts', id)?.deleted_at) return null;
      store.update('bank_accounts', id, fields);
    } else
      createdId.current = store.insert('bank_accounts', {
        id: newId(),
        ...fields,
        ignored_refs: [],
        last_import_at: null,
        last_txn_date: null,
      }).id;
    return true;
  };
  const autosave = useAutosave(JSON.stringify([inst, kind, currency, name, last4]), save);

  return (
    <Card>
      <SelectField
        label={t('Banco o emisor')}
        value={inst}
        options={INSTITUTIONS.map((i) => ({ value: i.id, label: institutionName(i.id), icon: 'bank' as const }))}
        onChange={(v) => v && pick(v)}
      />
      <SelectField
        label={t('Tipo')}
        value={kind}
        options={[
          { value: 'bank' as const, label: t('Cuenta bancaria'), icon: 'bank' as const },
          { value: 'credit' as const, label: t('Tarjeta de crédito'), icon: 'card' as const },
        ]}
        onChange={(v) => v && setKind(v)}
      />
      <SelectField
        label={t('Moneda')}
        value={currency}
        options={['CAD', 'USD'].map((c) => ({ value: c, label: c }))}
        onChange={(v) => v && setCurrency(v)}
      />
      <Field label={t('Nombre')} value={name} onChangeText={setName} placeholder={t('Ej.: Visa Avion, Cuenta conjunta')} />
      <Field label={t('Últimos 4 dígitos (opcional)')} value={last4} onChangeText={setLast4} keyboardType="number-pad" maxLength={4} />
      <AutosaveNote status={autosave.status} />
      <Row>
        <Button
          title={t('Listo')}
          onPress={async () => {
            await autosave.flush();
            if (!createdId.current) save();
            onDone();
          }}
        />
        <Button
          kind="secondary"
          icon="undo"
          title={t('Descartar cuenta')}
          onPress={() => {
            // no se crea la cuenta (o se quita si ya se había creado)
            autosave.cancel();
            if (createdId.current) store.remove('bank_accounts', createdId.current);
            onDone();
          }}
        />
      </Row>
    </Card>
  );
}
