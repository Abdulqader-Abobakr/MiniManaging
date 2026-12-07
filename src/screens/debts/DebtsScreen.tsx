import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  Card,
  CurrencyTotalsView,
  DeliveryStatusBadge,
  EmptyState,
  PaymentStatusBadge,
  ScreenContainer,
  SearchBar,
} from '../../components';
import { getCustomerDebts } from '../../database';
import { useApp, useDebounce } from '../../hooks';
import { groupCurrencyTotals } from '../../services';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../../theme';
import { CustomerDebtSummary, RootStackParamList } from '../../types';
import { formatDateArabic, formatMoney } from '../../utils';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

export function DebtsScreen() {
  const { db, settings, dataVersion } = useApp();
  const { colors } = useTheme();
  const navigation = useNavigation<NavProp>();

  const [debts, setDebts] = useState<CustomerDebtSummary[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);
  const [refreshing, setRefreshing] = useState(false);
  const requestIdRef = useRef(0);

  const loadDebts = useCallback(async () => {
    if (!db) return;
    const reqId = ++requestIdRef.current;
    const rows = await getCustomerDebts(db, debouncedSearch);
    if (reqId === requestIdRef.current) {
      setDebts(rows);
    }
  }, [db, debouncedSearch]);

  useEffect(() => {
    loadDebts();
  }, [loadDebts, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDebts();
    } finally {
      setRefreshing(false);
    }
  };

  const grandTotals = useMemo(() => {
    const entries = debts.flatMap((d) => d.remainingByCurrency);
    return groupCurrencyTotals(entries);
  }, [debts]);

  const totalDebtOrders = useMemo(
    () => debts.reduce((acc, item) => acc + item.unpaidOrdersCount, 0),
    [debts]
  );

  const renderDebtCustomer = ({ item }: { item: CustomerDebtSummary }) => (
    <Card style={styles.customerCard}>
      <Pressable
        onPress={() =>
          navigation.navigate('CustomerDetail', { customerId: item.customer.id })
        }
        style={styles.customerHeader}
      >
        <View style={styles.customerMeta}>
          <Text style={[styles.customerName, { color: colors.text }]}>
            {item.customer.name}
          </Text>
          <Text style={[styles.customerPhone, { color: colors.textMuted }]}>
            {item.customer.phone} • {item.unpaidOrdersCount} طلب غير مسدد
          </Text>
        </View>
        <View style={[styles.debtTotalPill, { backgroundColor: colors.dangerSoft }]}>
          <CurrencyTotalsView
            totals={item.remainingByCurrency}
            defaultCurrency={settings.defaultCurrency}
            color={colors.danger}
            fontSize={13}
          />
        </View>
      </Pressable>

      <View style={[styles.ordersList, { borderTopColor: colors.border }]}>
        {item.orders.map((order) => (
          <View
            key={order.id}
            style={[styles.debtOrderRow, { backgroundColor: colors.surfaceAlt }]}
          >
            <Pressable
              onPress={() => navigation.navigate('OrderDetail', { orderId: order.id })}
              style={styles.debtOrderTop}
            >
              <View style={styles.debtOrderInfo}>
                <Text
                  style={[styles.orderDetails, { color: colors.text }]}
                  numberOfLines={2}
                >
                  #{order.id} — {order.orderTitle}
                  {order.quantity !== null ? ` (الكمية: ${order.quantity})` : ''}
                </Text>
                <Text style={[styles.orderDate, { color: colors.textMuted }]}>
                  {formatDateArabic(order.orderDate)} • المدفوع:{' '}
                  {formatMoney(order.totalPaid, order.currency)} من{' '}
                  {formatMoney(order.totalAmount, order.currency)}
                </Text>
              </View>
              <Text style={[styles.orderRemaining, { color: colors.danger }]}>
                {formatMoney(order.remainingAmount, order.currency)}
              </Text>
            </Pressable>

            <View style={styles.debtOrderFooter}>
              <View style={styles.badgesRow}>
                <DeliveryStatusBadge status={order.deliveryStatus} />
                <PaymentStatusBadge status={order.paymentStatus} />
              </View>

              <Pressable
                onPress={() =>
                  navigation.navigate('OrderDetail', {
                    orderId: order.id,
                    openPaymentModal: true,
                  })
                }
                style={[styles.payNowBtn, { backgroundColor: colors.secondarySolid }]}
              >
                <Ionicons name="cash-outline" size={14} color={colors.secondaryTextOn} />
                <Text style={[styles.payNowText, { color: colors.secondaryTextOn }]}>
                  تسجيل دفعة
                </Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );

  return (
    <ScreenContainer>
      <View style={styles.topSection}>
        <Card style={[styles.bannerCard, { borderColor: colors.dangerSoft }]}>
          <View style={styles.bannerRow}>
            <View style={styles.bannerTextWrap}>
              <Text style={[styles.bannerTitle, { color: colors.danger }]}>
                إجمالي المبالغ المتبقية على العملاء
              </Text>
              <Text style={[styles.bannerSub, { color: colors.textMuted }]}>
                {debts.length} عميل • {totalDebtOrders} طلب (تشمل المسلمة وغير المسلمة)
              </Text>
            </View>
            <CurrencyTotalsView
              totals={grandTotals}
              defaultCurrency={settings.defaultCurrency}
              color={colors.danger}
              fontSize={16}
            />
          </View>
        </Card>

        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="ابحث باسم العميل أو الهاتف أو الطلب..."
        />
      </View>

      <FlatList
        data={debts}
        keyExtractor={(item) => String(item.customer.id)}
        renderItem={renderDebtCustomer}
        contentContainerStyle={styles.listContent}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="wallet-outline"
            title={search ? 'لا توجد ديون مطابقة للبحث' : 'لا توجد ديون مستحقة حاليًا'}
            subtitle="تظهر هنا تلقائيًا جميع الطلبات التي عليها مبالغ متبقية سواء تم تسليمها أم لا."
          />
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topSection: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  bannerCard: {
    paddingVertical: spacing.md,
  },
  bannerRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bannerTextWrap: {
    flex: 1,
  },
  bannerTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    ...rtlText,
  },
  bannerSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  customerCard: {
    marginBottom: spacing.md,
  },
  customerHeader: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  customerMeta: {
    flex: 1,
  },
  customerName: {
    fontFamily: fonts.bold,
    fontSize: 16,
    ...rtlText,
  },
  customerPhone: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  debtTotalPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  ordersList: {
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  debtOrderRow: {
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  debtOrderTop: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  debtOrderInfo: {
    flex: 1,
  },
  orderDetails: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 20,
    ...rtlText,
  },
  orderDate: {
    fontFamily: fonts.regular,
    fontSize: 11,
    marginTop: 3,
    ...rtlText,
  },
  orderRemaining: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  debtOrderFooter: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  badgesRow: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  payNowBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  payNowText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
});
