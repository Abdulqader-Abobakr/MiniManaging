import { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import {
  Button,
  Card,
  CurrencyTotalsView,
  ScreenContainer,
  TextField,
} from '../../components';
import { setSetting } from '../../database';
import { useApp } from '../../hooks';
import {
  createBackupFileContent,
  decryptAndInspectBackup,
  deleteSafetySnapshot,
  inspectBackupContent,
  pickBackupFileFromStorage,
  restoreBackupPayload,
  saveBackupToExternalStorage,
  savePreRestoreSafetySnapshot,
  shareBackupFile,
} from '../../services';
import {
  fonts,
  radius,
  rtlRow,
  rtlText,
  rtlTextAlignEnd,
  spacing,
  useTheme,
} from '../../theme';
import {
  BackupPayload,
  BackupSummary,
  EncryptedBackupEnvelope,
} from '../../types';
import { formatDateTimeArabic, getNowIsoString } from '../../utils';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

export function BackupRestoreScreen() {
  const { db, settings, refreshSettings, notifyDataChanged } = useApp();
  const { colors } = useTheme();

  // Export state
  const [encryptEnabled, setEncryptEnabled] = useState(true);
  const [exportPassword, setExportPassword] = useState('');
  const [exportPasswordConfirm, setExportPasswordConfirm] = useState('');
  const [exporting, setExporting] = useState(false);

  // Import/Restore state
  const [importing, setImporting] = useState(false);
  const [pendingEncryptedEnvelope, setPendingEncryptedEnvelope] =
    useState<EncryptedBackupEnvelope | null>(null);
  const [decryptPassword, setDecryptPassword] = useState('');
  const [decryptError, setDecryptError] = useState<string | null>(null);

  const [pendingRestore, setPendingRestore] = useState<{
    payload: BackupPayload;
    summary: BackupSummary;
    filename: string;
  } | null>(null);
  const [restoring, setRestoring] = useState(false);

  const validateExportPasswordInputs = (): string | null => {
    if (!encryptEnabled) return null;
    if (exportPassword.length < 6) {
      Alert.alert('تنبيه', 'يرجى إدخال كلمة مرور لا تقل عن 6 أحرف لتشفير النسخة.');
      return '__INVALID__';
    }
    if (exportPassword !== exportPasswordConfirm) {
      Alert.alert('تنبيه', 'كلمتا المرور غير متطابقتين.');
      return '__INVALID__';
    }
    return exportPassword;
  };

  const handleExport = async (mode: 'saf' | 'share') => {
    if (!db) return;
    const pwd = validateExportPasswordInputs();
    if (pwd === '__INVALID__') return;

    try {
      setExporting(true);
      const { content, filename, summary } = await createBackupFileContent(db, {
        appVersion: APP_VERSION,
        password: pwd,
      });

      const res =
        mode === 'saf'
          ? await saveBackupToExternalStorage(content, filename)
          : await shareBackupFile(content, filename);

      if (res.canceled) {
        return;
      }

      const now = getNowIsoString();
      await Promise.all([
        setSetting(db, 'last_backup_at', now),
        setSetting(
          db,
          'last_backup_status',
          summary.encrypted ? 'نجح التصدير (نسخة مشفرة)' : 'نجح التصدير'
        ),
        setSetting(db, 'last_backup_filename', filename),
      ]);
      await refreshSettings();

      setExportPassword('');
      setExportPasswordConfirm('');

      Alert.alert(
        'تم إنشاء النسخة الاحتياطية بنجاح',
        `اسم الملف:\n${filename}\n\nالعملاء: ${summary.customersCount} • الطلبات: ${summary.ordersCount} • الدفعات: ${summary.paymentsCount}\n\n${
          summary.encrypted
            ? 'النسخة مشفرة بكلمة المرور التي اخترتها. احتفظ بكلمة المرور في مكان آمن لأنها غير محفوظة داخل الملف.'
            : 'تم حفظ الملف خارج مجلد التطبيق بنجاح.'
        }`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر إنشاء النسخة الاحتياطية.';
      try {
        await setSetting(db, 'last_backup_status', `فشل التصدير: ${msg}`);
        await refreshSettings();
      } catch {
        // Ignore secondary logging errors
      }
      Alert.alert('فشل إنشاء النسخة الاحتياطية', msg);
    } finally {
      setExporting(false);
    }
  };

  const handlePickAndInspect = async () => {
    try {
      setImporting(true);
      const picked = await pickBackupFileFromStorage();
      if (picked.canceled || !picked.content) {
        return;
      }

      const inspection = inspectBackupContent(picked.content);
      const filename = picked.filename ?? 'backup.mmbackup.json';

      if (inspection.requiresPassword && inspection.envelope.encrypted) {
        setDecryptPassword('');
        setDecryptError(null);
        setPendingEncryptedEnvelope(inspection.envelope);
        setPendingRestore(null);
        return;
      }

      if (inspection.payload && inspection.summary) {
        setPendingRestore({
          payload: inspection.payload,
          summary: inspection.summary,
          filename,
        });
      }
    } catch (err) {
      Alert.alert(
        'ملف غير صالح',
        err instanceof Error
          ? err.message
          : 'الملف المختار غير صالح أو تالف ولا يمكن استعادته.'
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDecryptBackup = () => {
    if (!pendingEncryptedEnvelope) return;
    setDecryptError(null);
    try {
      const { payload, summary } = decryptAndInspectBackup(
        pendingEncryptedEnvelope,
        decryptPassword
      );
      setPendingEncryptedEnvelope(null);
      setDecryptPassword('');
      setPendingRestore({
        payload,
        summary,
        filename: 'نسخة احتياطية مشفرة',
      });
    } catch (err) {
      setDecryptError(
        err instanceof Error
          ? err.message
          : 'كلمة المرور غير صحيحة أو الملف تالف.'
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!db || !pendingRestore) return;
    let snapshotUri: string | null = null;
    try {
      setRestoring(true);
      const summary = await restoreBackupPayload(
        db,
        pendingRestore.payload,
        {
          createdAt: pendingRestore.summary.createdAt,
          appVersion: pendingRestore.summary.appVersion,
          schemaVersion: pendingRestore.summary.schemaVersion,
          encrypted: pendingRestore.summary.encrypted,
        },
        {
          onCreateSafetySnapshot: async (json) => {
            snapshotUri = await savePreRestoreSafetySnapshot(json);
          },
        }
      );

      // Remove temporary unencrypted pre-restore snapshot once atomic restore succeeded
      deleteSafetySnapshot(snapshotUri);

      setPendingRestore(null);
      await refreshSettings();
      notifyDataChanged();

      Alert.alert(
        'تمت الاستعادة بنجاح',
        `تم استعادة كافة بيانات المتجر:\n• العملاء: ${summary.customersCount}\n• الطلبات: ${summary.ordersCount} (منجزة: ${summary.deliveredOrdersCount} • غير مسلمة: ${summary.undeliveredOrdersCount})\n• سجلات الدفع: ${summary.paymentsCount}\n\nملاحظة: رمز PIN والبصمة لهذا الهاتف بقيت كما هي دون تغيير.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'حدث خطأ أثناء الاستعادة. بقيت بياناتك الحالية محمية ولم تتغير.';
      try {
        await setSetting(db, 'last_restore_status', `فشلت الاستعادة: ${msg}`);
        await refreshSettings();
      } catch {
        // ignore
      }
      Alert.alert('فشلت الاستعادة (بياناتك الحالية آمنة)', msg);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']} keyboardAware>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            حالة النسخ الاحتياطي والاستعادة
          </Text>

          <View style={[styles.statusRow, { borderBottomColor: colors.border }]}>
            <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
              تاريخ آخر نسخة احتياطية
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {settings.lastBackupAt
                ? formatDateTimeArabic(settings.lastBackupAt)
                : 'لم يتم إنشاء نسخة بعد'}
            </Text>
          </View>

          <View style={[styles.statusRow, { borderBottomColor: colors.border }]}>
            <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
              حالة آخر عملية نسخ احتياطي
            </Text>
            <Text style={[styles.statusValue, { color: colors.primary }]}>
              {settings.lastBackupStatus ?? '—'}
            </Text>
          </View>

          {settings.lastBackupFilename ? (
            <View style={[styles.statusRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
                آخر ملف مُصدَّر
              </Text>
              <Text
                style={[styles.statusValue, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {settings.lastBackupFilename}
              </Text>
            </View>
          ) : null}

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
              حالة آخر عملية استعادة
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {settings.lastRestoreStatus
                ? `${settings.lastRestoreStatus}${
                    settings.lastRestoreAt
                      ? ` (${formatDateTimeArabic(settings.lastRestoreAt)})`
                      : ''
                  }`
                : 'لم تُجرَ عملية استعادة بعد'}
            </Text>
          </View>
        </Card>

        <Card style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <Ionicons name="cloud-upload-outline" size={22} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0 }]}>
              إنشاء نسخة احتياطية
            </Text>
          </View>

          <Text style={[styles.desc, { color: colors.textSecondary }]}>
            يتم تصدير جميع العملاء والطلبات والملاحظات وحالات التسليم والدفعات وسجلات
            التغييرات والإعدادات غير السرية في ملف مستقل يُحفظ خارج مجلد التطبيق ليبقى آمنًا
            حتى بعد حذف التطبيق.
          </Text>

          <View style={[styles.switchRow, { backgroundColor: colors.surfaceAlt }]}>
            <View style={styles.switchTextWrap}>
              <Text style={[styles.switchTitle, { color: colors.text }]}>
                تشفير النسخة بكلمة مرور (AES-256-GCM)
              </Text>
              <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                موصى به لحماية بيانات العملاء والمدفوعات عند نقل الملف
              </Text>
            </View>
            <Switch
              value={encryptEnabled}
              onValueChange={setEncryptEnabled}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          {encryptEnabled ? (
            <View style={styles.passwordWrap}>
              <TextField
                label="كلمة مرور النسخة الاحتياطية"
                required
                secureTextEntry
                value={exportPassword}
                onChangeText={setExportPassword}
                placeholder="6 أحرف على الأقل"
              />
              <TextField
                label="تأكيد كلمة المرور"
                required
                secureTextEntry
                value={exportPasswordConfirm}
                onChangeText={setExportPasswordConfirm}
                placeholder="أعد كتابة كلمة المرور"
                hint="لا يتم حفظ كلمة المرور داخل ملف النسخة الاحتياطية؛ تذكّرها جيدًا."
              />
            </View>
          ) : null}

          <View style={styles.btnStack}>
            <Button
              title="إنشاء نسخة احتياطية"
              icon="folder-open-outline"
              onPress={() => void handleExport('saf')}
              loading={exporting}
              size="lg"
            />
            <Button
              title="أو مشاركة النسخة عبر تطبيقات النقل"
              icon="share-social-outline"
              variant="ghost"
              size="sm"
              onPress={() => void handleExport('share')}
              disabled={exporting}
            />
          </View>
        </Card>

        <Card style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <Ionicons name="refresh-circle-outline" size={22} color={colors.info} />
            <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0 }]}>
              استعادة نسخة احتياطية
            </Text>
          </View>

          <Text style={[styles.desc, { color: colors.textSecondary }]}>
            اختر ملف نسخة احتياطية سبق إنشاؤه من التطبيق. سيتم التحقق من سلامة الملف وعرض
            ملخص كامل للبيانات قبل استبدال البيانات الحالية.
          </Text>

          <Button
            title="استعادة نسخة احتياطية"
            icon="download-outline"
            variant="outline"
            onPress={() => void handlePickAndInspect()}
            loading={importing}
            size="lg"
          />
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            تعليمات نقل البيانات إلى هاتف Android آخر
          </Text>
          <View style={styles.stepsList}>
            {[
              '1. على الهاتف القديم: اضغط «إنشاء نسخة احتياطية» واختر مجلد التنزيلات أو المستندات أو بطاقة الذاكرة.',
              '2. انقل ملف النسخة الاحتياطية (.mmbackup.json) إلى الهاتف الجديد عبر كابل USB أو بطاقة ذاكرة أو البلوتوث (دون الحاجة إلى إنترنت).',
              '3. ثبّت التطبيق على الهاتف الجديد وأعدّ رمز PIN الجديد والبصمة الخاصة بالهاتف الجديد.',
              '4. افتح الإعدادات ← النسخ الاحتياطي والاستعادة ← «استعادة نسخة احتياطية» وحدد الملف المنقول.',
              '5. أدخل كلمة المرور إذا كانت النسخة مشفرة، راجع الملخص، ثم أكّد الاستعادة لتظهر كل بيانات متجرك فورًا.',
            ].map((step, i) => (
              <Text key={i} style={[styles.stepText, { color: colors.textSecondary }]}>
                {step}
              </Text>
            ))}
          </View>
        </Card>
      </ScrollView>

      {/* Decrypt Password Modal */}
      <Modal
        visible={pendingEncryptedEnvelope !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingEncryptedEnvelope(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <Card style={styles.modalCard}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              نسخة احتياطية مشفرة
            </Text>
            <Text style={[styles.desc, { color: colors.textSecondary }]}>
              هذا الملف محمي بكلمة مرور. أدخل كلمة المرور لفك التشفير ومعاينة محتوى النسخة
              قبل الاستعادة.
            </Text>
            <TextField
              label="كلمة المرور"
              required
              secureTextEntry
              value={decryptPassword}
              onChangeText={setDecryptPassword}
              placeholder="أدخل كلمة مرور النسخة"
              error={decryptError}
            />
            <View style={styles.modalBtns}>
              <Button
                title="فك التشفير والمعاينة"
                onPress={handleDecryptBackup}
                style={styles.flexBtn}
              />
              <Button
                title="إلغاء"
                variant="outline"
                onPress={() => setPendingEncryptedEnvelope(null)}
              />
            </View>
          </Card>
        </View>
      </Modal>

      {/* Restore Preview & Confirmation Modal */}
      <Modal
        visible={pendingRestore !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!restoring) {
            setPendingRestore(null);
          }
        }}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          {pendingRestore ? (
            <Card style={styles.modalCard}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                ملخص النسخة الاحتياطية قبل الاستعادة
              </Text>
              <Text style={[styles.metaSmall, { color: colors.textMuted }]}>
                تاريخ النسخة: {formatDateTimeArabic(pendingRestore.summary.createdAt)} •
                الإصدار {pendingRestore.summary.appVersion}
              </Text>

              <View style={[styles.previewBox, { backgroundColor: colors.surfaceAlt }]}>
                <PreviewRow
                  label="عدد العملاء"
                  value={String(pendingRestore.summary.customersCount)}
                />
                <PreviewRow
                  label="إجمالي الطلبات"
                  value={String(pendingRestore.summary.ordersCount)}
                />
                <PreviewRow
                  label="الطلبات المنجزة"
                  value={String(pendingRestore.summary.deliveredOrdersCount)}
                />
                <PreviewRow
                  label="الطلبات غير المسلمة"
                  value={String(pendingRestore.summary.undeliveredOrdersCount)}
                />
                <PreviewRow
                  label="عدد سجلات الدفع"
                  value={String(pendingRestore.summary.paymentsCount)}
                />
                <View style={styles.previewRemainingRow}>
                  <Text style={[styles.previewLabel, { color: colors.textSecondary }]}>
                    إجمالي المبالغ المستحقة
                  </Text>
                  <CurrencyTotalsView
                    totals={pendingRestore.summary.remainingByCurrency}
                    defaultCurrency={settings.defaultCurrency}
                    color={colors.danger}
                    fontSize={13}
                  />
                </View>
              </View>

              <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
                <Ionicons name="warning-outline" size={20} color={colors.warning} />
                <Text style={[styles.warnText, { color: colors.text }]}>
                  سيتم استبدال جميع البيانات الحالية بالبيانات الموجودة في هذه النسخة داخل
                  عملية ذرية آمنة بعد حفظ نسخة أمان مؤقتة. لن يتغير رمز PIN أو البصمة.
                </Text>
              </View>

              <View style={styles.modalBtns}>
                <Button
                  title="تأكيد الاستعادة والاستبدال"
                  variant="danger"
                  onPress={() => void handleConfirmRestore()}
                  loading={restoring}
                  style={styles.flexBtn}
                />
                <Button
                  title="إلغاء"
                  variant="outline"
                  disabled={restoring}
                  onPress={() => setPendingRestore(null)}
                />
              </View>
            </Card>
          ) : null}
        </View>
      </Modal>
    </ScreenContainer>
  );
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.previewRow}>
      <Text style={[styles.previewLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.previewValue, { color: colors.text }]}>{value}</Text>
    </View>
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
  cardHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginBottom: spacing.sm,
    ...rtlText,
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 21,
    marginBottom: spacing.md,
    ...rtlText,
  },
  statusRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  statusLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  statusValue: {
    fontFamily: fonts.bold,
    fontSize: 12,
    flexShrink: 1,
    textAlign: rtlTextAlignEnd,
  },
  switchRow: {
    flexDirection: rtlRow,
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  switchTextWrap: {
    flex: 1,
  },
  switchTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    ...rtlText,
  },
  switchSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    marginTop: 2,
    ...rtlText,
  },
  passwordWrap: {
    marginBottom: spacing.xs,
  },
  btnStack: {
    gap: spacing.sm,
  },
  stepsList: {
    gap: spacing.sm,
  },
  stepText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 21,
    ...rtlText,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
  },
  metaSmall: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginBottom: spacing.md,
    ...rtlText,
  },
  previewBox: {
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  previewRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewRemainingRow: {
    flexDirection: rtlRow,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  previewLabel: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  previewValue: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  warnBox: {
    flexDirection: rtlRow,
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
    alignItems: 'flex-start',
  },
  warnText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 19,
    ...rtlText,
  },
  modalBtns: {
    flexDirection: rtlRow,
    gap: spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
