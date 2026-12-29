export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS requests (
    id UUID PRIMARY KEY,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    team TEXT NOT NULL CHECK (team IN ('operations', 'finance', 'support', 'engineering')),
    priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'done')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS requests_created_at_idx ON requests (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS notes (
    id UUID PRIMARY KEY,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS notes_created_at_idx ON notes (created_at DESC)`,
];
