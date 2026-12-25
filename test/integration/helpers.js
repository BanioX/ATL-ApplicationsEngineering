import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { buildApp } from '../../src/app.js';
import { createPool, ensureSchema } from '../../src/db.js';

export const CODE = 'testcode2345';
const { TEST_DB_HOST, TEST_DB_PORT = '5432', TEST_DB_USER = 'postgres', TEST_DB_PASSWORD, CI } = process.env;

if (CI && !TEST_DB_HOST) throw new Error('In der Pipeline muss TEST_DB_HOST gesetzt sein.');

/** Ohne Testdatenbank werden diese Tests sichtbar übersprungen. */
export const skip = TEST_DB_HOST ? false : 'TEST_DB_HOST ist nicht gesetzt';

const connection = {
  host: TEST_DB_HOST, port: Number(TEST_DB_PORT), user: TEST_DB_USER, password: TEST_DB_PASSWORD,
};

/** Jede Testdatei bekommt eine eigene, leere Datenbank. */
export async function startTestApp(t) {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ ...connection, database: 'postgres' });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const pool = createPool({ ...connection, database: name }, () => {});
  await ensureSchema(pool);
  const app = await buildApp({ pool, config: { version: '9.9.9', revision: 'abcdef123456', writeCode: CODE } });
  t.after(async () => {
    await app.close();
    if (!pool.ended) await pool.end();
    await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    await admin.end();
  });
  const send = (method, url, payload, headers = { 'x-write-code': CODE }) =>
    app.inject({ method, url, payload, headers });
  return { app, pool, send };
}

export const sample = {
  title: 'E-Mails bleiben im Postausgang', area: 'E-Mail', symptom: 'Senden geht nicht.', answer: 'Wir arbeiten daran.',
};
