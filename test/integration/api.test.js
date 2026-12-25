import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { ensureSchema, inTransaction, listDeployments, recordDeployment } from '../../src/db.js';
import { sample, skip, startTestApp } from './helpers.js';

test('API', { skip }, async (t) => {
  const { app, pool, send } = await startTestApp(t);
  const create = async (values = {}) => (await send('POST', '/api/issues', { ...sample, ...values })).json().issue;
  const read = async (id) => (await app.inject(`/api/issues/${id}`)).json().issue;
  const edit = async (id, values) =>
    send('PATCH', `/api/issues/${id}`, { ...values, updatedAt: (await read(id)).updatedAt });

  await t.test('meldet den Zustand und die Version', async () => {
    const response = await app.inject('/health');
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().status, 'ok');
    assert.equal(response.json().version, '9.9.9');
  });

  await t.test('schreibt nur mit gültigem Code', async () => {
    const routes = [['POST', '/api/issues'], ['PATCH', '/api/issues/1'], ['POST', '/api/issues/1/step'],
      ['POST', '/api/issues/1/feedback'], ['POST', '/api/unlock']];
    for (const [method, url] of routes) {
      assert.equal((await send(method, url, {}, {})).statusCode, 401, `${method} ${url} ohne Code`);
      assert.equal((await send(method, url, {}, { 'x-write-code': 'falsch' })).statusCode, 401, `${method} ${url} mit falschem Code`);
    }
    assert.equal((await send('POST', '/api/unlock')).statusCode, 204);
    assert.equal((await app.inject('/api/issues')).json().issues.length, 0);
  });

  await t.test('erklärt, welches Feld fehlt oder zu lang ist', async () => {
    const missing = await send('POST', '/api/issues', { ...sample, answer: undefined });
    assert.equal(missing.statusCode, 400);
    assert.match(missing.json().error.message, /Was du ihr sagst/);
    const blank = await send('POST', '/api/issues', { ...sample, title: '     ' });
    assert.match(blank.json().error.message, /Titel/);
    const long = await send('POST', '/api/issues', { ...sample, area: 'x'.repeat(41) });
    assert.match(long.json().error.message, /höchstens 40 Zeichen/);
    const unknown = await send('POST', '/api/issues', { ...sample, step: 'geloest' });
    assert.equal(unknown.statusCode, 400);
  });

  await t.test('führt eine Störung durch den ganzen Prozess', async () => {
    const { id } = await create();
    const move = (step) => send('POST', `/api/issues/${id}/step`, { step });
    assert.equal((await move('geloest')).statusCode, 409);
    assert.equal((await move('abklaerung')).json().issue.step, 'abklaerung');
    assert.match((await move('workaround')).json().error.message, /Anleitung/);
    await edit(id, { guide: ['Programm neu starten.'] });
    assert.equal((await move('workaround')).json().issue.step, 'workaround');
    assert.equal((await edit(id, { guide: [] })).statusCode, 409);
    assert.match((await move('geloest')).json().error.message, /Ursache/);
    await edit(id, { cause: 'Fehlerhaftes Update' });
    const solved = (await move('geloest')).json().issue;
    assert.ok(solved.resolvedAt);
    assert.equal((await edit(id, { cause: '' })).statusCode, 409);
    const reopened = (await move('abklaerung')).json().issue;
    assert.equal(reopened.resolvedAt, null);
    assert.equal(reopened.events.at(-1).text, 'Störung gemeldet');
    assert.equal(reopened.events.length, 7);
  });

  await t.test('schickt eine Anleitung nach schlechten Rückmeldungen zur Überarbeitung', async () => {
    const { id } = await create();
    const url = `/api/issues/${id}/feedback`;
    assert.equal((await send('POST', url, { helped: true, guideVersion: 1 })).statusCode, 409);
    await edit(id, { guide: ['Schritt eins'] });
    await send('POST', url, { helped: false, note: 'Schritt eins ist unklar', guideVersion: 1 });
    await send('POST', url, { helped: true, note: 'wird nicht gespeichert', guideVersion: 1 });
    const flagged = (await send('POST', url, { helped: false, guideVersion: 1 })).json().issue;
    assert.equal(flagged.needsRework, true);
    assert.deepEqual(flagged.problems.map((problem) => problem.note), ['Schritt eins ist unklar']);

    const reworked = (await edit(id, { guide: ['Klarerer Schritt'] })).json().issue;
    assert.equal(reworked.needsRework, false);
    assert.equal(reworked.helped + reworked.notHelped, 0);
    const stale = await send('POST', url, { helped: true, guideVersion: 1 });
    assert.match(stale.json().error.message, /inzwischen geändert/);
  });

  await t.test('ändert nichts, wenn die Werte gleich bleiben', async () => {
    const issue = await create();
    const same = (await edit(issue.id, { title: issue.title })).json().issue;
    assert.equal(same.events.length, 1);
    assert.equal(same.updatedAt, issue.updatedAt);
  });

  await t.test('überschreibt keine Änderungen, die jemand anders inzwischen gespeichert hat', async () => {
    const issue = await create();
    const url = `/api/issues/${issue.id}`;
    await edit(issue.id, { guide: ['Neuer Schritt einer anderen Person'] });
    const late = await send('PATCH', url, { title: 'Nur der Titel', guide: [], updatedAt: issue.updatedAt });
    assert.equal(late.statusCode, 409);
    assert.match(late.json().error.message, /inzwischen/);
    assert.deepEqual((await read(issue.id)).guide, ['Neuer Schritt einer anderen Person']);
    assert.equal((await send('PATCH', url, { title: 'Ohne Stand' })).statusCode, 400);
  });

  await t.test('lehnt Nullzeichen ab, statt einen Datenbankfehler zu melden', async () => {
    assert.equal((await app.inject('/api/issues?q=%00')).statusCode, 400);
    assert.equal((await send('POST', '/api/issues', { ...sample, title: 'Ein\u0000Titel' })).statusCode, 400);
  });

  await t.test('sucht nach allen Wörtern und behandelt Platzhalter als Text', async () => {
    await create({ title: 'Rabatt von 100% fehlt', area: 'Shop', symptom: 'Preis_falsch' });
    const search = async (q) => (await app.inject({ url: '/api/issues', query: { q } })).json().issues.map((issue) => issue.title);
    assert.deepEqual(await search('shop rabatt'), ['Rabatt von 100% fehlt']);
    assert.deepEqual(await search('100%'), ['Rabatt von 100% fehlt']);
    assert.deepEqual(await search('s_op'), []);
    assert.deepEqual(await search('shop drucker'), []);
  });

  await t.test('speichert HTML als gewöhnlichen Text', async () => {
    const issue = await create({ title: '<img src=x onerror=alert(1)>' });
    assert.equal(issue.title, '<img src=x onerror=alert(1)>');
  });

  await t.test('antwortet auf unbekannte Störungen und Adressen mit 404', async () => {
    assert.equal((await app.inject('/api/issues/999999')).statusCode, 404);
    assert.equal((await app.inject('/api/issues/abc')).statusCode, 400);
    assert.equal((await app.inject('/gibt-es-nicht')).statusCode, 404);
    assert.equal((await app.inject('/api/process')).json().steps.length, 4);
  });

  await t.test('liefert die Oberfläche mit strenger Content Security Policy aus', async () => {
    const response = await app.inject('/');
    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-security-policy'], /default-src 'self'/);
    assert.doesNotMatch(response.headers['content-security-policy'], /unsafe-inline/);
  });

  await t.test('hält jede neue Version genau einmal fest und behält bestehende Daten', async () => {
    const first = { version: '1.0.0', revision: 'aaa' };
    assert.equal(await recordDeployment(pool, first), true);
    assert.equal(await recordDeployment(pool, first), false);
    assert.equal(await recordDeployment(pool, { ...first, revision: 'bbb' }), true);
    const before = (await app.inject('/api/issues')).json().issues.length;
    await ensureSchema(pool);
    assert.equal((await app.inject('/api/issues')).json().issues.length, before);
    assert.deepEqual((await listDeployments(pool)).map((entry) => entry.revision), ['bbb', 'aaa']);
    assert.equal((await app.inject('/api/deployments')).json().deployments.length, 2);
  });

  await t.test('begrenzt die Schreibversuche pro Adresse', async () => {
    const attempt = () => send('POST', '/api/unlock', undefined, { 'x-write-code': 'falsch', 'cf-connecting-ip': '203.0.113.7' });
    const codes = [];
    for (let index = 0; index < 45; index += 1) codes.push((await attempt()).statusCode);
    assert.equal(codes[0], 401);
    assert.equal(codes.at(-1), 429);
  });
});

test('Healthcheck meldet 503, wenn die Datenbank weg ist', { skip }, async (t) => {
  const { app, pool } = await startTestApp(t);
  await pool.end();
  const health = await app.inject('/health');
  assert.equal(health.statusCode, 503);
  assert.equal(health.json().database, 'nicht erreichbar');
  const list = await app.inject('/api/issues');
  assert.equal(list.statusCode, 503);
  assert.match(list.json().error.message, /Datenbank antwortet gerade nicht/);
});

test('eine abgebrochene Verbindung beendet die Transaktion, aber nicht die App', { skip }, async (t) => {
  const { app, pool } = await startTestApp(t);
  await assert.rejects(inTransaction(pool, async (client) => {
    const { rows } = await client.query('SELECT pg_backend_pid() AS pid');
    await pool.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
    await wait(100);
    await client.query('SELECT 1');
  }));
  assert.equal((await app.inject('/api/issues')).statusCode, 200);
});
