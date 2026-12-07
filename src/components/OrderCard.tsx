import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { OrderWithDetails } from '../types';
import { formatDateArabic, formatDateTimeArabic, formatMoney } from '../utils';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../theme';
import { Card } from './Card';
import { DeliveryStatusBadge, PaymentStatusBadge } from './StatusBadge';

interface OrderCardProps {
  order: OrderWithDetails;
  onPress: () => void;
  showDeliveredAt?: boolean;
  onQuickDeliver?: () => void;
  onQuickPay?: () => void;
}

export const OrderCard = React.memo(function OrderCard({
  order,
  onPress,
  showDeliveredAt = false,
  onQuickDeliver,
  onQuickPay,
}: OrderCardProps) {
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
    >
      <Card style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.customerInfo}>
            <Text style={[styles.customerName, { color: colors.text }]} numberOfLines={1}>
              {order.customerName}
            </Text>
            <Text style={[styles.phone, { color: colors.textMuted }]} numberOfLines={1}>
              {order.customerPhone} • #{order.id}
            </Text>
          </View>
          <Text style={[styles.dateText, { color: colors.textMuted }]}>
            {formatDateArabic(order.orderDate)}
          </Text>
        </View>

        <View style={styles.badgesRow}>
          <DeliveryStatusBadge status={order.deliveryStatus} />
          <PaymentStatusBadge status={order.paymentStatus} />
          {order.quantity !== null ? (
            <View style={[styles.qtyBadge, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.qtyText, { color: colors.textSecondary }]}>
                الكمية: {order.quantity}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={[styles.orderTitle, { color: colors.text }]} numberOfLines={1}>
          {order.orderTitle}
        </Text>

        {order.orderDetails ? (
          <Text
            style={[styles.details, { color: colors.textSecondary }]}
            numberOfLines={2}
          >
            {order.orderDetails}
          </Text>
        ) : null}

        <View style={[styles.financeStrip, { borderTopColor: colors.border }]}>
          <View style={styles.financeCol}>
            <Text style={[styles.finLabel, { color: colors.textMuted }]}>الإجمالي</Text>
            <Text style={[styles.finValue, { color: colors.text }]}>
              {formatMoney(order.totalAmount, order.currency)}
            </Text>
          </View>
          <View style={styles.financeCol}>
            <Text style={[styles.finLabel, { color: colors.textMuted }]}>المدفوع</Text>
            <Text style={[styles.finValue, { color: colors.success }]}>
              {formatMoney(order.totalPaid, order.currency)}
            </Text>
          </View>
          <View style={styles.financeCol}>
            {order.creditAmount > 0 ? (
              <>
                <Text style={[styles.finLabel, { color: colors.info }]}>رصيد دائن</Text>
                <Text style={[styles.finValue, { color: colors.info }]}>
                  {formatMoney(order.creditAmount, order.currency)}
                </Text>
              </>
            ) : (
              <>
                <Text style={[styles.finLabel, { color: colors.textMuted }]}>المتبقي</Text>
                <Text
                  style={[
                    styles.finValue,
                    {
                      color:
                        order.remainingAmount > 0 ? colors.danger : colors.success,
                    },
                  ]}
                >
                  {formatMoney(order.remainingAmount, order.currency)}
                </Text>
              </>
            )}
          </View>
        </View>

        {showDeliveredAt && order.deliveredAt ? (
          <View style={styles.deliveredRow}>
            <Ionicons name="checkmark-done-outline" size={14} color={colors.success} />
            <Text style={[styles.deliveredText, { color: colors.textMuted }]}>
              تاريخ التسليم: {formatDateTimeArabic(order.deliveredAt)}
            </Text>
          </View>
        ) : null}

        {onQuickDeliver || onQuickPay ? (
          <View style={[styles.actionsRow, { borderTopColor: colors.border }]}>
            {onQuickPay ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onQuickPay();
                }}
                style={[styles.quickBtn, { backgroundColor: colors.primarySoft }]}
              >
                <Ionicons name="cash-outline" size={15} color={colors.primary} />
                <Text style={[styles.quickBtnText, { color: colors.primary }]}>
                  تسجيل دفعة
                </Text>
              </Pressable>
            ) : null}
            {onQuickDeliver ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onQuickDeliver();
                }}
                style={[styles.quickBtn, { backgroundColor: colors.successSoft }]}
              >
                <Ionicons name="checkmark-circle-outline" size={15} color={colors.success} />
                <Text style={[styles.quickBtnText, { color: colors.success }]}>
                  تم التسليم
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </Card>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
  },
  topRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  customerInfo: {
    flex: 1,
  },
  customerName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    ...rtlText,
  },
  phone: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  dateText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  badgesRow: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  qtyBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  qtyText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  orderTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    marginBottom: 4,
    ...rtlText,
  },
  details: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: spacing.sm,
    ...rtlText,
  },
  financeStrip: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  financeCol: {
    flex: 1,
    alignItems: 'center',
  },
  finLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
  },
  finValue: {
    fontFamily: fonts.bold,
    fontSize: 13,
    marginTop: 2,
  },
  deliveredRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  deliveredText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    ...rtlText,
  },
  actionsRow: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
  },
  quickBtn: {
    flex: 1,
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  quickBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
});
