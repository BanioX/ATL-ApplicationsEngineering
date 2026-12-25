import { inTransaction } from './db.js';
import { needsRework, stepLabel, transitionProblem } from './process.js';

const LIST_LIMIT = 200;

const COLUMNS = `
  i.id, i.title, i.area, i.symptom, i.answer, i.step, i.cause, i.guide,
  i.guide_version AS "guideVersion", i.created_at AS "createdAt",
  i.updated_at AS "updatedAt", i.resolved_at AS "resolvedAt",
  (SELECT count(*)::int FROM feedback f
    WHERE f.issue_id = i.id AND f.guide_version = i.guide_version AND f.helped) AS "helped",
  (SELECT count(*)::int FROM feedback f
    WHERE f.issue_id = i.id AND f.guide_version = i.guide_version AND NOT f.helped) AS "notHelped"`;

/** Fachlicher Fehler mit passendem HTTP-Status und einer Meldung für die Oberfläche. */
export class IssueError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'IssueError';
    this.statusCode = statusCode;
  }
}

const withRework = (issue) => ({ ...issue, needsRework: needsRework(issue) });

const escapeLike = (word) => word.replace(/[\\%_]/g, '\\$&');

/** Jedes Suchwort muss in Titel, Bereich oder Symptom vorkommen. */
export async function listIssues(pool, search = '') {
  const words = search.split(/\s+/).filter(Boolean).map((word) => `%${escapeLike(word)}%`);
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM issues i
     WHERE NOT EXISTS (
       SELECT 1 FROM unnest($1::text[]) AS word
       WHERE concat_ws(' ', i.title, i.area, i.symptom) NOT ILIKE word
     )
     ORDER BY (i.step = 'geloest'), coalesce(i.resolved_at, i.created_at) DESC, i.id DESC
     LIMIT ${LIST_LIMIT}`,
    [words],
  );
  return rows.map(withRework);
}

async function readIssue(db, id, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM issues i WHERE i.id = $1 ${lock ? 'FOR UPDATE OF i' : ''}`,
    [id],
  );
  if (rows.length === 0) throw new IssueError(404, 'Diese Störung gibt es nicht.');
  return withRework(rows[0]);
}

export async function getIssue(pool, id) {
  const issue = await readIssue(pool, id);
  const [events, problems] = await Promise.all([
    pool.query(
      'SELECT text, created_at AS "createdAt" FROM events WHERE issue_id = $1 ORDER BY id DESC',
      [id],
    ),
    pool.query(
      `SELECT note, created_at AS "createdAt" FROM feedback
       WHERE issue_id = $1 AND guide_version = $2 AND NOT helped AND note <> ''
       ORDER BY id DESC`,
      [id, issue.guideVersion],
    ),
  ]);
  return { ...issue, events: events.rows, problems: problems.rows };
}

const addEvent = (db, id, text) =>
  db.query('INSERT INTO events (issue_id, text) VALUES ($1, $2)', [id, text]);

export async function createIssue(pool, { title, area, symptom, answer }) {
  const id = await inTransaction(pool, async (client) => {
    const { rows } = await client.query(
      'INSERT INTO issues (title, area, symptom, answer) VALUES ($1, $2, $3, $4) RETURNING id',
      [title, area, symptom, answer],
    );
    await addEvent(client, rows[0].id, 'Störung gemeldet');
    return rows[0].id;
  });
  return getIssue(pool, id);
}

function describeChanges(before, after) {
  const isGuideChanged = JSON.stringify(before.guide) !== JSON.stringify(after.guide);
  const changes = [
    before.title !== after.title && 'Titel geändert',
    before.area !== after.area && 'Bereich geändert',
    before.symptom !== after.symptom && 'Symptom geändert',
    before.answer !== after.answer && 'Auskunft geändert',
    before.cause !== after.cause && 'Ursache eingetragen',
    isGuideChanged && (before.guide.length === 0 ? 'Anleitung erfasst' : 'Anleitung überarbeitet'),
  ].filter(Boolean);
  return { isGuideChanged, changes };
}

/** Eine geänderte Anleitung bekommt eine neue Version. Ihre Rückmeldungen beginnen damit bei null. */
export async function updateIssue(pool, id, { updatedAt, ...patch }) {
  await inTransaction(pool, async (client) => {
    const before = await readIssue(client, id, { lock: true });
    if (before.updatedAt.toISOString() !== updatedAt) {
      throw new IssueError(409, 'Jemand hat diese Störung inzwischen geändert. Kopiere deine Eingaben, schliesse das Formular und bearbeite den neuen Stand.');
    }
    const after = { ...before, ...patch };
    if (before.step === 'workaround' && after.guide.length === 0) {
      throw new IssueError(409, 'Solange ein Workaround gilt, braucht es mindestens einen Schritt in der Anleitung.');
    }
    if (before.step === 'geloest' && after.cause.trim() === '') {
      throw new IssueError(409, 'Eine gelöste Störung braucht eine Ursache.');
    }
    const { isGuideChanged, changes } = describeChanges(before, after);
    if (changes.length === 0) return;
    await client.query(
      `UPDATE issues SET title = $2, area = $3, symptom = $4, answer = $5, cause = $6, guide = $7,
         guide_version = guide_version + $8, updated_at = now()
       WHERE id = $1`,
      [id, after.title, after.area, after.symptom, after.answer, after.cause, after.guide, isGuideChanged ? 1 : 0],
    );
    await addEvent(client, id, changes.join(', '));
  });
  return getIssue(pool, id);
}

export async function moveIssue(pool, id, target) {
  await inTransaction(pool, async (client) => {
    const issue = await readIssue(client, id, { lock: true });
    const problem = transitionProblem(issue, target);
    if (problem) throw new IssueError(409, problem);
    await client.query(
      `UPDATE issues SET step = $2, updated_at = now(),
         resolved_at = CASE WHEN $2 = 'geloest' THEN now() END
       WHERE id = $1`,
      [id, target],
    );
    await addEvent(client, id, `Neuer Schritt: ${stepLabel(target)}`);
  });
  return getIssue(pool, id);
}

export async function addFeedback(pool, id, { helped, note = '', guideVersion }) {
  await inTransaction(pool, async (client) => {
    const issue = await readIssue(client, id, { lock: true });
    if (issue.guide.length === 0) {
      throw new IssueError(409, 'Zu dieser Störung gibt es noch keine Anleitung.');
    }
    if (issue.guideVersion !== guideVersion) {
      throw new IssueError(409, 'Die Anleitung wurde inzwischen geändert. Bitte lies sie nochmals durch.');
    }
    await client.query(
      'INSERT INTO feedback (issue_id, guide_version, helped, note) VALUES ($1, $2, $3, $4)',
      [id, guideVersion, helped, helped ? '' : note],
    );
  });
  return getIssue(pool, id);
}
