/**
 * Database schema and versioned migrations for SpendLy.
 */

export interface Migration {
  version: number;
  name: string;
  up: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_schema',
    up: `
      -- Schema migrations tracker
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );

      -- Groups table
      CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL,
        icon TEXT,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      -- Rules table (for auto-tagging merchants / keywords)
      CREATE TABLE IF NOT EXISTS rules (
        id TEXT PRIMARY KEY,
        pattern TEXT NOT NULL,
        group_id TEXT NOT NULL,
        match_type TEXT NOT NULL, -- 'exact' | 'contains' | 'regex'
        priority INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
      );

      -- Banks table (SBI, Axis, etc.)
      CREATE TABLE IF NOT EXISTS banks (
        id TEXT PRIMARY KEY, -- 'sbi', 'axis'
        name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        sender_ids TEXT NOT NULL, -- JSON array of sender strings
        app_packages TEXT NOT NULL DEFAULT '[]', -- JSON array of package strings
        updated_at INTEGER NOT NULL
      );

      -- Salary Cycles table
      CREATE TABLE IF NOT EXISTS cycles (
        id TEXT PRIMARY KEY,
        start_date INTEGER NOT NULL,
        end_date INTEGER,
        salary_amount INTEGER NOT NULL DEFAULT 0, -- in paise
        opening_balance INTEGER NOT NULL DEFAULT 0, -- in paise
        status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'closed'
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      -- Closed Cycle Summaries table (permanent history after raw txn eviction)
      CREATE TABLE IF NOT EXISTS cycle_summaries (
        id TEXT PRIMARY KEY,
        cycle_id TEXT NOT NULL UNIQUE,
        start_date INTEGER NOT NULL,
        end_date INTEGER NOT NULL,
        salary_amount INTEGER NOT NULL DEFAULT 0, -- in paise
        opening_balance INTEGER NOT NULL DEFAULT 0, -- in paise
        income INTEGER NOT NULL DEFAULT 0, -- in paise
        expenses INTEGER NOT NULL DEFAULT 0, -- in paise
        savings INTEGER NOT NULL DEFAULT 0, -- in paise
        closing_balance INTEGER NOT NULL DEFAULT 0, -- in paise
        group_totals TEXT NOT NULL, -- JSON object: { [groupId]: amountInPaise }
        transaction_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE CASCADE
      );

      -- Transactions table
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        amount INTEGER NOT NULL, -- in paise
        type TEXT NOT NULL, -- 'credit' | 'debit'
        merchant TEXT NOT NULL,
        group_id TEXT,
        source TEXT NOT NULL, -- 'sms' | 'notification' | 'manual' | 'pasted'
        source_ref TEXT,
        bank_id TEXT,
        timestamp INTEGER NOT NULL, -- unix epoch millis
        cycle_id TEXT,
        raw_hash TEXT NOT NULL UNIQUE, -- unique dedupe key
        balance_after INTEGER, -- in paise
        status TEXT NOT NULL DEFAULT 'parsed', -- 'parsed' | 'needs_review'
        notes TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE SET NULL,
        FOREIGN KEY (bank_id) REFERENCES banks(id) ON DELETE SET NULL,
        FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE SET NULL
      );

      -- Goals table
      CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        target_amount INTEGER NOT NULL, -- in paise
        target_date INTEGER NOT NULL, -- unix epoch millis
        saved_amount INTEGER NOT NULL DEFAULT 0, -- in paise
        color TEXT,
        icon TEXT,
        is_completed INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      -- Goal Contributions table
      CREATE TABLE IF NOT EXISTS goal_contributions (
        id TEXT PRIMARY KEY,
        goal_id TEXT NOT NULL,
        amount INTEGER NOT NULL, -- in paise
        timestamp INTEGER NOT NULL,
        cycle_id TEXT,
        notes TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE,
        FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE SET NULL
      );

      -- Key-Value Settings table
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      -- Nudge Log table
      CREATE TABLE IF NOT EXISTS nudge_log (
        id TEXT PRIMARY KEY,
        cycle_id TEXT,
        timestamp INTEGER NOT NULL,
        threshold_amount INTEGER NOT NULL, -- in paise
        budget_remaining INTEGER NOT NULL, -- in paise
        message TEXT NOT NULL,
        goals_affected TEXT NOT NULL DEFAULT '[]', -- JSON array of goal IDs
        channel TEXT NOT NULL, -- 'notification' | 'in_app'
        created_at INTEGER NOT NULL,
        FOREIGN KEY (cycle_id) REFERENCES cycles(id) ON DELETE SET NULL
      );

      -- Indexes for fast query and range lookup
      CREATE INDEX IF NOT EXISTS idx_transactions_timestamp ON transactions(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_transactions_cycle_id ON transactions(cycle_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_group_id ON transactions(group_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_raw_hash ON transactions(raw_hash);
      CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);
      CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);

      CREATE INDEX IF NOT EXISTS idx_rules_group_id ON rules(group_id);
      CREATE INDEX IF NOT EXISTS idx_rules_priority ON rules(priority DESC);

      CREATE INDEX IF NOT EXISTS idx_cycles_status ON cycles(status);
      CREATE INDEX IF NOT EXISTS idx_cycles_start_date ON cycles(start_date DESC);

      CREATE INDEX IF NOT EXISTS idx_cycle_summaries_start_date ON cycle_summaries(start_date DESC);

      CREATE INDEX IF NOT EXISTS idx_goal_contributions_goal_id ON goal_contributions(goal_id);
      CREATE INDEX IF NOT EXISTS idx_goal_contributions_timestamp ON goal_contributions(timestamp DESC);

      CREATE INDEX IF NOT EXISTS idx_nudge_log_timestamp ON nudge_log(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_nudge_log_cycle_id ON nudge_log(cycle_id);
    `,
  },
];
