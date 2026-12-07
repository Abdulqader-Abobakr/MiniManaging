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
  EmptyState,
  OrderCard,
  ScreenContainer,
} from '../../components';
import {
  CustomerPaymentWithOrder,
  deleteCustomer,
  getCustomerById,
  getCustomerFinancialSummaries,
  listOrders,
  listPaymentsByCustomer,
  setCustomerArchived,
} from '../../database';
import { useApp } from '../../hooks';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../../theme';
import {
  Customer,
  CustomerCurrencySummary,
  OrderWithDetails,
  RootStackParamList,
} from '../../types';
import {
  formatDateArabic,
  formatMoney,
  getCurrencyInfo,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '../../utils';

type DetailRouteProp = RouteProp<RootStackParamList, 'CustomerDetail'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

export function CustomerDetailScreen() {
  const { db, dataVersion, notifyDataChanged } = useApp();
  const { colors } = useTheme();
  const route = useRoute<DetailRouteProp>();
  const navigation = useNavigation<NavProp>();
  const { customerId } = route.params;

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [summaries, setSummaries] = useState<CustomerCurrencySummary[]>([]);
  const [orders, setOrders] = useState<OrderWithDetails[]>([]);
  const [payments, setPayments] = useState<CustomerPaymentWithOrder[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'payments'>('orders');
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    if (!db) return;
    const [cust, finSummaries, custOrders, custPayments] = await Promise.all([
      getCustomerById(db, customerId),
      getCustomerFinancialSummaries(db, customerId),
      listOrders(db, { customerId, sortBy: 'date_desc' }),
      listPaymentsByCustomer(db, customerId),
    ]);
    setCustomer(cust);
    setSummaries(finSummaries);
    setOrders(custOrders);
    setPayments(custPayments);
  }, [db, customerId]);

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

  const handleToggleArchive = () => {
    if (!db || !customer) return;
    const nextArchived = !customer.isArchived;
    Alert.alert(
      nextArchived ? 'تأكيد أرشفة العميل' : 'تأكيد استعادة العميل',
      nextArchived
        ? 'سيتم إخفاء العميل من القائمة الرئيسية مع الاحتفاظ بجميع طلباته ومدفوعاته.'
        : 'سيعود العميل للظهور في قائمة العملاء النشطين.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: nextArchived ? 'أرشفة' : 'استعادة',
          onPress: async () => {
            await setCustomerArchived(db, customer.id, nextArchived);
            notifyDataChanged();
          },
        },
      ]
    );
  };

  const handleDeleteCustomer = () => {
    if (!db || !customer) return;
    const ordersWarning =
      orders.length > 0
        ? `سيتم حذف العميل «${customer.name}» مع جميع طلباته (${orders.length}) ومدفوعاتها نهائيًا.`
        : `هل أنت متأكد من حذف العميل «${customer.name}» نهائيًا؟`;

    Alert.alert('تأكيد حذف العميل', `${ordersWarning} لا يمكن التراجع عن هذا الإجراء.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف نهائي',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCustomer(db, customer.id);
            notifyDataChanged();
            navigation.goBack();
          } catch (err) {
            Alert.alert(
              'خطأ',
              err instanceof Error ? err.message : 'تعذر حذف العميل.'
            );
          }
        },
      },
    ]);
  };

  if (!customer) {
    return (
      <ScreenContainer>
        <EmptyState icon="person-outline" title="جاري تحميل بيانات العميل..." />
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
          <View style={styles.headerRow}>
            <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="person" size={26} color={colors.primary} />
            </View>
            <View style={styles.headerInfo}>
              <Text style={[styles.name, { color: colors.text }]}>{customer.name}</Text>
              <Text style={[styles.phone, { color: colors.textSecondary }]}>
                {customer.phone}
                {customer.additionalPhone ? ` • ${customer.additionalPhone}` : ''}
              </Text>
              <Text style={[styles.metaDate, { color: colors.textMuted }]}>
                تاريخ الإضافة: {formatDateArabic(customer.createdAt)}
                {customer.isArchived ? ' • مؤرشف' : ''}
              </Text>
            </View>
          </View>

          {customer.notes ? (
            <View style={[styles.notesBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.notesLabel, { color: colors.textMuted }]}>
                ملاحظات العميل
              </Text>
              <Text style={[styles.notesText, { color: colors.text }]}>
                {customer.notes}
              </Text>
            </View>
          ) : null}

          <View style={styles.actionsRow}>
            <Button
              title="طلب جديد"
              icon="add-circle-outline"
              size="sm"
              onPress={() => navigation.navigate('OrderForm', { customerId: customer.id })}
              style={styles.flexBtn}
            />
            <Button
              title="تعديل"
              icon="create-outline"
              variant="secondary"
              size="sm"
              onPress={() =>
                navigation.navigate('CustomerForm', { customerId: customer.id })
              }
            />
          </View>
          <View style={styles.secondaryActionsRow}>
            <Button
              title={customer.isArchived ? 'إلغاء الأرشفة' : 'أرشفة العميل'}
              icon="archive-outline"
              variant="outline"
              size="sm"
              onPress={handleToggleArchive}
              style={styles.flexBtn}
            />
            <Button
              title="حذف العميل"
              icon="trash-outline"
              variant="danger"
              size="sm"
              onPress={handleDeleteCustomer}
              style={styles.flexBtn}
            />
          </View>
        </Card>

        {summaries.length > 0 ? (
          <View style={styles.sectionGap}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              الملخص المالي للعميل
            </Text>
            {summaries.map((sum) => {
              const info = getCurrencyInfo(sum.currency);
              return (
                <Card key={sum.currency} style={styles.summaryCard}>
                  <View style={styles.summaryHeader}>
                    <Text style={[styles.currencyTitle, { color: colors.primary }]}>
                      {info.nameAr} ({info.code})
                    </Text>
                    <Text style={[styles.ordersBadge, { color: colors.textMuted }]}>
                      {sum.ordersCount} طلب
                    </Text>
                  </View>
                  <View style={styles.summaryGrid}>
                    <View style={styles.summaryCol}>
                      <Text style={[styles.colLabel, { color: colors.textMuted }]}>
                        إجمالي المطلوب
                      </Text>
                      <Text style={[styles.colVal, { color: colors.text }]}>
                        {formatMoney(sum.totalAmount, sum.currency)}
                      </Text>
                    </View>
                    <View style={styles.summaryCol}>
                      <Text style={[styles.colLabel, { color: colors.textMuted }]}>
                        إجمالي المدفوع
                      </Text>
                      <Text style={[styles.colVal, { color: colors.success }]}>
                        {formatMoney(sum.totalPaid, sum.currency)}
                      </Text>
                    </View>
                    <View style={styles.summaryCol}>
                      <Text style={[styles.colLabel, { color: colors.textMuted }]}>
                        المتبقي عليه
                      </Text>
                      <Text
                        style={[
                          styles.colVal,
                          {
                            color:
                              sum.totalRemaining > 0 ? colors.danger : colors.success,
                          },
                        ]}
                      >
                        {formatMoney(sum.totalRemaining, sum.currency)}
                      </Text>
                    </View>
                  </View>
                  {sum.totalCredit > 0 ? (
                    <View style={[styles.creditStrip, { backgroundColor: colors.infoSoft }]}>
                      <Text style={[styles.creditText, { color: colors.info }]}>
                        رصيد دائن للعميل: {formatMoney(sum.totalCredit, sum.currency)}
                      </Text>
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </View>
        ) : null}

        <View style={[styles.tabsRow, { backgroundColor: colors.surfaceAlt }]}>
          <Pressable
            onPress={() => setActiveTab('orders')}
            style={[
              styles.tabBtn,
              activeTab === 'orders' && { backgroundColor: colors.surface },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                {
                  color:
                    activeTab === 'orders' ? colors.primary : colors.textSecondary,
                },
              ]}
            >
              الطلبات ({orders.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('payments')}
            style={[
              styles.tabBtn,
              activeTab === 'payments' && { backgroundColor: colors.surface },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                {
                  color:
                    activeTab === 'payments' ? colors.primary : colors.textSecondary,
                },
              ]}
            >
              سجل المدفوعات ({payments.length})
            </Text>
          </Pressable>
        </View>

        {activeTab === 'orders' ? (
          orders.length > 0 ? (
            orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                showDeliveredAt
                onPress={() =>
                  navigation.navigate('OrderDetail', { orderId: order.id })
                }
              />
            ))
          ) : (
            <EmptyState
              icon="bag-outline"
              title="لا توجد طلبات لهذا العميل"
              actionTitle="إضافة طلب جديد"
              onAction={() =>
                navigation.navigate('OrderForm', { customerId: customer.id })
              }
            />
          )
        ) : payments.length > 0 ? (
          payments.map((payment) => (
            <Pressable
              key={payment.id}
              onPress={() =>
                navigation.navigate('OrderDetail', { orderId: payment.orderId })
              }
            >
              <Card style={styles.paymentCard}>
                <View style={styles.payRow}>
                  <View style={styles.payInfo}>
                    <Text
                      style={[
                        styles.payAmount,
                        {
                          color: payment.isVoided
                            ? colors.textMuted
                            : payment.amount < 0
                            ? colors.danger
                            : colors.success,
                          textDecorationLine: payment.isVoided
                            ? 'line-through'
                            : 'none',
                        },
                      ]}
                    >
                      {formatMoney(payment.amount, payment.currency, { showSign: true })}
                    </Text>
                    <Text style={[styles.payMeta, { color: colors.textSecondary }]}>
                      {TRANSACTION_TYPE_LABELS[payment.transactionType]} •{' '}
                      {PAYMENT_METHOD_LABELS[payment.paymentMethod]} • طلب #{payment.orderId}
                    </Text>
                    <Text
                      style={[styles.payOrder, { color: colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {payment.orderTitle}
                    </Text>
                    {payment.notes ? (
                      <Text style={[styles.payNote, { color: colors.textMuted }]}>
                        {payment.notes}
                      </Text>
                    ) : null}
                    {payment.isVoided ? (
                      <Text style={[styles.voidText, { color: colors.danger }]}>
                        ملغاة — {payment.voidReason}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.payDate, { color: colors.textMuted }]}>
                    {formatDateArabic(payment.paymentDate)}
                  </Text>
                </View>
              </Card>
            </Pressable>
          ))
        ) : (
          <EmptyState
            icon="cash-outline"
            title="لا توجد مدفوعات مسجلة لهذا العميل"
          />
        )}
      </ScrollView>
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
  headerRow: {
    flexDirection: rtlRow,
    gap: spacing.md,
    alignItems: 'center',
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: {
    flex: 1,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 18,
    ...rtlText,
  },
  phone: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    marginTop: 2,
    ...rtlText,
  },
  metaDate: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  notesBox: {
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  notesLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    marginBottom: 4,
    ...rtlText,
  },
  notesText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    ...rtlText,
  },
  actionsRow: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  secondaryActionsRow: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  sectionGap: {
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    marginBottom: spacing.sm,
    ...rtlText,
  },
  summaryCard: {
    marginBottom: spacing.sm,
  },
  summaryHeader: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  currencyTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  ordersBadge: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  summaryGrid: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
  },
  colLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
  },
  colVal: {
    fontFamily: fonts.bold,
    fontSize: 14,
    marginTop: 3,
  },
  creditStrip: {
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
  },
  creditText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    textAlign: 'center',
  },
  tabsRow: {
    flexDirection: rtlRow,
    borderRadius: radius.md,
    padding: 4,
    marginBottom: spacing.md,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  tabText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  paymentCard: {
    marginBottom: spacing.sm,
  },
  payRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  payInfo: {
    flex: 1,
  },
  payAmount: {
    fontFamily: fonts.bold,
    fontSize: 15,
    ...rtlText,
  },
  payMeta: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  payOrder: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  payNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  voidText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    marginTop: 4,
    ...rtlText,
  },
  payDate: {
    fontFamily: fonts.medium,
    fontSize: 11,
  },
});
