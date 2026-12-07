import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DeliveryStatus, PaymentStatus } from '../types';
import { DELIVERY_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../utils';
import { fonts, radius, rtlRow, useTheme } from '../theme';

export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }) {
  const { colors } = useTheme();
  const isDelivered = status === 'delivered';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: isDelivered ? colors.successSoft : colors.warningSoft,
        },
      ]}
    >
      <Ionicons
        name={isDelivered ? 'checkmark-circle' : 'time-outline'}
        size={13}
        color={isDelivered ? colors.success : colors.warning}
      />
      <Text
        style={[
          styles.text,
          { color: isDelivered ? colors.success : colors.warning },
        ]}
      >
        {DELIVERY_STATUS_LABELS[status]}
      </Text>
    </View>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { colors } = useTheme();

  let bg = colors.dangerSoft;
  let fg = colors.danger;
  let icon: keyof typeof Ionicons.glyphMap = 'alert-circle-outline';

  if (status === 'paid') {
    bg = colors.successSoft;
    fg = colors.success;
    icon = 'checkmark-done-circle-outline';
  } else if (status === 'partially_paid') {
    bg = colors.warningSoft;
    fg = colors.warning;
    icon = 'pie-chart-outline';
  } else if (status === 'overpaid') {
    bg = colors.infoSoft;
    fg = colors.info;
    icon = 'wallet-outline';
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={13} color={fg} />
      <Text style={[styles.text, { color: fg }]}>{PAYMENT_STATUS_LABELS[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: rtlRow,
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    gap: 4,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
});
