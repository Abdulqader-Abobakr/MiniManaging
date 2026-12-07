import { useEffect } from 'react';
import {
  ActivityIndicator,
  I18nManager,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  useFonts,
} from '@expo-google-fonts/cairo';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandLogo } from './src/components';
import { AppProvider, useApp } from './src/hooks';
import { RootNavigator } from './src/navigation';
import { LockScreen, PinSetupScreen } from './src/screens';
import { fonts, ThemeProvider, useTheme } from './src/theme';

// Enforce full Arabic RTL support
if (!I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function AppContent() {
  const {
    ready,
    initError,
    lockState,
    isPrivacyShieldVisible,
  } = useApp();
  const { colors, isDark, navigationTheme } = useTheme();

  if (initError) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Ionicons name="alert-circle-outline" size={44} color={colors.danger} />
        <Text style={[styles.errorTitle, { color: colors.text }]}>
          تعذر تشغيل قاعدة البيانات
        </Text>
        <Text style={[styles.errorBody, { color: colors.textMuted }]}>
          {initError}
        </Text>
      </View>
    );
  }

  if (!ready || lockState === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          جاري تجهيز بيانات المتجر...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {lockState === 'needs_setup' ? (
        <PinSetupScreen mode="setup" />
      ) : lockState === 'locked' ? (
        <LockScreen />
      ) : (
        <NavigationContainer theme={navigationTheme}>
          <RootNavigator />
        </NavigationContainer>
      )}

      {isPrivacyShieldVisible ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.privacyShield,
            { backgroundColor: colors.background },
          ]}
        >
          <BrandLogo variant="full" size={124} />
          <Text style={[styles.shieldText, { color: colors.text }]}>
            إدارة شموخ
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function ThemedApp() {
  const { settings, setThemeMode, ready } = useApp();
  const [fontsLoaded, fontError] = useFonts({
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
  });

  useEffect(() => {
    if (ready && (fontsLoaded || fontError)) {
      SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [ready, fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <ThemeProvider themeMode={settings.themeMode} onChangeThemeMode={setThemeMode}>
      <AppContent />
    </ThemeProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <ThemedApp />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    marginTop: 12,
  },
  errorTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    marginTop: 12,
    textAlign: 'center',
  },
  errorBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
  },
  privacyShield: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    zIndex: 999,
  },
  shieldText: {
    fontFamily: fonts.bold,
    fontSize: 20,
  },
});
