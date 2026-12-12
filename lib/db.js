import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), "data");
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, "app.db");
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customer_name TEXT NOT NULL,
    item TEXT NOT NULL,
    amount REAL NOT NULL,
    concept TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending | paid | expired | failed
    payment_kind TEXT, -- qr | push
    pey_qr_id TEXT,
    pey_qr_string TEXT,
    pey_qr_image TEXT,
    pey_transaction_id TEXT,
    pey_codi_id TEXT,
    phone_number TEXT,
    fulfillment_code TEXT,
    paid_at INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    metadata_json TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_qr ON orders(pey_qr_id);
  CREATE INDEX IF NOT EXISTS idx_orders_tx ON orders(pey_transaction_id);

  CREATE TABLE IF NOT EXISTS webhook_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    received_at TEXT NOT NULL,
    event_type TEXT,
    transaction_id TEXT,
    codi_qr_id TEXT,
    signature_valid INTEGER,
    raw_body TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    processing_status TEXT NOT NULL, -- processed | duplicate | ignored | invalid
    note TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_webhook_tx ON webhook_events(transaction_id);
  CREATE INDEX IF NOT EXISTS idx_webhook_qr ON webhook_events(codi_qr_id);
`);

function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

ensureColumn("orders", "order_type", "order_type TEXT NOT NULL DEFAULT 'pickup'");
ensureColumn("orders", "notes", "notes TEXT");
ensureColumn("orders", "fulfillment_status", "fulfillment_status TEXT NOT NULL DEFAULT 'new'");
