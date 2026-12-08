const migration = [
  `CREATE TABLE IF NOT EXISTS pv_daily (
    day TEXT NOT NULL,
    path TEXT NOT NULL,
    views INTEGER NOT NULL,
    PRIMARY KEY (day, path)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS pv_events (
    id TEXT PRIMARY KEY NOT NULL,
    expires INTEGER NOT NULL,
    day TEXT NOT NULL,
    path TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS pv_events_expires ON pv_events (expires)",
  `CREATE TABLE IF NOT EXISTS pv_tracking (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    started_at TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0
  )`,
  `INSERT OR IGNORE INTO pv_tracking (id, started_at)
    SELECT 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE EXISTS (SELECT 1 FROM counters WHERE counter_name = 'total')`,
  `CREATE TRIGGER IF NOT EXISTS pv_count_event
    AFTER INSERT ON pv_events
    BEGIN
      SELECT RAISE(ABORT, 'Existing D1 total is required')
        WHERE NOT EXISTS (SELECT 1 FROM counters WHERE counter_name = 'total');
      UPDATE counters SET value = value + 1 WHERE counter_name = 'total';
      UPDATE pv_tracking SET views = views + 1 WHERE id = 1;
      INSERT INTO pv_daily (day, path, views) VALUES (NEW.day, NEW.path, 1)
        ON CONFLICT (day, path) DO UPDATE SET views = views + 1;
    END`
];

export function japanDay(time = Date.now()) {
  return new Date(time + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isMissingTable(error, table) {
  return String(error?.message || error).includes("no such table: " + table);
}

export const totalQuery = "SELECT value AS count FROM counters WHERE counter_name = 'total'";

export async function recordView(db, id, path, now, expires) {
  const statements = () => [
    db.prepare(`INSERT INTO pv_events (id, expires, day, path) VALUES (?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING`).bind(id, expires, japanDay(now), path),
    db.prepare("DELETE FROM pv_events WHERE expires < ?").bind(now),
    db.prepare(totalQuery)
  ];

  let result;
  try {
    result = await db.batch(statements());
  } catch (error) {
    if (!isMissingTable(error, "pv_events")) throw error;
    // D1 batch is atomic. Never create or seed the legacy counters table.
    result = (await db.batch([...migration.map(sql => db.prepare(sql)), ...statements()])).slice(-3);
  }
  const count = result[2].results[0]?.count;
  if (!Number.isSafeInteger(count)) throw new Error("D1 total unavailable");
  return count;
}
