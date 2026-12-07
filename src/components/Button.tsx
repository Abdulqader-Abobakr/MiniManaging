import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fonts, radius, rtlRow, spacing, useTheme } from '../theme';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'success'
  | 'danger'
  | 'ghost';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  size = 'md',
  style,
}: ButtonProps) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  let bgColor = colors.primarySolid;
  let textColor = colors.primaryTextOn;
  let borderColor = 'transparent';

  if (variant === 'secondary') {
    bgColor = colors.primarySoft;
    textColor = colors.primary;
  } else if (variant === 'outline') {
    bgColor = 'transparent';
    textColor = colors.text;
    borderColor = colors.borderStrong;
  } else if (variant === 'success') {
    bgColor = colors.successSolid;
    textColor = colors.successTextOn;
  } else if (variant === 'danger') {
    bgColor = colors.dangerSolid;
    textColor = colors.dangerTextOn;
  } else if (variant === 'ghost') {
    bgColor = 'transparent';
    textColor = colors.primary;
  }

  const minHeight = size === 'sm' ? 38 : size === 'lg' ? 52 : 46;
  const paddingHorizontal = size === 'sm' ? spacing.md : spacing.lg;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 14;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bgColor,
          borderColor,
          borderWidth: variant === 'outline' ? 1 : 0,
          minHeight,
          paddingHorizontal,
          opacity: isDisabled ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <>
          {icon ? (
            <Ionicons
              name={icon}
              size={size === 'sm' ? 16 : 19}
              color={textColor}
              style={styles.icon}
            />
          ) : null}
          <Text
            numberOfLines={1}
            style={[
              styles.label,
              {
                color: textColor,
                fontSize,
              },
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    gap: spacing.sm,
  },
  icon: {
    marginTop: 1,
  },
  label: {
    fontFamily: fonts.bold,
    textAlign: 'center',
  },
});
