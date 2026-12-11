// D1 schema. Each statement MUST stay on a single line (D1 exec splits on newlines).
export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS brands (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone_number_id TEXT NOT NULL UNIQUE, waba_id TEXT, token_enc TEXT, template_name TEXT, template_lang TEXT DEFAULT 'ar', auto_reply TEXT, stop_reply TEXT, quick_replies TEXT, daily_limit INTEGER DEFAULT 250, per_minute INTEGER DEFAULT 20, created_at INTEGER);",
  "CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, brand_id INTEGER NOT NULL, name TEXT, phone TEXT NOT NULL, grp TEXT DEFAULT '', status TEXT DEFAULT 'ok', created_at INTEGER, UNIQUE(brand_id, phone));",
  "CREATE TABLE IF NOT EXISTS campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, brand_id INTEGER NOT NULL, name TEXT, grp TEXT DEFAULT '', template_name TEXT, template_lang TEXT, status TEXT DEFAULT 'draft', note TEXT, created_at INTEGER, started_at INTEGER);",
  "CREATE TABLE IF NOT EXISTS sends (id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id INTEGER NOT NULL, brand_id INTEGER NOT NULL, customer_id INTEGER NOT NULL, phone TEXT NOT NULL, status TEXT DEFAULT 'pending', wa_msg_id TEXT, error TEXT, created_at INTEGER, sent_at INTEGER);",
  "CREATE INDEX IF NOT EXISTS idx_sends_campaign ON sends(campaign_id, status);",
  "CREATE INDEX IF NOT EXISTS idx_sends_wamid ON sends(wa_msg_id);",
  "CREATE INDEX IF NOT EXISTS idx_sends_brand_sent ON sends(brand_id, sent_at);",
  "CREATE INDEX IF NOT EXISTS idx_sends_customer ON sends(customer_id, created_at);",
  "CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, brand_id INTEGER NOT NULL, phone TEXT NOT NULL, direction TEXT NOT NULL, type TEXT, body TEXT, wa_msg_id TEXT UNIQUE, status TEXT, created_at INTEGER);",
  "CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(brand_id, phone, created_at);",
  "CREATE TABLE IF NOT EXISTS conversations (brand_id INTEGER NOT NULL, phone TEXT NOT NULL, name TEXT, last_at INTEGER, last_body TEXT, last_in_at INTEGER, unread INTEGER DEFAULT 0, PRIMARY KEY (brand_id, phone));",
  "CREATE INDEX IF NOT EXISTS idx_conv_last ON conversations(brand_id, last_at);",
].join('\n');
