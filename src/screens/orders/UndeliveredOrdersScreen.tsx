import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  EmptyState,
  OrderCard,
  ScreenContainer,
  SearchBar,
} from '../../components';
import { listOrders, markOrderDelivered } from '../../database';
import { useApp, useDebounce } from '../../hooks';
import { fonts, radius, rtlRow, spacing, useTheme } from '../../theme';
import { OrderWithDetails, PaymentStatus, RootStackParamList } from '../../types';
import { formatMoney } from '../../utils';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

const PAYMENT_FILTERS: { value: PaymentStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'unpaid', label: 'غير مدفوع' },
  { value: 'partially_paid', label: 'مدفوع جزئيًا' },
  { value: 'paid', label: 'مدفوع بالكامل' },
  { value: 'overpaid', label: 'رصيد دائن' },
];

export function UndeliveredOrdersScreen() {
  const { db, dataVersion, notifyDataChanged } = useApp();
  const { colors } = useTheme();
  const navigation = useNavigation<NavProp>();

  const [orders, setOrders] = useState<OrderWithDetails[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc'>('date_desc');
  const [refreshing, setRefreshing] = useState(false);
  const requestIdRef = useRef(0);

  const loadOrders = useCallback(async () => {
    if (!db) return;
    const reqId = ++requestIdRef.current;
    const rows = await listOrders(db, {
      deliveryStatus: 'not_delivered',
      paymentStatus: paymentFilter,
      search: debouncedSearch,
      sortBy,
    });
    if (reqId === requestIdRef.current) {
      setOrders(rows);
    }
  }, [db, paymentFilter, debouncedSearch, sortBy]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadOrders();
    } finally {
      setRefreshing(false);
    }
  };

  const handleQuickDeliver = (order: OrderWithDetails) => {
    if (!db) return;
    const debtText =
      order.remainingAmount > 0
        ? `\n\nتنبيه: ما زال على العميل متبقٍ (${formatMoney(
          order.remainingAmount,
          order.currency
        )}). سيبقى الدين ظاهرًا في قسم الديون دون تغيير حالة الدفع.`
        : '\n\nسينتقل الطلب إلى قسم «الطلبات المنجزة» دون تعديل حالة الدفع.';

    Alert.alert(
      'تأكيد تسليم الطلب',
      `تسليم الطلب #${order.id} للعميل «${order.customerName}»؟${debtText}`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تم التسليم',
          onPress: async () => {
            await markOrderDelivered(db, order.id);
            notifyDataChanged();
          },
        },
      ]
    );
  };

  return (
    <ScreenContainer>
      <View style={styles.controls}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="ابحث بالعميل أو الهاتف أو تفاصيل الطلب..."
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {PAYMENT_FILTERS.map((f) => {
            const active = paymentFilter === f.value;
            return (
              <Pressable
                key={f.value}
                onPress={() => setPaymentFilter(f.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primarySolid : colors.surface,
                    borderColor: active ? colors.primarySolid : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? colors.primaryTextOn : colors.textSecondary },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.barRow}>
          <Pressable
            onPress={() =>
              setSortBy((s) => (s === 'date_desc' ? 'date_asc' : 'date_desc'))
            }
            style={[
              styles.sortBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Ionicons name="swap-vertical-outline" size={16} color={colors.primary} />
            <Text style={[styles.sortText, { color: colors.text }]}>
              {sortBy === 'date_desc' ? 'الأحدث أولًا' : 'الأقدم أولًا'}
            </Text>
          </Pressable>


        </View>
      </View>

      <FlatList
        data={orders}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => (
          <OrderCard
            order={item}
            onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
            onQuickDeliver={() => handleQuickDeliver(item)}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            icon="cube-outline"
            title={
              search || paymentFilter !== 'all'
                ? 'لا توجد طلبات مطابقة للبحث'
                : 'لا توجد طلبات غير مسلمة حاليًا'
            }
            subtitle={
              search || paymentFilter !== 'all'
                ? 'جرّب تغيير الفلتر أو عبارة البحث.'
                : 'جميع الطلبات الحالية تم تسليمها، أو يمكنك تسجيل طلب جديد.'
            }
            actionTitle={!search && paymentFilter === 'all' ? 'إضافة طلب جديد' : undefined}
            onAction={
              !search && paymentFilter === 'all'
                ? () => navigation.navigate('OrderForm')
                : undefined
            }
          />
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  controls: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  chipsRow: {
    flexDirection: rtlRow,
    gap: spacing.xs,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  barRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sortBtn: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sortText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
});
