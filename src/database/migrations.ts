import { DatabaseExecutor } from './client';
import { DEFAULT_CURRENCY, getNowIsoString } from '../utils';

export const CURRENT_SCHEMA_VERSION = 3;

interface Migration {
  version: number;
  name: string;
  up: (db: DatabaseExecutor) => Promise<void>;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_schema',
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS customers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          additional_phone TEXT,
          notes TEXT,
          is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
          archived_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_id INTEGER NOT NULL,
          order_details TEXT NOT NULL,
          notes TEXT,
          total_amount INTEGER NOT NULL CHECK (total_amount > 0),
          currency TEXT NOT NULL,
          delivery_status TEXT NOT NULL DEFAULT 'not_delivered'
            CHECK (delivery_status IN ('not_delivered', 'delivered')),
          order_date TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          delivered_at TEXT,
          FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS order_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER NOT NULL,
          title TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
          unit_price INTEGER CHECK (unit_price IS NULL OR unit_price >= 0),
          notes TEXT,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS payments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER NOT NULL,
          amount INTEGER NOT NULL CHECK (amount != 0),
          currency TEXT NOT NULL,
          payment_method TEXT NOT NULL DEFAULT 'cash',
          payment_date TEXT NOT NULL,
          notes TEXT,
          transaction_type TEXT NOT NULL DEFAULT 'payment'
            CHECK (transaction_type IN ('payment', 'adjustment', 'refund')),
          is_voided INTEGER NOT NULL DEFAULT 0 CHECK (is_voided IN (0, 1)),
          voided_at TEXT,
          void_reason TEXT,
          related_payment_id INTEGER,
          created_at TEXT NOT NULL,
          FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT,
          FOREIGN KEY (related_payment_id) REFERENCES payments(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS order_status_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER NOT NULL,
          old_status TEXT CHECK (old_status IS NULL OR old_status IN ('not_delivered', 'delivered')),
          new_status TEXT NOT NULL CHECK (new_status IN ('not_delivered', 'delivered')),
          note TEXT,
          changed_at TEXT NOT NULL,
          FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          key TEXT NOT NULL UNIQUE,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
        CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
        CREATE INDEX IF NOT EXISTS idx_customers_archived ON customers(is_archived);

        CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
        CREATE INDEX IF NOT EXISTS idx_orders_delivery_status ON orders(delivery_status);
        CREATE INDEX IF NOT EXISTS idx_orders_order_date ON orders(order_date);
        CREATE INDEX IF NOT EXISTS idx_orders_delivered_at ON orders(delivered_at);
        CREATE INDEX IF NOT EXISTS idx_orders_currency ON orders(currency);

        CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

        CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id);
        CREATE INDEX IF NOT EXISTS idx_payments_payment_date ON payments(payment_date);
        CREATE INDEX IF NOT EXISTS idx_payments_is_voided ON payments(is_voided);

        CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON order_status_history(order_id);
      `);

      const now = getNowIsoString();
      const defaults: [string, string][] = [
        ['theme_mode', 'light'],
        ['default_currency', DEFAULT_CURRENCY],
        ['auto_lock_timeout_sec', '60'],
      ];

      for (const [key, value] of defaults) {
        await db.runAsync(
          `INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?);`,
          [key, value, now]
        );
      }
    },
  },
  {
    version: 2,
    name: '002_order_title_and_quantity',
    up: async (db) => {
      await db.execAsync(`
        ALTER TABLE orders ADD COLUMN order_title TEXT NOT NULL DEFAULT '';
        ALTER TABLE orders ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1;
        UPDATE orders SET order_title = order_details WHERE order_title = '';
      `);
    },
  },
  {
    version: 3,
    name: '003_scale_performance_indexes',
    up: async (db) => {
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_payments_order_voided
          ON payments(order_id, is_voided, amount);
        CREATE INDEX IF NOT EXISTS idx_payments_voided_date
          ON payments(is_voided, payment_date, currency, amount);
        CREATE INDEX IF NOT EXISTS idx_orders_delivery_date
          ON orders(delivery_status, order_date DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_orders_delivery_delivered
          ON orders(delivery_status, delivered_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_customers_additional_phone
          ON customers(additional_phone);
      `);
    },
  },
];

export async function runMigrations(db: DatabaseExecutor): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  try {
    await db.execAsync('PRAGMA busy_timeout = 5000;');
    await db.execAsync('PRAGMA journal_mode = WAL;');
    await db.execAsync('PRAGMA synchronous = NORMAL;');
    await db.execAsync('PRAGMA temp_store = MEMORY;');
  } catch {
    // In-memory / WASM SQLite ignores some pragmas safely
  }

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC;'
  );
  const appliedSet = new Set(appliedRows.map((row) => row.version));

  for (const migration of MIGRATIONS) {
    if (!appliedSet.has(migration.version)) {
      await db.withTransactionAsync(async () => {
        await migration.up(db);
        await db.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);',
          [migration.version, migration.name, getNowIsoString()]
        );
      });
    }
  }
}

export async function getCurrentSchemaVersion(db: DatabaseExecutor): Promise<number> {
  const row = await db.getFirstAsync<{ max_version: number | null }>(
    'SELECT MAX(version) AS max_version FROM schema_migrations;'
  );
  return row?.max_version ?? CURRENT_SCHEMA_VERSION;
}
