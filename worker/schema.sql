-- Optional: the Worker creates these automatically on the first request.
CREATE TABLE IF NOT EXISTS letters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_letters_created_at ON letters(created_at);
