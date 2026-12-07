import { useCallback, useEffect, useState } from 'react';
import {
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
  Button,
  Card,
  CurrencyTotalsView,
  EmptyState,
  OrderCard,
  ScreenContainer,
} from '../../components';
import { getDashboardStats, getRecentOrders } from '../../database';
import { useApp } from '../../hooks';
import {
  fonts,
  radius,
  rtlAlignStart,
  rtlRow,
  rtlText,
  spacing,
  useTheme,
} from '../../theme';
import { DashboardStats, OrderWithDetails, RootStackParamList } from '../../types';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

const INITIAL_STATS: DashboardStats = {
  totalCustomers: 0,
  activeCustomers: 0,
  totalOrders: 0,
  undeliveredOrders: 0,
  deliveredOrders: 0,
  paidOrders: 0,
  partiallyPaidOrders: 0,
  unpaidOrders: 0,
  overpaidOrders: 0,
  totalCollectedByCurrency: [],
  totalRemainingByCurrency: [],
  totalCreditByCurrency: [],
};

export function DashboardScreen() {
  const { db, settings, dataVersion, lockAppNow } = useApp();
  const { colors, isDark, setThemeMode } = useTheme();
  const navigation = useNavigation<NavProp>();

  const [stats, setStats] = useState<DashboardStats>(INITIAL_STATS);
  const [recentOrders, setRecentOrders] = useState<OrderWithDetails[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!db) return;
    const [dashStats, latest] = await Promise.all([
      getDashboardStats(db),
      getRecentOrders(db, 6),
    ]);
    setStats(dashStats);
    setRecentOrders(latest);
  }, [db]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDashboard();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'left', 'right']}>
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
        {/* Clean Dashboard Header — Quick Theme Toggle, Settings, and Manual Lock */}
        <View style={styles.topHeader}>
          <View style={styles.titleBlock}>
            <Text style={[styles.appHeading, { color: colors.text }]}>
              لوحة التحكم
            </Text>
          </View>
          <View style={styles.headerIcons}>
            <Pressable
              onPress={() => void setThemeMode(isDark ? 'light' : 'dark')}
              accessibilityLabel={
                isDark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'
              }
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons
                name={isDark ? 'sunny-outline' : 'moon-outline'}
                size={20}
                color={isDark ? colors.secondary : colors.primary}
              />
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('Settings')}
              accessibilityLabel="الإعدادات"
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons name="settings-outline" size={20} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={lockAppNow}
              accessibilityLabel="قفل التطبيق يدويًا"
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons name="lock-closed-outline" size={20} color={colors.secondary} />
            </Pressable>
          </View>
        </View>

        {/* Primary Financial KPIs */}
        <View style={styles.financeCardsRow}>
          <Card style={[styles.finCard, { borderColor: colors.successSoft }]}>
            <View style={[styles.finIcon, { backgroundColor: colors.successSoft }]}>
              <Ionicons name="trending-up-outline" size={18} color={colors.success} />
            </View>
            <Text style={[styles.finTitle, { color: colors.textMuted }]}>
              إجمالي المبالغ المحصلة
            </Text>
            <CurrencyTotalsView
              totals={stats.totalCollectedByCurrency}
              defaultCurrency={settings.defaultCurrency}
              color={colors.success}
              fontSize={16}
            />
          </Card>

          <Pressable
            style={styles.flexOne}
            onPress={() => navigation.navigate('MainTabs', { screen: 'DebtsTab' })}
          >
            <Card style={[styles.finCard, { borderColor: colors.dangerSoft }]}>
              <View style={[styles.finIcon, { backgroundColor: colors.dangerSoft }]}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
              </View>
              <Text style={[styles.finTitle, { color: colors.textMuted }]}>
                المبالغ المتبقية (الديون)
              </Text>
              <CurrencyTotalsView
                totals={stats.totalRemainingByCurrency}
                defaultCurrency={settings.defaultCurrency}
                color={colors.danger}
                fontSize={16}
              />
            </Card>
          </Pressable>
        </View>

        {stats.totalCreditByCurrency.length > 0 ? (
          <Card
            style={[
              styles.creditCard,
              {
                backgroundColor: colors.tertiarySoft,
                borderColor: colors.tertiarySoft,
              },
            ]}
          >
            <View style={styles.creditRow}>
              <Text style={[styles.creditLabel, { color: colors.tertiary }]}>
                إجمالي الأرصدة الدائنة للعملاء ({stats.overpaidOrders} طلب)
              </Text>
              <CurrencyTotalsView
                totals={stats.totalCreditByCurrency}
                defaultCurrency={settings.defaultCurrency}
                color={colors.tertiary}
                fontSize={14}
                compact
              />
            </View>
          </Card>
        ) : null}

        {/* Single Clear Primary Action (Customers are added inline inside New Order) */}
        <Button
          title="تسجيل طلب جديد"
          icon="add-circle-outline"
          size="lg"
          onPress={() => navigation.navigate('OrderForm')}
          style={styles.primaryCta}
        />

        {/* Store Live Statistics (Interactive cards — no duplicated shortcut grid) */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          إحصائيات المتجر
        </Text>
        <Card style={styles.statsCard}>
          <View style={styles.statsGrid}>
            <StatCell
              label="إجمالي العملاء"
              value={stats.totalCustomers}
              color={colors.primary}
              onPress={() => navigation.navigate('MainTabs', { screen: 'CustomersTab' })}
            />
            <StatCell
              label="إجمالي الطلبات"
              value={stats.totalOrders}
              color={colors.tertiary}
            />
            <StatCell
              label="لم يتم تسليمها"
              value={stats.undeliveredOrders}
              color={colors.secondary}
              onPress={() =>
                navigation.navigate('MainTabs', { screen: 'UndeliveredOrdersTab' })
              }
            />
            <StatCell
              label="تم تسليمها"
              value={stats.deliveredOrders}
              color={colors.success}
              onPress={() =>
                navigation.navigate('MainTabs', { screen: 'CompletedOrdersTab' })
              }
            />
          </View>

          <View style={[styles.paymentStatsStrip, { borderTopColor: colors.border }]}>
            <View style={styles.payStatItem}>
              <Text style={[styles.payStatNum, { color: colors.success }]}>
                {stats.paidOrders}
              </Text>
              <Text style={[styles.payStatLbl, { color: colors.textMuted }]}>
                مدفوع بالكامل
              </Text>
            </View>
            <View style={styles.payStatItem}>
              <Text style={[styles.payStatNum, { color: colors.secondary }]}>
                {stats.partiallyPaidOrders}
              </Text>
              <Text style={[styles.payStatLbl, { color: colors.textMuted }]}>
                مدفوع جزئيًا
              </Text>
            </View>
            <View style={styles.payStatItem}>
              <Text style={[styles.payStatNum, { color: colors.danger }]}>
                {stats.unpaidOrders}
              </Text>
              <Text style={[styles.payStatLbl, { color: colors.textMuted }]}>
                غير مدفوع
              </Text>
            </View>
          </View>
        </Card>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          أحدث الطلبات المسجلة
        </Text>

        {recentOrders.length === 0 ? (
          <View>
            <EmptyState
              icon="bag-add-outline"
              title="لا توجد طلبات مسجلة بعد"
              subtitle="اضغط على «تسجيل طلب جديد» أعلاه لإضافة أول طلب وبيانات العميل مباشرةً."
            />
            {stats.totalCustomers === 0 ? (
              <Pressable
                onPress={() => navigation.navigate('BackupRestore')}
                style={[
                  styles.restoreHintCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons name="download-outline" size={20} color={colors.secondary} />
                <Text style={[styles.restoreHintText, { color: colors.text }]}>
                  تنتقل من هاتف آخر؟ اضغط هنا لاستعادة نسخة احتياطية
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          recentOrders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              showDeliveredAt
              onPress={() => navigation.navigate('OrderDetail', { orderId: order.id })}
            />
          ))
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

function StatCell({
  label,
  value,
  color,
  onPress,
}: {
  label: string;
  value: number;
  color: string;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.statCell,
        {
          backgroundColor: colors.surfaceAlt,
          opacity: onPress && pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[styles.statNumber, { color }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  topHeader: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  titleBlock: {
    flex: 1,
  },
  appHeading: {
    fontFamily: fonts.bold,
    fontSize: 22,
    ...rtlText,
  },
  headerIcons: {
    flexDirection: rtlRow,
    gap: spacing.xs,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  financeCardsRow: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  flexOne: {
    flex: 1,
  },
  finCard: {
    flex: 1,
    padding: spacing.md,
  },
  finIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
    alignSelf: rtlAlignStart,
  },
  finTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    marginBottom: 4,
    ...rtlText,
  },
  creditCard: {
    marginBottom: spacing.md,
    paddingVertical: spacing.sm,
  },
  creditRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  creditLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  primaryCta: {
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginBottom: spacing.sm,
    ...rtlText,
  },
  statsCard: {
    marginBottom: spacing.lg,
  },
  statsGrid: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statCell: {
    width: '48%',
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
  },
  statNumber: {
    fontFamily: fonts.bold,
    fontSize: 22,
  },
  statLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    marginTop: 2,
  },
  paymentStatsStrip: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  payStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  payStatNum: {
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  payStatLbl: {
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 2,
  },
  restoreHintCard: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    marginTop: spacing.xs,
  },
  restoreHintText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
});
