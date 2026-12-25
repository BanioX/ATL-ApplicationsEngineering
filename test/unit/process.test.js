import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsRework, STEPS, stepLabel, TRANSITIONS, transitionProblem } from '../../src/process.js';

const issue = (patch = {}) => ({ step: 'gemeldet', guide: [], cause: '', ...patch });

test('jeder Übergang führt zu einem bekannten Schritt', () => {
  const ids = STEPS.map((step) => step.id);
  assert.deepEqual(Object.keys(TRANSITIONS), ids);
  for (const options of Object.values(TRANSITIONS)) {
    for (const option of options) assert.ok(ids.includes(option.to));
  }
});

test('eine gemeldete Störung geht zuerst in die Abklärung', () => {
  assert.equal(transitionProblem(issue(), 'abklaerung'), null);
  assert.match(transitionProblem(issue(), 'geloest'), /nicht direkt/);
});

test('ein Workaround braucht eine Anleitung', () => {
  assert.match(transitionProblem(issue({ step: 'abklaerung' }), 'workaround'), /Anleitung/);
  assert.equal(transitionProblem(issue({ step: 'abklaerung', guide: ['Neu starten.'] }), 'workaround'), null);
});

test('eine Lösung braucht eine Ursache, Leerzeichen genügen nicht', () => {
  assert.match(transitionProblem(issue({ step: 'workaround', cause: '  ' }), 'geloest'), /Ursache/);
  assert.equal(transitionProblem(issue({ step: 'workaround', cause: 'Update' }), 'geloest'), null);
});

test('eine Anleitung wird erst ab drei Rückmeldungen beurteilt', () => {
  assert.equal(needsRework({ helped: 0, notHelped: 2 }), false);
  assert.equal(needsRework({ helped: 0, notHelped: 3 }), true);
});

test('eine Anleitung muss überarbeitet werden, wenn sie bei der Hälfte nicht hilft', () => {
  assert.equal(needsRework({ helped: 2, notHelped: 2 }), true);
  assert.equal(needsRework({ helped: 3, notHelped: 2 }), false);
});

test('ein unbekannter Schritt behält seine Kennung als Bezeichnung', () => {
  assert.equal(stepLabel('geloest'), 'Gelöst');
  assert.equal(stepLabel('fremd'), 'fremd');
});
