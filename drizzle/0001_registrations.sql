CREATE TABLE registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE,
  event_id TEXT NOT NULL REFERENCES events(id), name TEXT NOT NULL, email TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('confirmed','waitlisted','cancelled')),
  checked_in_at TEXT, created_at TEXT NOT NULL, UNIQUE(event_id,email)
) STRICT;
