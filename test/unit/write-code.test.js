import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWriteCodeCheck } from '../../src/write-code.js';

test('akzeptiert den Code auch mit Strichen, Leerzeichen und Grossbuchstaben', () => {
  const isWriteCode = createWriteCodeCheck('abcd2345');
  assert.equal(isWriteCode('abcd2345'), true);
  assert.equal(isWriteCode('ABCD-2345 '), true);
});

test('lehnt falsche und fehlende Codes ab', () => {
  const isWriteCode = createWriteCodeCheck('abcd2345');
  for (const candidate of ['abcd2346', 'abcd', '', undefined, null]) {
    assert.equal(isWriteCode(candidate), false);
  }
});

test('verweigert den Betrieb mit einem leeren Code', () => {
  assert.throws(() => createWriteCodeCheck(' - '), /leer/);
});
