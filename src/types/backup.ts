import { CurrencyTotal } from './domain';

export const BACKUP_FORMAT_IDENTIFIER = 'minimanaging-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface RawCustomerRow {
  id: number;
  name: string;
  phone: string;
  additional_phone: string | null;
  notes: string | null;
  is_archived: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RawOrderRow {
  id: number;
  customer_id: number;
  order_title?: string;
  order_details: string;
  quantity?: number;
  notes: string | null;
  total_amount: number;
  currency: string;
  delivery_status: string;
  order_date: string;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
}

export interface RawOrderItemRow {
  id: number;
  order_id: number;
  title: string;
  quantity: number;
  unit_price: number | null;
  notes: string | null;
  sort_order: number;
  created_at: string;
}

export interface RawPaymentRow {
  id: number;
  order_id: number;
  amount: number;
  currency: string;
  payment_method: string;
  payment_date: string;
  notes: string | null;
  transaction_type: string;
  is_voided: number;
  voided_at: string | null;
  void_reason: string | null;
  related_payment_id: number | null;
  created_at: string;
}

export interface RawOrderStatusHistoryRow {
  id: number;
  order_id: number;
  old_status: string | null;
  new_status: string;
  note: string | null;
  changed_at: string;
}

export interface RawSettingRow {
  key: string;
  value: string;
  updated_at: string;
}

export interface BackupPayload {
  customers: RawCustomerRow[];
  orders: RawOrderRow[];
  order_items: RawOrderItemRow[];
  payments: RawPaymentRow[];
  order_status_history: RawOrderStatusHistoryRow[];
  settings: RawSettingRow[];
}

export interface BackupKdfMetadata {
  algorithm: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
}

export interface BackupCipherMetadata {
  algorithm: 'AES-256-GCM';
  iv: string;
}

export interface BackupEnvelopeBase {
  format: typeof BACKUP_FORMAT_IDENTIFIER;
  formatVersion: number;
  appVersion: string;
  schemaVersion: number;
  createdAt: string;
  checksum: string;
}

export interface PlainBackupEnvelope extends BackupEnvelopeBase {
  encrypted: false;
  payload: BackupPayload;
}

export interface EncryptedBackupEnvelope extends BackupEnvelopeBase {
  encrypted: true;
  kdf: BackupKdfMetadata;
  cipher: BackupCipherMetadata;
  payload: string;
}

export type BackupEnvelope = PlainBackupEnvelope | EncryptedBackupEnvelope;

export interface BackupSummary {
  customersCount: number;
  ordersCount: number;
  deliveredOrdersCount: number;
  undeliveredOrdersCount: number;
  paymentsCount: number;
  remainingByCurrency: CurrencyTotal[];
  createdAt: string;
  appVersion: string;
  schemaVersion: number;
  encrypted: boolean;
}

export interface ParsedBackupInspection {
  envelope: BackupEnvelope;
  requiresPassword: boolean;
  payload?: BackupPayload;
  summary?: BackupSummary;
}
