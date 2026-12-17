import { router, usePathname } from 'expo-router';
import { HeaderBackButton } from 'expo-router/react-navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store, useStoreVersion } from '../lib/db';
import { t } from '../lib/i18n';
import { goBack, parentHref, tabFor, TABS, type TabHref } from '../lib/nav';
import { fs, radius, themed } from '../lib/theme';

/** A partir de este ancho el menú va en una barra lateral; por debajo, abajo. */
export const WIDE_NAV = 768;

/** «navigation» solo existe en la web: en Android/iOS ese rol hace fallar la app. */
const NAV_ROLE = Platform.OS === 'web' ? ({ role: 'navigation' } as const) : {};

type StackRoute = { name: string; params?: object };

/**
 * Marco de la app: el menú principal queda siempre a mano, también en las
 * pantallas anidadas (un evento, un grupo, Ajustes > Categorías…).
 * En pantallas anchas es una barra lateral; en el móvil, una barra abajo.
 * Las dos se pueden ver con nombres o solo con íconos.
 */
export function NavShell({ routes, children }: { routes: StackRoute[]; children: ReactNode }) {
  useStoreVersion();
  const styles = navStyles();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const keyboard = useKeyboardOpen();
  const wide = width >= WIDE_NAV;
  const labels = store.settings.navLabels ?? true;
  const active = tabFor(pathname);
  const hasTabs = routes.some((r) => r.name === '(tabs)');
  const onTabs = routes[routes.length - 1]?.name === '(tabs)';

  const go = (href: TabHref) => {
    if (onTabs) router.navigate(href);
    // desde una pantalla anidada: se vuelve a las pestañas sin dejar la pila llena
    else if (hasTabs) router.dismissTo(href);
    else router.replace(href);
  };
  const toggle = () => store.setSettings({ navLabels: !labels });
  const toggleLabel = labels ? t('Mostrar solo íconos') : t('Mostrar los nombres');

  const items = TABS.map((tab) => {
    const selected = tab.href === active;
    return (
      <Pressable
        key={tab.href}
        onPress={() => go(tab.href)}
        accessibilityRole="link"
        accessibilityState={{ selected }}
        accessibilityLabel={t(tab.label)}
        // con solo íconos, el nombre aparece al pasar el ratón (web)
        {...(Platform.OS === 'web' && !labels ? { title: t(tab.label) } : {})}
        style={({ pressed }) => [
          wide ? styles.sideItem : styles.bottomItem,
          wide && !labels && styles.sideItemCompact,
          selected && styles.itemSelected,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.icon, !selected && styles.iconIdle]}>{tab.icon}</Text>
        {labels ? (
          <Text
            numberOfLines={1}
            style={[wide ? styles.sideLabel : styles.bottomLabel, selected ? styles.labelSelected : styles.labelIdle]}
          >
            {t(tab.label)}
          </Text>
        ) : null}
      </Pressable>
    );
  });

  // misma estructura en los dos modos: al cruzar el ancho no se vuelven a montar las pantallas
  // (row-reverse pone la barra lateral a la izquierda aunque vaya después del contenido)
  return (
    <View style={[styles.flex, { flexDirection: wide ? 'row-reverse' : 'column' }]}>
      {/* en horizontal la muesca o la cámara pueden quedar a un lado: el contenido no se mete debajo */}
      <View style={[styles.flex, { paddingRight: insets.right, paddingLeft: wide ? 0 : insets.left }]}>{children}</View>
      {wide ? (
        <View
          {...NAV_ROLE}
          style={[styles.side, labels ? styles.sideWide : styles.sideNarrow, { paddingTop: insets.top + 8, paddingLeft: insets.left + 8, paddingBottom: insets.bottom }]}
        >
          <Pressable
            onPress={toggle}
            accessibilityRole="button"
            accessibilityLabel={toggleLabel}
            {...(Platform.OS === 'web' ? { title: toggleLabel } : {})}
            style={({ pressed }) => [styles.sideItem, !labels && styles.sideItemCompact, styles.toggle, pressed && styles.pressed]}
          >
            <Text style={styles.toggleGlyph}>{labels ? '«' : '»'}</Text>
            {labels ? <Text style={[styles.sideLabel, styles.labelIdle]}>{t('Solo íconos')}</Text> : null}
          </Pressable>
          {items}
        </View>
      ) : keyboard ? null : (
        <View
          {...NAV_ROLE}
          style={[styles.bottom, { paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}
        >
          {items}
          <Pressable
            onPress={toggle}
            accessibilityRole="button"
            accessibilityLabel={toggleLabel}
            style={({ pressed }) => [styles.bottomToggle, pressed && styles.pressed]}
          >
            <Text style={styles.toggleGlyph}>{labels ? '▾' : '▴'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** En Android la barra de abajo se esconde mientras se escribe, para no quitar sitio. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

/**
 * Flecha de volver para una pantalla anidada que quedó sola en la pila
 * (al recargar la página en la web o al abrir un enlace directo): lleva a la vista padre.
 */
export function backFallback(route: { name: string; params?: object }, canGoBack: boolean, tintColor: string) {
  if (canGoBack || route.name === '(tabs)') return {};
  const href = parentHref(route.name, (route.params ?? {}) as Record<string, string>);
  return {
    headerBackVisible: false,
    headerLeft: () => (
      <HeaderBackButton
        tintColor={tintColor}
        accessibilityLabel={t('Volver')}
        displayMode="minimal"
        onPress={() => goBack(href)}
        style={Platform.OS === 'web' ? undefined : { marginLeft: -8 }}
      />
    ),
  };
}

const navStyles = themed((colors) =>
  StyleSheet.create({
  flex: { flex: 1 },
  side: {
    backgroundColor: colors.card,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
    paddingHorizontal: 8,
    gap: 2,
  },
  sideWide: { width: 200 },
  sideNarrow: { width: 64 },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  sideItemCompact: { justifyContent: 'center', paddingHorizontal: 0 },
  sideLabel: { fontSize: fs.md, flexShrink: 1 },
  toggle: { marginBottom: 6 },
  toggleGlyph: { fontSize: fs.xl, color: colors.muted, width: 22, textAlign: 'center' },
  bottom: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  bottomItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, minHeight: 44 },
  bottomLabel: { fontSize: fs.xs, marginTop: 2 },
  bottomToggle: { width: 28, alignItems: 'center', justifyContent: 'center' },
  itemSelected: { backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.6 },
  icon: { fontSize: fs.xl },
  iconIdle: { opacity: 0.55 },
  labelSelected: { color: colors.primary, fontWeight: '600' },
  labelIdle: { color: colors.muted },
}),
);
