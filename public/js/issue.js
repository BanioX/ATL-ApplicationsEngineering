import { h, replaceIfChanged } from './dom.js';
import { flag } from './flags.js';
import { formatAge, formatDateTime, formatHelped, formatVersion } from './format.js';

function hoist(steps, currentId) {
  const current = steps.findIndex((step) => step.id === currentId);
  const state = (index) => (index < current ? 'past' : index === current ? 'current' : 'next');
  return h('ol', { class: 'hoist', 'aria-label': 'Stand der Störung' },
    steps.map((step, index) => h('li', { class: state(index), 'aria-current': index === current ? 'step' : undefined },
      flag(step.id), h('span', {}, step.label))));
}

const answerBlock = (issue, onCopy) => h('section', { class: 'answer' },
  h('h2', {}, 'Das sagst du'),
  h('p', {}, issue.answer),
  h('button', { class: 'button button-silver', type: 'button', onclick: () => onCopy(issue.answer) }, 'Satz kopieren'));

function feedbackBlock(issue, onFeedback) {
  return h('div', { class: 'feedback' },
    h('p', { class: 'feedback-count' }, formatHelped(issue)),
    h('div', { class: 'button-row' },
      h('button', { class: 'button button-ink', type: 'button', onclick: () => onFeedback(true) }, 'Hat geholfen'),
      h('button', { class: 'button button-plain', type: 'button', onclick: () => onFeedback(false) }, 'Hat nicht geholfen')));
}

const problemList = (issue) => (issue.problems.length === 0 ? null : h('div', { class: 'problems' },
  h('h3', {}, 'Was nicht geklappt hat'),
  h('ul', {}, issue.problems.map((problem) => h('li', {}, problem.note)))));

function guideBlock(issue, { onFeedback, onEdit }) {
  if (issue.guide.length === 0) {
    return h('section', { class: 'guide' },
      h('h2', {}, 'Anleitung'),
      h('p', { class: 'quiet' }, 'Es gibt noch keine Anleitung.'),
      h('button', { class: 'button button-plain', type: 'button', onclick: onEdit }, 'Anleitung erfassen'));
  }
  return h('section', { class: 'guide' },
    h('h2', {}, 'Anleitung'),
    issue.needsRework ? h('div', { class: 'rework' },
      h('p', {}, 'Diese Anleitung hilft zu selten und muss überarbeitet werden.'),
      h('button', { class: 'button button-ink', type: 'button', onclick: onEdit }, 'Anleitung überarbeiten')) : null,
    h('ol', { class: 'steps' }, issue.guide.map((step) => h('li', {}, step))),
    feedbackBlock(issue, onFeedback),
    problemList(issue));
}

const nextBlock = (step, transitions, onMove) => h('section', { class: 'next' },
  h('h2', {}, 'Als Nächstes'),
  h('ul', {}, step.todo.map((item) => h('li', {}, item))),
  h('div', { class: 'button-row' }, transitions.map(({ to, label }, index) =>
    h('button', { class: `button ${index === 0 ? 'button-ink' : 'button-plain'}`, type: 'button', onclick: () => onMove(to) }, label))));

const causeBlock = (issue) => (issue.cause === '' ? null : h('section', {},
  h('h2', {}, 'Ursache'), h('p', {}, issue.cause)));

const historyBlock = (issue) => h('section', { class: 'history' },
  h('h2', {}, 'Verlauf'),
  h('ol', {}, issue.events.map((event) => h('li', {},
    h('span', {}, event.text), h('time', { dateTime: event.createdAt }, formatDateTime(event.createdAt))))));

export function renderIssue(container, { issue, process, actions }) {
  const step = process.steps.find((candidate) => candidate.id === issue.step);
  replaceIfChanged(container,
    h('a', { class: 'back', href: '#' }, 'Alle Störungen'),
    hoist(process.steps, issue.step),
    h('div', { class: 'issue-head' },
      h('h1', {}, issue.title),
      h('button', { class: 'button button-plain', type: 'button', onclick: actions.onEdit }, 'Bearbeiten')),
    h('p', { class: 'issue-meta' }, `${issue.area}, gemeldet vor ${formatAge(issue.createdAt)}`),
    h('div', { class: 'issue-body' },
      h('div', { class: 'issue-main' },
        answerBlock(issue, actions.onCopy),
        h('section', {}, h('h2', {}, 'Was die Person meldet'), h('p', {}, issue.symptom)),
        guideBlock(issue, actions)),
      h('div', { class: 'issue-side' },
        nextBlock(step, process.transitions[issue.step], actions.onMove),
        causeBlock(issue),
        historyBlock(issue))));
}

const COMMIT_URL = 'https://github.com/BanioX/ATL-ApplicationsEngineering/commit/';
const isCommit = (revision) => /^[0-9a-f]{40}$/.test(revision);

/** Führt von der laufenden Version direkt zur Änderung auf GitHub. */
const versionName = (deployment) => h('span', { class: 'version-name' },
  isCommit(deployment.revision)
    ? h('a', { href: COMMIT_URL + deployment.revision, rel: 'noreferrer' }, formatVersion(deployment))
    : formatVersion(deployment));

export function renderVersions(container, deployments) {
  replaceIfChanged(container,
    h('div', { class: 'versions' },
      h('h1', {}, 'Ausgelieferte Versionen'),
      h('ol', {}, deployments.map((deployment) => h('li', {},
        flag('version'),
        versionName(deployment),
        h('time', { dateTime: deployment.startedAt }, formatDateTime(deployment.startedAt)))))));
}

export function renderMessage(container, message) {
  replaceIfChanged(container,
    h('a', { class: 'back', href: '#' }, 'Alle Störungen'),
    h('p', { class: 'message' }, message));
}
