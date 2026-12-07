import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  Button,
  Card,
  DeliveryStatusBadge,
  EmptyState,
  PaymentModal,
  PaymentStatusBadge,
  ScreenContainer,
  VoidPaymentModal,
} from '../../components';
import {
  addPayment,
  correctPayment,
  deleteOrder,
  deletePayment,
  getOrderById,
  getOrderStatusHistory,
  listPaymentsByOrder,
  markOrderDelivered,
  markOrderUndelivered,
} from '../../database';
import { useApp } from '../../hooks';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../../theme';
import {
  OrderStatusHistory,
  OrderWithDetails,
  Payment,
  RootStackParamList,
} from '../../types';
import {
  DELIVERY_STATUS_LABELS,
  formatDateArabic,
  formatDateTimeArabic,
  formatMoney,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '../../utils';

type DetailRouteProp = RouteProp<RootStackParamList, 'OrderDetail'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

export function OrderDetailScreen() {
  const { db, dataVersion, notifyDataChanged } = useApp();
  const { colors } = useTheme();
  const route = useRoute<DetailRouteProp>();
  const navigation = useNavigation<NavProp>();
  const { orderId, openPaymentModal } = route.params;

  const [order, setOrder] = useState<OrderWithDetails | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [history, setHistory] = useState<OrderStatusHistory[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [paymentModalVisible, setPaymentModalVisible] = useState(
    Boolean(openPaymentModal)
  );
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);

  const loadData = useCallback(async () => {
    if (!db) return;
    const [o, pays, hist] = await Promise.all([
      getOrderById(db, orderId),
      listPaymentsByOrder(db, orderId),
      getOrderStatusHistory(db, orderId),
    ]);
    setOrder(o);
    setPayments(pays);
    setHistory(hist);
  }, [db, orderId]);

  useEffect(() => {
    navigation.setOptions({ title: `تفاصيل الطلب #${orderId}` });
  }, [navigation, orderId]);

  useEffect(() => {
    loadData();
  }, [loadData, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleMarkDelivered = () => {
    if (!db || !order) return;
    const debtNote =
      order.remainingAmount > 0
        ? `\n\nملاحظة: لا يزال على العميل متبقٍ قدره ${formatMoney(
            order.remainingAmount,
            order.currency
          )} وسيبقى الطلب ظاهرًا في قسم الديون.`
        : '';

    Alert.alert(
      'تأكيد تسليم الطلب',
      `هل تم تسليم طلب «${order.orderTitle}» للعميل «${order.customerName}»؟${debtNote}`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'نعم، تم التسليم',
          onPress: async () => {
            try {
              await markOrderDelivered(db, order.id);
              notifyDataChanged();
            } catch (err) {
              Alert.alert(
                'خطأ',
                err instanceof Error ? err.message : 'تعذر تحديث حالة التسليم.'
              );
            }
          },
        },
      ]
    );
  };

  const handleReopenDelivery = () => {
    if (!db || !order) return;
    Alert.alert(
      'تأكيد التراجع عن التسليم',
      'هل تريد إعادة هذا الطلب إلى الطلبات غير المسلمة؟ لن تتأثر حالة الدفع.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تأكيد',
          onPress: async () => {
            try {
              await markOrderUndelivered(db, order.id);
              notifyDataChanged();
            } catch (err) {
              Alert.alert(
                'خطأ',
                err instanceof Error ? err.message : 'تعذر تعديل حالة التسليم.'
              );
            }
          },
        },
      ]
    );
  };

  const handleDeleteOrder = () => {
    if (!db || !order) return;
    Alert.alert(
      'تأكيد حذف الطلب',
      `هل أنت متأكد من حذف الطلب #${order.id} («${order.orderTitle}») نهائيًا مع جميع دفعاته وسجلاته؟ لا يمكن التراجع عن الحذف.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف نهائي',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteOrder(db, order.id);
              notifyDataChanged();
              navigation.goBack();
            } catch (err) {
              Alert.alert(
                'خطأ',
                err instanceof Error ? err.message : 'تعذر حذف الطلب.'
              );
            }
          },
        },
      ]
    );
  };

  if (!order) {
    return (
      <ScreenContainer>
        <EmptyState icon="receipt-outline" title="جاري تحميل تفاصيل الطلب..." />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        <Card style={styles.sectionCard}>
          <View style={styles.topMetaRow}>
            <View style={styles.badgesWrap}>
              <DeliveryStatusBadge status={order.deliveryStatus} />
              <PaymentStatusBadge status={order.paymentStatus} />
            </View>
            <Button
              title="تعديل"
              icon="create-outline"
              variant="secondary"
              size="sm"
              onPress={() => navigation.navigate('OrderForm', { orderId: order.id })}
            />
          </View>

          <Pressable
            onPress={() =>
              navigation.navigate('CustomerDetail', { customerId: order.customerId })
            }
            style={[styles.customerBox, { backgroundColor: colors.surfaceAlt }]}
          >
            <View style={styles.customerTextWrap}>
              <Text style={[styles.customerName, { color: colors.text }]}>
                {order.customerName}
              </Text>
              <Text style={[styles.customerPhone, { color: colors.textMuted }]}>
                {order.customerPhone}
                {order.customerAdditionalPhone
                  ? ` • ${order.customerAdditionalPhone}`
                  : ''}
              </Text>
            </View>
            <Ionicons name="person-circle-outline" size={26} color={colors.primary} />
          </Pressable>

          <View style={styles.datesRow}>
            <Text style={[styles.dateMeta, { color: colors.textMuted }]}>
              تاريخ الطلب: {formatDateArabic(order.orderDate)}
            </Text>
            {order.deliveredAt ? (
              <Text style={[styles.dateMeta, { color: colors.success }]}>
                تاريخ التسليم: {formatDateTimeArabic(order.deliveredAt)}
              </Text>
            ) : null}
          </View>

          {/* Streamlined Order Details: Name, Details, Quantity ONLY */}
          <View style={[styles.orderInfoBlock, { borderTopColor: colors.border }]}>
            <View style={styles.titleQtyRow}>
              <View style={styles.flexOne}>
                <Text style={[styles.subHeader, { color: colors.textMuted }]}>
                  اسم الطلب
                </Text>
                <Text style={[styles.orderTitleText, { color: colors.text }]}>
                  {order.orderTitle}
                </Text>
              </View>
              {order.quantity !== null ? (
                <View style={[styles.qtyBox, { backgroundColor: colors.primarySoft }]}>
                  <Text style={[styles.qtyLabel, { color: colors.primary }]}>الكمية</Text>
                  <Text style={[styles.qtyValue, { color: colors.primary }]}>
                    {order.quantity}
                  </Text>
                </View>
              ) : null}
            </View>

            {order.orderDetails ? (
              <View style={styles.detailsSection}>
                <Text style={[styles.subHeader, { color: colors.textMuted }]}>
                  تفاصيل الطلب
                </Text>
                <Text style={[styles.detailsText, { color: colors.text }]}>
                  {order.orderDetails}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            الملخص المالي (مستقل عن حالة التسليم)
          </Text>

          <View style={styles.financeGrid}>
            <View style={[styles.finTile, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.finLabel, { color: colors.textMuted }]}>الإجمالي</Text>
              <Text style={[styles.finAmount, { color: colors.text }]}>
                {formatMoney(order.totalAmount, order.currency)}
              </Text>
            </View>
            <View style={[styles.finTile, { backgroundColor: colors.successSoft }]}>
              <Text style={[styles.finLabel, { color: colors.success }]}>المدفوع</Text>
              <Text style={[styles.finAmount, { color: colors.success }]}>
                {formatMoney(order.totalPaid, order.currency)}
              </Text>
            </View>
            {order.creditAmount > 0 ? (
              <View style={[styles.finTile, { backgroundColor: colors.infoSoft }]}>
                <Text style={[styles.finLabel, { color: colors.info }]}>رصيد دائن</Text>
                <Text style={[styles.finAmount, { color: colors.info }]}>
                  {formatMoney(order.creditAmount, order.currency)}
                </Text>
              </View>
            ) : (
              <View
                style={[
                  styles.finTile,
                  {
                    backgroundColor:
                      order.remainingAmount > 0
                        ? colors.dangerSoft
                        : colors.successSoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.finLabel,
                    {
                      color:
                        order.remainingAmount > 0 ? colors.danger : colors.success,
                    },
                  ]}
                >
                  المتبقي
                </Text>
                <Text
                  style={[
                    styles.finAmount,
                    {
                      color:
                        order.remainingAmount > 0 ? colors.danger : colors.success,
                    },
                  ]}
                >
                  {formatMoney(order.remainingAmount, order.currency)}
                </Text>
              </View>
            )}
          </View>

          {order.creditAmount > 0 ? (
            <View style={[styles.creditAlert, { backgroundColor: colors.infoSoft }]}>
              <Ionicons name="information-circle-outline" size={18} color={colors.info} />
              <Text style={[styles.creditAlertText, { color: colors.info }]}>
                دفع العميل مبلغًا يزيد عن المستحق بقيمة{' '}
                {formatMoney(order.creditAmount, order.currency)} (رصيد دائن).
              </Text>
            </View>
          ) : null}

          <View style={styles.primaryActions}>
            <Button
              title="تسجيل دفعة / معاملة مالية"
              icon="cash-outline"
              variant="primary"
              onPress={() => setPaymentModalVisible(true)}
            />

            {order.deliveryStatus === 'not_delivered' ? (
              <Button
                title="تم التسليم للعميل"
                icon="checkmark-circle-outline"
                variant="success"
                onPress={handleMarkDelivered}
              />
            ) : (
              <Button
                title="إعادة إلى الطلبات غير المسلمة"
                icon="return-up-back-outline"
                variant="outline"
                size="sm"
                onPress={handleReopenDelivery}
              />
            )}
          </View>
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            سجل الدفعات والمعاملات ({payments.length})
          </Text>

          {payments.length === 0 ? (
            <Text style={[styles.emptySmall, { color: colors.textMuted }]}>
              لم يتم تسجيل أي دفعات على هذا الطلب بعد.
            </Text>
          ) : (
            payments.map((p) => (
              <View
                key={p.id}
                style={[styles.paymentRow, { borderTopColor: colors.border }]}
              >
                <View style={styles.paymentTop}>
                  <View style={styles.paymentInfo}>
                    <Text
                      style={[
                        styles.paymentAmount,
                        {
                          color: p.isVoided
                            ? colors.textMuted
                            : p.amount < 0
                            ? colors.danger
                            : colors.success,
                          textDecorationLine: p.isVoided ? 'line-through' : 'none',
                        },
                      ]}
                    >
                      {formatMoney(p.amount, p.currency, { showSign: true })}
                    </Text>
                    <Text style={[styles.paymentMeta, { color: colors.textSecondary }]}>
                      {TRANSACTION_TYPE_LABELS[p.transactionType]} •{' '}
                      {PAYMENT_METHOD_LABELS[p.paymentMethod]} •{' '}
                      {formatDateArabic(p.paymentDate)}
                    </Text>
                  </View>

                  {!p.isVoided ? (
                    <Pressable
                      onPress={() => setEditingPayment(p)}
                      style={[styles.voidChip, { backgroundColor: colors.surfaceAlt }]}
                    >
                      <Text style={[styles.voidChipText, { color: colors.textSecondary }]}>
                        تعديل / حذف
                      </Text>
                    </Pressable>
                  ) : (
                    <View style={[styles.voidChip, { backgroundColor: colors.dangerSoft }]}>
                      <Text style={[styles.voidChipText, { color: colors.danger }]}>
                        ملغاة
                      </Text>
                    </View>
                  )}
                </View>

                {p.notes ? (
                  <Text style={[styles.paymentNote, { color: colors.textMuted }]}>
                    {p.notes}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            سجل تغييرات حالة التسليم ({history.length})
          </Text>
          {history.map((h) => (
            <View
              key={h.id}
              style={[styles.historyRow, { borderTopColor: colors.border }]}
            >
              <Ionicons
                name={h.newStatus === 'delivered' ? 'checkmark-circle' : 'time-outline'}
                size={18}
                color={h.newStatus === 'delivered' ? colors.success : colors.warning}
              />
              <View style={styles.historyContent}>
                <Text style={[styles.historyTitle, { color: colors.text }]}>
                  {h.oldStatus
                    ? `${DELIVERY_STATUS_LABELS[h.oldStatus]} ← ${DELIVERY_STATUS_LABELS[h.newStatus]}`
                    : DELIVERY_STATUS_LABELS[h.newStatus]}
                </Text>
                <Text style={[styles.historyTime, { color: colors.textMuted }]}>
                  {formatDateTimeArabic(h.changedAt)}
                </Text>
              </View>
            </View>
          ))}
        </Card>

        <Button
          title="حذف الطلب"
          icon="trash-outline"
          variant="danger"
          onPress={handleDeleteOrder}
          style={styles.deleteOrderBtn}
        />
      </ScrollView>

      <PaymentModal
        visible={paymentModalVisible}
        onClose={() => setPaymentModalVisible(false)}
        orderId={order.id}
        currency={order.currency}
        remainingAmount={order.remainingAmount}
        onSubmit={async (payload) => {
          if (!db) return;
          await addPayment(db, {
            orderId: order.id,
            amount: payload.amount,
            paymentMethod: payload.paymentMethod,
            paymentDate: payload.paymentDate,
            notes: payload.notes,
            transactionType: payload.transactionType,
          });
          notifyDataChanged();
        }}
      />

      <VoidPaymentModal
        visible={editingPayment !== null}
        payment={editingPayment}
        onClose={() => setEditingPayment(null)}
        onDelete={async (pid) => {
          if (!db) return;
          await deletePayment(db, pid);
          notifyDataChanged();
        }}
        onCorrect={async (pid, corrected) => {
          if (!db) return;
          await correctPayment(db, pid, corrected);
          notifyDataChanged();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  sectionCard: {
    marginBottom: spacing.md,
  },
  topMetaRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  badgesWrap: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: spacing.xs,
    flex: 1,
  },
  customerBox: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  customerTextWrap: {
    flex: 1,
  },
  customerName: {
    fontFamily: fonts.bold,
    fontSize: 16,
    ...rtlText,
  },
  customerPhone: {
    fontFamily: fonts.regular,
    fontSize: 13,
    marginTop: 2,
    ...rtlText,
  },
  datesRow: {
    gap: 4,
    marginBottom: spacing.md,
  },
  dateMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    ...rtlText,
  },
  orderInfoBlock: {
    borderTopWidth: 1,
    paddingTop: spacing.md,
  },
  titleQtyRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  flexOne: {
    flex: 1,
  },
  subHeader: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    marginBottom: 4,
    ...rtlText,
  },
  orderTitleText: {
    fontFamily: fonts.bold,
    fontSize: 17,
    ...rtlText,
  },
  qtyBox: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    alignItems: 'center',
    minWidth: 64,
  },
  qtyLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  qtyValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  detailsSection: {
    marginTop: spacing.md,
  },
  detailsText: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 24,
    ...rtlText,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    marginBottom: spacing.md,
    ...rtlText,
  },
  financeGrid: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  finTile: {
    flex: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
    alignItems: 'center',
  },
  finLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  finAmount: {
    fontFamily: fonts.bold,
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  creditAlert: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    marginBottom: spacing.md,
    alignItems: 'center',
  },
  creditAlertText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 12,
    ...rtlText,
  },
  primaryActions: {
    gap: spacing.sm,
  },
  emptySmall: {
    fontFamily: fonts.regular,
    fontSize: 13,
    paddingVertical: spacing.sm,
    ...rtlText,
  },
  paymentRow: {
    borderTopWidth: 1,
    paddingVertical: spacing.md,
  },
  paymentTop: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  paymentInfo: {
    flex: 1,
  },
  paymentAmount: {
    fontFamily: fonts.bold,
    fontSize: 15,
    ...rtlText,
  },
  paymentMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  voidChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  voidChipText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  paymentNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 6,
    ...rtlText,
  },
  historyRow: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    borderTopWidth: 1,
    paddingVertical: spacing.sm,
    alignItems: 'flex-start',
  },
  historyContent: {
    flex: 1,
  },
  historyTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    ...rtlText,
  },
  historyTime: {
    fontFamily: fonts.regular,
    fontSize: 11,
    marginTop: 2,
    ...rtlText,
  },
  deleteOrderBtn: {
    marginTop: spacing.xs,
  },
});
