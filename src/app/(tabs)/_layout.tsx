import { Tabs } from 'expo-router/js-tabs';
import { colors } from '../../components/ui';
import { t } from '../../lib/i18n';
import { INTER } from '../../lib/theme';

export default function TabsLayout() {
  return (
    <Tabs
      // el menú lo pinta NavShell (components/AppNav), visible también en las pantallas anidadas
      tabBar={() => null}
      screenOptions={{ tabBarActiveTintColor: colors.primary, headerTitleStyle: { fontFamily: INTER['700'], fontWeight: 'normal' } }}
    >
      <Tabs.Screen name="index" options={{ title: t('Gastos') }} />
      <Tabs.Screen name="events" options={{ title: t('Eventos') }} />
      <Tabs.Screen name="groups" options={{ title: t('Grupos') }} />
      <Tabs.Screen name="balances" options={{ title: t('Balances') }} />
      <Tabs.Screen name="settings" options={{ title: t('Ajustes') }} />
    </Tabs>
  );
}
