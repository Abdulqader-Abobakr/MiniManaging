import { useCallback, useEffect, useRef, useState } from 'react';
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
  EmptyState,
  ScreenContainer,
  SearchBar,
} from '../../components';
import { listCustomersWithSummary } from '../../database';
import { useApp, useDebounce } from '../../hooks';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../../theme';
import { CustomerWithSummary, RootStackParamList } from '../../types';
import { formatDateArabic, formatMoney } from '../../utils';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

/**
 * Displays all customers for search, inspection, editing, and archiving.
 * New customers are registered seamlessly when recording a new order.
 */
export function CustomersScreen() {
  const { db, dataVersion } = useApp();
  const { colors } = useTheme();
  const navigation = useNavigation<NavProp>();

  const [customers, setCustomers] = useState<CustomerWithSummary[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const requestIdRef = useRef(0);

  const loadCustomers = useCallback(async () => {
    if (!db) return;
    const reqId = ++requestIdRef.current;
    const rows = await listCustomersWithSummary(db, {
      search: debouncedSearch,
      includeArchived,
    });
    if (reqId === requestIdRef.current) {
      setCustomers(rows);
    }
  }, [db, debouncedSearch, includeArchived]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadCustomers();
    } finally {
      setRefreshing(false);
    }
  };

  const renderCustomer = ({ item }: { item: CustomerWithSummary }) => (
    <Pressable
      onPress={() => navigation.navigate('CustomerDetail', { customerId: item.id })}
      style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
    >
      <Card style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.nameWrap}>
            <View style={styles.nameRow}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              {item.isArchived ? (
                <View style={[styles.archivedTag, { backgroundColor: colors.surfaceAlt }]}>
                  <Text style={[styles.archivedText, { color: colors.textMuted }]}>
                    مؤرشف
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.phone, { color: colors.textMuted }]}>
              {item.phone}
              {item.additionalPhone ? ` • ${item.additionalPhone}` : ''}
            </Text>
          </View>
          <View style={[styles.countPill, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.countText, { color: colors.primary }]}>
              {item.ordersCount} طلب
            </Text>
          </View>
        </View>

        {item.financialsByCurrency.length > 0 ? (
          <View style={[styles.summaryBox, { borderTopColor: colors.border }]}>
            {item.financialsByCurrency.map((fin) => (
              <View key={fin.currency} style={styles.currencyRow}>
                <View style={styles.finItem}>
                  <Text style={[styles.finLabel, { color: colors.textMuted }]}>المطلوب</Text>
                  <Text style={[styles.finVal, { color: colors.text }]}>
                    {formatMoney(fin.totalAmount, fin.currency)}
                  </Text>
                </View>
                <View style={styles.finItem}>
                  <Text style={[styles.finLabel, { color: colors.textMuted }]}>المدفوع</Text>
                  <Text style={[styles.finVal, { color: colors.success }]}>
                    {formatMoney(fin.totalPaid, fin.currency)}
                  </Text>
                </View>
                <View style={styles.finItem}>
                  <Text style={[styles.finLabel, { color: colors.textMuted }]}>المتبقي</Text>
                  <Text
                    style={[
                      styles.finVal,
                      {
                        color:
                          fin.totalRemaining > 0 ? colors.danger : colors.success,
                      },
                    ]}
                  >
                    {formatMoney(fin.totalRemaining, fin.currency)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.noOrdersText, { color: colors.textMuted }]}>
            أُضيف بتاريخ {formatDateArabic(item.createdAt)} • لا توجد طلبات بعد
          </Text>
        )}
      </Card>
    </Pressable>
  );

  return (
    <ScreenContainer>
      <View style={styles.topControls}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="ابحث بالاسم أو رقم الهاتف..."
        />
        <View style={styles.filterRow}>
          <Pressable
            onPress={() => setIncludeArchived((v) => !v)}
            style={[
              styles.archiveToggle,
              {
                backgroundColor: includeArchived
                  ? colors.primarySoft
                  : colors.surface,
                borderColor: includeArchived ? colors.primary : colors.border,
              },
            ]}
          >
            <Ionicons
              name={includeArchived ? 'archive' : 'archive-outline'}
              size={16}
              color={includeArchived ? colors.primary : colors.textMuted}
            />
            <Text
              style={[
                styles.archiveToggleText,
                { color: includeArchived ? colors.primary : colors.textSecondary },
              ]}
            >
              {includeArchived ? 'إخفاء المؤرشفين' : 'عرض المؤرشفين'}
            </Text>
          </Pressable>

          <Text style={[styles.totalCountText, { color: colors.textMuted }]}>
            {customers.length} عميل
          </Text>
        </View>
      </View>

      <FlatList
        data={customers}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderCustomer}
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
        ListEmptyComponent={
          <EmptyState
            icon="people-outline"
            title={search ? 'لا توجد نتائج مطابقة' : 'لا يوجد عملاء مسجلون بعد'}
            subtitle={
              search
                ? 'جرّب البحث باسم آخر أو جزء من رقم الهاتف.'
                : 'يتم إضافة العملاء تلقائيًا عند تسجيل طلب جديد دون الحاجة لإضافتهم بشكل منفصل.'
            }
            actionTitle={!search ? 'تسجيل طلب جديد' : undefined}
            onAction={!search ? () => navigation.navigate('OrderForm') : undefined}
          />
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topControls: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  filterRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  archiveToggle: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  archiveToggleText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  totalCountText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  card: {
    marginBottom: spacing.md,
  },
  cardHeader: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  nameWrap: {
    flex: 1,
  },
  nameRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 16,
    flexShrink: 1,
    ...rtlText,
  },
  archivedTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  archivedText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  phone: {
    fontFamily: fonts.regular,
    fontSize: 13,
    marginTop: 2,
    ...rtlText,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  countText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  summaryBox: {
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  currencyRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  finItem: {
    flex: 1,
    alignItems: 'center',
  },
  finLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
  },
  finVal: {
    fontFamily: fonts.bold,
    fontSize: 13,
    marginTop: 2,
  },
  noOrdersText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: spacing.sm,
    ...rtlText,
  },
});
