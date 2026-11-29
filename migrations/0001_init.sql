-- Chukta schema. Amounts are integers in the currency's minor unit.
-- Timestamps are Unix milliseconds. Dates of expenses are 'YYYY-MM-DD'.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  google_sub TEXT UNIQUE,
  lang TEXT NOT NULL DEFAULT 'en',
  currency TEXT NOT NULL DEFAULT 'INR',
  notify_group INTEGER NOT NULL DEFAULT 1,
  notify_expense INTEGER NOT NULL DEFAULT 1,
  notify_payment INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

-- id is the SHA-256 of the cookie token, so a database leak can't be replayed.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE email_otps (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL
);

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'other',
  currency TEXT NOT NULL DEFAULT 'INR',
  simplify INTEGER NOT NULL DEFAULT 1,
  invite_token TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);

-- A member is a seat in a group. user_id is NULL until a real person
-- claims the seat, which lets people add friends who haven't signed up.
CREATE TABLE group_members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  user_id TEXT REFERENCES users(id),
  name TEXT NOT NULL,
  email TEXT,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX group_members_user ON group_members(group_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX group_members_group ON group_members(group_id);
CREATE INDEX group_members_email ON group_members(email) WHERE user_id IS NULL;

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  currency TEXT NOT NULL,
  amount INTEGER NOT NULL,
  date TEXT NOT NULL,
  split_mode TEXT NOT NULL DEFAULT 'equal',
  -- JSON of member id -> percentage or share count, for those two split modes.
  split_inputs TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX expenses_group ON expenses(group_id);

-- One row per member involved in an expense: what they paid and what they owe.
CREATE TABLE expense_shares (
  expense_id TEXT NOT NULL REFERENCES expenses(id),
  member_id TEXT NOT NULL REFERENCES group_members(id),
  paid INTEGER NOT NULL DEFAULT 0,
  owed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (expense_id, member_id)
);
CREATE INDEX expense_shares_member ON expense_shares(member_id);

CREATE TABLE settlements (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  currency TEXT NOT NULL,
  from_member TEXT NOT NULL REFERENCES group_members(id),
  to_member TEXT NOT NULL REFERENCES group_members(id),
  amount INTEGER NOT NULL,
  date TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'other',
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX settlements_group ON settlements(group_id);

-- data is JSON describing the event, with names snapshotted at the time.
CREATE TABLE activity (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX activity_group ON activity(group_id, created_at);

-- Notification emails waiting to be sent, or already sent (sent_at set).
CREATE TABLE email_outbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  activity_id TEXT NOT NULL REFERENCES activity(id),
  created_at INTEGER NOT NULL,
  sent_at INTEGER
);
CREATE INDEX email_outbox_pending ON email_outbox(user_id) WHERE sent_at IS NULL;

-- Emails sent per UTC day, to stay inside the provider's free daily limit.
CREATE TABLE email_daily (
  day TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0
);
