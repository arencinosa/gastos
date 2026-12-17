import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../components/Text';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { Fab } from '../../components/Fab';
import { Sheet } from '../../components/Sheet';
import { Button, Card, colors, EmptyState, Field, Label, Muted, Screen, SectionTitle } from '../../components/ui';
import { store, useScreenStoreVersion } from '../../lib/db';
import { acceptInvite, createGroup } from '../../lib/groups';
import { activeKey } from '../../lib/keyring';
import { formatMoney, plural } from '../../lib/money';
import { useSession } from '../../lib/session';
import { groupBalance } from '../../lib/splits';
import { supabase } from '../../lib/supabase';
import { t } from '../../lib/i18n';
import { fs } from '../../lib/theme';
import { InlineIcon } from '../../components/Icon';

export default function GroupsScreen() {
  useScreenStoreVersion();
  const { localOnly, syncNow } = useSession();
  const groups = store.settings.groups ?? [];
  const me = store.settings.userId;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<string | null>(store.settings.baseCurrency);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (localOnly || !supabase)
    return (
      <Screen>
        <Card>
          <Muted>{t('Los grupos necesitan una cuenta: configura Supabase para compartir gastos.')}</Muted>
        </Card>
      </Screen>
    );

  const identity = () => {
    const k = activeKey();
    if (!k) throw new Error('Tu cuenta está bloqueada.');
    return { userId: k.userId, dataKey: k.key };
  };

  const create = async () => {
    if (!name.trim()) return setError(t('Ponle un nombre al grupo.'));
    setBusy('create');
    setError(null);
    try {
      const id = await createGroup(supabase!, identity(), name, currency ?? store.settings.baseCurrency);
      await syncNow();
      setName('');
      setCreating(false);
      router.push(`/group/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const join = async () => {
    setBusy('join');
    setError(null);
    try {
      const id = await acceptInvite(supabase!, identity(), code);
      await syncNow();
      setCode('');
      router.push(`/group/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const expenses = store.all('expenses');

  const closeCreate = () => {
    setCreating(false);
    setError(null);
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {!groups.length ? (
          <EmptyState
            icon="users"
            title={t('Aún no hay grupos')}
            text={t('Pulsa + para crear un grupo y compartir gastos con tu familia o con amigos de viaje: quién pagó, cómo se reparte y quién debe a quién.')}
          />
        ) : (
          <SectionTitle>{t('Tus grupos')}</SectionTitle>
        )}
        {groups.map((g) => {
          const b = groupBalance(expenses, g);
          const mine = (me && b.net.get(me)) || 0;
          return (
            <Pressable key={g.id} onPress={() => router.push(`/group/${g.id}`)}>
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontSize: fs.lg, fontWeight: '700', color: colors.text, flex: 1 }}>
                    <InlineIcon name="users" size={16} color={colors.text} /> {g.name}
                  </Text>
                  <Text style={{ fontWeight: '700', color: mine > 0 ? colors.ok : mine < 0 ? colors.danger : colors.muted }}>
                    {mine > 0
                      ? t('Te deben {x}', { x: formatMoney(mine, g.base_currency) })
                      : mine < 0
                        ? t('Debes {x}', { x: formatMoney(-mine, g.base_currency) })
                        : t('Al día')}
                  </Text>
                </View>
                <Muted>
                  {g.members.map((m) => (m.user_id === me ? 'Tú' : m.display_name)).join(', ')} ·{' '}
                  {plural(b.count, 'gasto', 'gastos')} · {formatMoney(b.total, g.base_currency)}
                </Muted>
              </Card>
            </Pressable>
          );
        })}

        <Card>
          <Label>{t('Unirme a un grupo')}</Label>
          <Field
            value={code}
            onChangeText={setCode}
            placeholder={t('Pega el código o el enlace de invitación')}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <Button
            kind="secondary"
            title={busy === 'join' ? t('Uniéndome…') : t('Unirme')}
            onPress={() => void join()}
            disabled={!!busy || !code.trim()}
          />
        </Card>

        {error && !creating ? <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text> : null}
        <Muted>{t('Todo lo del grupo (nombre, gastos, eventos) se cifra con una clave que solo tienen sus miembros. El servidor no puede leerlo.')}</Muted>
      </Screen>
      {/* el mismo botón + que en Gastos y Eventos; crear un grupo solo pide nombre y moneda, así que va en una hoja */}
      <Fab
        a11y={t('Nuevo grupo')}
        onPress={() => {
          setError(null);
          setCreating(true);
        }}
      />
      <Sheet visible={creating} title={t('Nuevo grupo')} onClose={closeCreate}>
        <Field label={t('Nombre del grupo')} value={name} onChangeText={setName} placeholder={t('Ej. Familia, Viaje a Japón')} autoFocus />
        <Label>{t('Moneda del grupo')}</Label>
        <CurrencyPicker value={currency} onChange={setCurrency} suggested={[store.settings.baseCurrency, 'CAD', 'USD', 'EUR']} />
        <Muted style={{ marginVertical: 8 }}>{t('Las deudas entre miembros se calculan en esta moneda.')}</Muted>
        {error ? <Text style={{ color: colors.danger, marginBottom: 8 }}>{error}</Text> : null}
        <Button title={busy === 'create' ? t('Creando…') : t('Crear grupo')} onPress={() => void create()} disabled={!!busy} />
      </Sheet>
    </View>
  );
}
