import { cleanCode, setCode, unlock } from './api.js';
import { h } from './dom.js';

const host = document.querySelector('#dialogs');
let nextFieldId = 0;

function buildField({ name, label, hint, value = '', rows, maxLength, required = true, type = 'text' }) {
  nextFieldId += 1;
  const id = `field-${nextFieldId}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const shared = { id, name, value, maxLength, required, 'aria-describedby': hintId };
  const control = rows
    ? h('textarea', { ...shared, rows })
    : h('input', { ...shared, type, autocomplete: 'off', spellcheck: type === 'text' });
  return h('div', { class: 'field' },
    h('label', { htmlFor: id }, label, required ? null : h('span', { class: 'optional' }, ' (freiwillig)')),
    hint ? h('p', { class: 'hint', id: hintId }, hint) : null,
    control);
}

/** Öffnet ein Formular. onSubmit darf werfen: Die Meldung erscheint dann im Formular, Eingaben bleiben. */
export function openForm({ title, intro, fields, submitLabel, onSubmit }) {
  return new Promise((resolve) => {
    let isDone = false;
    const message = h('p', { class: 'form-error', role: 'alert', hidden: true });
    const submit = h('button', { class: 'button button-ink', type: 'submit' }, submitLabel);
    const form = h('form', { method: 'dialog' },
      h('h2', {}, title),
      intro ?? null,
      fields.map(buildField),
      message,
      h('div', { class: 'form-actions' },
        submit,
        h('button', { class: 'button button-plain', type: 'button', onclick: () => dialog.close() }, 'Abbrechen')));
    const dialog = h('dialog', { class: 'dialog' }, form);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      message.hidden = true;
      try {
        await onSubmit(Object.fromEntries(new FormData(form)));
        isDone = true;
        dialog.close();
      } catch (error) {
        message.textContent = error.message;
        message.hidden = false;
      } finally {
        submit.disabled = false;
      }
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(isDone);
    });
    host.append(dialog);
    dialog.showModal();
  });
}

export function askForCode() {
  return openForm({
    title: 'Schreibcode eingeben',
    intro: h('div', { class: 'hint' },
      h('p', {}, 'Lesen dürfen alle, ändern nur, wer den Code kennt. Auf dem Laptop zeigt ihn dieser Befehl:'),
      h('code', {}, 'docker compose exec app cat /run/mainstay/schreibcode')),
    fields: [{ name: 'code', label: 'Schreibcode', maxLength: 60 }],
    submitLabel: 'Freischalten',
    onSubmit: async ({ code }) => {
      const cleaned = cleanCode(code);
      await unlock(cleaned);
      setCode(cleaned);
    },
  });
}

const issueFields = (issue = {}) => [
  { name: 'title', label: 'Titel', value: issue.title, maxLength: 120 },
  { name: 'area', label: 'Bereich', hint: 'Zum Beispiel E-Mail, Drucker oder VPN', value: issue.area, maxLength: 40 },
  { name: 'symptom', label: 'Was die Person meldet', value: issue.symptom, rows: 3, maxLength: 1000 },
  { name: 'answer', label: 'Was du ihr sagst', value: issue.answer, rows: 3, maxLength: 600 },
];

export const openCreateForm = (title, onSubmit) => openForm({
  title: 'Störung erfassen',
  fields: issueFields({ title }),
  submitLabel: 'Störung erfassen',
  onSubmit,
});

const toSteps = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

export const openEditForm = (issue, onSubmit) => openForm({
  title: 'Störung bearbeiten',
  fields: [
    ...issueFields(issue),
    {
      name: 'guide', label: 'Anleitung', hint: 'Jede Zeile ist ein Schritt. Nach einer Änderung zählen die Rückmeldungen neu.',
      value: issue.guide.join('\n'), rows: 6, required: false,
    },
    { name: 'cause', label: 'Ursache', value: issue.cause, rows: 2, maxLength: 1000, required: false },
  ],
  submitLabel: 'Änderungen speichern',
  onSubmit: (values) => onSubmit({ ...values, guide: toSteps(values.guide) }),
});

export const openProblemForm = (onSubmit) => openForm({
  title: 'Was hat nicht geklappt?',
  fields: [{ name: 'note', label: 'Bemerkung', hint: 'Bitte keine Namen oder Kundendaten eintragen.', rows: 3, maxLength: 500, required: false }],
  submitLabel: 'Rückmeldung senden',
  onSubmit,
});
