-- Snapshot fixture: the schema the observation mechanisms observe.

CREATE TABLE listings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL
);

CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings (id),
  guest_email TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('held', 'confirmed', 'cancelled'))
);
