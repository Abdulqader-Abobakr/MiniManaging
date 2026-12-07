import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, ScreenContainer } from '../../components';
import { useApp } from '../../hooks';
import { authenticateWithBiometrics } from '../../services';
import {
  fonts,
  radius,
  rtlRow,
  rtlText,
  spacing,
  useTheme,
} from '../../theme';
import { AutoLockTimeoutSec, RootStackParamList } from '../../types';
import {
  AUTO_LOCK_OPTIONS,
  formatDateTimeArabic,
} from '../../utils';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

export function SettingsScreen() {
  const {
    settings,
    setAutoLockTimeout,
    biometricEnabled,
    biometricCapability,
    toggleBiometric,
  } = useApp();
  const { colors } = useTheme();
  const navigation = useNavigation<NavProp>();

  const handleToggleBiometric = async (nextVal: boolean) => {
    if (nextVal) {
      if (!biometricCapability.available) {
        Alert.alert(
          'المصادقة الحيوية غير متوفرة',
          'تأكد من تسجيل بصمة الإصبع أو القفل الحيوي في إعدادات هاتف Android أولًا.'
        );
        return;
      }
      const res = await authenticateWithBiometrics();
      if (!res.success) {
        if (res.error) Alert.alert('تعذر التفعيل', res.error);
        return;
      }
    }
    await toggleBiometric(nextVal);
  };

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Backup & Restore Prominent Section */}
        <Card style={[styles.sectionCard, { borderColor: colors.primarySoft }]}>
          <View style={styles.sectionHeader}>
            <Ionicons name="shield-outline" size={21} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              النسخ الاحتياطي والاستعادة
            </Text>
          </View>

          <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
            {settings.lastBackupAt
              ? `آخر نسخة احتياطية: ${formatDateTimeArabic(settings.lastBackupAt)}`
              : 'لم تقم بإنشاء نسخة احتياطية بعد. يُنصح بإنشاء نسخة خارج التطبيق دوريًا.'}
          </Text>

          <Button
            title="إدارة النسخ الاحتياطي والاستعادة"
            icon="cloud-done-outline"
            onPress={() => navigation.navigate('BackupRestore')}
          />
        </Card>

        {/* Security & App Lock */}
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Ionicons name="lock-closed-outline" size={21} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              الأمان وقفل التطبيق
            </Text>
          </View>

          <View style={[styles.settingRow, { borderBottomColor: colors.border }]}>
            <View style={styles.settingTextWrap}>
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                {biometricCapability.label}
              </Text>
              <Text style={[styles.settingHint, { color: colors.textMuted }]}>
                {biometricCapability.available
                  ? 'فتح التطبيق بسرعة باستخدام المصادقة الحيوية'
                  : 'غير مفعّلة أو غير مدعومة على هذا الجهاز'}
              </Text>
            </View>
            <Switch
              value={biometricEnabled}
              onValueChange={(val) => void handleToggleBiometric(val)}
              disabled={!biometricCapability.available}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <Text style={[styles.subLabel, { color: colors.text }]}>
            القفل التلقائي عند الخروج من التطبيق
          </Text>
          <View style={styles.lockOptionsList}>
            {AUTO_LOCK_OPTIONS.map((opt) => {
              const active = settings.autoLockTimeoutSec === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() =>
                    void setAutoLockTimeout(opt.value as AutoLockTimeoutSec)
                  }
                  style={[
                    styles.lockOptionRow,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: active ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.lockOptionText,
                      { color: active ? colors.primary : colors.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={19} color={colors.primary} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          <Button
            title="تغيير رمز PIN"
            icon="key-outline"
            variant="secondary"
            onPress={() => navigation.navigate('PinSetup', { mode: 'change' })}
          />
        </Card>

        {/* Version & Developer Credit */}
        <View style={styles.footerCredits}>
          <Text style={[styles.footerVersion, { color: colors.textMuted }]}>
            الإصدار  1.0.0
          </Text>
          <Text style={[styles.footerDev, { color: colors.textSecondary }]}>
            Developed by : Eng. Abdulqader Abobakr
          </Text>
        </View>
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
  sectionHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  sectionSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: spacing.md,
    ...rtlText,
  },
  settingRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  settingTextWrap: {
    flex: 1,
  },
  settingLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    ...rtlText,
  },
  settingHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    ...rtlText,
  },
  subLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    marginBottom: spacing.sm,
    ...rtlText,
  },
  lockOptionsList: {
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  lockOptionRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  lockOptionText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  footerCredits: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: 4,
  },
  footerVersion: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    textAlign: 'center',
  },
  footerDev: {
    fontFamily: fonts.medium,
    fontSize: 13,
    textAlign: 'center',
  },
});
