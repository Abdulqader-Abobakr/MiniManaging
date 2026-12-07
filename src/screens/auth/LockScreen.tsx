import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { BrandLogo, PinKeypad, ScreenContainer } from '../../components';
import { useApp } from '../../hooks';
import { authenticateWithBiometrics, preloadPinRecord, verifyPin } from '../../services';
import { fonts, spacing, useTheme } from '../../theme';

export function LockScreen() {
  const { unlockApp, biometricEnabled, biometricCapability } = useApp();
  const { colors } = useTheme();

  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const promptedBioRef = useRef(false);

  const canUseBiometrics = biometricEnabled && biometricCapability.available;

  const handleBiometricUnlock = useCallback(async () => {
    if (!canUseBiometrics || verifying) return;
    setError(null);
    const result = await authenticateWithBiometrics();
    if (result.success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined
      );
      unlockApp();
    } else if (result.error) {
      setError(result.error);
    }
  }, [canUseBiometrics, verifying, unlockApp]);

  useEffect(() => {
    void preloadPinRecord();
  }, []);

  useEffect(() => {
    if (canUseBiometrics && !promptedBioRef.current) {
      promptedBioRef.current = true;
      void handleBiometricUnlock();
    }
  }, [canUseBiometrics, handleBiometricUnlock]);

  const handlePinChange = async (nextPin: string) => {
    setError(null);
    setPin(nextPin);

    if (nextPin.length === 6) {
      setVerifying(true);
      try {
        const result = await verifyPin(nextPin);
        if (result.success) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined
          );
          setPin('');
          unlockApp();
        } else {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
            () => undefined
          );
          setPin('');
          setError(result.error ?? 'رمز PIN غير صحيح.');
        }
      } finally {
        setVerifying(false);
      }
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <BrandLogo variant="full" size={104} style={styles.logo} />
          <Text style={[styles.title, { color: colors.text }]}>إدارة شموخ</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            أدخل رمز PIN المكون من 6 أرقام للمتابعة
          </Text>
        </View>

        <PinKeypad
          value={pin}
          onChange={(next) => void handlePinChange(next)}
          disabled={verifying}
          showBiometric={canUseBiometrics}
          onBiometricPress={() => void handleBiometricUnlock()}
          error={error}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  header: {
    alignItems: 'center',
    marginTop: spacing.md,
  },
  logo: {
    marginBottom: spacing.md,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 23,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
  },
});
