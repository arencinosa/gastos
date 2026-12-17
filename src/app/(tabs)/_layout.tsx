import { Tabs } from 'expo-router/js-tabs';
import { Text } from '../../components/Text';
import { colors } from '../../components/ui';
import { t } from '../../lib/i18n';
import { fs, INTER } from '../../lib/theme';

const icon = (glyph: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: fs.xl, opacity: focused ? 1 : 0.5 }}>{glyph}</Text>;
  };

export default function TabsLayout() {
  return (
    <Tabs
      // el menú lo pinta NavShell (components/AppNav), visible también en las pantallas anidadas
      tabBar={() => null}
      screenOptions={{ tabBarActiveTintColor: colors.primary, headerTitleStyle: { fontFamily: INTER['700'], fontWeight: 'normal' } }}
    >
      <Tabs.Screen name="index" options={{ title: t('Gastos'), tabBarIcon: icon('🧾') }} />
      <Tabs.Screen name="events" options={{ title: t('Eventos'), tabBarIcon: icon('🧳') }} />
      <Tabs.Screen name="groups" options={{ title: t('Grupos'), tabBarIcon: icon('👥') }} />
      <Tabs.Screen name="balances" options={{ title: t('Balances'), tabBarIcon: icon('📊') }} />
      <Tabs.Screen name="settings" options={{ title: t('Ajustes'), tabBarIcon: icon('⚙️') }} />
    </Tabs>
  );
}
