import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, ChipRow, colors, Label, Muted, Row, Screen, styles } from '../../components/ui';
import { expensesToCsv } from '../../lib/csv';
import { localDay } from '../../lib/dates';
import { store, useStoreVersion } from '../../lib/db';
import { shareTextFile } from '../../lib/exportFile';
import { COMMON_CURRENCIES } from '../../lib/money';
import { useSession } from '../../lib/session';

export default function SettingsScreen() {
  useStoreVersion();
  const { session, localOnly, syncState, lastSyncAt, syncError, syncNow, signOut, setBaseCurrency } = useSession();
  const [other, setOther] = useState('');
  const base = store.settings.baseCurrency;
  const pending = store.pendingCount();

  const exportAll = () => {
    const lookups = { categories: store.map('categories'), merchants: store.map('merchants'), events: store.map('events') };
    void shareTextFile(`gastos-${localDay(new Date())}.csv`, expensesToCsv(store.all('expenses'), lookups));
  };

  return (
    <Screen>
      <Card>
        <Label>Cuenta</Label>
        {localOnly ? (
          <Muted>
            Modo local: los datos se guardan solo en este dispositivo. Configura Supabase para tener cuenta y sincronizar
            entre el móvil y la web.
          </Muted>
        ) : (
          <>
            <Text style={{ color: colors.text, marginBottom: 4 }}>{session?.user.email}</Text>
            <Muted>
              {syncState === 'syncing'
                ? 'Sincronizando…'
                : syncState === 'offline'
                  ? 'Sin conexión'
                  : syncState === 'error'
                    ? `Error al sincronizar: ${syncError ?? ''}`
                    : lastSyncAt
                      ? `Sincronizado a las ${lastSyncAt.toLocaleTimeString()}`
                      : 'Pendiente de sincronizar'}
              {pending ? ` · ${pending} cambios pendientes` : ''}
            </Muted>
            <Row style={{ marginTop: 12 }}>
              <Button small kind="secondary" title="Sincronizar ahora" onPress={() => void syncNow()} />
              <Button small kind="secondary" title="Cerrar sesión" onPress={() => void signOut()} />
            </Row>
          </>
        )}
      </Card>

      <Card>
        <Label>Moneda principal</Label>
        <Muted style={{ marginBottom: 8 }}>
          Los balances se muestran en esta moneda. Los gastos ya registrados conservan la conversión con la que se
          guardaron.
        </Muted>
        <ChipRow>
          {Array.from(new Set([...COMMON_CURRENCIES, base])).map((c) => (
            <Chip key={c} label={c} selected={base === c} onPress={() => void setBaseCurrency(c)} />
          ))}
          <TextInput
            value={other}
            onChangeText={(t) => {
              const up = t.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
              setOther(up);
              if (up.length === 3) void setBaseCurrency(up);
            }}
            placeholder="Otra"
            placeholderTextColor={colors.muted}
            style={[styles.input, { paddingVertical: 6, width: 70, fontSize: 14 }]}
          />
        </ChipRow>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Label>Ubicación automática</Label>
            <Muted>Rellena país y ciudad al registrar un gasto.</Muted>
          </View>
          <Switch
            value={store.settings.autoLocation}
            onValueChange={(autoLocation) => store.setSettings({ autoLocation })}
          />
        </Row>
      </Card>

      <Card>
        <Label>Datos</Label>
        <Button kind="secondary" title="Editar categorías" onPress={() => router.push('/categories')} />
        <View style={{ height: 8 }} />
        <Button kind="secondary" title="Exportar todos los gastos a CSV" onPress={exportAll} />
        <Muted style={{ marginTop: 8 }}>
          Para exportar solo un viaje, ábrelo en Eventos y pulsa «Exportar CSV».
        </Muted>
      </Card>
    </Screen>
  );
}
