import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { radius, useTheme } from '../theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FULL_LOGO = require('../assets/shumoukh-logo.png');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const MARK_LOGO = require('../assets/shumoukh-mark.png');

interface BrandLogoProps {
  variant?: 'full' | 'mark';
  size?: number;
  framed?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Renders the Shumoukh brand emblem or full wordmark.
 * Automatically places the logo inside a warm alabaster (#F9FAF5) surface badge
 * in Dark Mode so the forest-green and copper geometry retains crisp contrast.
 */
export function BrandLogo({
  variant = 'full',
  size = 96,
  framed = true,
  style,
}: BrandLogoProps) {
  const { colors, isDark } = useTheme();
  const source = variant === 'mark' ? MARK_LOGO : FULL_LOGO;
  const padding = variant === 'mark' ? Math.round(size * 0.12) : Math.round(size * 0.08);
  const borderRadius = variant === 'mark' ? radius.md : radius.xl;

  if (!framed && !isDark) {
    return (
      <View style={[styles.wrap, { width: size, height: size }, style]}>
        <Image
          source={source}
          style={{ width: size, height: size }}
          resizeMode="contain"
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.framedWrap,
        {
          width: size,
          height: size,
          padding,
          borderRadius,
          backgroundColor: colors.logoBadgeBg,
          borderColor: isDark ? colors.borderStrong : colors.border,
        },
        style,
      ]}
    >
      <Image
        source={source}
        style={styles.img}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  framedWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  img: {
    width: '100%',
    height: '100%',
  },
});
