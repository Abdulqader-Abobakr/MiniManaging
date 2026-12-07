import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { fonts, radius, rtlInputText, rtlText, spacing, useTheme } from '../theme';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string | null;
  required?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
}

export function TextField({
  label,
  error,
  hint,
  required = false,
  containerStyle,
  multiline,
  style,
  ...rest
}: TextFieldProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, containerStyle]}>
      <Text style={[styles.label, { color: colors.text }]}>
        {label}
        {required ? <Text style={{ color: colors.danger }}> *</Text> : null}
      </Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[
          styles.input,
          {
            backgroundColor: colors.surfaceAlt,
            borderColor: error ? colors.danger : colors.border,
            color: colors.text,
            minHeight: multiline ? 96 : 48,
          },
          multiline && styles.multiline,
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text style={[styles.feedback, { color: colors.danger }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.feedback, { color: colors.textMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    marginBottom: 6,
    ...rtlText,
  },
  input: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 14,
    ...rtlInputText,
  },
  multiline: {
    paddingTop: spacing.md,
  },
  feedback: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 4,
    ...rtlText,
  },
});
