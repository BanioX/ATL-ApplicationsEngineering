/** PostgreSQL kann das Nullzeichen nicht speichern. */
const NO_NULL = { pattern: '^[^\\u0000]*$' };
const text = (minLength, maxLength) => ({ type: 'string', minLength, maxLength, pattern: '\\S', allOf: [NO_NULL] });
const optionalText = (maxLength) => ({ type: 'string', maxLength, ...NO_NULL });

const FIELDS = {
  title: text(3, 120),
  area: text(2, 40),
  symptom: text(3, 1000),
  answer: text(3, 600),
};

const body = (properties, required) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
});

const params = {
  type: 'object',
  properties: { id: { type: 'integer', minimum: 1, maximum: 2147483647 } },
  required: ['id'],
};

export const listSchema = {
  querystring: { type: 'object', properties: { q: optionalText(200) } },
};
export const readSchema = { params };
export const createSchema = { body: body(FIELDS, Object.keys(FIELDS)) };
export const updateSchema = {
  params,
  body: {
    ...body({
      ...FIELDS,
      cause: optionalText(1000),
      guide: { type: 'array', maxItems: 20, items: text(1, 400) },
      // Der Stand, den die Person beim Öffnen des Formulars gesehen hat.
      updatedAt: { type: 'string', maxLength: 30 },
    }, ['updatedAt']),
    minProperties: 2,
  },
};
export const moveSchema = {
  params,
  body: body({ step: { type: 'string', enum: ['gemeldet', 'abklaerung', 'workaround', 'geloest'] } }, ['step']),
};
export const feedbackSchema = {
  params,
  body: body({
    helped: { type: 'boolean' },
    note: optionalText(500),
    guideVersion: { type: 'integer', minimum: 1 },
  }, ['helped', 'guideVersion']),
};

const FIELD_LABELS = {
  title: 'Titel',
  area: 'Bereich',
  symptom: 'Was die Person meldet',
  answer: 'Was du ihr sagst',
  cause: 'Ursache',
  guide: 'Anleitung',
  note: 'Bemerkung',
};

/** Übersetzt den ersten Prüffehler in einen Satz, der sagt, was zu tun ist. */
export function validationMessage([problem]) {
  const field = problem.instancePath.split('/')[1] ?? problem.params?.missingProperty;
  const label = FIELD_LABELS[field];
  if (!label) return 'Die Anfrage ist ungültig.';
  switch (problem.keyword) {
    case 'maxLength': return `«${label}» darf höchstens ${problem.params.limit} Zeichen lang sein.`;
    case 'minLength': return `«${label}» braucht mindestens ${problem.params.limit} Zeichen.`;
    case 'maxItems': return `«${label}» darf höchstens ${problem.params.limit} Schritte haben.`;
    default: return `Bitte fülle «${label}» aus.`;
  }
}
