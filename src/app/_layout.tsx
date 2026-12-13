import '../lib/polyfills';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '../components/ui';
import { LoginScreen, RecoveryCodeScreen, ResetPasswordScreen, UnlockScreen } from '../components/AuthScreens';
import { SessionProvider, useSession } from '../lib/session';

function Gate() {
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
    <Stack screenOptions={{ headerTintColor: colors.primary, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="expense/[id]" options={{ title: 'Gasto', presentation: 'modal' }} />
      <Stack.Screen name="event/[id]" options={{ title: 'Evento' }} />
      <Stack.Screen name="categories" options={{ title: 'Categorías' }} />
      <Stack.Screen name="breakdown" options={{ title: 'Desglose' }} />
      <Stack.Screen name="group/[id]" options={{ title: 'Grupo' }} />
      <Stack.Screen name="join" options={{ title: 'Unirme a un grupo' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Gate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
