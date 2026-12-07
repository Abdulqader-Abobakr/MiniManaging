import { I18nManager, Platform } from 'react-native';

export const fonts = {
  regular: 'Cairo_400Regular',
  medium: 'Cairo_500Medium',
  semibold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

/**
 * Ensures horizontal layouts flow naturally right-to-left both when native RTL
 * is active (Android after forceRTL) and on the very first boot before restart.
 */
export const rtlRow: 'row' | 'row-reverse' = I18nManager.isRTL ? 'row' : 'row-reverse';
export const rtlRowReverse: 'row' | 'row-reverse' = I18nManager.isRTL ? 'row-reverse' : 'row';

/**
 * Cross-axis physical right (start in RTL) and physical left (end in RTL).
 */
export const rtlAlignStart: 'flex-start' | 'flex-end' = I18nManager.isRTL
  ? 'flex-start'
  : 'flex-end';
export const rtlAlignEnd: 'flex-start' | 'flex-end' = I18nManager.isRTL
  ? 'flex-end'
  : 'flex-start';

/**
 * React Native Android's TextAttributeProps mirrors 'left'/'right' when I18nManager.isRTL is true:
 *   isRTL === true  -> 'left' = Gravity.RIGHT (physical right), 'right' = Gravity.LEFT (physical left)
 *   isRTL === false -> 'right' = Gravity.RIGHT (physical right), 'left' = Gravity.LEFT (physical left)
 * Use `rtlText` for <Text> components so Arabic text always aligns to the physical RIGHT.
 */
export const rtlTextAlign: 'left' | 'right' =
  Platform.OS === 'android' && I18nManager.isRTL ? 'left' : 'right';
export const rtlTextAlignEnd: 'left' | 'right' =
  Platform.OS === 'android' && I18nManager.isRTL ? 'right' : 'left';

export const rtlText = {
  textAlign: rtlTextAlign,
  writingDirection: 'rtl' as const,
};

/**
 * Unlike <Text>, React Native Android's ReactTextInputManager maps 'right' directly to Gravity.RIGHT
 * regardless of I18nManager.isRTL. Use `rtlInputText` for <TextInput> components.
 */
export const rtlInputText = {
  textAlign: 'right' as const,
  writingDirection: 'rtl' as const,
};
