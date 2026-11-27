-- SQLite schema. Records keep exactly the five fields shared with Activity 6.
-- validation.js enforces trimmed string lengths using Activity 6's JavaScript
-- string.length rules. SQLite length() counts emoji differently and stops at NUL,
-- so duplicating those checks here would reject valid frontend-compatible text.
CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT
        CHECK (id > 0 AND id <= 9007199254740991),
    title TEXT NOT NULL
        CHECK (typeof(title) = 'text' AND title = trim(title)),
    category TEXT NOT NULL
        CHECK (typeof(category) = 'text' AND category = trim(category)),
    description TEXT NOT NULL
        CHECK (typeof(description) = 'text' AND description = trim(description)),
    status TEXT NOT NULL
        CHECK (typeof(status) = 'text'
               AND status IN ('Pending', 'In progress', 'Completed'))
);

-- This separate table remembers that initial examples were already considered.
-- Deleting the final record must never cause examples to return on restart.
CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
);
