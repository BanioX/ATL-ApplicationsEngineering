/** Füllt eine leere Datenbank mit erfundenen Beispielen: node src/beispiele.js */
import { loadConfig } from './config.js';
import { createPool, ensureSchema, inTransaction } from './db.js';

const EXAMPLES = [
  {
    title: 'E-Mails bleiben im Postausgang',
    area: 'E-Mail',
    symptom: 'Neue Nachrichten werden nicht verschickt. Empfangen funktioniert.',
    answer: 'Wir kennen das Problem und arbeiten daran. Mit drei kurzen Schritten können Sie Ihre E-Mails schon jetzt wieder senden.',
    step: 'workaround', ageHours: 5,
    guide: ['Das E-Mail-Programm ganz schliessen.', 'Im Browser das Webmail öffnen und anmelden.', 'Die Nachricht dort nochmals senden.'],
    feedback: [true, true, true, false, true, true, true],
    problem: 'Die Person hatte kein Passwort für das Webmail.',
  },
  {
    title: 'Drucker im zweiten Stock druckt leere Seiten',
    area: 'Drucker',
    symptom: 'Der Auftrag kommt an, aber alle Seiten sind weiss.',
    answer: 'Danke für die Meldung. Bitte nutzen Sie vorerst den Drucker im ersten Stock.',
    step: 'workaround', ageHours: 27,
    guide: ['Im Druckdialog den Drucker «Stock 1» wählen.', 'Den Auftrag nochmals senden.'],
    feedback: [false, true, false, false],
    problem: 'Der Drucker «Stock 1» fehlt in der Auswahl.',
  },
  {
    title: 'VPN trennt nach wenigen Minuten',
    area: 'VPN',
    symptom: 'Die Verbindung bricht im Homeoffice immer wieder ab.',
    answer: 'Wir klären die Ursache gerade ab und melden uns heute noch bei Ihnen.',
    step: 'abklaerung', ageHours: 2, guide: [], feedback: [],
  },
  {
    title: 'Anmeldung am Intranet dauert sehr lange',
    area: 'Intranet',
    symptom: 'Nach dem Anmelden bleibt die Seite über eine Minute weiss.',
    answer: 'Wir haben Ihre Meldung aufgenommen und prüfen, ob noch mehr Personen betroffen sind.',
    step: 'gemeldet', ageHours: 0.4, guide: [], feedback: [],
  },
  {
    title: 'Kein Ton in Videokonferenzen',
    area: 'Videokonferenz',
    symptom: 'Das Bild ist da, aber die anderen sind nicht zu hören.',
    answer: 'Das Problem ist behoben. Bitte starten Sie das Programm einmal neu.',
    step: 'geloest', ageHours: 74, resolvedHours: 49,
    cause: 'Ein Update hatte das Standardgerät für den Ton zurückgesetzt.',
    guide: ['In den Toneinstellungen das eigene Headset auswählen.', 'Mit «Testton» prüfen, ob etwas zu hören ist.'],
    feedback: [true, true, true, true],
  },
];

const HISTORY = {
  gemeldet: ['Störung gemeldet'],
  abklaerung: ['Störung gemeldet', 'Neuer Schritt: In Abklärung'],
  workaround: ['Störung gemeldet', 'Neuer Schritt: In Abklärung', 'Anleitung erfasst', 'Neuer Schritt: Workaround'],
  geloest: ['Störung gemeldet', 'Neuer Schritt: In Abklärung', 'Anleitung erfasst', 'Neuer Schritt: Workaround', 'Ursache eingetragen', 'Neuer Schritt: Gelöst'],
};

const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000);

async function insertExample(client, example) {
  const end = example.resolvedHours ?? 0;
  const { rows } = await client.query(
    `INSERT INTO issues (title, area, symptom, answer, step, cause, guide, guide_version, created_at, updated_at, resolved_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [example.title, example.area, example.symptom, example.answer, example.step, example.cause ?? '',
      example.guide, example.guide.length > 0 ? 1 : 0, hoursAgo(example.ageHours), hoursAgo(end),
      example.resolvedHours ? hoursAgo(end) : null],
  );
  const { id } = rows[0];
  const texts = HISTORY[example.step];
  const span = example.ageHours - end;
  for (const [index, text] of texts.entries()) {
    const isLast = index === texts.length - 1 && example.resolvedHours;
    const at = hoursAgo(isLast ? end : example.ageHours - (span * index) / (texts.length + 1));
    await client.query('INSERT INTO events (issue_id, text, created_at) VALUES ($1, $2, $3)', [id, text, at]);
  }
  let isNoteOpen = Boolean(example.problem);
  for (const helped of example.feedback) {
    const note = !helped && isNoteOpen ? example.problem : '';
    if (note) isNoteOpen = false;
    await client.query('INSERT INTO feedback (issue_id, guide_version, helped, note) VALUES ($1, 1, $2, $3)', [id, helped, note]);
  }
}

const pool = createPool(loadConfig().database, () => {});
try {
  await ensureSchema(pool);
  const message = await inTransaction(pool, async (client) => {
    const { rows } = await client.query('SELECT count(*)::int AS total FROM issues');
    if (rows[0].total > 0) return 'Es gibt schon Störungen. Es wurde nichts geändert.';
    for (const example of EXAMPLES) await insertExample(client, example);
    return `${EXAMPLES.length} erfundene Beispiele erfasst.`;
  });
  process.stdout.write(`${message}\n`);
} finally {
  await pool.end();
}
