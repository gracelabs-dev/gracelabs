-- Kilimanjaro live posts (from the Telegram bot) and the email digest subscribers.
CREATE TABLE posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,          -- ms since epoch
  caption TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('text', 'photo', 'video')),
  media_key TEXT,                       -- R2 key in the LIVE bucket
  thumb_key TEXT,                       -- video poster
  group_id TEXT,                        -- Telegram album (media_group_id)
  tg_message_id INTEGER UNIQUE,
  hidden INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX posts_visible ON posts (hidden, created_at);

CREATE TABLE subscribers (
  email TEXT PRIMARY KEY,
  lang TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,           -- confirm + unsubscribe link
  created_at INTEGER NOT NULL,
  mailed_at INTEGER,                    -- last confirmation email (throttle)
  confirmed_at INTEGER
);

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
