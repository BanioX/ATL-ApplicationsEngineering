import pg from 'pg';

const CONNECT_TIMEOUT_MS = 2_000;
const QUERY_TIMEOUT_MS = 5_000;
const POOL_SIZE = 5;
/** Beliebige, aber feste Nummer: verhindert, dass zwei App-Container das Schema gleichzeitig anlegen. */
const SCHEMA_LOCK = 42_042;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS issues (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL,
    area text NOT NULL,
    symptom text NOT NULL,
    answer text NOT NULL,
    step text NOT NULL DEFAULT 'gemeldet'
      CHECK (step IN ('gemeldet', 'abklaerung', 'workaround', 'geloest')),
    cause text NOT NULL DEFAULT '',
    guide text[] NOT NULL DEFAULT '{}',
    guide_version integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz
  );
  CREATE TABLE IF NOT EXISTS feedback (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issue_id integer NOT NULL REFERENCES issues (id),
    guide_version integer NOT NULL,
    helped boolean NOT NULL,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS feedback_issue ON feedback (issue_id, guide_version);
  CREATE TABLE IF NOT EXISTS events (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issue_id integer NOT NULL REFERENCES issues (id),
    text text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS events_issue ON events (issue_id);
  CREATE TABLE IF NOT EXISTS deployments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    version text NOT NULL,
    revision text NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now()
  );
`;

export function createPool(database, onError) {
  const pool = new pg.Pool({
    ...database,
    max: POOL_SIZE,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
  });
  // Ohne diesen Handler würde ein Neustart der Datenbank den App-Prozess beenden.
  pool.on('error', onError);
  return pool;
}

/** Führt mehrere Anweisungen ganz oder gar nicht aus. */
export async function inTransaction(pool, work) {
  const client = await pool.connect();
  // Ein Abbruch der Verbindung lässt die laufende Abfrage scheitern. Ohne diesen Handler würde er
  // zusätzlich den App-Prozess beenden.
  const ignoreError = () => {};
  client.on('error', ignoreError);
  const release = (isBroken) => {
    client.off('error', ignoreError);
    client.release(isBroken);
  };
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    release(false);
    return result;
  } catch (error) {
    // Bei einer abgebrochenen Verbindung scheitert auch das Zurückrollen. Dann wird sie verworfen.
    const isRolledBack = await client.query('ROLLBACK').then(() => true, () => false);
    release(!isRolledBack);
    throw error;
  }
}

/** Legt fehlende Tabellen an. Bestehende Daten bleiben unverändert. */
export function ensureSchema(pool) {
  return inTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [SCHEMA_LOCK]);
    await client.query(SCHEMA);
  });
}

/** Hält fest, wenn eine andere Version läuft als beim letzten Start. */
export async function recordDeployment(pool, { version, revision }) {
  const { rowCount } = await pool.query(
    `INSERT INTO deployments (version, revision)
     SELECT $1::text, $2::text
     WHERE NOT EXISTS (
       SELECT 1 FROM (SELECT version, revision FROM deployments ORDER BY id DESC LIMIT 1) AS last
       WHERE last.version = $1::text AND last.revision = $2::text
     )`,
    [version, revision],
  );
  return rowCount === 1;
}

export async function listDeployments(pool) {
  const { rows } = await pool.query(
    'SELECT version, revision, started_at AS "startedAt" FROM deployments ORDER BY id DESC LIMIT 20',
  );
  return rows;
}
