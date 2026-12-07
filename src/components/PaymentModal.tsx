import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CurrencyCode,
  PaymentMethod,
  PaymentTransactionType,
} from '../types';
import {
  formatMoney,
  getCurrencyInfo,
  getTodayDateString,
  isValidDateString,
  minorToEditableString,
  parseAmountToMinor,
  PAYMENT_METHOD_LIST,
} from '../utils';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../theme';
import { Button } from './Button';
import { DateField } from './DateField';
import { TextField } from './TextField';

interface PaymentModalProps {
  visible: boolean;
  onClose: () => void;
  orderId: number;
  currency: CurrencyCode;
  remainingAmount: number;
  onSubmit: (payload: {
    amount: number;
    paymentMethod: PaymentMethod;
    paymentDate: string;
    notes: string | null;
    transactionType: PaymentTransactionType;
  }) => Promise<void>;
}

export function PaymentModal({
  visible,
  onClose,
  orderId,
  currency,
  remainingAmount,
  onSubmit,
}: PaymentModalProps) {
  const { colors } = useTheme();
  const currencyInfo = getCurrencyInfo(currency);

  const [transactionType, setTransactionType] =
    useState<PaymentTransactionType>('payment');
  const [amountText, setAmountText] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentDate, setPaymentDate] = useState(getTodayDateString());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setTransactionType('payment');
      setAmountText(remainingAmount > 0 ? minorToEditableString(remainingAmount) : '');
      setPaymentMethod('cash');
      setPaymentDate(getTodayDateString());
      setNotes('');
      setError(null);
    }
  }, [visible, remainingAmount]);

  const handleSave = async () => {
    setError(null);
    const allowNegative = transactionType === 'adjustment';
    const parsed = parseAmountToMinor(amountText, { allowNegative, allowZero: false });
    if (parsed === null) {
      setError(
        transactionType === 'adjustment'
          ? 'يرجى إدخال مبلغ صحيح (موجب للزيادة أو سالب للخصم).'
          : 'يرجى إدخال مبلغ صحيح أكبر من صفر.'
      );
      return;
    }

    const signedAmount =
      transactionType === 'refund' ? -Math.abs(parsed) : parsed;

    if (!isValidDateString(paymentDate)) {
      setError('يرجى إدخال تاريخ صحيح بصيغة YYYY-MM-DD.');
      return;
    }

    try {
      setSubmitting(true);
      await onSubmit({
        amount: signedAmount,
        paymentMethod,
        paymentDate: paymentDate.trim(),
        notes: notes.trim() || null,
        transactionType,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ المعاملة المالية.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]}>
              معاملة مالية للطلب #{orderId}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            <View style={[styles.infoBanner, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>
                المتبقي الحالي ({currencyInfo.nameAr})
              </Text>
              <Text
                style={[
                  styles.infoAmount,
                  { color: remainingAmount > 0 ? colors.danger : colors.success },
                ]}
              >
                {formatMoney(remainingAmount, currency)}
              </Text>
            </View>

            <Text style={[styles.sectionLabel, { color: colors.text }]}>نوع المعاملة</Text>
            <View style={styles.chipsRow}>
              {(
                [
                  { value: 'payment', label: 'دفعة جديدة' },
                  { value: 'refund', label: 'استرداد للعميل' },
                  { value: 'adjustment', label: 'تعديل مالي' },
                ] as const
              ).map((opt) => {
                const active = transactionType === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      setTransactionType(opt.value);
                      setError(null);
                      if (opt.value !== 'payment') {
                        setAmountText('');
                      }
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primarySolid : colors.surfaceAlt,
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
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {transactionType === 'payment' && remainingAmount > 0 ? (
              <View style={styles.quickFillRow}>
                <Pressable
                  onPress={() => setAmountText(minorToEditableString(remainingAmount))}
                  style={[styles.quickFillBtn, { backgroundColor: colors.primarySoft }]}
                >
                  <Text style={[styles.quickFillText, { color: colors.primary }]}>
                    كامل المتبقي ({formatMoney(remainingAmount, currency)})
                  </Text>
                </Pressable>
                {remainingAmount >= 200 ? (
                  <Pressable
                    onPress={() =>
                      setAmountText(
                        minorToEditableString(Math.floor(remainingAmount / 2))
                      )
                    }
                    style={[styles.quickFillBtn, { backgroundColor: colors.surfaceAlt }]}
                  >
                    <Text style={[styles.quickFillText, { color: colors.textSecondary }]}>
                      نصف المتبقي
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <TextField
              label={
                transactionType === 'refund'
                  ? `مبلغ الاسترداد (${currencyInfo.symbol})`
                  : transactionType === 'adjustment'
                  ? `قيمة التعديل (${currencyInfo.symbol}) — استخدم (-) للخصم`
                  : `المبلغ المدفوع (${currencyInfo.symbol})`
              }
              required
              value={amountText}
              onChangeText={setAmountText}
              keyboardType={
                transactionType === 'adjustment' ? 'numbers-and-punctuation' : 'decimal-pad'
              }
              placeholder="مثال: 15000"
            />

            <Text style={[styles.sectionLabel, { color: colors.text }]}>طريقة الدفع</Text>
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
              label="ملاحظة الدفعة (اختياري)"
              value={notes}
              onChangeText={setNotes}
              placeholder="مثال: حوالة كريمي / نقدًا في المحل..."
            />

            {error ? (
              <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.footerBtns}>
              <Button
                title="حفظ المعاملة"
                onPress={handleSave}
                loading={submitting}
                variant="primary"
                style={styles.flexBtn}
              />
              <Button
                title="إلغاء"
                onPress={onClose}
                variant="outline"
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
    maxHeight: '90%',
  },
  header: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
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
  infoBanner: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  infoLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  infoAmount: {
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  sectionLabel: {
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
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  quickFillRow: {
    flexDirection: rtlRow,
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  quickFillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  quickFillText: {
    fontFamily: fonts.bold,
    fontSize: 12,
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
  footerBtns: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
