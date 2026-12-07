import { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import { listOrders } from '../../database';
import { useApp, useDebounce } from '../../hooks';
import { fonts, radius, rtlRow, spacing, useTheme } from '../../theme';
import { OrderWithDetails, PaymentStatus, RootStackParamList } from '../../types';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

const PAYMENT_FILTERS: { value: PaymentStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'paid', label: 'مدفوع بالكامل' },
  { value: 'partially_paid', label: 'مدفوع جزئيًا' },
  { value: 'unpaid', label: 'غير مدفوع' },
  { value: 'overpaid', label: 'رصيد دائن' },
];

export function CompletedOrdersScreen() {
  const { db, dataVersion } = useApp();
  const { colors } = useTheme();
  const navigation = useNavigation<NavProp>();

  const [orders, setOrders] = useState<OrderWithDetails[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'delivered_desc' | 'date_desc' | 'date_asc'>(
    'delivered_desc'
  );
  const [refreshing, setRefreshing] = useState(false);
  const requestIdRef = useRef(0);

  const loadOrders = useCallback(async () => {
    if (!db) return;
    const reqId = ++requestIdRef.current;
    const rows = await listOrders(db, {
      deliveryStatus: 'delivered',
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

  const cycleSort = () => {
    setSortBy((prev) =>
      prev === 'delivered_desc'
        ? 'date_desc'
        : prev === 'date_desc'
        ? 'date_asc'
        : 'delivered_desc'
    );
  };

  const sortLabel =
    sortBy === 'delivered_desc'
      ? 'الأحدث تسليمًا'
      : sortBy === 'date_desc'
      ? 'الأحدث تسجيلًا'
      : 'الأقدم تسجيلًا';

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
            onPress={cycleSort}
            style={[
              styles.sortBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Ionicons name="swap-vertical-outline" size={16} color={colors.primary} />
            <Text style={[styles.sortText, { color: colors.text }]}>{sortLabel}</Text>
          </Pressable>
          <Text style={[styles.countText, { color: colors.textMuted }]}>
            {orders.length} طلب منجز
          </Text>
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
            showDeliveredAt
            onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            icon="checkmark-done-circle-outline"
            title={
              search || paymentFilter !== 'all'
                ? 'لا توجد طلبات منجزة مطابقة'
                : 'لا توجد طلبات منجزة بعد'
            }
            subtitle="تنتقل الطلبات تلقائيًا إلى هنا عند الضغط على «تم التسليم» وتظل محفوظة دائمًا."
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
  countText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
});
