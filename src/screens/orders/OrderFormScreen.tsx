import { useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  Button,
  Card,
  DateField,
  ScreenContainer,
  SearchBar,
  TextField,
} from '../../components';
import {
  createCustomer,
  createOrder,
  findCustomersByPhone,
  getCustomerById,
  getOrderById,
  listCustomersWithSummary,
  updateOrder,
} from '../../database';
import { useApp } from '../../hooks';
import { MAX_PHONE_DIGITS, sanitizePhoneInput } from '../../services';
import { fonts, radius, rtlRow, rtlText, spacing, useTheme } from '../../theme';
import {
  CurrencyCode,
  Customer,
  CustomerWithSummary,
  PaymentMethod,
  RootStackParamList,
} from '../../types';
import {
  CURRENCIES,
  getTodayDateString,
  minorToEditableString,
  normalizeDigits,
  parseAmountToMinor,
  PAYMENT_METHOD_LIST,
} from '../../utils';

type FormRouteProp = RouteProp<RootStackParamList, 'OrderForm'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

export function OrderFormScreen() {
  const { db, notifyDataChanged } = useApp();
  const { colors } = useTheme();
  const route = useRoute<FormRouteProp>();
  const navigation = useNavigation<NavProp>();

  const orderId = route.params?.orderId;
  const presetCustomerId = route.params?.customerId;
  const isEditing = orderId !== undefined;

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('existing');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [duplicatePhones, setDuplicatePhones] = useState<Customer[]>([]);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [allCustomers, setAllCustomers] = useState<CustomerWithSummary[]>([]);

  // Strictly three focused order detail fields: Title, Details, Quantity (optional)
  const [orderTitle, setOrderTitle] = useState('');
  const [orderDetails, setOrderDetails] = useState('');
  const [quantityText, setQuantityText] = useState('');

  const [totalAmountText, setTotalAmountText] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode | null>(null);
  const [showMoreCurrencies, setShowMoreCurrencies] = useState(false);
  const [currencyLocked, setCurrencyLocked] = useState(false);
  const [orderDate, setOrderDate] = useState(getTodayDateString());

  // Initial payment fields (on create)
  const [initialPaidText, setInitialPaidText] = useState('');
  const [initialPaymentMethod, setInitialPaymentMethod] =
    useState<PaymentMethod>('cash');

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    navigation.setOptions({
      title: isEditing ? `تعديل الطلب #${orderId}` : 'تسجيل طلب جديد',
    });
  }, [navigation, isEditing, orderId]);

  useEffect(() => {
    if (!db) return;
    (async () => {
      const list = await listCustomersWithSummary(db, { includeArchived: false });
      setAllCustomers(list);

      if (isEditing && orderId !== undefined) {
        const existingOrder = await getOrderById(db, orderId);
        if (existingOrder) {
          const cust = await getCustomerById(db, existingOrder.customerId);
          setSelectedCustomer(cust);
          setOrderTitle(existingOrder.orderTitle);
          setOrderDetails(existingOrder.orderDetails);
          setQuantityText(
            existingOrder.quantity !== null ? String(existingOrder.quantity) : ''
          );
          setTotalAmountText(minorToEditableString(existingOrder.totalAmount));
          setCurrency(existingOrder.currency);
          setCurrencyLocked(existingOrder.paymentsCount > 0);
          setOrderDate(existingOrder.orderDate);
          if (!CURRENCIES.find((c) => c.code === existingOrder.currency)?.isPrimary) {
            setShowMoreCurrencies(true);
          }
        }
      } else if (presetCustomerId !== undefined) {
        const cust = await getCustomerById(db, presetCustomerId);
        if (cust) {
          setSelectedCustomer(cust);
          setCustomerMode('existing');
        }
      } else if (list.length === 0) {
        setCustomerMode('new');
      }
    })();
  }, [db, isEditing, orderId, presetCustomerId]);

  useEffect(() => {
    if (!db || customerMode !== 'new') {
      setDuplicatePhones([]);
      return;
    }
    const trimmed = newCustomerPhone.trim();
    if (trimmed.length < 6) {
      setDuplicatePhones([]);
      return;
    }
    let active = true;
    (async () => {
      const matches = await findCustomersByPhone(db, trimmed);
      if (active) setDuplicatePhones(matches);
    })();
    return () => {
      active = false;
    };
  }, [db, customerMode, newCustomerPhone]);

  const executeSave = async () => {
    if (!db) return;
    setError(null);
    try {
      setSaving(true);

      let qty: number | null = null;
      const trimmedQty = normalizeDigits(quantityText).trim();
      if (trimmedQty.length > 0) {
        const parsedQty = Number(trimmedQty);
        if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
          throw new Error('يرجى إدخال كمية صحيحة (1 على الأقل) أو ترك الحقل فارغًا.');
        }
        qty = parsedQty;
      }

      if (!currency) {
        throw new Error('يرجى اختيار العملة (ريال يمني أو ريال سعودي).');
      }

      const totalMinor = parseAmountToMinor(totalAmountText, {
        allowNegative: false,
        allowZero: false,
      });
      if (totalMinor === null) {
        throw new Error('يرجى إدخال المبلغ الإجمالي المطلوب (أكبر من صفر).');
      }

      let targetCustomerId = selectedCustomer?.id ?? 0;
      if (!isEditing && customerMode === 'new') {
        const createdCustomer = await createCustomer(db, {
          name: newCustomerName,
          phone: newCustomerPhone,
        });
        targetCustomerId = createdCustomer.id;
      }

      if (!targetCustomerId) {
        throw new Error('يرجى اختيار عميل موجود أو إدخال بيانات عميل جديد.');
      }

      if (isEditing && orderId !== undefined) {
        await updateOrder(db, orderId, {
          customerId: targetCustomerId,
          orderTitle,
          orderDetails,
          quantity: qty,
          totalAmount: totalMinor,
          currency,
          orderDate,
        });
        notifyDataChanged();
        navigation.goBack();
      } else {
        let initialPayment = null;
        if (initialPaidText.trim()) {
          const paidMinor = parseAmountToMinor(initialPaidText, {
            allowNegative: false,
            allowZero: true,
          });
          if (paidMinor === null) {
            throw new Error('المبلغ المدفوع عند تسجيل الطلب غير صالح.');
          }
          if (paidMinor > 0) {
            initialPayment = {
              amount: paidMinor,
              paymentMethod: initialPaymentMethod,
              paymentDate: orderDate,
              notes: null,
            };
          }
        }

        const createdOrder = await createOrder(db, {
          customerId: targetCustomerId,
          orderTitle,
          orderDetails,
          quantity: qty,
          totalAmount: totalMinor,
          currency,
          orderDate,
          initialPayment,
        });
        notifyDataChanged();
        navigation.replace('OrderDetail', { orderId: createdOrder.id });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الطلب.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePress = () => {
    if (isEditing) {
      Alert.alert('تأكيد التعديل', 'هل تريد حفظ التعديلات على هذا الطلب؟', [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'حفظ التعديلات', onPress: () => void executeSave() },
      ]);
      return;
    }

    if (customerMode === 'new' && duplicatePhones.length > 0) {
      const names = duplicatePhones.map((d) => `• ${d.name} (${d.phone})`).join('\n');
      Alert.alert(
        'تنبيه: عميل مسجل بنفس الرقم',
        `رقم الهاتف مسجل مسبقًا للعميل:\n${names}\n\nهل تريد اختياره أم المتابعة كعميل جديد؟`,
        [
          {
            text: 'اختيار العميل الموجود',
            onPress: () => {
              setSelectedCustomer(duplicatePhones[0]);
              setCustomerMode('existing');
            },
          },
          { text: 'المتابعة كعميل جديد', onPress: () => void executeSave() },
        ]
      );
      return;
    }

    void executeSave();
  };

  const visibleCurrencies = showMoreCurrencies
    ? CURRENCIES
    : CURRENCIES.filter((c) => c.isPrimary || c.code === currency);

  const filteredPickerCustomers = allCustomers.filter((c) => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.includes(pickerSearch.trim()) ||
      (c.additionalPhone ?? '').includes(pickerSearch.trim())
    );
  });

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']} keyboardAware>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {/* Customer Card */}
        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>بيانات العميل</Text>

          {!isEditing ? (
            <View style={[styles.modeSwitch, { backgroundColor: colors.surfaceAlt }]}>
              <Pressable
                onPress={() => setCustomerMode('existing')}
                style={[
                  styles.modeOption,
                  customerMode === 'existing' && { backgroundColor: colors.surface },
                ]}
              >
                <Text
                  style={[
                    styles.modeText,
                    {
                      color:
                        customerMode === 'existing'
                          ? colors.primary
                          : colors.textSecondary,
                    },
                  ]}
                >
                  عميل موجود
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setCustomerMode('new')}
                style={[
                  styles.modeOption,
                  customerMode === 'new' && { backgroundColor: colors.surface },
                ]}
              >
                <Text
                  style={[
                    styles.modeText,
                    {
                      color:
                        customerMode === 'new' ? colors.primary : colors.textSecondary,
                    },
                  ]}
                >
                  عميل جديد
                </Text>
              </Pressable>
            </View>
          ) : null}

          {customerMode === 'existing' ? (
            <Pressable
              onPress={() => setPickerVisible(true)}
              style={[
                styles.customerSelector,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: selectedCustomer ? colors.primary : colors.border,
                },
              ]}
            >
              <View style={styles.selectorInfo}>
                {selectedCustomer ? (
                  <>
                    <Text style={[styles.selectedName, { color: colors.text }]}>
                      {selectedCustomer.name}
                    </Text>
                    <Text style={[styles.selectedPhone, { color: colors.textMuted }]}>
                      {selectedCustomer.phone}
                    </Text>
                  </>
                ) : (
                  <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
                    اضغط لاختيار عميل من القائمة...
                  </Text>
                )}
              </View>
              <Ionicons name="chevron-down" size={20} color={colors.textMuted} />
            </Pressable>
          ) : (
            <View>
              <TextField
                label="اسم العميل"
                required
                value={newCustomerName}
                onChangeText={setNewCustomerName}
                placeholder="الاسم الكامل"
              />
              <TextField
                label="رقم الجوال"
                required
                value={newCustomerPhone}
                onChangeText={(text) => setNewCustomerPhone(sanitizePhoneInput(text))}
                keyboardType="number-pad"
                maxLength={MAX_PHONE_DIGITS}
                placeholder="مثال: 777123456"
                hint={`أرقام فقط — بحد أقصى ${MAX_PHONE_DIGITS} أرقام (${newCustomerPhone.length}/${MAX_PHONE_DIGITS})`}
              />
              {duplicatePhones.length > 0 ? (
                <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
                  <Text style={[styles.warnText, { color: colors.warning }]}>
                    تنبيه: هذا الرقم مسجل مسبقًا للعميل «{duplicatePhones[0].name}».
                    يمكنك اختياره أو المتابعة.
                  </Text>
                </View>
              ) : null}
            </View>
          )}
        </Card>

        {/* Order Details Card — Strictly: Name, Details, Quantity */}
        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>تفاصيل الطلب</Text>

          <TextField
            label="اسم الطلب"
            required
            value={orderTitle}
            onChangeText={setOrderTitle}
            placeholder="مثال: حقيبة نسائية / ساعة ذكية"
          />

          <TextField
            label="تفاصيل الطلب"
            value={orderDetails}
            onChangeText={setOrderDetails}
            multiline
            placeholder="اللون، المقاس، المواصفات أو أي تفاصيل إضافية للطلب..."
          />

          <TextField
            label="الكمية (اختياري)"
            value={quantityText}
            onChangeText={(t) =>
              setQuantityText(normalizeDigits(t).replace(/\D/g, ''))
            }
            keyboardType="number-pad"
            placeholder="مثال: 1"
          />
        </Card>

        {/* Money & Date Card */}
        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            المبلغ والعملة والتاريخ
          </Text>

          <Text style={[styles.fieldLabel, { color: colors.text }]}>
            العملة<Text style={{ color: colors.danger }}> *</Text>
          </Text>
          <View style={styles.chipsRow}>
            {visibleCurrencies.map((c) => {
              const active = currency === c.code;
              return (
                <Pressable
                  key={c.code}
                  disabled={currencyLocked}
                  onPress={() => setCurrency(c.code)}
                  style={[
                    styles.currencyChip,
                    {
                      backgroundColor: active ? colors.primarySolid : colors.surfaceAlt,
                      borderColor: active ? colors.primarySolid : colors.border,
                      opacity: currencyLocked && !active ? 0.45 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.currencyChipText,
                      {
                        color: active ? colors.primaryTextOn : colors.text,
                      },
                    ]}
                  >
                    {c.nameAr} ({c.symbol})
                  </Text>
                </Pressable>
              );
            })}

          </View>
          {currencyLocked ? (
            <Text style={[styles.lockHint, { color: colors.textMuted }]}>
              تم قفل تغيير العملة لوجود دفعات مسجلة على هذا الطلب.
            </Text>
          ) : null}

          <TextField
            label="المبلغ الإجمالي المطلوب من العميل"
            required
            value={totalAmountText}
            onChangeText={setTotalAmountText}
            keyboardType="decimal-pad"
            placeholder="مثال: 25000"
          />

          <DateField
            label="تاريخ تسجيل الطلب"
            required
            value={orderDate}
            onChange={setOrderDate}
          />

          {!isEditing ? (
            <View style={[styles.initialPaySection, { borderTopColor: colors.border }]}>
              <View style={styles.initialPayHeader}>
                <Text style={[styles.cardSubTitle, { color: colors.text }]}>
                  المبلغ المدفوع
                </Text>
                {totalAmountText.trim() ? (
                  <Pressable
                    onPress={() => setInitialPaidText(totalAmountText)}
                    style={[styles.fillFullBtn, { backgroundColor: colors.successSoft }]}
                  >
                    <Text style={[styles.fillFullText, { color: colors.success }]}>
                      مدفوع بالكامل
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <TextField
                label=" (يترك فارغًا إن لم يدفع شيء)"
                value={initialPaidText}
                onChangeText={setInitialPaidText}
                keyboardType="decimal-pad"
                placeholder="0"
              />

              {initialPaidText.trim() && initialPaidText.trim() !== '0' ? (
                <>
                  <Text style={[styles.fieldLabel, { color: colors.text }]}>
                    طريقة الدفع
                  </Text>
                  <View style={styles.chipsRow}>
                    {PAYMENT_METHOD_LIST.map((m) => {
                      const active = initialPaymentMethod === m.value;
                      return (
                        <Pressable
                          key={m.value}
                          onPress={() => setInitialPaymentMethod(m.value)}
                          style={[
                            styles.currencyChip,
                            {
                              backgroundColor: active
                                ? colors.primarySolid
                                : colors.surfaceAlt,
                              borderColor: active ? colors.primarySolid : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.currencyChipText,
                              {
                                color: active
                                  ? colors.primaryTextOn
                                  : colors.textSecondary,
                              },
                            ]}
                          >
                            {m.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
            </View>
          ) : null}
        </Card>

        {error ? (
          <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
          </View>
        ) : null}

        <Button
          title={isEditing ? 'حفظ التعديلات' : 'حفظ الطلب'}
          icon="checkmark-circle-outline"
          onPress={handleSavePress}
          loading={saving}
          size="lg"
        />
      </ScrollView>

      <Modal
        visible={pickerVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setPickerVisible(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalSheet, { backgroundColor: colors.surface }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0 }]}>
                اختر عميلًا
              </Text>
              <Pressable onPress={() => setPickerVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>
            <View style={styles.modalSearchWrap}>
              <SearchBar
                value={pickerSearch}
                onChangeText={setPickerSearch}
                placeholder="ابحث بالاسم أو الهاتف..."
              />
            </View>
            <FlatList
              data={filteredPickerCustomers}
              keyExtractor={(item) => String(item.id)}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.pickerList}
              renderItem={({ item }) => {
                const isSelected = selectedCustomer?.id === item.id;
                return (
                  <Pressable
                    onPress={() => {
                      setSelectedCustomer(item);
                      setPickerVisible(false);
                    }}
                    style={[
                      styles.pickerRow,
                      {
                        borderBottomColor: colors.border,
                        backgroundColor: isSelected
                          ? colors.primarySoft
                          : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.selectorInfo}>
                      <Text style={[styles.selectedName, { color: colors.text }]}>
                        {item.name}
                      </Text>
                      <Text style={[styles.selectedPhone, { color: colors.textMuted }]}>
                        {item.phone}
                      </Text>
                    </View>
                    {isSelected ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={22}
                        color={colors.primary}
                      />
                    ) : null}
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyPicker}>
                  <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
                    لا يوجد عملاء مطابقون. يمكنك اختيار «عميل جديد» بالأعلى.
                  </Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>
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
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginBottom: spacing.md,
    ...rtlText,
  },
  cardSubTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    flex: 1,
    ...rtlText,
  },
  modeSwitch: {
    flexDirection: rtlRow,
    padding: 4,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  modeOption: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  modeText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  customerSelector: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    minHeight: 54,
  },
  selectorInfo: {
    flex: 1,
  },
  selectedName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    ...rtlText,
  },
  selectedPhone: {
    fontFamily: fonts.regular,
    fontSize: 13,
    marginTop: 2,
    ...rtlText,
  },
  placeholderText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    ...rtlText,
  },
  warnBox: {
    padding: spacing.sm,
    borderRadius: radius.sm,
    marginBottom: spacing.md,
  },
  warnText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    ...rtlText,
  },
  fieldLabel: {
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
  currencyChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  currencyChipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  lockHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: -8,
    marginBottom: spacing.md,
    ...rtlText,
  },
  initialPaySection: {
    borderTopWidth: 1,
    paddingTop: spacing.md,
    marginTop: spacing.sm,
  },
  initialPayHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  fillFullBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  fillFullText: {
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
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    height: '78%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  modalHeader: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.lg,
    borderBottomWidth: 1,
  },
  modalSearchWrap: {
    padding: spacing.md,
  },
  pickerList: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xxl,
  },
  pickerRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderRadius: radius.sm,
  },
  emptyPicker: {
    padding: spacing.xl,
    alignItems: 'center',
  },
});
