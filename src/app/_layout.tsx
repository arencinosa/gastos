import '../lib/polyfills';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useLayoutEffect } from 'react';
import { ActivityIndicator, Appearance, Platform, useColorScheme, View } from 'react-native';
import { setBackgroundColorAsync } from 'expo-system-ui';
import { DarkTheme, DefaultTheme, ThemeProvider, type Theme } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OcrHost } from '../components/OcrHost';
import { SharedReceiptOpener, ShareReceiver } from '../components/ShareReceiver';
import { KdfHost } from '../components/KdfHost';
import { colors } from '../components/ui';
import { HintHost } from '../components/Hint';
import { AlertHost } from '../components/Budget';
import { LoginScreen, RecoveryCodeScreen, ResetPasswordScreen, UnlockScreen } from '../components/AuthScreens';
import { getLocales } from 'expo-localization';
import { useBudgetWatch } from '../lib/budgetWatch';
import { useMonthlyReport } from '../lib/reportWatch';
import { store, useStoreVersion } from '../lib/db';
import { applyLanguage, setDeviceLanguage, t } from '../lib/i18n';
import { useGroupAlertOpen } from '../lib/groupWatch';
import { applyTheme, currentScheme, INTER, notifyTheme, themed, type ThemePref } from '../lib/theme';
import { SessionProvider, useSession } from '../lib/session';
import { backFallback, NavShell } from '../components/AppNav';
import { AppLockOverlay } from '../components/LockScreen';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_400Regular_Italic } from '@expo-google-fonts/inter/400Regular_Italic';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_600SemiBold_Italic } from '@expo-google-fonts/inter/600SemiBold_Italic';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_700Bold_Italic } from '@expo-google-fonts/inter/700Bold_Italic';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { clearOpenedReceipts } from '../lib/receiptFiles';
import { UpdateGate } from '../components/UpdateGate';

setDeviceLanguage(getLocales()[0]?.languageCode);

/** Avisos de límites de gasto (fase 3) e informe mensual. */
function BudgetWatch() {
  useBudgetWatch();
  useMonthlyReport();
  return null;
}

function Gate({ fontsReady }: { fontsReady: boolean }) {
  useStoreVersion();
  useGroupAlertOpen();
  // el idioma se aplica antes de pintar; al cambiarlo se vuelve a montar la navegación
  const language = applyLanguage(store.settings.language);
  const { ready, session, localOnly, keyState, recoveryCode, passwordRecovery } = useSession();
  if (!ready || !fontsReady)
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
    <ThemeProvider value={navTheme()}>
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
      <Stack.Screen name="templates" options={{ title: t('Plantillas de gastos') }} />
      <Stack.Screen name="breakdown" options={{ title: t('Desglose') }} />
      <Stack.Screen name="projection" options={{ title: t('Proyección') }} />
      <Stack.Screen name="report" options={{ title: t('Informe mensual') }} />
      <Stack.Screen name="reports" options={{ title: t('Informes mensuales') }} />
      <Stack.Screen name="group/[id]" options={{ title: t('Grupo') }} />
      <Stack.Screen name="join" options={{ title: t('Unirme a un grupo') }} />
      <Stack.Screen name="scans" options={{ title: t('Recibos escaneados') }} />
      <Stack.Screen name="bank/index" options={{ title: t('Bancos y tarjetas') }} />
      <Stack.Screen name="bank/review" options={{ title: t('Revisar importación') }} />
      <Stack.Screen name="bank/rules" options={{ title: t('Reglas de categorización') }} />
      <Stack.Screen name="trash" options={{ title: t('Papelera') }} />
      <Stack.Screen name="goals" options={{ title: t('Objetivos de ahorro') }} />
      <Stack.Screen name="recurring" options={{ title: t('Gastos recurrentes') }} />
    </Stack>
    </ThemeProvider>
    <OcrHost />
    <SharedReceiptOpener />
    </>
  );
}

/** Tema de la navegación (cabeceras, fondos de pantalla) a partir de los colores en uso. */
const navTheme = themed((colors): Theme => {
  const base = currentScheme() === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    fonts: {
      regular: { fontFamily: INTER['400'], fontWeight: 'normal' },
      medium: { fontFamily: INTER['500'], fontWeight: 'normal' },
      bold: { fontFamily: INTER['700'], fontWeight: 'normal' },
      heavy: { fontFamily: INTER['800'], fontWeight: 'normal' },
    },
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.bg,
      card: colors.card,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };
});

/** En Android/iOS los diálogos nativos (fecha, alertas) siguen el tema elegido. */
function useNativeAppearance(pref: ThemePref) {
  useLayoutEffect(() => {
    if (Platform.OS === 'web') return;
    try {
      Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
    } catch {
      // versiones sin «unspecified»: se queda como esté
    }
  }, [pref]);
}

/** Tema claro/oscuro: el del sistema salvo que se elija uno en Ajustes. */
function useAppTheme() {
  useStoreVersion();
  const pref = store.settings.theme ?? 'system';
  useNativeAppearance(pref);
  const system = useColorScheme();
  // se aplica antes de pintar, como el idioma; las pantallas se repintan al avisar
  applyTheme(pref, system);
  const scheme = currentScheme();
  useLayoutEffect(() => {
    notifyTheme();
    void setBackgroundColorAsync(colors.bg).catch(() => {});
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      // controles del navegador (fecha, barras de desplazamiento) y fondo al estirar la página
      document.documentElement.style.colorScheme = scheme;
      document.body.style.backgroundColor = colors.bg;
    }
  }, [scheme]);
  return scheme;
}

/**
 * La fuente de la app (Inter) va dentro del paquete: funciona sin conexión.
 * Solo se cargan los pesos y cursivas que se usan.
 */
const FONTS = {
  Inter_400Regular,
  Inter_400Regular_Italic,
  Inter_500Medium,
  Inter_500Medium_Italic: Inter_500Medium,
  Inter_600SemiBold,
  Inter_600SemiBold_Italic,
  Inter_700Bold,
  Inter_700Bold_Italic,
  Inter_800ExtraBold,
  Inter_800ExtraBold_Italic: Inter_800ExtraBold,
};

export default function RootLayout() {
  const scheme = useAppTheme();
  // copias descifradas de recibos en PDF que quedaron de la última vez
  useEffect(() => clearOpenedReceipts(), []);
  const [fontsLoaded, fontsError] = useFonts(FONTS);
  return (
    <SafeAreaProvider>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {/* si hay una actualización publicada, se aplica antes de abrir */}
      <UpdateGate fontsReady={fontsLoaded || !!fontsError}>
      <SessionProvider>
        {/* si la fuente no carga, se sigue con la del sistema */}
        <Gate fontsReady={fontsLoaded || !!fontsError} />
        <ShareReceiver />
        <KdfHost />
        <HintHost />
        <AlertHost />
        <AppLockOverlay />
      </SessionProvider>
      </UpdateGate>
    </SafeAreaProvider>
  );
}
