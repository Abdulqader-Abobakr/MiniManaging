import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { fonts, spacing, useTheme } from '../theme';

interface PinKeypadProps {
  value: string;
  maxLength?: number;
  onChange: (next: string) => void;
  disabled?: boolean;
  showBiometric?: boolean;
  onBiometricPress?: () => void;
  error?: string | null;
}

const KEY_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'back'],
];

export function PinKeypad({
  value,
  maxLength = 6,
  onChange,
  disabled = false,
  showBiometric = false,
  onBiometricPress,
  error,
}: PinKeypadProps) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const keySize = height < 680 ? 58 : 68;

  const handleDigit = (digit: string) => {
    if (disabled || value.length >= maxLength) return;
    Haptics.selectionAsync().catch(() => undefined);
    onChange(value + digit);
  };

  const handleBackspace = () => {
    if (disabled || value.length === 0) return;
    Haptics.selectionAsync().catch(() => undefined);
    onChange(value.slice(0, -1));
  };

  return (
    <View style={styles.container}>
      <View style={styles.dotsRow}>
        {Array.from({ length: maxLength }).map((_, index) => {
          const filled = index < value.length;
          return (
            <View
              key={index}
              style={[
                styles.dot,
                {
                  borderColor: error
                    ? colors.danger
                    : filled
                    ? colors.primary
                    : colors.borderStrong,
                  backgroundColor: filled ? colors.primary : 'transparent',
                },
              ]}
            />
          );
        })}
      </View>

      {error ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
      ) : (
        <View style={styles.errorPlaceholder} />
      )}

      <View style={styles.pad}>
        {KEY_ROWS.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.padRow}>
            {row.map((key) => {
              if (key === 'bio') {
                if (!showBiometric || !onBiometricPress) {
                  return <View key={key} style={{ width: keySize, height: keySize }} />;
                }
                return (
                  <Pressable
                    key={key}
                    onPress={onBiometricPress}
                    disabled={disabled}
                    accessibilityLabel="المصادقة الحيوية"
                    style={({ pressed }) => [
                      styles.keyBtn,
                      {
                        width: keySize,
                        height: keySize,
                        borderRadius: keySize / 2,
                        backgroundColor: pressed ? colors.primarySoft : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Ionicons name="finger-print" size={28} color={colors.primary} />
                  </Pressable>
                );
              }

              if (key === 'back') {
                return (
                  <Pressable
                    key={key}
                    onPress={handleBackspace}
                    disabled={disabled || value.length === 0}
                    accessibilityLabel="مسح رقم"
                    style={({ pressed }) => [
                      styles.keyBtn,
                      {
                        width: keySize,
                        height: keySize,
                        borderRadius: keySize / 2,
                        backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
                        opacity: value.length === 0 ? 0.35 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="backspace-outline" size={26} color={colors.text} />
                  </Pressable>
                );
              }

              return (
                <Pressable
                  key={key}
                  onPress={() => handleDigit(key)}
                  disabled={disabled}
                  style={({ pressed }) => [
                    styles.keyBtn,
                    {
                      width: keySize,
                      height: keySize,
                      borderRadius: keySize / 2,
                      backgroundColor: pressed ? colors.primarySoft : colors.surface,
                      borderColor: colors.border,
                      borderWidth: 1,
                      opacity: disabled ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.keyText, { color: colors.text }]}>{key}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    width: '100%',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: spacing.md,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  errorText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    textAlign: 'center',
    minHeight: 24,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  errorPlaceholder: {
    height: 24,
    marginBottom: spacing.md,
  },
  pad: {
    gap: 14,
  },
  padRow: {
    flexDirection: 'row',
    gap: 22,
    justifyContent: 'center',
  },
  keyBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontFamily: fonts.bold,
    fontSize: 24,
  },
});
