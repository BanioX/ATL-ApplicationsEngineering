import { h, replaceIfChanged } from './dom.js';
import { flag } from './flags.js';
import { formatAge } from './format.js';

function listEntry(issue, selectedId) {
  const isSolved = issue.step === 'geloest';
  const meta = isSolved
    ? `${issue.stepLabel} vor ${formatAge(issue.resolvedAt)}`
    : `${issue.stepLabel}, seit ${formatAge(issue.createdAt)}`;
  return h('li', {},
    h('a', { class: 'entry', href: `#${issue.id}`, 'aria-current': issue.id === selectedId ? 'true' : undefined },
      flag(issue.step),
      h('span', { class: 'entry-text' },
        h('span', { class: 'entry-title' }, issue.title),
        h('span', { class: 'entry-meta' }, meta),
        issue.needsRework ? h('span', { class: 'tag' }, 'Anleitung überarbeiten') : null)));
}

function group(title, issues, selectedId) {
  if (issues.length === 0) return null;
  return h('section', { class: 'group' },
    h('h2', {}, title, ' ', h('span', { class: 'count' }, String(issues.length))),
    h('ul', {}, issues.map((issue) => listEntry(issue, selectedId))));
}

function emptyList(search, onReport) {
  const isSearch = search !== '';
  return h('div', { class: 'empty' },
    h('p', {}, isSearch ? `Zu «${search}» ist keine Störung bekannt.` : 'Es ist keine Störung erfasst.'),
    h('button', { class: 'button button-ink', type: 'button', onclick: () => onReport(search) },
      isSearch ? 'Als neue Störung erfassen' : 'Störung erfassen'));
}

export function renderList(container, { issues, search, selectedId, onReport }) {
  const open = issues.filter((issue) => issue.step !== 'geloest');
  const solved = issues.filter((issue) => issue.step === 'geloest');
  replaceIfChanged(container, ...(issues.length === 0
    ? [emptyList(search, onReport)]
    : [group('Offen', open, selectedId), group('Gelöst', solved, selectedId)].filter(Boolean)));
  container.setAttribute('aria-busy', 'false');
}
