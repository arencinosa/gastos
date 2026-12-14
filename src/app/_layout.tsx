import '../lib/polyfills';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OcrHost } from '../components/OcrHost';
import { colors } from '../components/ui';
import { HintHost } from '../components/Hint';
import { AlertHost } from '../components/Budget';
import { LoginScreen, RecoveryCodeScreen, ResetPasswordScreen, UnlockScreen } from '../components/AuthScreens';
import { getLocales } from 'expo-localization';
import { useBudgetWatch } from '../lib/budgetWatch';
import { store, useStoreVersion } from '../lib/db';
import { applyLanguage, setDeviceLanguage, t } from '../lib/i18n';
import { useGroupAlertOpen } from '../lib/groupWatch';
import { SessionProvider, useSession } from '../lib/session';
import { backFallback, NavShell } from '../components/AppNav';

setDeviceLanguage(getLocales()[0]?.languageCode);

/** Avisos de límites de gasto (fase 3). */
function BudgetWatch() {
  useBudgetWatch();
  return null;
}

function Gate() {
  useStoreVersion();
  useGroupAlertOpen();
  // el idioma se aplica antes de pintar; al cambiarlo se vuelve a montar la navegación
  const language = applyLanguage(store.settings.language);
  const { ready, session, localOnly, keyState, recoveryCode, passwordRecovery } = useSession();
  if (!ready)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator />
      </View>
    );
  if (!localOnly) {
    if (!session) return <LoginScreen />;
    if (passwordRecovery) return <ResetPasswordScreen />;
    if (keyState !== 'ready') return <UnlockScreen />;
    if (recoveryCode) return <RecoveryCodeScreen />;
  }
  return (
    <>
    <BudgetWatch />
    <Stack
      key={language}
      // menú siempre a mano (barra lateral o de abajo) y flecha de volver aunque no haya historial
      layout={({ state, children }) => <NavShell routes={state.routes}>{children}</NavShell>}
      screenOptions={({ route, navigation }) => ({
        headerTintColor: colors.primary,
        contentStyle: { backgroundColor: colors.bg },
        ...backFallback(route, navigation.canGoBack(), colors.primary),
      })}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="expense/[id]" options={{ title: t('Gasto'), presentation: 'modal' }} />
      <Stack.Screen name="event/[id]" options={{ title: t('Evento') }} />
      <Stack.Screen name="categories" options={{ title: t('Categorías') }} />
      <Stack.Screen name="breakdown" options={{ title: t('Desglose') }} />
      <Stack.Screen name="group/[id]" options={{ title: t('Grupo') }} />
      <Stack.Screen name="join" options={{ title: t('Unirme a un grupo') }} />
      <Stack.Screen name="bank/index" options={{ title: t('Bancos y tarjetas') }} />
      <Stack.Screen name="bank/review" options={{ title: t('Revisar importación') }} />
      <Stack.Screen name="bank/rules" options={{ title: t('Reglas de categorización') }} />
    </Stack>
    <OcrHost />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Gate />
        <HintHost />
        <AlertHost />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
