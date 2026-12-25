import { createHash, timingSafeEqual } from 'node:crypto';

const normalize = (code) => String(code ?? '').toLowerCase().replace(/[\s-]/g, '');
const digest = (text) => createHash('sha256').update(text).digest();

/** Vergleicht den Schreibcode in konstanter Zeit. Leerzeichen, Striche und Grossschreibung zählen nicht. */
export function createWriteCodeCheck(expectedCode) {
  const expected = normalize(expectedCode);
  if (expected === '') throw new Error('Der Schreibcode darf nicht leer sein.');
  const expectedDigest = digest(expected);
  return (candidate) => timingSafeEqual(digest(normalize(candidate)), expectedDigest);
}
