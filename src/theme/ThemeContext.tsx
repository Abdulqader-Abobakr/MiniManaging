import React, { createContext, useContext, useMemo } from 'react';
import { DarkTheme, DefaultTheme, Theme as NavigationTheme } from '@react-navigation/native';
import { ThemeMode } from '../types';
import { AppColors, darkColors, lightColors } from './colors';
import { fonts } from './typography';

interface ThemeContextValue {
  colors: AppColors;
  isDark: boolean;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  navigationTheme: NavigationTheme;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

interface ThemeProviderProps {
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => Promise<void>;
  children: React.ReactNode;
}

export function ThemeProvider({
  themeMode,
  onChangeThemeMode,
  children,
}: ThemeProviderProps) {
  const isDark = themeMode === 'dark';

  const colors = isDark ? darkColors : lightColors;

  const navigationTheme = useMemo<NavigationTheme>(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.danger,
      },
      fonts: {
        regular: { fontFamily: fonts.regular, fontWeight: '400' },
        medium: { fontFamily: fonts.medium, fontWeight: '500' },
        bold: { fontFamily: fonts.bold, fontWeight: '700' },
        heavy: { fontFamily: fonts.bold, fontWeight: '700' },
      },
    };
  }, [colors, isDark]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      colors,
      isDark,
      themeMode,
      setThemeMode: onChangeThemeMode,
      navigationTheme,
    }),
    [colors, isDark, themeMode, onChangeThemeMode, navigationTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
