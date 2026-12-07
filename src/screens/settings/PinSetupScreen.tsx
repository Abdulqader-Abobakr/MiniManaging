import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { BrandLogo, Button, PinKeypad, ScreenContainer } from '../../components';
import { useApp } from '../../hooks';
import {
  authenticateWithBiometrics,
  changePin,
  setupPin,
  verifyPin,
} from '../../services';
import { fonts, spacing, useTheme } from '../../theme';

interface PinSetupScreenProps {
  mode: 'setup' | 'change';
  onFinished?: () => void;
}

type Step = 'current' | 'enter_new' | 'confirm_new' | 'biometric_offer';

export function PinSetupScreen({ mode, onFinished }: PinSetupScreenProps) {
  const {
    completeInitialPinSetup,
    biometricCapability,
    toggleBiometric,
    refreshSecurityState,
  } = useApp();
  const { colors } = useTheme();

  const [step, setStep] = useState<Step>(mode === 'change' ? 'current' : 'enter_new');
  const [pinInput, setPinInput] = useState('');
  const [currentPinVerified, setCurrentPinVerified] = useState('');
  const [firstNewPin, setFirstNewPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleComplete = async () => {
    if (mode === 'setup') {
      await completeInitialPinSetup();
    } else {
      await refreshSecurityState();
      onFinished?.();
    }
  };

  const handlePinChange = async (next: string) => {
    setError(null);
    setPinInput(next);

    if (next.length < 6) return;

    setBusy(true);
    try {
      if (step === 'current') {
        const res = await verifyPin(next);
        if (!res.success) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
            () => undefined
          );
          setPinInput('');
          setError(res.error ?? 'رمز PIN الحالي غير صحيح.');
          return;
        }
        setCurrentPinVerified(next);
        setPinInput('');
        setStep('enter_new');
      } else if (step === 'enter_new') {
        setFirstNewPin(next);
        setPinInput('');
        setStep('confirm_new');
      } else if (step === 'confirm_new') {
        if (next !== firstNewPin) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
            () => undefined
          );
          setPinInput('');
          setFirstNewPin('');
          setStep('enter_new');
          setError('رمزا PIN غير متطابقين. يرجى إعادة إدخال الرمز الجديد.');
          return;
        }

        if (mode === 'change') {
          await changePin(currentPinVerified, next);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined
          );
          Alert.alert('تم التحديث', 'تم تغيير رمز PIN بنجاح.');
          await handleComplete();
        } else {
          await setupPin(next);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined
          );
          if (biometricCapability.available) {
            setPinInput('');
            setStep('biometric_offer');
          } else {
            await handleComplete();
          }
        }
      }
    } catch (err) {
      setPinInput('');
      setError(err instanceof Error ? err.message : 'تعذر حفظ رمز PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnableBiometrics = async () => {
    const auth = await authenticateWithBiometrics();
    if (auth.success) {
      await toggleBiometric(true);
      await handleComplete();
    } else if (auth.error) {
      Alert.alert('تنبيه', auth.error);
    }
  };

  if (step === 'biometric_offer') {
    return (
      <ScreenContainer edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.bioOfferContainer}>
          <View style={[styles.shield, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="finger-print" size={44} color={colors.primary} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>
            تفعيل {biometricCapability.label}؟
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            يمكنك فتح التطبيق بسرعة باستخدام {biometricCapability.label} مع بقاء رمز PIN
            متاحًا دائمًا.
          </Text>
          <View style={styles.bioBtns}>
            <Button
              title={`تفعيل ${biometricCapability.label}`}
              icon="finger-print"
              size="lg"
              onPress={() => void handleEnableBiometrics()}
            />
            <Button
              title="لاحقًا (استخدام PIN فقط)"
              variant="outline"
              onPress={() => void handleComplete()}
            />
          </View>
        </View>
      </ScreenContainer>
    );
  }

  let title = 'مرحبًا بك في إدارة شموخ';
  let subtitle = 'أعدّ رمز قفل (PIN) من 6 أرقام لحماية بيانات متجرك على هذا الهاتف.';
  if (step === 'current') {
    title = 'تغيير رمز PIN';
    subtitle = 'أدخل رمز PIN الحالي أولًا للتحقق.';
  } else if (step === 'enter_new' && mode === 'change') {
    title = 'رمز PIN الجديد';
    subtitle = 'أدخل رمز PIN الجديد المكون من 6 أرقام.';
  } else if (step === 'confirm_new') {
    title = 'تأكيد رمز PIN';
    subtitle = 'أعد إدخال الأرقام الستة للتأكيد.';
  }

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          {mode === 'setup' ? (
            <BrandLogo variant="full" size={96} style={styles.logo} />
          ) : (
            <View style={[styles.shield, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="shield-checkmark" size={34} color={colors.primary} />
            </View>
          )}
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>
          {mode === 'setup' ? (
            <Text style={[styles.securityNote, { color: colors.textMuted }]}>
              يُخزَّن الرمز مشفرًا محليًا فقط ولا يُضمَّن في ملفات النسخ الاحتياطي.
            </Text>
          ) : null}
        </View>

        <PinKeypad
          value={pinInput}
          onChange={(next) => void handlePinChange(next)}
          disabled={busy}
          error={error}
        />
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  header: {
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  shield: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  logo: {
    marginBottom: spacing.md,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 21,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 22,
  },
  securityNote: {
    fontFamily: fonts.medium,
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  bioOfferContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  bioBtns: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xxl,
  },
});
