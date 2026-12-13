import { Tabs } from 'expo-router/js-tabs';
import { Text } from 'react-native';
import { colors } from '../../components/ui';

const icon = (glyph: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{glyph}</Text>;
  };

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerTitleStyle: { fontWeight: '700' } }}>
      <Tabs.Screen name="index" options={{ title: 'Gastos', tabBarIcon: icon('🧾') }} />
      <Tabs.Screen name="events" options={{ title: 'Eventos', tabBarIcon: icon('🧳') }} />
      <Tabs.Screen name="groups" options={{ title: 'Grupos', tabBarIcon: icon('👥') }} />
      <Tabs.Screen name="balances" options={{ title: 'Balances', tabBarIcon: icon('📊') }} />
      <Tabs.Screen name="settings" options={{ title: 'Ajustes', tabBarIcon: icon('⚙️') }} />
    </Tabs>
  );
}
