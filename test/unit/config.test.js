import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig, readSecret } from '../../src/config.js';

const base = { WRITE_CODE: 'abcd', DB_PASSWORD: 'geheim' };

test('liest ein Geheimnis aus einer Datei und entfernt den Zeilenumbruch', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mainstay-'));
  t.after(() => rmSync(directory, { recursive: true }));
  const path = join(directory, 'schreibcode');
  writeFileSync(path, 'aus-der-datei\n');
  assert.equal(readSecret({ WRITE_CODE_FILE: path }, 'WRITE_CODE'), 'aus-der-datei');
});

test('bricht ohne Geheimnis mit einer klaren Meldung ab', () => {
  assert.throws(() => loadConfig({ DB_PASSWORD: 'geheim' }), /WRITE_CODE/);
  assert.throws(() => loadConfig({ WRITE_CODE: 'abcd' }), /DB_PASSWORD/);
});

test('verwendet sinnvolle Standardwerte', () => {
  const config = loadConfig(base);
  assert.equal(config.port, 8080);
  assert.equal(config.version, 'entwicklung');
  assert.equal(config.database.user, 'mainstay');
});

test('lehnt einen ungültigen Port ab', () => {
  assert.throws(() => loadConfig({ ...base, PORT: '99999' }), /PORT/);
  assert.equal(loadConfig({ ...base, PORT: '9000' }).port, 9000);
});
