import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, ScreenContainer, TextField } from '../../components';
import {
  findCustomersByPhone,
  getCustomerById,
  updateCustomer,
} from '../../database';
import { useApp } from '../../hooks';
import { MAX_PHONE_DIGITS, sanitizePhoneInput } from '../../services';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../../theme';
import { Customer, RootStackParamList } from '../../types';

type FormRouteProp = RouteProp<RootStackParamList, 'CustomerForm'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

/**
 * Dedicated screen for editing an existing customer's profile.
 * New customers are created inline inside OrderFormScreen.
 */
export function CustomerFormScreen() {
  const { db, notifyDataChanged } = useApp();
  const { colors } = useTheme();
  const route = useRoute<FormRouteProp>();
  const navigation = useNavigation<NavProp>();
  const customerId = route.params.customerId;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [additionalPhone, setAdditionalPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [duplicates, setDuplicates] = useState<Customer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: 'تعديل بيانات العميل' });
  }, [navigation]);

  useEffect(() => {
    if (!db) return;
    (async () => {
      const existing = await getCustomerById(db, customerId);
      if (existing) {
        setName(existing.name);
        setPhone(existing.phone);
        setAdditionalPhone(existing.additionalPhone ?? '');
        setNotes(existing.notes ?? '');
      }
    })();
  }, [db, customerId]);

  useEffect(() => {
    if (!db) return;
    const trimmed = phone.trim();
    if (trimmed.length < 6) {
      setDuplicates([]);
      return;
    }
    let active = true;
    (async () => {
      const matches = await findCustomersByPhone(db, trimmed, customerId);
      if (active) {
        setDuplicates(matches);
      }
    })();
    return () => {
      active = false;
    };
  }, [db, phone, customerId]);

  const executeSave = async () => {
    if (!db) return;
    setError(null);
    try {
      setSaving(true);
      await updateCustomer(db, customerId, {
        name,
        phone,
        additionalPhone: additionalPhone || null,
        notes: notes || null,
      });
      notifyDataChanged();
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث بيانات العميل.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!db) return;
    setError(null);
    const matches = await findCustomersByPhone(db, phone, customerId);
    if (matches.length > 0) {
      const names = matches.map((m) => `• ${m.name} (${m.phone})`).join('\n');
      Alert.alert(
        'تنبيه: رقم هاتف مكرر',
        `يوجد عميل آخر مسجل بنفس الرقم مسبقًا:\n${names}\n\nهل تريد المتابعة وحفظ التعديل رغم ذلك؟`,
        [
          { text: 'تراجع', style: 'cancel' },
          { text: 'نعم، احفظ التعديل', onPress: () => void executeSave() },
        ]
      );
      return;
    }
    Alert.alert('تأكيد التعديل', 'هل تريد حفظ التعديلات على بيانات هذا العميل؟', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حفظ التعديلات', onPress: () => void executeSave() },
    ]);
  };

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']} keyboardAware>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <Card>
          <TextField
            label="الاسم الكامل"
            required
            value={name}
            onChangeText={setName}
            placeholder="مثال: أحمد محمد الصالح"
          />

          <TextField
            label="رقم الجوال"
            required
            value={phone}
            onChangeText={(text) => setPhone(sanitizePhoneInput(text))}
            keyboardType="number-pad"
            maxLength={MAX_PHONE_DIGITS}
            placeholder="مثال: 777123456"
            hint={`أرقام فقط — بحد أقصى ${MAX_PHONE_DIGITS} أرقام (${phone.length}/${MAX_PHONE_DIGITS})`}
          />

          {duplicates.length > 0 ? (
            <View style={[styles.warningBox, { backgroundColor: colors.warningSoft }]}>
              <Ionicons name="warning-outline" size={20} color={colors.warning} />
              <View style={styles.warningBody}>
                <Text style={[styles.warningTitle, { color: colors.warning }]}>
                  تنبيه: احتمال وجود عميل مكرر
                </Text>
                <Text style={[styles.warningText, { color: colors.text }]}>
                  هذا الرقم مسجل مسبقًا للعميل:{' '}
                  {duplicates.map((d) => `${d.name} (${d.phone})`).join('، ')}. يمكنك
                  المتابعة والحفظ إذا كنت ترغب في ذلك.
                </Text>
              </View>
            </View>
          ) : null}

          <TextField
            label="رقم هاتف إضافي (اختياري)"
            value={additionalPhone}
            onChangeText={(text) => setAdditionalPhone(sanitizePhoneInput(text))}
            keyboardType="number-pad"
            maxLength={MAX_PHONE_DIGITS}
            placeholder="بحد أقصى 9 أرقام"
          />

          <TextField
            label="ملاحظات عامة (اختياري)"
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="مثال: يفضل الدفع بالريال السعودي، عنوان التسليم..."
          />

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}

          <Button
            title="حفظ التعديلات"
            icon="checkmark-circle-outline"
            onPress={handleSave}
            loading={saving}
            size="lg"
          />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  warningBox: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
    alignItems: 'flex-start',
  },
  warningBody: {
    flex: 1,
  },
  warningTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    ...rtlText,
  },
  warningText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 19,
    ...rtlText,
  },
  errorBox: {
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  errorText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    ...rtlText,
  },
});
