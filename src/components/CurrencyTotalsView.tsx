import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { CurrencyCode, CurrencyTotal } from '../types';
import { formatMoney } from '../utils';
import { fonts, rtlRow, rtlText, useTheme } from '../theme';

interface CurrencyTotalsViewProps {
  totals: CurrencyTotal[];
  defaultCurrency: CurrencyCode;
  color?: string;
  fontSize?: number;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

/**
 * Displays totals strictly grouped per currency (e.g. YER and SAR separately).
 * Never sums different currencies together.
 */
export function CurrencyTotalsView({
  totals,
  defaultCurrency,
  color,
  fontSize = 15,
  compact = false,
  style,
  textStyle,
}: CurrencyTotalsViewProps) {
  const { colors } = useTheme();
  const resolvedColor = color ?? colors.text;

  if (totals.length === 0) {
    return (
      <View style={style}>
        <Text
          style={[
            styles.amount,
            { color: resolvedColor, fontSize },
            textStyle,
          ]}
        >
          {formatMoney(0, defaultCurrency)}
        </Text>
      </View>
    );
  }

  return (
    <View style={[compact ? styles.compactWrap : styles.stackWrap, style]}>
      {totals.map((item) => (
        <Text
          key={item.currency}
          numberOfLines={1}
          style={[
            styles.amount,
            { color: resolvedColor, fontSize },
            textStyle,
          ]}
        >
          {formatMoney(item.amount, item.currency)}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stackWrap: {
    gap: 2,
  },
  compactWrap: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: 8,
  },
  amount: {
    fontFamily: fonts.bold,
    ...rtlText,
  },
});
