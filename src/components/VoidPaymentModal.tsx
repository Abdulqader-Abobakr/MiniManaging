import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Payment, PaymentMethod } from '../types';
import {
  formatMoney,
  isValidDateString,
  minorToEditableString,
  parseAmountToMinor,
  PAYMENT_METHOD_LIST,
} from '../utils';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../theme';
import { Button } from './Button';
import { DateField } from './DateField';
import { TextField } from './TextField';

interface VoidPaymentModalProps {
  visible: boolean;
  payment: Payment | null;
  onClose: () => void;
  onDelete: (paymentId: number) => Promise<void>;
  onCorrect: (
    paymentId: number,
    corrected: {
      amount: number;
      paymentMethod: PaymentMethod;
      paymentDate: string;
      notes: string | null;
    }
  ) => Promise<void>;
}

/**
 * Allows editing or permanently deleting a payment with a simple confirmation alert —
 * no mandatory reason input required.
 */
export function VoidPaymentModal({
  visible,
  payment,
  onClose,
  onDelete,
  onCorrect,
}: VoidPaymentModalProps) {
  const { colors } = useTheme();
  const [amountText, setAmountText] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentDate, setPaymentDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible && payment) {
      setAmountText(minorToEditableString(Math.abs(payment.amount)));
      setPaymentMethod(payment.paymentMethod);
      setPaymentDate(payment.paymentDate);
      setNotes(payment.notes ?? '');
      setError(null);
    }
  }, [visible, payment]);

  if (!payment) return null;

  const handleSaveEdit = () => {
    setError(null);
    const parsed = parseAmountToMinor(amountText, {
      allowNegative: false,
      allowZero: false,
    });
    if (parsed === null) {
      setError('يرجى إدخال المبلغ الصحيح أكبر من صفر.');
      return;
    }
    if (!isValidDateString(paymentDate)) {
      setError('يرجى إدخال تاريخ صحيح بصيغة YYYY-MM-DD.');
      return;
    }

    Alert.alert(
      'تأكيد تعديل الدفعة',
      `هل تريد تعديل قيمة الدفعة إلى ${formatMoney(parsed, payment.currency)}؟`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تأكيد التعديل',
          onPress: async () => {
            try {
              setSubmitting(true);
              await onCorrect(payment.id, {
                amount: parsed,
                paymentMethod,
                paymentDate: paymentDate.trim(),
                notes: notes.trim() || null,
              });
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'تعذر تعديل الدفعة.');
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  };

  const handleDeletePress = () => {
    Alert.alert(
      'تأكيد حذف الدفعة',
      `هل أنت متأكد من حذف هذه الدفعة (${formatMoney(payment.amount, payment.currency)}) نهائيًا؟`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف الدفعة',
          style: 'destructive',
          onPress: async () => {
            try {
              setSubmitting(true);
              await onDelete(payment.id);
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'تعذر حذف الدفعة.');
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]}>
              تعديل أو حذف الدفعة #{payment.id}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            <TextField
              label="المبلغ"
              required
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
            />

            <Text style={[styles.label, { color: colors.text }]}>طريقة الدفع</Text>
            <View style={styles.chipsRow}>
              {PAYMENT_METHOD_LIST.map((m) => {
                const active = paymentMethod === m.value;
                return (
                  <Pressable
                    key={m.value}
                    onPress={() => setPaymentMethod(m.value)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primarySolid : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: active ? colors.primaryTextOn : colors.textSecondary,
                        },
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <DateField
              label="تاريخ الدفعة"
              required
              value={paymentDate}
              onChange={setPaymentDate}
            />

            <TextField
              label="ملاحظة (اختياري)"
              value={notes}
              onChangeText={setNotes}
            />

            {error ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            ) : null}

            <View style={styles.actionsCol}>
              <Button
                title="حفظ التعديل"
                icon="checkmark-circle-outline"
                onPress={handleSaveEdit}
                loading={submitting}
              />
              <Button
                title="حذف الدفعة نهائيًا"
                icon="trash-outline"
                variant="danger"
                onPress={handleDeletePress}
                disabled={submitting}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '88%',
  },
  header: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.lg,
    borderBottomWidth: 1,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  body: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    marginBottom: 8,
    ...rtlText,
  },
  chipsRow: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  chipText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  errorText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    marginBottom: spacing.md,
    ...rtlText,
  },
  actionsCol: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
