/** Der Störungsprozess: Schritte, erlaubte Übergänge und Regeln ohne Datenbank. */

export const STEPS = Object.freeze([
  {
    id: 'gemeldet',
    label: 'Gemeldet',
    todo: [
      'Nachfragen, seit wann und auf welchem Gerät das Problem auftritt.',
      'Prüfen, ob mehrere Personen betroffen sind.',
      'Fachstelle informieren und die Abklärung starten.',
    ],
  },
  {
    id: 'abklaerung',
    label: 'In Abklärung',
    todo: [
      'Bei der Fachstelle den Zwischenstand erfragen.',
      'Umgehung zuerst selbst ausprobieren.',
      'Anleitung mit mindestens einem Schritt erfassen.',
    ],
  },
  {
    id: 'workaround',
    label: 'Workaround',
    todo: [
      'Anleitung Schritt für Schritt mit der Person durchgehen.',
      'Rückmelden, ob die Anleitung geholfen hat.',
      'Ursache eintragen, sobald sie bekannt ist.',
    ],
  },
  {
    id: 'geloest',
    label: 'Gelöst',
    todo: [
      'Betroffene Personen informieren.',
      'Kommt das Problem zurück, die Störung wieder öffnen.',
    ],
  },
]);

export const TRANSITIONS = Object.freeze({
  gemeldet: [{ to: 'abklaerung', label: 'Abklärung starten' }],
  abklaerung: [
    { to: 'workaround', label: 'Workaround freigeben' },
    { to: 'geloest', label: 'Als gelöst abschliessen' },
  ],
  workaround: [
    { to: 'geloest', label: 'Als gelöst abschliessen' },
    { to: 'abklaerung', label: 'Zurück in die Abklärung' },
  ],
  geloest: [{ to: 'abklaerung', label: 'Wieder öffnen' }],
});

/** Ab so vielen Rückmeldungen wird eine Anleitung beurteilt. */
export const REWORK_MIN_FEEDBACK = 3;
/** Ab diesem Anteil «hat nicht geholfen» muss die Anleitung überarbeitet werden. */
export const REWORK_FAILURE_RATE = 0.5;

export function stepLabel(id) {
  return STEPS.find((step) => step.id === id)?.label ?? id;
}

/** Gibt den Grund zurück, warum ein Schritt nicht möglich ist, sonst null. */
export function transitionProblem(issue, target) {
  const isAllowed = (TRANSITIONS[issue.step] ?? []).some((option) => option.to === target);
  if (!isAllowed) {
    return `Von «${stepLabel(issue.step)}» geht es nicht direkt zu «${stepLabel(target)}».`;
  }
  if (target === 'workaround' && issue.guide.length === 0) {
    return 'Für einen Workaround braucht es zuerst eine Anleitung mit mindestens einem Schritt.';
  }
  if (target === 'geloest' && issue.cause.trim() === '') {
    return 'Trage zuerst die Ursache ein. Sie hilft, wenn das Problem wieder auftritt.';
  }
  return null;
}

export function needsRework({ helped, notHelped }) {
  const total = helped + notHelped;
  return total >= REWORK_MIN_FEEDBACK && notHelped / total >= REWORK_FAILURE_RATE;
}
