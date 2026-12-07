import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { fonts, radius, rtlAlignStart, rtlRow, rtlText, spacing, useTheme } from '../theme';
import { normalizeDigits } from '../utils';

interface DateFieldProps {
  label: string;
  value: string;
  onChange: (nextDate: string) => void;
  required?: boolean;
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
}

function splitDate(value: string): { year: string; month: string; day: string } {
  const clean = normalizeDigits(value).trim();
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(clean);
  if (!match) {
    return { year: '', month: '', day: '' };
  }
  return {
    year: match[1],
    month: match[2].padStart(2, '0'),
    day: match[3].padStart(2, '0'),
  };
}

function composeDate(year: string, month: string, day: string): string {
  if (!year || !month || !day) {
    return `${year}-${month}-${day}`;
  }
  const y = year.trim();
  const m = month.trim().padStart(2, '0');
  const d = day.trim().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Compact three-box numeric Arabic RTL date field (اليوم / الشهر / السنة).
 * Auto-advances Day -> Month -> Year without requiring '-'.
 */
export function DateField({
  label,
  value,
  onChange,
  required = false,
  error,
  containerStyle,
}: DateFieldProps) {
  const { colors } = useTheme();
  const initial = splitDate(value);

  const [day, setDay] = useState(initial.day);
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);

  const dayRef = useRef<ComponentRef<typeof TextInput>>(null);
  const monthRef = useRef<ComponentRef<typeof TextInput>>(null);
  const yearRef = useRef<ComponentRef<typeof TextInput>>(null);
  const lastEmittedRef = useRef(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      const parts = splitDate(value);
      setDay(parts.day);
      setMonth(parts.month);
      setYear(parts.year);
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emit = (nextYear: string, nextMonth: string, nextDay: string) => {
    const composed = composeDate(nextYear, nextMonth, nextDay);
    lastEmittedRef.current = composed;
    onChange(composed);
  };

  const handleDayChange = (raw: string) => {
    const digits = normalizeDigits(raw).replace(/\D/g, '').slice(0, 2);
    setDay(digits);
    emit(year, month, digits);
    if (digits.length === 2) {
      monthRef.current?.focus();
    }
  };

  const handleMonthChange = (raw: string) => {
    const digits = normalizeDigits(raw).replace(/\D/g, '').slice(0, 2);
    setMonth(digits);
    emit(year, digits, day);
    if (digits.length === 2) {
      yearRef.current?.focus();
    }
  };

  const handleYearChange = (raw: string) => {
    const digits = normalizeDigits(raw).replace(/\D/g, '').slice(0, 4);
    setYear(digits);
    emit(digits, month, day);
  };

  const borderColor = error ? colors.danger : colors.border;

  return (
    <View style={[styles.container, containerStyle]}>
      <Text style={[styles.label, { color: colors.text }]}>
        {label}
        {required ? <Text style={{ color: colors.danger }}> *</Text> : null}
      </Text>

      <View style={styles.boxesRow}>
        <View style={styles.smallCol}>
          <Text style={[styles.subLbl, { color: colors.textMuted }]}>اليوم</Text>
          <TextInput
            ref={dayRef}
            value={day}
            onChangeText={handleDayChange}
            keyboardType="number-pad"
            maxLength={2}
            selectTextOnFocus
            placeholder="07"
            placeholderTextColor={colors.textMuted}
            returnKeyType="next"
            onSubmitEditing={() => monthRef.current?.focus()}
            style={[
              styles.boxInput,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor,
                color: colors.text,
              },
            ]}
          />
        </View>

        <Text style={[styles.separator, { color: colors.textMuted }]}>/</Text>

        <View style={styles.smallCol}>
          <Text style={[styles.subLbl, { color: colors.textMuted }]}>الشهر</Text>
          <TextInput
            ref={monthRef}
            value={month}
            onChangeText={handleMonthChange}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === 'Backspace' && month.length === 0) {
                dayRef.current?.focus();
              }
            }}
            keyboardType="number-pad"
            maxLength={2}
            selectTextOnFocus
            placeholder="12"
            placeholderTextColor={colors.textMuted}
            returnKeyType="next"
            onSubmitEditing={() => yearRef.current?.focus()}
            style={[
              styles.boxInput,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor,
                color: colors.text,
              },
            ]}
          />
        </View>

        <Text style={[styles.separator, { color: colors.textMuted }]}>/</Text>

        <View style={styles.yearCol}>
          <Text style={[styles.subLbl, { color: colors.textMuted }]}>السنة</Text>
          <TextInput
            ref={yearRef}
            value={year}
            onChangeText={handleYearChange}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === 'Backspace' && year.length === 0) {
                monthRef.current?.focus();
              }
            }}
            keyboardType="number-pad"
            maxLength={4}
            selectTextOnFocus
            placeholder="2026"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            style={[
              styles.boxInput,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor,
                color: colors.text,
              },
            ]}
          />
        </View>
      </View>

      {error ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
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
  boxesRow: {
    flexDirection: rtlRow,
    alignItems: 'flex-end',
    alignSelf: rtlAlignStart,
    gap: 6,
  },
  smallCol: {
    width: 56,
  },
  yearCol: {
    width: 82,
  },
  subLbl: {
    fontFamily: fonts.medium,
    fontSize: 10,
    textAlign: 'center',
    marginBottom: 3,
  },
  boxInput: {
    borderRadius: radius.sm,
    borderWidth: 1,
    height: 38,
    paddingHorizontal: 6,
    paddingVertical: 4,
    fontFamily: fonts.bold,
    fontSize: 14,
    textAlign: 'center',
  },
  separator: {
    fontFamily: fonts.bold,
    fontSize: 15,
    paddingBottom: 8,
  },
  errorText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 4,
    ...rtlText,
  },
});
