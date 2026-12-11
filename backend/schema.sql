-- Zelda Tracker backend schema. Applied by `npm run migrate`; every
-- statement is idempotent, so re-running the migration is safe.

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per collected item. Ids stay opaque strings: collection ids are the
-- collection ids from the frontend's data.js (alttp-heartpieces,
-- tp-heartpieces, oot-skulltulas, ...), item ids the piece ids within it —
-- a new collection is a data change, never a schema one.
CREATE TABLE IF NOT EXISTS progress (
  user_id INT UNSIGNED NOT NULL,
  collection_id VARCHAR(64) NOT NULL,
  item_id VARCHAR(64) NOT NULL,
  collected_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, collection_id, item_id),
  CONSTRAINT fk_progress_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
