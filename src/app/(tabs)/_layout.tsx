import { Tabs } from 'expo-router/js-tabs';
import { colors } from '../../components/ui';
import { t } from '../../lib/i18n';
import { fs, INTER } from '../../lib/theme';

export default function TabsLayout() {
  return (
    <Tabs
      // el menú lo pinta NavShell (components/AppNav), visible también en las pantallas anidadas
      tabBar={() => null}
      // cabecera del color del fondo, sin línea, con el título más grande: la pantalla se lee como una sola pieza
      // función: se vuelve a leer al cambiar de tema
      screenOptions={() => ({
        tabBarActiveTintColor: colors.primary,
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleAlign: 'left',
        headerTitleStyle: { fontFamily: INTER['700'], fontWeight: 'normal', fontSize: fs.xxl, color: colors.text },
      })}
    >
      <Tabs.Screen name="index" options={{ title: t('Gastos') }} />
      <Tabs.Screen name="events" options={{ title: t('Eventos') }} />
      <Tabs.Screen name="groups" options={{ title: t('Grupos') }} />
      <Tabs.Screen name="balances" options={{ title: t('Balances') }} />
      <Tabs.Screen name="settings" options={{ title: t('Ajustes') }} />
    </Tabs>
  );
}
